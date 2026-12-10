import { searchJioSaavnResults } from "./jiosaavnAudio.js";
import {
  searchYouTubeResults,
  searchYouTubeWithMetadata,
} from "./ytAudio.js";

export interface VibePlaylistCandidate {
  spotifyId: string;
  fallbackTitle: string;
  subtitle: string;
  fallbackQuery: string;
}

export interface VibeGenreConfig {
  id: string;
  genreLabel: string;
  candidates: VibePlaylistCandidate[];
}

export interface VibeMixSummary {
  id: string;
  genreLabel: string;
  spotifyId: string;
  title: string;
  subtitle: string;
  coverImage: string;
  fallbackQuery: string;
}

export interface PlayableVibeTrack {
  id: string;
  source: string;
  videoId: string;
  name: string;
  duration_ms: number;
  explicit: boolean;
  artists: { name: string }[];
  album: { name: string };
  image: string;
}

const ROTATION_MS = 3 * 60 * 60 * 1000; // Rotate candidate spotlight & refresh Spotify covers every 3h

const VIBE_GENRES: VibeGenreConfig[] = [
  {
    id: "lofi",
    genreLabel: "Lo-Fi",
    candidates: [
      {
        spotifyId: "37i9dQZF1DWWQRwui0ExPn",
        fallbackTitle: "lofi beats",
        subtitle: "Chill beats to relax & unwind",
        fallbackQuery: "lofi chill beats to relax",
      },
      {
        spotifyId: "37i9dQZF1DX8Uebhn9wzrS",
        fallbackTitle: "chill lofi study beats",
        subtitle: "Late night study & mellow flow",
        fallbackQuery: "chill lofi study beats",
      },
    ],
  },
  {
    id: "bollywood",
    genreLabel: "Bollywood",
    candidates: [
      {
        spotifyId: "37i9dQZF1DX0XUfTFmNBRM",
        fallbackTitle: "Hot Hits Hindi",
        subtitle: "Hottest Hindi tracks right now",
        fallbackQuery: "hot hits hindi bollywood",
      },
      {
        spotifyId: "37i9dQZF1DXd8cOUiye1o2",
        fallbackTitle: "Bollywood Mush",
        subtitle: "Soulful romantic Hindi hits",
        fallbackQuery: "arijit singh romantic bollywood hits",
      },
    ],
  },
  {
    id: "pop",
    genreLabel: "Pop",
    candidates: [
      {
        spotifyId: "37i9dQZF1DXcBWIGoYBM5M",
        fallbackTitle: "Today's Top Hits",
        subtitle: "The biggest pop songs right now",
        fallbackQuery: "todays top pop hits",
      },
      {
        spotifyId: "37i9dQZF1DWUa8ZRTfalHk",
        fallbackTitle: "Pop Rising",
        subtitle: "Fresh pop tracks breaking next",
        fallbackQuery: "pop rising top songs",
      },
    ],
  },
  {
    id: "hiphop",
    genreLabel: "Hip-Hop",
    candidates: [
      {
        spotifyId: "37i9dQZF1DX0XUsuxWHRQd",
        fallbackTitle: "RapCaviar",
        subtitle: "New hip-hop heat & anthems",
        fallbackQuery: "hip hop rap hits",
      },
      {
        spotifyId: "37i9dQZF1DX2RxBh64BHjQ",
        fallbackTitle: "Most Necessary",
        subtitle: "Heavyweight rap essentials",
        fallbackQuery: "rap trap hip hop hits",
      },
    ],
  },
  {
    id: "focus",
    genreLabel: "Focus",
    candidates: [
      {
        spotifyId: "37i9dQZF1DWZeKCadgRdKQ",
        fallbackTitle: "Deep Focus",
        subtitle: "Ambient & post-rock instrumental",
        fallbackQuery: "deep focus ambient instrumental music",
      },
      {
        spotifyId: "37i9dQZF1DWXLeA8Omikj7",
        fallbackTitle: "Brain Food",
        subtitle: "Hypnotic electronic flow for focus",
        fallbackQuery: "brain food electronic instrumental",
      },
    ],
  },
  {
    id: "indie",
    genreLabel: "Indie",
    candidates: [
      {
        spotifyId: "37i9dQZF1DXdbXrPNafg9d",
        fallbackTitle: "All New Indie",
        subtitle: "Fresh indie & alternative vibes",
        fallbackQuery: "indie chill alternative music",
      },
      {
        spotifyId: "37i9dQZF1DX6ziVCJnEm59",
        fallbackTitle: "Your Favorite Coffeehouse",
        subtitle: "Warm acoustic & coffeehouse folk",
        fallbackQuery: "indie acoustic coffeehouse chill",
      },
    ],
  },
];

interface SpotifyEmbedData {
  title: string;
  coverImage: string;
  tracks: Array<{ title: string; subtitle: string }>;
  fetchedAt: number;
}

const embedCache = new Map<string, SpotifyEmbedData>();
const resolvedPlaylistCache = new Map<
  string,
  { tracks: PlayableVibeTrack[]; expiresAt: number }
>();

function getRotationSlot(now = Date.now()): number {
  return Math.floor(now / ROTATION_MS);
}

async function fetchSpotifyEmbed(spotifyId: string): Promise<SpotifyEmbedData | null> {
  const cached = embedCache.get(spotifyId);
  if (cached && Date.now() - cached.fetchedAt < ROTATION_MS) {
    return cached;
  }

  try {
    const res = await fetch(`https://open.spotify.com/embed/playlist/${spotifyId}`, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
      },
      signal: AbortSignal.timeout(7000),
    });

    if (res.ok) {
      const html = await res.text();
      const nextMatch = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
      if (nextMatch?.[1]) {
        const parsed = JSON.parse(nextMatch[1]);
        const entity = parsed?.props?.pageProps?.state?.data?.entity;
        if (entity) {
          const images: Array<{ url?: string; maxHeight?: number }> =
            entity.visualIdentity?.image ?? entity.coverArt?.sources ?? [];
          const sortedImages = [...images]
            .filter((i) => i?.url)
            .sort((a, b) => (b.maxHeight || 0) - (a.maxHeight || 0));
          const coverImage = sortedImages[0]?.url || "";
          const rawTracks: Array<{ title?: string; subtitle?: string }> =
            Array.isArray(entity.trackList) ? entity.trackList : [];
          const data: SpotifyEmbedData = {
            title: entity.title || entity.name || "",
            coverImage,
            tracks: rawTracks
              .filter((t) => Boolean(t?.title))
              .map((t) => ({
                title: String(t.title),
                subtitle: String(t.subtitle || "").replace(/\u00a0/g, " "),
              })),
            fetchedAt: Date.now(),
          };
          embedCache.set(spotifyId, data);
          return data;
        }
      }
    }
  } catch {}

  // Lightweight oEmbed fallback for cover & title
  try {
    const oembed = await fetch(
      `https://open.spotify.com/oembed?url=https://open.spotify.com/playlist/${spotifyId}`,
      { signal: AbortSignal.timeout(5000) },
    );
    if (oembed.ok) {
      const json = (await oembed.json()) as { title?: string; thumbnail_url?: string };
      const data: SpotifyEmbedData = {
        title: json.title || "",
        coverImage: json.thumbnail_url || "",
        tracks: [],
        fetchedAt: Date.now(),
      };
      embedCache.set(spotifyId, data);
      return data;
    }
  } catch {}

  return null;
}

export async function getDynamicVibeMixes(): Promise<VibeMixSummary[]> {
  const slot = getRotationSlot();

  return Promise.all(
    VIBE_GENRES.map(async (genre, idx) => {
      const pick = genre.candidates[(slot + idx) % genre.candidates.length];
      const embed = await fetchSpotifyEmbed(pick.spotifyId);
      return {
        id: genre.id,
        genreLabel: genre.genreLabel,
        spotifyId: pick.spotifyId,
        title: embed?.title || pick.fallbackTitle,
        subtitle: pick.subtitle,
        coverImage: embed?.coverImage || "",
        fallbackQuery: pick.fallbackQuery,
      };
    }),
  );
}

async function resolveSingleTrack(
  title: string,
  artist: string,
): Promise<PlayableVibeTrack | null> {
  const cleanArtist = artist.split(",")[0]?.trim() || "";
  const query = `${title} ${cleanArtist}`.trim();
  try {
    const [jioHits, ytHit] = await Promise.all([
      searchJioSaavnResults(query).catch(() => []),
      searchYouTubeWithMetadata(query).catch(() => null),
    ]);

    const normTitle = title.toLowerCase().replace(/[^a-z0-9]/g, "");
    const jioBest = jioHits.find((r) => {
      const rNorm = (r.name || "").toLowerCase().replace(/[^a-z0-9]/g, "");
      return rNorm.includes(normTitle.slice(0, 8)) || normTitle.includes(rNorm.slice(0, 8));
    });

    if (jioBest) {
      return {
        id: jioBest.videoId,
        source: "jiosaavn",
        videoId: jioBest.videoId,
        name: jioBest.name || title,
        duration_ms: jioBest.duration_ms || 0,
        explicit: false,
        artists: [{ name: jioBest.artists?.[0]?.name || artist || "Unknown" }],
        album: { name: "" },
        image: ytHit?.thumbnail || jioBest.image || "",
      };
    }

    if (ytHit?.videoId) {
      return {
        id: ytHit.videoId,
        source: "youtube",
        videoId: ytHit.videoId,
        name: title,
        duration_ms: ytHit.durationMs || 0,
        explicit: false,
        artists: [{ name: artist || "Unknown" }],
        album: { name: "" },
        image: ytHit.thumbnail || `https://i.ytimg.com/vi/${ytHit.videoId}/hqdefault.jpg`,
      };
    }
  } catch {}
  return null;
}

export async function getVibeMixTracks(
  genreId: string,
  requestedSpotifyId?: string,
): Promise<PlayableVibeTrack[]> {
  const genre = VIBE_GENRES.find((g) => g.id === genreId);
  if (!genre) return [];

  const candidate =
    genre.candidates.find((c) => c.spotifyId === requestedSpotifyId) ??
    genre.candidates[getRotationSlot() % genre.candidates.length];

  const cacheKey = `${genre.id}:${candidate.spotifyId}`;
  const cached = resolvedPlaylistCache.get(cacheKey);
  if (cached && Date.now() < cached.expiresAt && cached.tracks.length > 0) {
    // Rotate starting offset subtly so re-clicking feels fresh
    return [...cached.tracks];
  }

  const embed = await fetchSpotifyEmbed(candidate.spotifyId);
  const resolved: PlayableVibeTrack[] = [];

  if (embed && embed.tracks.length > 0) {
    const sample = embed.tracks.slice(0, 10);
    for (let i = 0; i < sample.length; i += 5) {
      const batch = await Promise.all(
        sample.slice(i, i + 5).map((t) => resolveSingleTrack(t.title, t.subtitle)),
      );
      for (const item of batch) {
        if (item && !resolved.some((r) => r.videoId === item.videoId)) {
          resolved.push(item);
        }
      }
    }
  }

  if (resolved.length === 0) {
    const [ytResults, jioFallback] = await Promise.all([
      searchYouTubeResults(candidate.fallbackQuery).catch(() => []),
      searchJioSaavnResults(candidate.fallbackQuery).catch(() => []),
    ]);
    for (const r of jioFallback.slice(0, 6)) {
      resolved.push({
        id: r.videoId,
        source: "jiosaavn",
        videoId: r.videoId,
        name: r.name,
        duration_ms: r.duration_ms || 0,
        explicit: false,
        artists: r.artists?.length ? r.artists : [{ name: "Unknown" }],
        album: r.album || { name: "" },
        image: r.image || "",
      });
    }
    for (const y of ytResults.slice(0, 6)) {
      if (!resolved.some((r) => r.videoId === y.videoId)) {
        resolved.push({
          id: y.videoId,
          source: "youtube",
          videoId: y.videoId,
          name: y.name,
          duration_ms: y.durationMs || 0,
          explicit: false,
          artists: [{ name: y.artist || "Unknown" }],
          album: { name: "" },
          image: y.thumbnail || `https://i.ytimg.com/vi/${y.videoId}/hqdefault.jpg`,
        });
      }
    }
  }

  if (resolved.length > 0) {
    resolvedPlaylistCache.set(cacheKey, {
      tracks: resolved,
      expiresAt: Date.now() + ROTATION_MS,
    });
  }

  return resolved;
}
