export function normalizeStr(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9\s]/g, "").replace(/\s+/g, " ").trim();
}

export function isDurationMatchMs(actualMs: number, expectedMs: number | undefined): boolean {
  if (!expectedMs || !actualMs) return true;
  return Math.abs(actualMs - expectedMs) < 3000;
}

export function upscaleJioImage(url: string): string {
  if (!url) return url;
  return url
    .replace("150x150", "500x500")
    .replace("50x50", "500x500")
    .replace("1080x1080", "500x500");
}

const PLACEHOLDER_ARTISTS = new Set([
  "",
  "unknown",
  "unknown artist",
  "various artists",
  "none",
  "null",
  "undefined",
  "na",
  "n/a",
]);

export function sanitizeArtistHint(artist?: string): string {
  if (!artist) return "";
  const cleaned = artist.trim();
  if (!cleaned) return "";
  const parts = cleaned
    .split(",")
    .map((p) => p.trim())
    .filter((p) => p.length > 0 && !PLACEHOLDER_ARTISTS.has(p.toLowerCase()));
  return parts.join(", ");
}

function splitArtistNames(raw: string): string[] {
  return raw
    .split(/[,;&/]|(?:\s+(?:feat\.?|ft\.?|featuring|with|x)\s+)/i)
    .map((part) => normalizeStr(part))
    .filter((part) => part.length > 0 && !PLACEHOLDER_ARTISTS.has(part));
}

export function isArtistMatch(candidateArtists: string, expectedArtist: string): boolean {
  const cleanExpected = sanitizeArtistHint(expectedArtist);
  if (!cleanExpected) return true;
  const cleanCandidate = sanitizeArtistHint(candidateArtists);
  if (!cleanCandidate) return false;

  const expectedParts = splitArtistNames(cleanExpected);
  const candidateParts = splitArtistNames(cleanCandidate);
  if (expectedParts.length === 0) return true;
  if (candidateParts.length === 0) return false;

  for (const exp of expectedParts) {
    for (const cand of candidateParts) {
      if (cand === exp) return true;
      if (Math.min(cand.length, exp.length) >= 4 && (cand.includes(exp) || exp.includes(cand))) {
        return true;
      }
      const expWords = exp.split(" ").filter(Boolean);
      const candWordSet = new Set(cand.split(" ").filter(Boolean));
      if (expWords.length >= 2) {
        const overlap = expWords.filter((w) => candWordSet.has(w)).length;
        if (overlap / expWords.length >= 0.75) return true;
      }
    }
  }
  return false;
}

const VERSION_MODIFIERS = [
  "mashup",
  "megamix",
  "jukebox",
  "nonstop",
  "non stop",
  "slowed",
  "reverb",
  "lofi",
  "lo fi",
  "8d",
  "sped up",
  "karaoke",
  "instrumental",
  "remix",
];

export function hasUnwantedVersionTag(candidateTitle: string, expectedTitle: string): boolean {
  const candNorm = ` ${normalizeStr(candidateTitle)} `;
  const expNorm = ` ${normalizeStr(expectedTitle)} `;
  const expHasSlowedReverb = expNorm.includes(" slowed ") || expNorm.includes(" reverb ");
  const expHasLofi = expNorm.includes(" lofi ") || expNorm.includes(" lo fi ");

  return VERSION_MODIFIERS.some((tag) => {
    const token = ` ${tag} `;
    if (!candNorm.includes(token)) return false;
    if ((tag === "slowed" || tag === "reverb") && expHasSlowedReverb) return false;
    if ((tag === "lofi" || tag === "lo fi") && expHasLofi) return false;
    return !expNorm.includes(token);
  });
}

function stripTitleBrackets(title: string): string {
  return normalizeStr(title.replace(/\(.*?\)|\[.*?\]/g, " "));
}

function wordsCompatible(a: string, b: string): boolean {
  if (!a || !b) return false;
  if (a === b) return true;

  const aWords = a.split(" ").filter(Boolean);
  const bWords = b.split(" ").filter(Boolean);
  if (aWords.length === 0 || bWords.length === 0) return false;

  const minLen = Math.min(aWords.length, bWords.length);
  const maxLen = Math.max(aWords.length, bWords.length);
  if (minLen / maxLen < 0.5) return false;

  const aSet = new Set(aWords);
  const bSet = new Set(bWords);
  const shorter = aWords.length <= bWords.length ? aWords : bWords;
  const longerSet = aWords.length <= bWords.length ? bSet : aSet;
  return shorter.every((w) => longerSet.has(w));
}

export function isStrictTitleMatch(candidateTitle: string, expectedTitle: string): boolean {
  if (hasUnwantedVersionTag(candidateTitle, expectedTitle)) return false;

  const aFull = normalizeStr(candidateTitle);
  const bFull = normalizeStr(expectedTitle);
  if (wordsCompatible(aFull, bFull)) return true;

  const aCore = stripTitleBrackets(candidateTitle) || aFull;
  const bCore = stripTitleBrackets(expectedTitle) || bFull;
  return wordsCompatible(aCore, bCore);
}

export function extractArtistName(raw: unknown): string {
  if (typeof raw === "string") return sanitizeArtistHint(raw);
  if (Array.isArray(raw)) {
    const names = raw
      .map((item) => {
        if (typeof item === "string") return item;
        if (item && typeof item === "object" && "name" in item) {
          return String((item as { name?: unknown }).name ?? "");
        }
        return "";
      })
      .map((name) => name.trim())
      .filter(Boolean);
    return sanitizeArtistHint(names.join(", "));
  }
  if (raw && typeof raw === "object" && "name" in raw) {
    return sanitizeArtistHint(String((raw as { name?: unknown }).name ?? ""));
  }
  return "";
}

export function parseDurationMs(raw: unknown): number {
  if (typeof raw === "number") {
    return Number.isFinite(raw) && raw > 0 ? Math.round(raw * 1000) : 0;
  }
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (!trimmed) return 0;
    if (/^\d+(?:\.\d+)?$/.test(trimmed)) {
      const sec = Number(trimmed);
      return Number.isFinite(sec) && sec > 0 ? Math.round(sec * 1000) : 0;
    }
    if (/^\d+(?::\d{1,2}){1,2}$/.test(trimmed)) {
      const totalSec = trimmed
        .split(":")
        .reduce((acc, part) => acc * 60 + Number(part), 0);
      return Number.isFinite(totalSec) && totalSec > 0 ? totalSec * 1000 : 0;
    }
  }
  return 0;
}
