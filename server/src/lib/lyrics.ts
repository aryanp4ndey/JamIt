import { normalizeStr } from "./matching.js";
import { getRedis } from "./redis.js";

export interface LyricLine {
  timeSec: number;
  text: string;
}

export interface LyricsResult {
  found: boolean;
  synced: boolean;
  instrumental: boolean;
  trackName: string;
  artistName: string;
  lines: LyricLine[];
  plainLines: string[];
  source: "lrclib" | null;
}

interface LrcLibRecord {
  id?: number;
  trackName?: string;
  artistName?: string;
  albumName?: string;
  duration?: number;
  instrumental?: boolean;
  plainLyrics?: string | null;
  syncedLyrics?: string | null;
}

const LRCLIB_USER_AGENT = "JamIt/0.1 (https://github.com/aryanp4ndey/JamIt)";
const MEMORY_TTL_MS = 24 * 60 * 60 * 1000;
const MISS_TTL_MS = 6 * 60 * 60 * 1000;
const MAX_MEMORY_ENTRIES = 500;

const memoryCache = new Map<string, { data: LyricsResult; expiresAt: number }>();
const inFlight = new Map<string, Promise<LyricsResult>>();

function setMemoryCache(key: string, data: LyricsResult) {
  if (memoryCache.size >= MAX_MEMORY_ENTRIES) {
    const oldestKey = memoryCache.keys().next().value;
    if (oldestKey) memoryCache.delete(oldestKey);
  }
  const ttl = data.found ? MEMORY_TTL_MS : MISS_TTL_MS;
  memoryCache.set(key, { data, expiresAt: Date.now() + ttl });
}

export function cleanMetadataForLyrics(rawTrack: string, rawArtist: string): {
  trackName: string;
  artistName: string;
} {
  let track = rawTrack
    .replace(/\((?:official\s*(?:music\s*)?(?:video|audio|lyric(?:s)?\s*video|visualizer)|lyric(?:s)?|full\s*(?:song|video|audio)|audio|video|hd|4k|explicit|remastered(?:\s*\d*)?|feat\.?[^)]*|ft\.?[^)]*)\)/gi, " ")
    .replace(/\[[^\]]*(?:official|lyric|audio|video|hd|4k|mv|remaster)[^\]]*\]/gi, " ")
    .replace(/\s*\|\s*.*$/, "")
    .replace(/\s+(?:feat\.?|ft\.?)\s+.*$/i, "")
    .replace(/\s+/g, " ")
    .trim();

  let artist = rawArtist
    .replace(/\s*-\s*Topic$/i, "")
    .replace(/\bVEVO\b/gi, "")
    .replace(/\bOfficial\b/gi, "")
    .trim();

  // Handle YouTube-style "Artist - Song Title" when artist matches or is generic
  const dashSplit = track.split(/\s+-\s+/);
  if (dashSplit.length === 2) {
    const [left, right] = dashSplit.map((s) => s.trim());
    const normArtist = normalizeStr(artist);
    const normLeft = normalizeStr(left);
    if (!normArtist || normArtist === normLeft || normLeft.includes(normArtist) || normArtist.includes(normLeft)) {
      artist = artist || left;
      track = right;
    }
  }

  return {
    trackName: track || rawTrack.trim(),
    artistName: artist,
  };
}

export function parseLrc(lrcText: string): LyricLine[] {
  const lines: LyricLine[] = [];
  let offsetMs = 0;

  for (const rawLine of lrcText.split(/\r?\n/)) {
    const offsetMatch = rawLine.match(/^\[offset:\s*([+-]?\d+)\s*\]$/i);
    if (offsetMatch) {
      offsetMs = Number(offsetMatch[1]) || 0;
      continue;
    }

    const timestamps: number[] = [];
    const tagRegex = /\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g;
    let match: RegExpExecArray | null;
    let lastEnd = 0;

    while ((match = tagRegex.exec(rawLine)) !== null) {
      const minutes = Number(match[1]);
      const seconds = Number(match[2]);
      const fracRaw = match[3] ?? "0";
      const fracSec =
        fracRaw.length === 3
          ? Number(fracRaw) / 1000
          : fracRaw.length === 2
            ? Number(fracRaw) / 100
            : Number(fracRaw) / 10;
      timestamps.push(Math.max(0, minutes * 60 + seconds + fracSec + offsetMs / 1000));
      lastEnd = tagRegex.lastIndex;
    }

    if (timestamps.length === 0) continue;
    const text = rawLine.slice(lastEnd).trim();
    if (!text) continue;

    for (const timeSec of timestamps) {
      lines.push({ timeSec: Math.round(timeSec * 100) / 100, text });
    }
  }

  lines.sort((a, b) => a.timeSec - b.timeSec);
  return lines;
}

function scoreRecord(
  record: LrcLibRecord,
  cleanTrack: string,
  cleanArtist: string,
  durationSec?: number,
): number {
  const recTrack = normalizeStr(record.trackName ?? "");
  const recArtist = normalizeStr(record.artistName ?? "");
  const targetTrack = normalizeStr(cleanTrack);
  const targetArtist = normalizeStr(cleanArtist);

  let score = 0;
  if (record.syncedLyrics?.trim()) score += 50;
  else if (record.plainLyrics?.trim()) score += 20;
  else if (record.instrumental) score += 10;
  else return -1;

  if (targetTrack && recTrack === targetTrack) score += 40;
  else if (targetTrack && (recTrack.includes(targetTrack) || targetTrack.includes(recTrack))) score += 20;

  if (targetArtist) {
    const primaryArtist = normalizeStr(cleanArtist.split(",")[0] || cleanArtist);
    if (recArtist === targetArtist || recArtist === primaryArtist) score += 30;
    else if (recArtist.includes(primaryArtist) || primaryArtist.includes(recArtist)) score += 15;
  }

  if (durationSec && durationSec > 0 && record.duration && record.duration > 0) {
    const diff = Math.abs(record.duration - durationSec);
    if (diff <= 3) score += 25;
    else if (diff <= 8) score += 12;
    else if (diff > 25) score -= 20;
  }

  return score;
}

function recordToResult(record: LrcLibRecord, fallbackTrack: string, fallbackArtist: string): LyricsResult {
  const syncedLines = record.syncedLyrics ? parseLrc(record.syncedLyrics) : [];
  const plainLines = record.plainLyrics
    ? record.plainLyrics
        .split(/\r?\n/)
        .map((l) => l.trim())
    : [];

  const hasSynced = syncedLines.length > 0;
  const hasPlain = plainLines.some(Boolean);

  return {
    found: Boolean(record.instrumental || hasSynced || hasPlain),
    synced: hasSynced,
    instrumental: Boolean(record.instrumental && !hasSynced && !hasPlain),
    trackName: record.trackName || fallbackTrack,
    artistName: record.artistName || fallbackArtist,
    lines: syncedLines,
    plainLines,
    source: "lrclib",
  };
}

async function fetchLrcLibJson<T>(pathAndQuery: string): Promise<T | null> {
  const res = await fetch(`https://lrclib.net${pathAndQuery}`, {
    headers: {
      "User-Agent": LRCLIB_USER_AGENT,
      "Lrclib-Client": LRCLIB_USER_AGENT,
    },
    signal: AbortSignal.timeout(6000),
  });
  if (!res.ok) return null;
  return (await res.json()) as T;
}

async function queryLyricsUncached(
  rawTrack: string,
  rawArtist: string,
  durationSec?: number,
): Promise<LyricsResult> {
  const { trackName, artistName } = cleanMetadataForLyrics(rawTrack, rawArtist);
  const empty: LyricsResult = {
    found: false,
    synced: false,
    instrumental: false,
    trackName,
    artistName,
    lines: [],
    plainLines: [],
    source: null,
  };

  if (!trackName) return empty;

  const primaryArtist = artistName.split(",")[0]?.trim() || artistName;

  // 1. Direct match via /api/get when artist & duration look solid
  if (primaryArtist) {
    const getParams = new URLSearchParams({
      track_name: trackName,
      artist_name: primaryArtist,
    });
    if (durationSec && durationSec > 0) {
      getParams.set("duration", String(Math.round(durationSec)));
    }
    const direct = await fetchLrcLibJson<LrcLibRecord>(`/api/get?${getParams}`).catch(() => null);
    if (direct && (direct.syncedLyrics || direct.instrumental)) {
      return recordToResult(direct, trackName, primaryArtist);
    }
  }

  // 2. Search with cleaned track & artist (handles duration drift + featured artists)
  const searchParams = new URLSearchParams({ track_name: trackName });
  if (primaryArtist) searchParams.set("artist_name", primaryArtist);
  let candidates =
    (await fetchLrcLibJson<LrcLibRecord[]>(`/api/search?${searchParams}`).catch(() => null)) ?? [];

  // 3. Broader free-text search fallback
  if (candidates.length === 0) {
    const q = primaryArtist ? `${trackName} ${primaryArtist}` : trackName;
    const broadParams = new URLSearchParams({ q });
    candidates =
      (await fetchLrcLibJson<LrcLibRecord[]>(`/api/search?${broadParams}`).catch(() => null)) ?? [];
  }

  let bestRecord: LrcLibRecord | null = null;
  let bestScore = -1;
  for (const rec of candidates) {
    const score = scoreRecord(rec, trackName, artistName, durationSec);
    if (score > bestScore) {
      bestScore = score;
      bestRecord = rec;
    }
  }

  if (!bestRecord || bestScore < 20) return empty;
  return recordToResult(bestRecord, trackName, artistName);
}

export async function getLyrics(params: {
  trackName: string;
  artistName?: string;
  durationSec?: number;
}): Promise<LyricsResult> {
  const { trackName, artistName } = cleanMetadataForLyrics(
    params.trackName,
    params.artistName ?? "",
  );
  const roundedDur = params.durationSec && params.durationSec > 0 ? Math.round(params.durationSec) : 0;
  const cacheKey = `lyrics:${normalizeStr(trackName)}:${normalizeStr(artistName.split(",")[0] || artistName)}:${Math.round(roundedDur / 5) * 5}`;

  const mem = memoryCache.get(cacheKey);
  if (mem && mem.expiresAt > Date.now()) {
    return mem.data;
  }

  const redis = getRedis();
  if (redis) {
    try {
      const cached = await redis.get<LyricsResult>(cacheKey);
      if (cached && typeof cached === "object" && "found" in cached) {
        setMemoryCache(cacheKey, cached);
        return cached;
      }
    } catch {}
  }

  const existing = inFlight.get(cacheKey);
  if (existing) return existing;

  const task = (async () => {
    try {
      const result = await queryLyricsUncached(params.trackName, params.artistName ?? "", params.durationSec);
      setMemoryCache(cacheKey, result);
      if (redis) {
        const ex = result.found ? 7 * 24 * 60 * 60 : 6 * 60 * 60;
        redis.set(cacheKey, result, { ex }).catch(() => {});
      }
      return result;
    } finally {
      inFlight.delete(cacheKey);
    }
  })();

  inFlight.set(cacheKey, task);
  return task;
}
