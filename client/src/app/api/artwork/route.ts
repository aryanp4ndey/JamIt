import { NextRequest, NextResponse } from "next/server";

const ALLOWED_HOSTS = new Set([
  "yt3.googleusercontent.com",
  "lh3.googleusercontent.com",
  "i.ytimg.com",
  "c.saavncdn.com",
  "i.scdn.co",
  "is1-ssl.mzstatic.com",
  "res.cloudinary.com",
]);

interface CachedImage {
  data: ArrayBuffer;
  contentType: string;
  expiresAt: number;
}

const CACHE_TTL_MS = 2 * 60 * 60 * 1000;
const MAX_CACHE_ENTRIES = 400;
const imageCache = new Map<string, CachedImage>();
const inFlight = new Map<string, Promise<CachedImage | null>>();

function getCached(key: string): CachedImage | null {
  const entry = imageCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    imageCache.delete(key);
    return null;
  }
  return entry;
}

function setCached(key: string, value: CachedImage) {
  if (imageCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = imageCache.keys().next().value;
    if (oldestKey) imageCache.delete(oldestKey);
  }
  imageCache.set(key, value);
}

function isAllowedArtworkUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return (
      parsed.protocol === "https:" &&
      (ALLOWED_HOSTS.has(parsed.hostname) || parsed.hostname.endsWith(".spotifycdn.com"))
    );
  } catch {
    return false;
  }
}

async function fetchImage(url: string): Promise<CachedImage | null> {
  try {
    const res = await fetch(url, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        Accept: "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
      },
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) return null;
    const contentType = res.headers.get("content-type") || "image/jpeg";
    if (!contentType.startsWith("image/")) return null;
    const data = await res.arrayBuffer();
    if (data.byteLength === 0) return null;
    return {
      data,
      contentType,
      expiresAt: Date.now() + CACHE_TTL_MS,
    };
  } catch {
    return null;
  }
}

async function resolveArtwork(url: string | null, videoId: string | null): Promise<CachedImage | null> {
  const candidates: string[] = [];
  if (url && isAllowedArtworkUrl(url)) {
    candidates.push(url);
  }
  if (videoId && /^[a-zA-Z0-9_-]{11}$/.test(videoId)) {
    candidates.push(`https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`);
    candidates.push(`https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`);
  }

  for (const candidate of candidates) {
    const hit = getCached(candidate);
    if (hit) return hit;

    let pending = inFlight.get(candidate);
    if (!pending) {
      pending = fetchImage(candidate).finally(() => inFlight.delete(candidate));
      inFlight.set(candidate, pending);
    }
    const fetched = await pending;
    if (fetched) {
      setCached(candidate, fetched);
      return fetched;
    }
  }

  return null;
}

export async function GET(req: NextRequest) {
  const url = req.nextUrl.searchParams.get("url");
  const videoId = req.nextUrl.searchParams.get("v");

  if (!url && !videoId) {
    return NextResponse.json({ error: "Missing url or v" }, { status: 400 });
  }

  const image = await resolveArtwork(url, videoId);
  if (!image) {
    return new NextResponse(null, { status: 404 });
  }

  return new NextResponse(image.data, {
    status: 200,
    headers: {
      "Content-Type": image.contentType,
      "Cache-Control": "public, max-age=86400, stale-while-revalidate=604800",
    },
  });
}
