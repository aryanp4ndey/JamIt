const PROXY_HOSTS = new Set([
  "yt3.googleusercontent.com",
  "lh3.googleusercontent.com",
  "i.ytimg.com",
  "c.saavncdn.com",
  "i.scdn.co",
  "is1-ssl.mzstatic.com",
]);

/**
 * Returns a same-origin cached `/api/artwork` URL for remote music posters
 * so browser requests avoid third-party CDN rate limits/hotlink blocks and
 * automatically fall back to YouTube thumbnail CDNs when needed.
 */
export function getArtworkSrc(
  image?: string | null,
  videoId?: string | null,
): string | undefined {
  const trimmed = image?.trim();
  const validYtId =
    videoId && /^[a-zA-Z0-9_-]{11}$/.test(videoId) ? videoId : undefined;

  if (!trimmed) {
    return validYtId ? `/api/artwork?v=${encodeURIComponent(validYtId)}` : undefined;
  }

  if (trimmed.startsWith("/") || trimmed.startsWith("data:") || trimmed.startsWith("blob:")) {
    return trimmed;
  }

  try {
    const parsed = new URL(trimmed);
    if (
      parsed.protocol === "https:" &&
      (PROXY_HOSTS.has(parsed.hostname) || parsed.hostname.endsWith(".spotifycdn.com"))
    ) {
      const params = new URLSearchParams({ url: trimmed });
      if (validYtId) params.set("v", validYtId);
      return `/api/artwork?${params.toString()}`;
    }
  } catch {
    return trimmed;
  }

  return trimmed;
}
