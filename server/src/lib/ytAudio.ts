
import YTMusic from "ytmusic-api";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { extractArtistName, parseDurationMs } from "./matching.js";
import { existsSync, mkdirSync } from "node:fs";
import path from "node:path";
// @ts-ignore - ytdl-core-enhanced has broken typings
import ytdl from "ytdl-core-enhanced";
// @ts-ignore - yt-dlp-wrap ESM interop
import YTDlpWrapModule from "yt-dlp-wrap";

const execFileAsync = promisify(execFile);
const YTDlpWrap = (YTDlpWrapModule as any).default || YTDlpWrapModule;
const LOCAL_YTDLP_BIN = path.resolve(
  process.cwd(),
  ".bin",
  process.platform === "win32" ? "yt-dlp.exe" : "yt-dlp",
);
const AUDIO_CACHE_DIR = path.resolve(process.cwd(), ".audio-cache");
let ytDlpEnsurePromise: Promise<string | null> | null = null;
const inFlightAudioUrls = new Map<string, Promise<string | null>>();
const inFlightDownloads = new Map<string, Promise<string | null>>();

async function getYtDlpBinary(): Promise<string | null> {
  if (existsSync(LOCAL_YTDLP_BIN)) return LOCAL_YTDLP_BIN;
  if (!ytDlpEnsurePromise) {
    ytDlpEnsurePromise = (async () => {
      try {
        await execFileAsync("yt-dlp", ["--version"], { timeout: 3000 });
        return "yt-dlp";
      } catch {
        try {
          mkdirSync(path.dirname(LOCAL_YTDLP_BIN), { recursive: true });
          await YTDlpWrap.downloadFromGithub(LOCAL_YTDLP_BIN);
          return existsSync(LOCAL_YTDLP_BIN) ? LOCAL_YTDLP_BIN : null;
        } catch (err) {
          console.error("[ytAudio] failed to obtain yt-dlp binary:", err);
          return null;
        }
      }
    })();
  }
  return ytDlpEnsurePromise;
}

let ytmusicInstance: YTMusic | null = null;
async function getYTMusic(): Promise<YTMusic> {
  if (!ytmusicInstance) {
    ytmusicInstance = new YTMusic();
    await ytmusicInstance.initialize();
    const fallbackKey = process.env.YTMUSIC_API_KEY;
    if (!(ytmusicInstance as any).apiKey && fallbackKey) {
      (ytmusicInstance as any).apiKey = fallbackKey;
      (ytmusicInstance as any).context = {
        client: {
          clientName: "WEB_REMIX",
          clientVersion: process.env.YTMUSIC_CLIENT_VERSION || "1.20250204.01.00",
        },
      };
    }
  }
  return ytmusicInstance;
}

export interface YouTubeSearchResult {
  videoId: string;
  thumbnail: string;
  durationMs: number;
}

export interface YouTubeMusicSearchResult {
  videoId: string;
  name: string;
  artist: string;
  thumbnail: string;
  durationMs: number;
}

function upscaleThumbnail(url: string): string {
  if (!url) return url;
  if (url.includes("i.ytimg.com/vi/")) {
    return url.replace(/\/[a-z]+default\.jpg$/, "/maxresdefault.jpg");
  }
  if (url.includes("googleusercontent.com")) {
    return url.replace(/=s\d+/, "=w544-h544").replace(/=w\d+-h\d+/, "=w544-h544");
  }
  return url;
}

function bestThumbnail(thumbnails: Array<{ url: string; width: number; height: number }>): string {
  return upscaleThumbnail(thumbnails?.at(-1)?.url || "");
}

export async function searchYouTubeWithMetadata(query: string): Promise<YouTubeSearchResult | null> {
  try {
    const yt = await getYTMusic();
    const results = await yt.searchSongs(query);
    if (!results[0]) return null;
    const s = results[0];
    return {
      videoId: s.videoId,
      thumbnail: bestThumbnail(s.thumbnails) || `https://i.ytimg.com/vi/${s.videoId}/maxresdefault.jpg`,
      durationMs: parseDurationMs((s as any).duration),
    };
  } catch (err) {
    console.error(`[ytAudio] searchYouTubeWithMetadata("${query}") failed:`, err);
    return null;
  }
}

export async function searchYouTubeResults(query: string): Promise<YouTubeMusicSearchResult[]> {
  try {
    const yt = await getYTMusic();
    const results = await yt.searchSongs(query);
    return results.slice(0, 10).map((s) => ({
      videoId: s.videoId,
      name: s.name,
      artist: extractArtistName((s as any).artist ?? (s as any).artists),
      thumbnail: bestThumbnail((s as any).thumbnails) || upscaleThumbnail((s as any).thumbnail || ""),
      durationMs: parseDurationMs((s as any).duration),
    }));
  } catch (err) {
    console.error(`[ytAudio] searchYouTubeResults("${query}") failed:`, err);
    return [];
  }
}

export async function getYouTubeSuggestions(query: string): Promise<string[]> {
  try {
    const yt = await getYTMusic();
    const results = await yt.getSearchSuggestions(query);
    return Array.isArray(results) ? results.slice(0, 8) : [];
  } catch {
    return [];
  }
}

export async function getRadioRecommendations(params: {
  videoId?: string;
  trackName?: string;
  artistName?: string;
}): Promise<YouTubeMusicSearchResult[]> {
  const { videoId, trackName = "", artistName = "" } = params;
  const seenIds = new Set<string>();
  if (videoId) seenIds.add(videoId);

  try {
    const yt = await getYTMusic();
    let seedVideoId = videoId && /^[a-zA-Z0-9_-]{11}$/.test(videoId) ? videoId : "";

    if (!seedVideoId && trackName.trim()) {
      const searchQ = artistName.trim() ? `${trackName.trim()} ${artistName.trim()}` : trackName.trim();
      const hits = await yt.searchSongs(searchQ).catch(() => []);
      seedVideoId = hits[0]?.videoId ?? "";
      if (seedVideoId) seenIds.add(seedVideoId);
    }

    if (seedVideoId) {
      const upNexts = await yt.getUpNexts(seedVideoId).catch(() => []);
      const mapped = upNexts
        .filter((item) => item?.videoId && !seenIds.has(item.videoId))
        .slice(0, 10)
        .map((item) => {
          seenIds.add(item.videoId);
          const rawItem = item as any;
          return {
            videoId: item.videoId,
            name: item.title,
            artist: extractArtistName(rawItem.artists ?? rawItem.artist),
            thumbnail:
              upscaleThumbnail(rawItem.thumbnail || "") ||
              bestThumbnail(rawItem.thumbnails) ||
              `https://i.ytimg.com/vi/${item.videoId}/hqdefault.jpg`,
            durationMs: parseDurationMs(rawItem.duration),
          };
        });
      if (mapped.length > 0) return mapped;
    }

    const fallbackQ = artistName.trim()
      ? `${artistName.trim()} mix`
      : trackName.trim()
        ? `${trackName.trim()} mix`
        : "top hits";
    const fallbackResults = await searchYouTubeResults(fallbackQ);
    return fallbackResults.filter((r) => r.videoId && !seenIds.has(r.videoId)).slice(0, 10);
  } catch (err) {
    console.error("[ytAudio] getRadioRecommendations failed:", err);
    return [];
  }
}

export async function getYoutubeMusicAlbumArt(name: string, artist?: string): Promise<string | null> {
  try {
    const yt = await getYTMusic();
    const query = artist ? `${name} ${artist}` : name;
    const results = await yt.searchSongs(query);
    if (!results[0]) return null;
    return bestThumbnail(results[0].thumbnails) || null;
  } catch (err) {
    console.error(`[ytAudio] getYoutubeMusicAlbumArt failed:`, err);
    return null;
  }
}

async function tryYtDlp(videoId: string, signal?: AbortSignal): Promise<string | null> {
  const bin = await getYtDlpBinary();
  if (!bin) return null;

  const url = `https://www.youtube.com/watch?v=${videoId}`;
  const cookiesFile = process.env.YT_COOKIES_FILE || "./cookies.txt";
  const hasCookies = existsSync(cookiesFile);
  const hasWarp = process.platform !== "win32";

  const strategies: Array<{ name: string; args: string[]; timeout: number }> = [
    {
      name: "yt-dlp node",
      args: ["--no-update", "--js-runtimes", "node", "-f", "bestaudio/best", "-g", url],
      timeout: 15000,
    },
    {
      name: "yt-dlp android",
      args: ["--no-update", "--extractor-args", "youtube:player_client=android", "-f", "bestaudio", "-g", url],
      timeout: 12000,
    },
  ];

  if (hasWarp) {
    strategies.push(
      {
        name: "yt-dlp tv_downgraded + WARP",
        args: ["--proxy", "socks5://127.0.0.1:1080", "--no-update", "--extractor-args", "youtube:player_client=tv_downgraded", "-f", "bestaudio", "-g", url],
        timeout: 20000,
      },
    );
  }

  if (hasCookies) {
    strategies.push({
      name: "yt-dlp web + cookies",
      args: ["--no-update", "--js-runtimes", "node", "--cookies", cookiesFile, "-f", "bestaudio", "-g", url],
      timeout: 15000,
    });
  }

  for (const { name, args, timeout } of strategies) {
    if (signal?.aborted) return null;
    try {
      const { stdout } = await execFileAsync(bin, args, {
        timeout,
        encoding: "utf-8",
        signal,
      });
      const audioUrl = stdout.trim().split("\n")[0]?.trim();
      if (audioUrl && audioUrl.startsWith("http")) {
        return audioUrl;
      }
    } catch (err: any) {
      if (err?.name === "AbortError" || signal?.aborted) return null;
      console.error(`[ytAudio] tryYtDlp — ${name} failed: ${err?.message?.slice(0, 120) || "unknown"}`);
    }
  }
  return null;
}

async function tryYtdlCore(videoId: string, signal?: AbortSignal): Promise<string | null> {
  try {
    console.log(`[ytAudio] tryYtdlCore — fetching info for ${videoId}`);
    const info = await ytdl.getInfo(`https://www.youtube.com/watch?v=${videoId}`);
    if (signal?.aborted) {
      console.log(`[ytAudio] tryYtdlCore — aborted`);
      return null;
    }
    const audioFormats = info.formats
      .filter((f: any) => f.mimeType?.startsWith("audio/") && f.hasAudio)
      .sort((a: any, b: any) => (b.bitrate || 0) - (a.bitrate || 0));
    const url = audioFormats[0]?.url || null;
    if (url) console.log(`[ytAudio] tryYtdlCore — SUCCESS`);
    else console.log(`[ytAudio] tryYtdlCore — no audio formats found`);
    return url;
  } catch (err: any) {
    console.error(`[ytAudio] tryYtdlCore — FAILED: ${err?.message?.slice(0, 120) || "unknown"}`);
    return null;
  }
}

export async function getYouTubeAudioUrl(videoId: string, signal?: AbortSignal, depth = 0): Promise<string | null> {
  if (depth > 2) return null;

  const existing = inFlightAudioUrls.get(videoId);
  if (existing) return existing;

  const task = (async (): Promise<string | null> => {
    try {
      const yt = await getYTMusic() as any;
      const data = await withSignal(yt.constructRequest("player", { videoId }), signal) as any;
      const actualVideoId = data?.videoDetails?.videoId;
      if (actualVideoId && actualVideoId !== videoId) {
        return getYouTubeAudioUrl(actualVideoId, signal, depth + 1);
      }
      const formats = data?.streamingData?.adaptiveFormats || [];
      const audio = formats
        .filter((f: any) => f.mimeType?.startsWith("audio/"))
        .sort((a: any, b: any) => (b.bitrate || 0) - (a.bitrate || 0))[0];
      if (audio?.url) return audio.url;
    } catch (err: any) {
      if (err?.name === "AbortError") return null;
    }

    const ytdlpUrl = await tryYtDlp(videoId, signal);
    if (ytdlpUrl) return ytdlpUrl;

    return tryYtdlCore(videoId, signal);
  })().finally(() => {
    inFlightAudioUrls.delete(videoId);
  });

  inFlightAudioUrls.set(videoId, task);
  return task;
}

export async function getYouTubeAudioUrlFull(videoId: string): Promise<string | null> {
  const url = await getYouTubeAudioUrl(videoId);
  if (url) return url;
  console.error(`[ytAudio] getYouTubeAudioUrlFull — ALL FALLBACKS FAILED for ${videoId}`);
  return null;
}

export async function downloadYouTubeAudioFile(videoId: string): Promise<string | null> {
  if (!/^[a-zA-Z0-9_-]{11}$/.test(videoId)) return null;
  mkdirSync(AUDIO_CACHE_DIR, { recursive: true });
  const targetM4a = path.join(AUDIO_CACHE_DIR, `${videoId}.m4a`);
  if (existsSync(targetM4a)) return targetM4a;

  const existing = inFlightDownloads.get(videoId);
  if (existing) return existing;

  const task = (async (): Promise<string | null> => {
    const bin = await getYtDlpBinary();
    if (!bin) return null;
    try {
      await execFileAsync(
        bin,
        [
          "--no-update",
          "--js-runtimes",
          "node",
          "-f",
          "bestaudio[ext=m4a]/bestaudio/best",
          "-o",
          targetM4a,
          `https://www.youtube.com/watch?v=${videoId}`,
        ],
        { timeout: 60000, encoding: "utf-8" },
      );
      return existsSync(targetM4a) ? targetM4a : null;
    } catch (err: any) {
      console.error(`[ytAudio] downloadYouTubeAudioFile failed for ${videoId}:`, err?.message?.slice(0, 140));
      return null;
    }
  })().finally(() => {
    inFlightDownloads.delete(videoId);
  });

  inFlightDownloads.set(videoId, task);
  return task;
}

function withSignal<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return promise;
  return Promise.race([
    promise,
    new Promise<T>((_, reject) => {
      signal.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")), { once: true });
    }),
  ]);
}

export async function getYouTubeVideoInfo(videoId: string): Promise<{ title: string; artist: string; thumbnail: string } | null> {
  try {
    const yt = await getYTMusic();
    const info = await yt.getSong(videoId);
    return {
      title: info.name || "",
      artist: info.artist?.name || "",
      thumbnail: bestThumbnail(info.thumbnails) || `https://i.ytimg.com/vi/${videoId}/maxresdefault.jpg`,
    };
  } catch (err) {
    console.error(`[ytAudio] getYouTubeVideoInfo("${videoId}") failed:`, err);
    return null;
  }
}
