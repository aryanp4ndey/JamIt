import "./lib/env.js";

import { serve, upgradeWebSocket } from "@hono/node-server";
import { Hono } from "hono";
import { logger } from "hono/logger";
import { getCookie } from "hono/cookie";
import { WebSocketServer } from "ws";
import { nanoid } from "nanoid";
import { auth, getSessionFromRequest, getSessionFromToken, signGuestToken } from "./lib/auth.js";
import { db } from "./db/index.js";
import * as schema from "./db/schema.js";
import { eq, sql } from "drizzle-orm";
import roomsRoute from "./routes/rooms.js";
import playlistsRoute from "./routes/playlists.js";

import { handleWS } from "./ws/handler.js";
import { resolveJioSaavn, resolveJioSaavnById } from "./lib/jiosaavnAudio.js";
import { searchYouTubeResults, getYoutubeMusicAlbumArt, getYouTubeVideoInfo, searchYouTubeWithMetadata, getYouTubeAudioUrl, getYouTubeAudioUrlFull, getYouTubeSuggestions, downloadYouTubeAudioFile, getRadioRecommendations } from "./lib/ytAudio.js";
import { createReadStream, statSync, existsSync } from "node:fs";
import { Readable } from "node:stream";
import { checkRateLimit } from "./lib/ratelimit.js";
import { getLyrics } from "./lib/lyrics.js";
import { getDynamicVibeMixes, getVibeMixTracks } from "./lib/spotifyMixes.js";


const audioCache = new Map<string, { cdnUrl: string; fetchedAt: number }>();
const CACHE_TTL = 24 * 60 * 60 * 1000;

setInterval(() => {
  const cutoff = Date.now() - CACHE_TTL;
  for (const [key, entry] of audioCache) {
    if (entry.fetchedAt < cutoff) audioCache.delete(key);
  }
}, 5 * 60 * 1000);

async function verifyAuth(c: any) {
  const session = await getSessionFromRequest(c.req.raw.headers);
  return session?.user || null;
}

const getCorsOrigins = (): string[] => {
  const isProd = process.env.NODE_ENV === "production";
  const defaultOrigins = isProd ? [] : ["http://localhost:3000", "http://127.0.0.1:3000"];
  const parseList = (raw?: string) =>
    (raw ?? "")
      .split(",")
      .map((origin) => origin.trim().replace(/\/+$/, ""))
      .filter(Boolean);

  const combined = [
    ...defaultOrigins,
    ...parseList(process.env.FRONTEND_URL),
    ...parseList(process.env.CORS_ORIGINS),
  ];
  if (combined.length === 0) return ["http://localhost:3000", "http://127.0.0.1:3000"];
  return [...new Set(combined)];
};

const app = new Hono();

const corsOrigins = getCorsOrigins();

app.use("*", async (c, next) => {
  const url = c.req.url;
  const masked = url.includes("/ws?") ? url.replace(/token=[^&]+/, "token=***") : url;
  const method = c.req.method;
  const start = Date.now();
  await next();
  const ms = Date.now() - start;
  const status = c.res.status;
  console.log(`${method} ${masked} ${status} ${ms}ms`);
});

app.use("*", async (c, next) => {
  const origin = c.req.header("origin") || "";
  const isAllowed = corsOrigins.includes(origin);

  if (c.req.method === "OPTIONS") {
    if (isAllowed) {
      c.header("Access-Control-Allow-Origin", origin);
      c.header("Access-Control-Allow-Credentials", "true");
      c.header("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS, PUT");
      c.header("Access-Control-Allow-Headers", "Content-Type, Authorization");
    }
    c.header("Vary", "Origin");
    return c.body(null, 204);
  }

  await next();

  if (isAllowed) {
    c.res.headers.set("Access-Control-Allow-Origin", origin);
    c.res.headers.set("Access-Control-Allow-Credentials", "true");
  }
  c.res.headers.set("Vary", "Origin");
});

app.get("/", (c) => {
  const error = c.req.query("error");
  if (error) {
    const frontendUrl = (process.env.FRONTEND_URL?.split(",")[0]?.trim()) || "http://localhost:3000";
    return c.redirect(`${frontendUrl}/?error=${encodeURIComponent(error)}`);
  }
  return c.json({ status: "ok", service: "jamit-api" });
});
app.get("/healthz", (c) => c.json({ status: "ok" }));
app.get("/readyz", async (c) => {
  const issues: string[] = [];
  try {
    await db.execute(sql`SELECT 1`);
  } catch {
    issues.push("db");
  }
  try {
    const { getRedis } = await import("./lib/redis.js");
    const r = getRedis();
    if (r) await r.ping();
  } catch {
    issues.push("redis");
  }
  if (issues.length > 0) return c.json({ status: "degraded", issues }, 503);
  return c.json({ status: "ok" });
});

// ─── Desktop OAuth Redirect ─────────────────────────────────────────────────
// After Google/Discord auth completes, better-auth sets a session cookie and
// redirects here. We read the session token from the cookie and redirect to
// the jamit:// custom protocol if a desktop client is used.
app.get("/api/auth/desktop-redirect", async (c) => {
  const sessionToken =
    getCookie(c, "better-auth.session_token") ||
    getCookie(c, "__Secure-better-auth.session_token") ||
    "";

  if (sessionToken) {
    return c.redirect(`jamit://auth-callback?token=${encodeURIComponent(sessionToken)}`);
  }

  const frontendUrl = (process.env.FRONTEND_URL?.split(",")[0]?.trim()) || "http://localhost:3000";
  return c.redirect(`${frontendUrl}/?error=auth_failed`);
});

app.post("/api/auth/guest", async (c) => {
  const ip = c.req.header("x-forwarded-for") ?? c.req.header("cf-connecting-ip") ?? "unknown";
  const rl = await checkRateLimit(`guest:${ip}`, 30);
  if (!rl.success) {
    return c.json({ error: "rate_limited", retryAfter: rl.reset }, 429);
  }

  let body: { name?: string } = {};
  try {
    body = await c.req.json();
  } catch {}

  const rawName = typeof body.name === "string" ? body.name.trim().slice(0, 32) : "";
  const defaultSuffix = Math.floor(1000 + Math.random() * 9000);
  const name = rawName || `Guest ${defaultSuffix}`;
  const id = `guest_${nanoid(12)}`;

  const guest = await signGuestToken({ id, name });
  return c.json(guest);
});

app.on(["GET", "POST"], "/api/auth/*", async (c) => {
  const res = await auth.handler(c.req.raw);
  const origin = c.req.header("origin");
  if (origin && getCorsOrigins().includes(origin)) {
    res.headers.set("Access-Control-Allow-Origin", origin);
    res.headers.set("Access-Control-Allow-Credentials", "true");
  }
  return res;
});

app.route("/api/rooms", roomsRoute);
app.route("/api/playlists", playlistsRoute);

app.get(
  "/ws",
  upgradeWebSocket((c) => {
    let handlers: Awaited<ReturnType<typeof handleWS>> = null;
    return {
      async onOpen(_, ws) {
        const url = new URL(c.req.url);
        handlers = await handleWS(ws, url);
      },
      onMessage(event) {
        handlers?.onMessage(event);
      },
      onClose() {
        handlers?.onClose();
      },
      onError(err) {
        console.error("WS error:", err);
      },
    };
  }),
);

app.get("/api/suggest", async (c) => {
  const q = c.req.query("q");
  if (!q?.trim()) return c.json({ suggestions: [] });
  const suggestions = await getYouTubeSuggestions(q.trim());
  return c.json({ suggestions });
});

app.get("/api/search", async (c) => {
  const q = c.req.query("q");
  if (!q?.trim()) return c.json({ tracks: [] });

  const ip = c.req.header("x-forwarded-for") ?? c.req.header("cf-connecting-ip") ?? "unknown";
  const rl = await checkRateLimit(`search:${ip}`, 30);
  if (!rl.success) {
    return c.json({ error: "rate_limited", retryAfter: rl.reset }, 429);
  }

  const ytResults = await searchYouTubeResults(q);
  const tracks = ytResults.map((r) => ({
    id: r.videoId,
    videoId: r.videoId,
    name: r.name,
    duration_ms: r.durationMs,
    artists: [{ name: r.artist || "Unknown" }],
    album: { name: "" },
    image: r.thumbnail,
    source: "youtube" as const,
  }));
  return c.json({ tracks });
});

async function isStreamReachable(url: string): Promise<boolean> {
  try {
    const isYoutube = url.includes("googlevideo.com") || url.includes("ytimg.com");
    const res = await fetch(url, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
        "Referer": isYoutube ? "https://www.youtube.com/" : "https://www.jiosaavn.com/",
        "Origin": isYoutube ? "https://www.youtube.com/" : "https://www.jiosaavn.com/",
        "Range": "bytes=0-63",
      },
      signal: AbortSignal.timeout(3500),
    });
    res.body?.cancel().catch(() => {});
    return res.ok || res.status === 206;
  } catch {
    return false;
  }
}

app.post("/api/resolve", async (c) => {
  const payload = await verifyAuth(c);
  if (!payload) return c.json({ error: "Unauthorized" }, 401);

  let body: { videoId?: string; name?: string; artists?: string; duration?: number; source?: string };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "Invalid JSON body" }, 400);
  }

  if (!body.videoId?.trim()) return c.json({ error: "Missing videoId" }, 400);

  const ip = c.req.header("x-forwarded-for") ?? c.req.header("cf-connecting-ip") ?? "unknown";
  const rl = await checkRateLimit(`resolve:${ip}`, 60);
  if (!rl.success) {
    return c.json({ error: "rate_limited", retryAfter: rl.reset }, 429);
  }

  const isNumericId = /^\d+$/.test(body.videoId);
  const isYouTubeId = /^[a-zA-Z0-9_-]{11}$/.test(body.videoId);
  const preferYoutube = body.source === "youtube";

  function cacheAndReturn(cdnUrl: string, resolvedSource: string) {
    audioCache.set(body.videoId!, { cdnUrl, fetchedAt: Date.now() });
    return c.json({ source: resolvedSource, videoId: body.videoId, audioUrl: `/api/audio/${body.videoId}` });
  }

  let jioResult: { url: string; source: string; videoId: string } | null = null;

  if (!preferYoutube) {
    if (isNumericId) {
      jioResult = await resolveJioSaavnById(body.videoId, body.name);
    }

    if (!jioResult && body.name?.trim()) {
      jioResult = await resolveJioSaavn(body.videoId, body.name, body.artists, body.duration);
    }

    if (jioResult?.url) {
      return cacheAndReturn(jioResult.url, "jiosaavn");
    }
  }

  if (isYouTubeId) {
    const ytAudioUrl = await getYouTubeAudioUrl(body.videoId, AbortSignal.timeout(8000));
    if (ytAudioUrl && (await isStreamReachable(ytAudioUrl))) {
      return cacheAndReturn(ytAudioUrl, "youtube");
    }
  }

  // Fallback to JioSaavn even when source was tagged "youtube" (e.g. Radio/Search) so mobile lockscreen <audio> works cleanly
  if (preferYoutube && body.name?.trim()) {
    const jioFallback = await resolveJioSaavn(body.videoId, body.name, body.artists, body.duration);
    if (jioFallback?.url) {
      return cacheAndReturn(jioFallback.url, "jiosaavn");
    }
  }

  if (!isYouTubeId && body.name?.trim()) {
    const yt = await searchYouTubeWithMetadata(`${body.name} ${body.artists || ""}`.trim());
    if (yt?.videoId) {
      return c.json({ source: "youtube", videoId: yt.videoId, image: yt.thumbnail });
    }
  }

  const albumArt = body.name ? await getYoutubeMusicAlbumArt(body.name, body.artists) : undefined;
  return c.json({ source: "youtube", videoId: body.videoId, ...(albumArt ? { image: albumArt } : {}) });
});

app.post("/api/resolve-download", async (c) => {
  const payload = await verifyAuth(c);
  if (!payload) return c.json({ error: "Unauthorized" }, 401);

  let body: { videoId?: string; name?: string; artists?: string; duration?: number; source?: string };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "Invalid JSON body" }, 400);
  }

  if (!body.videoId?.trim()) return c.json({ error: "Missing videoId" }, 400);

  const isNumericId = /^\d+$/.test(body.videoId);

  if (isNumericId) {
    const jioResult = await resolveJioSaavnById(body.videoId, body.name);
    if (jioResult?.url) {
      audioCache.set(body.videoId, { cdnUrl: jioResult.url, fetchedAt: Date.now() });
      return c.json({ source: "jiosaavn", videoId: body.videoId, audioUrl: `/api/audio/${body.videoId}` });
    }
  }

  if (body.name?.trim()) {
    const jioResult = await resolveJioSaavn(body.videoId, body.name, body.artists, body.duration);
    if (jioResult?.url) {
      audioCache.set(body.videoId, { cdnUrl: jioResult.url, fetchedAt: Date.now() });
      return c.json({ source: "jiosaavn", videoId: body.videoId, audioUrl: `/api/audio/${body.videoId}` });
    }
  }

  const ytAudioUrl = await getYouTubeAudioUrlFull(body.videoId);
  if (ytAudioUrl && (await isStreamReachable(ytAudioUrl))) {
    audioCache.set(body.videoId, { cdnUrl: ytAudioUrl, fetchedAt: Date.now() });
    return c.json({ source: "youtube", videoId: body.videoId, audioUrl: `/api/audio/${body.videoId}` });
  }

  const localFile = await downloadYouTubeAudioFile(body.videoId);
  if (localFile) {
    audioCache.set(body.videoId, { cdnUrl: `file://${localFile}`, fetchedAt: Date.now() });
    return c.json({ source: "youtube", videoId: body.videoId, audioUrl: `/api/audio/${body.videoId}` });
  }

  return c.json({ error: "Download not available for this track" }, 404);
});

function extractYouTubeId(url: string): string | null {
  const patterns = [
    /(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/|youtube\.com\/shorts\/)([a-zA-Z0-9_-]{11})/,
    /^([a-zA-Z0-9_-]{11})$/,
  ];
  for (const p of patterns) {
    const m = url.match(p);
    if (m) return m[1];
  }
  return null;
}

app.post("/api/resolve-link", async (c) => {
  const payload = await verifyAuth(c);
  if (!payload) return c.json({ error: "Unauthorized" }, 401);

  const { url } = await c.req.json();
  if (!url?.trim()) return c.json({ error: "Missing url" }, 400);

  const ip = c.req.header("x-forwarded-for") ?? c.req.header("cf-connecting-ip") ?? "unknown";
  const rl = await checkRateLimit(`resolve-link:${ip}`, 20);
  if (!rl.success) return c.json({ error: "rate_limited", retryAfter: rl.reset }, 429);

  const preResolveAudio = (vid: string) => {
    getYouTubeAudioUrl(vid, AbortSignal.timeout(6000))
      .then((ytUrl) => { if (ytUrl) audioCache.set(vid, { cdnUrl: ytUrl, fetchedAt: Date.now() }); })
      .catch(() => {});
  };

  let videoId = extractYouTubeId(url.trim());
  if (videoId) {
    preResolveAudio(videoId);
    const info = await getYouTubeVideoInfo(videoId);
    if (info) {
      return c.json({ videoId, name: info.title, artist: info.artist, image: info.thumbnail, source: "youtube" });
    }
    // getYouTubeVideoInfo failed — YouTube may have redirected the videoId in a mix/radio context.
    // Fall back to the oEmbed API which always returns correct metadata for any valid video URL.
    try {
      const oembedRes = await fetch(
        `https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${videoId}&format=json`,
        { signal: AbortSignal.timeout(3000) },
      );
      if (oembedRes.ok) {
        const oembed: any = await oembedRes.json();
        return c.json({
          videoId,
          name: oembed.title || "",
          artist: oembed.author_name || "",
          image: `https://i.ytimg.com/vi/${videoId}/maxresdefault.jpg`,
          source: "youtube",
        });
      }
    } catch {}
    return c.json({ videoId, name: "", artist: "", image: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`, source: "youtube" });
  }

  const spotifyMatch = url.match(/open\.spotify\.com\/track\/([a-zA-Z0-9]+)/);
  if (spotifyMatch) {
    try {
      const oembedRes = await fetch(`https://open.spotify.com/oembed?url=${encodeURIComponent(url.trim())}`, { signal: AbortSignal.timeout(5000) });
      if (oembedRes.ok) {
        const oembed = await oembedRes.json() as any;
        const trackName: string = oembed.title || "";
        const thumb: string = oembed.thumbnail_url || "";
        let spotifyArtist = "";

        try {
          const pageRes = await fetch(url.trim(), { headers: { "User-Agent": "Mozilla/5.0" }, signal: AbortSignal.timeout(4000) });
          if (pageRes.ok) {
            const html = await pageRes.text();
            const titleMatch = html.match(/<title>(.+?)<\/title>/i);
            if (titleMatch) {
              const parts = titleMatch[1].split(" · ").map((s: string) => s.trim());
              if (parts.length >= 3) spotifyArtist = parts[1];
            }
          }
        } catch {}

        const nameLower = trackName.toLowerCase();
        const artistLower = spotifyArtist.toLowerCase();
        const queries = spotifyArtist ? [`${trackName} ${spotifyArtist}`, trackName] : [trackName];
        for (const q of [...new Set(queries)]) {
          const results = await searchYouTubeResults(q);
          const match = results.find((r) => {
            if (!r.videoId) return false;
            if (!r.name) return false;
            const rn = r.name.toLowerCase();
            if (!rn.includes(nameLower) && !nameLower.includes(rn)) return false;
            if (artistLower && r.artist) {
              const ra = r.artist.toLowerCase();
              const spotifyArtists = artistLower.split(/[,&]+\s*/).map((s: string) => s.trim());
              const matchesArtist = spotifyArtists.some((a) => ra.includes(a) || a.includes(ra));
              if (!matchesArtist) return false;
            }
            return true;
          });
          if (match) {
            preResolveAudio(match.videoId);
            return c.json({ videoId: match.videoId, name: trackName, artist: spotifyArtist || match.artist, image: thumb || match.thumbnail, source: "youtube" });
          }
        }

        const fb = await searchYouTubeResults(trackName);
        const first = fb?.[0];
        if (first?.videoId) {
          preResolveAudio(first.videoId);
          return c.json({ videoId: first.videoId, name: trackName, artist: spotifyArtist || first.artist, image: thumb || first.thumbnail, source: "youtube" });
        }
      }
    } catch {}
  }

  const appleMatch = url.match(/music\.apple\.com\/([a-z]{2}\/)?.+?\/(.+?)\/(.+?)\/(\d+)/);
  if (appleMatch) {
    const query = url.split("/").filter((s: string) => s && !(/^[a-z]{2}$/).test(s)).slice(-3).join(" ").replace(/-/g, " ");
    const yt = await searchYouTubeWithMetadata(query);
    if (yt) {
      preResolveAudio(yt.videoId);
      return c.json({ videoId: yt.videoId, name: yt.videoId, artist: "", image: yt.thumbnail, source: "youtube" });
    }
  }

  const yt = await searchYouTubeWithMetadata(url.trim());
  if (yt) {
    preResolveAudio(yt.videoId);
    return c.json({ videoId: yt.videoId, name: url.trim(), artist: "", image: yt.thumbnail, source: "youtube" });
  }

  return c.json({ error: "Could not resolve link" }, 400);
});

async function resolveAudioUrl(videoId: string): Promise<string | null> {
  const isNumericId = /^\d+$/.test(videoId);
  if (isNumericId) {
    const jioResult = await resolveJioSaavnById(videoId, undefined);
    if (jioResult?.url) return jioResult.url;
  }
  if (/^[a-zA-Z0-9_-]{11}$/.test(videoId)) {
    const ytAudioUrl = await getYouTubeAudioUrl(videoId, AbortSignal.timeout(15000));
    if (ytAudioUrl) return ytAudioUrl;
  }
  return null;
}

app.get("/api/audio/:videoId", async (c) => {
  let session = await getSessionFromRequest(c.req.raw.headers);
  if (!session) {
    const token = c.req.query("token");
    if (token) {
      session = await getSessionFromToken(token);
    }
  }
  if (!session) return c.json({ error: "Unauthorized" }, 401);

  const videoId = c.req.param("videoId");
  if (!videoId?.trim()) return c.json({ error: "Missing videoId" }, 400);

  let cached = audioCache.get(videoId);
  if (!cached || Date.now() - cached.fetchedAt > CACHE_TTL) {
    audioCache.delete(videoId);
    const resolvedUrl = await resolveAudioUrl(videoId);
    if (resolvedUrl) {
      cached = { cdnUrl: resolvedUrl, fetchedAt: Date.now() };
      audioCache.set(videoId, cached);
    }
  }
  if (!cached) {
    const localFile = await downloadYouTubeAudioFile(videoId);
    if (localFile) {
      cached = { cdnUrl: `file://${localFile}`, fetchedAt: Date.now() };
      audioCache.set(videoId, cached);
    }
  }
  if (!cached) return c.json({ error: "Audio not found or expired" }, 404);

  if (cached.cdnUrl.startsWith("file://")) {
    const filePath = cached.cdnUrl.slice("file://".length);
    if (!existsSync(filePath)) {
      audioCache.delete(videoId);
      return c.json({ error: "Audio file missing" }, 404);
    }
    const stat = statSync(filePath);
    const total = stat.size;
    const range = c.req.header("Range");
    const commonHeaders: Record<string, string> = {
      "Content-Type": "audio/mp4",
      "Accept-Ranges": "bytes",
      "Cache-Control": "private, max-age=3600",
      "X-Content-Type-Options": "nosniff",
    };
    const origin = c.req.header("origin");
    if (origin && corsOrigins.includes(origin)) {
      commonHeaders["Access-Control-Allow-Origin"] = origin;
      commonHeaders["Access-Control-Allow-Credentials"] = "true";
    }
    if (range) {
      const m = range.match(/bytes=(\d*)-(\d*)/);
      const start = m?.[1] ? parseInt(m[1], 10) : 0;
      const end = m?.[2] ? Math.min(parseInt(m[2], 10), total - 1) : total - 1;
      const chunkSize = Math.max(0, end - start + 1);
      const stream = Readable.toWeb(createReadStream(filePath, { start, end }));
      return c.newResponse(stream as any, 206, {
        ...commonHeaders,
        "Content-Range": `bytes ${start}-${end}/${total}`,
        "Content-Length": String(chunkSize),
      });
    }
    const stream = Readable.toWeb(createReadStream(filePath));
    return c.newResponse(stream as any, 200, {
      ...commonHeaders,
      "Content-Length": String(total),
    });
  }

  try {
    const isYoutube = cached.cdnUrl.includes("googlevideo.com") || cached.cdnUrl.includes("ytimg.com");
    const cdnRes = await fetch(cached.cdnUrl, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
        "Referer": isYoutube ? "https://www.youtube.com/" : "https://www.jiosaavn.com/",
        "Origin": isYoutube ? "https://www.youtube.com/" : "https://www.jiosaavn.com/",
        ...(c.req.header("Range") ? { "Range": c.req.header("Range")! } : {}),
      },
    });
    if (!cdnRes.ok && cdnRes.status !== 206) {
      console.error(`[AudioProxy] CDN returned ${cdnRes.status} for ${videoId} (url=${cached.cdnUrl.slice(0, 80)})`);
      audioCache.delete(videoId);
      if (isYoutube) {
        const localFile = await downloadYouTubeAudioFile(videoId);
        if (localFile && existsSync(localFile)) {
          audioCache.set(videoId, { cdnUrl: `file://${localFile}`, fetchedAt: Date.now() });
          const stat = statSync(localFile);
          const stream = Readable.toWeb(createReadStream(localFile));
          return c.newResponse(stream as any, 200, {
            "Content-Type": "audio/mp4",
            "Content-Length": String(stat.size),
            "Accept-Ranges": "bytes",
          });
        }
      }
      return c.json({ error: "Source unavailable" }, 404);
    }

    const responseHeaders: Record<string, string> = {};
    cdnRes.headers.forEach((value, key) => {
      if (["content-type", "content-length", "content-range", "accept-ranges"].includes(key.toLowerCase())) {
        responseHeaders[key] = value;
      }
    });
    responseHeaders["Cache-Control"] = "private, max-age=3600";
    responseHeaders["X-Content-Type-Options"] = "nosniff";
    const origin = c.req.header("origin");
    if (origin && corsOrigins.includes(origin)) {
      responseHeaders["Access-Control-Allow-Origin"] = origin;
      responseHeaders["Access-Control-Allow-Credentials"] = "true";
    }

    return c.newResponse(cdnRes.body as any, cdnRes.status as any, responseHeaders);
  } catch (err) {
    console.error(`[AudioProxy] error for ${videoId}:`, err);
    audioCache.delete(videoId);
    return c.json({ error: "Proxy failed" }, 404);
  }
});

app.get("/api/radio", async (c) => {
  const payload = await verifyAuth(c);
  if (!payload) return c.json({ error: "Unauthorized" }, 401);

  const videoId = c.req.query("videoId")?.trim() || undefined;
  const trackName = c.req.query("trackName")?.trim() || undefined;
  const artistName = c.req.query("artistName")?.trim() || undefined;

  if (!videoId && !trackName) {
    return c.json({ error: "Missing videoId or trackName" }, 400);
  }

  const ip = c.req.header("x-forwarded-for") ?? c.req.header("cf-connecting-ip") ?? "unknown";
  const rl = await checkRateLimit(`radio:${ip}`, 40);
  if (!rl.success) {
    return c.json({ error: "rate_limited", retryAfter: rl.reset }, 429);
  }

  const recs = await getRadioRecommendations({ videoId, trackName, artistName });
  const tracks = recs.map((r) => ({
    id: `radio-${r.videoId}`,
    source: "youtube",
    videoId: r.videoId,
    name: r.name,
    duration_ms: r.durationMs || 0,
    explicit: false,
    artists: [{ name: r.artist || "Unknown Artist" }],
    album: { name: "" },
    image: r.thumbnail || "",
  }));

  return c.json({ tracks });
});

app.get("/api/vibes", async (c) => {
  const payload = await verifyAuth(c);
  if (!payload) return c.json({ error: "Unauthorized" }, 401);

  const ip = c.req.header("x-forwarded-for") ?? c.req.header("cf-connecting-ip") ?? "unknown";
  const rl = await checkRateLimit(`vibes:${ip}`, 60);
  if (!rl.success) {
    return c.json({ error: "rate_limited", retryAfter: rl.reset }, 429);
  }

  const mixes = await getDynamicVibeMixes();
  return c.json({ mixes });
});

app.get("/api/vibes/:id/tracks", async (c) => {
  const payload = await verifyAuth(c);
  if (!payload) return c.json({ error: "Unauthorized" }, 401);

  const genreId = c.req.param("id");
  const spotifyId = c.req.query("spotifyId")?.trim() || undefined;

  const ip = c.req.header("x-forwarded-for") ?? c.req.header("cf-connecting-ip") ?? "unknown";
  const rl = await checkRateLimit(`vibe-tracks:${ip}`, 30);
  if (!rl.success) {
    return c.json({ error: "rate_limited", retryAfter: rl.reset }, 429);
  }

  const tracks = await getVibeMixTracks(genreId, spotifyId);
  return c.json({ tracks });
});

app.get("/api/lyrics", async (c) => {
  const payload = await verifyAuth(c);
  if (!payload) return c.json({ error: "Unauthorized" }, 401);

  const trackName = c.req.query("trackName")?.trim() ?? "";
  const artistName = c.req.query("artistName")?.trim() ?? "";
  const durationRaw = Number(c.req.query("duration") ?? 0);
  const durationSec = Number.isFinite(durationRaw) && durationRaw > 0 ? durationRaw : undefined;

  if (!trackName) return c.json({ error: "Missing trackName" }, 400);

  const ip = c.req.header("x-forwarded-for") ?? c.req.header("cf-connecting-ip") ?? "unknown";
  const rl = await checkRateLimit(`lyrics:${ip}`, 60);
  if (!rl.success) {
    return c.json({ error: "rate_limited", retryAfter: rl.reset }, 429);
  }

  try {
    const result = await getLyrics({ trackName, artistName, durationSec });
    return c.json(result);
  } catch (err) {
    console.error("[Lyrics] fetch error:", err);
    return c.json({ error: "Failed to fetch lyrics" }, 500);
  }
});

const port = Number(process.env.PORT ?? 8000);

const wss = new WebSocketServer({ noServer: true });

serve(
  {
    fetch: app.fetch,
    port,
    websocket: { server: wss },
  },
  (info) => {
    console.log(`JamIt API running on http://localhost:${info.port}`);
    console.log(`Health: http://localhost:${info.port}/healthz`);
    console.log(`Ready:  http://localhost:${info.port}/readyz`);
  },
);
