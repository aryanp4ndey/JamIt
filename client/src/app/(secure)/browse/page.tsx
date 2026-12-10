"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Search,
  Play,
  Heart,
  Plus,
  Trash2,
  Users,
  Radio,
  Sparkles,
  Music2,
  Shuffle,
  Loader2,
  X,
  KeyRound,
  ListMusic,
} from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { usePlaylists, type PlaylistSummary, type PlaylistTrackItem } from "@/hooks/usePlaylists";
import { useGlobalPlayer } from "@/hooks/useGlobalPlayer";
import { useSearch } from "@/hooks/useSearch";
import { useSuggestions } from "@/hooks/useSuggestions";
import { Profile } from "@/components/Profile";
import { ArtworkImg } from "@/components/ArtworkImg";
import { SearchOverlay } from "@/components/Player/ui/SearchOverlay";
import { asTrackFromRecent } from "@/utils/roomHelpers";
import { Track } from "@/utils/types";
import {
  getGuestRooms,
  removeGuestRoom,
  saveGuestRoom,
  setGuestRoomsList,
} from "@/lib/guestStorage";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

interface LastTrack {
  videoId: string;
  trackName: string;
  artistName: string;
  image: string;
  playedAt: string;
}

interface RoomInfo {
  id: string;
  code: string;
  name: string;
  hostId: string;
  hostName: string;
  isActive: boolean;
  createdAt: string;
  lastTrack?: LastTrack | null;
}

interface VibeMixSummary {
  id: string;
  genreLabel: string;
  spotifyId: string;
  title: string;
  subtitle: string;
  coverImage: string;
  fallbackQuery: string;
}

const DEFAULT_VIBE_MIXES: VibeMixSummary[] = [
  {
    id: "lofi",
    genreLabel: "Lo-Fi",
    spotifyId: "37i9dQZF1DWWQRwui0ExPn",
    title: "lofi beats",
    subtitle: "Chill beats to relax & unwind",
    coverImage: "",
    fallbackQuery: "lofi chill beats to relax",
  },
  {
    id: "bollywood",
    genreLabel: "Bollywood",
    spotifyId: "37i9dQZF1DX0XUfTFmNBRM",
    title: "Hot Hits Hindi",
    subtitle: "Hottest Hindi tracks right now",
    coverImage: "",
    fallbackQuery: "hot hits hindi bollywood",
  },
  {
    id: "pop",
    genreLabel: "Pop",
    spotifyId: "37i9dQZF1DXcBWIGoYBM5M",
    title: "Today's Top Hits",
    subtitle: "The biggest pop songs right now",
    coverImage: "",
    fallbackQuery: "todays top pop hits",
  },
  {
    id: "hiphop",
    genreLabel: "Hip-Hop",
    spotifyId: "37i9dQZF1DX0XUsuxWHRQd",
    title: "RapCaviar",
    subtitle: "New hip-hop heat & anthems",
    coverImage: "",
    fallbackQuery: "hip hop rap hits",
  },
  {
    id: "focus",
    genreLabel: "Focus",
    spotifyId: "37i9dQZF1DWZeKCadgRdKQ",
    title: "Deep Focus",
    subtitle: "Ambient & post-rock instrumental",
    coverImage: "",
    fallbackQuery: "deep focus ambient instrumental music",
  },
  {
    id: "indie",
    genreLabel: "Indie",
    spotifyId: "37i9dQZF1DXdbXrPNafg9d",
    title: "All New Indie",
    subtitle: "Fresh indie & alternative vibes",
    coverImage: "",
    fallbackQuery: "indie chill alternative music",
  },
];

function getGreeting(): string {
  const hr = new Date().getHours();
  if (hr < 12) return "Good morning";
  if (hr < 17) return "Good afternoon";
  return "Good evening";
}

function playlistItemToTrack(item: PlaylistTrackItem): Track {
  return {
    id: item.id || item.videoId,
    source: item.source || (/^\d+$/.test(item.videoId) ? "jiosaavn" : "youtube"),
    videoId: item.videoId,
    name: item.trackName,
    artists: [{ name: item.artistName || "Unknown Artist" }],
    album: { name: "" },
    image: item.image || "",
    duration_ms: item.durationMs || 0,
    explicit: false,
  };
}

function useRooms(user: any, authLoading: boolean) {
  const [rooms, setRooms] = useState<RoomInfo[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      setLoading(false);
      return;
    }

    const token = localStorage.getItem("jamit_token");

    if (user.isGuest) {
      const savedRooms = getGuestRooms();
      if (savedRooms.length === 0) {
        setRooms([]);
        setLoading(false);
        return;
      }

      Promise.all(
        savedRooms.map(async (r) => {
          try {
            const res = await fetch(`${API_URL}/api/rooms/${r.code}`, {
              headers: { Authorization: `Bearer ${token}` },
            });
            if (!res.ok) return null;
            const data = await res.json();
            return data.room ? (data.room as RoomInfo) : null;
          } catch {
            return null;
          }
        }),
      )
        .then((checked) => {
          const valid = checked.filter((r): r is RoomInfo => Boolean(r));
          setGuestRoomsList(valid);
          setRooms(valid);
        })
        .finally(() => setLoading(false));
      return;
    }

    fetch(`${API_URL}/api/rooms/user/mine`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((r) => r.json())
      .then((data) => {
        setRooms(data.rooms ?? []);
      })
      .catch(console.error)
      .finally(() => setLoading(false));
  }, [authLoading, user]);

  const removeRoom = (roomId: string) => {
    setRooms((prev) => prev.filter((r) => r.id !== roomId));
  };

  return { rooms, loading, removeRoom };
}

export default function BrowsePage() {
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const { rooms, loading: roomsLoading, removeRoom } = useRooms(user, authLoading);
  const {
    likedTrackIds,
    playlists,
    toggleLike,
    createPlaylist,
    deletePlaylist,
    getPlaylistTracks,
    removeTrackFromPlaylist,
  } = usePlaylists();
  const globalPlayer = useGlobalPlayer();

  const searchState = useSearch();
  const suggestState = useSuggestions(API_URL);

  const [searchOpen, setSearchOpen] = useState(false);
  const [enteringRoom, setEnteringRoom] = useState<string | null>(null);
  const [vibeMixes, setVibeMixes] = useState<VibeMixSummary[]>(DEFAULT_VIBE_MIXES);
  const [loadingVibeId, setLoadingVibeId] = useState<string | null>(null);

  // New playlist inline form
  const [showNewPlaylist, setShowNewPlaylist] = useState(false);
  const [newPlaylistName, setNewPlaylistName] = useState("");
  const [creatingPlaylist, setCreatingPlaylist] = useState(false);

  // Playlist detail modal
  const [openPlaylist, setOpenPlaylist] = useState<PlaylistSummary | null>(null);
  const [playlistTracks, setPlaylistTracks] = useState<PlaylistTrackItem[]>([]);
  const [loadingPlaylistTracks, setLoadingPlaylistTracks] = useState(false);

  // Join by code modal
  const [joinOpen, setJoinOpen] = useState(false);
  const [joinCode, setJoinCode] = useState(["", "", "", "", "", ""]);
  const joinRefs = useRef<HTMLInputElement[]>([]);

  const likedPlaylist = useMemo(
    () => playlists.find((p) => p.isLiked) ?? null,
    [playlists],
  );
  const customPlaylists = useMemo(
    () => playlists.filter((p) => !p.isLiked),
    [playlists],
  );

  const recentAsTracks = useMemo(
    () =>
      globalPlayer.recentTracks
        .map((r) => asTrackFromRecent(r))
        .filter((t): t is Track => Boolean(t)),
    [globalPlayer.recentTracks],
  );

  // Preload room bundle so clicking Create Room / Start Jam enters faster
  useEffect(() => {
    if (user) {
      router.prefetch("/room/_");
    }
  }, [user, router]);

  // Fetch dynamic Spotify editorial playlists & covers for Quick Vibes
  useEffect(() => {
    if (authLoading || !user) return;
    const token = localStorage.getItem("jamit_token");
    if (!token) return;
    let cancelled = false;
    fetch(`${API_URL}/api/vibes`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!cancelled && Array.isArray(data?.mixes) && data.mixes.length > 0) {
          setVibeMixes(data.mixes);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [authLoading, user]);

  // Global keyboard shortcut `/` or Cmd/Ctrl+K opens SearchOverlay
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        (e.key === "k" && (e.metaKey || e.ctrlKey)) ||
        (e.key === "/" &&
          document.activeElement?.tagName !== "INPUT" &&
          document.activeElement?.tagName !== "TEXTAREA")
      ) {
        e.preventDefault();
        setSearchOpen(true);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    if (joinOpen) {
      setTimeout(() => joinRefs.current[0]?.focus(), 60);
    } else {
      setJoinCode(["", "", "", "", "", ""]);
    }
  }, [joinOpen]);

  const handleJoin = (code: string) => {
    const clean = code.trim().toUpperCase();
    if (!clean) return;
    setJoinOpen(false);
    setEnteringRoom(`Joining ${clean}...`);
    globalPlayer.stopForRoom();
    router.push(`/room/${clean}`);
  };

  const handleJoinDigit = (index: number, value: string) => {
    if (value && !/^[a-zA-Z0-9]$/.test(value)) return;
    const next = [...joinCode];
    next[index] = value.toUpperCase();
    setJoinCode(next);
    if (value && index < 5) joinRefs.current[index + 1]?.focus();
    if (next.every((d) => d !== "")) {
      handleJoin(next.join(""));
    }
  };

  const handleJoinPaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault();
    const chars = e.clipboardData
      .getData("text")
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, "")
      .slice(0, 6)
      .split("");
    const next = ["", "", "", "", "", ""];
    chars.forEach((c, i) => {
      next[i] = c;
    });
    setJoinCode(next);
    if (chars.length === 6) {
      handleJoin(next.join(""));
    } else {
      joinRefs.current[Math.min(chars.length, 5)]?.focus();
    }
  };

  const handleStartJam = async () => {
    if (enteringRoom || globalPlayer.isStartingJam) return;
    setEnteringRoom("Creating your Jam Room...");
    try {
      await globalPlayer.startJamFromSolo();
    } catch {
      setEnteringRoom(null);
    }
  };

  const handleCreateFreshRoom = async () => {
    if (enteringRoom) return;
    setEnteringRoom("Creating your Jam Room...");
    try {
      const token = localStorage.getItem("jamit_token");
      const name = `${user?.name?.split(" ")[0] || "Jam"}'s Room ${Math.floor(100 + Math.random() * 900)}`;
      const res = await fetch(`${API_URL}/api/rooms`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ name }),
      });
      const data = await res.json();
      if (data.room?.code) {
        if (user?.isGuest) saveGuestRoom(data.room);
        globalPlayer.stopForRoom();
        router.push(`/room/${data.room.code}`);
        return;
      }
      setEnteringRoom(null);
    } catch {
      setEnteringRoom(null);
    }
  };

  const handleEnterRoom = (code: string) => {
    setEnteringRoom(`Entering ${code}...`);
    globalPlayer.stopForRoom();
    router.push(`/room/${code}`);
  };

  const handleDeleteRoom = async (e: React.MouseEvent, room: RoomInfo) => {
    e.stopPropagation();
    if (!confirm(`Delete room "${room.name}"? This cannot be undone.`)) return;
    const token = localStorage.getItem("jamit_token");
    try {
      const res = await fetch(`${API_URL}/api/rooms/${room.code}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        if (user?.isGuest) removeGuestRoom(room.id);
        removeRoom(room.id);
      }
    } catch {}
  };

  const handleLeaveRoom = async (e: React.MouseEvent, room: RoomInfo) => {
    e.stopPropagation();
    if (!confirm(`Leave room "${room.name}"?`)) return;
    const token = localStorage.getItem("jamit_token");
    try {
      const res = await fetch(`${API_URL}/api/rooms/${room.code}/leave`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        if (user?.isGuest) removeGuestRoom(room.id);
        removeRoom(room.id);
      }
    } catch {}
  };

  const handlePlayVibe = async (vibe: VibeMixSummary) => {
    if (loadingVibeId) return;
    setLoadingVibeId(vibe.id);
    try {
      const token = localStorage.getItem("jamit_token");
      let tracks: Track[] = [];
      if (token) {
        const res = await fetch(
          `${API_URL}/api/vibes/${encodeURIComponent(vibe.id)}/tracks?spotifyId=${encodeURIComponent(vibe.spotifyId)}`,
          { headers: { Authorization: `Bearer ${token}` } },
        );
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data.tracks)) tracks = data.tracks;
        }
      }
      if (tracks.length === 0) {
        const fallbackRes = await fetch(
          `/api/search?q=${encodeURIComponent(vibe.fallbackQuery)}`,
        );
        const fallbackData = await fallbackRes.json();
        tracks = Array.isArray(fallbackData.tracks) ? fallbackData.tracks : [];
      }
      if (tracks.length > 0) {
        globalPlayer.playQueue(tracks, 0);
      }
    } catch {
    } finally {
      setLoadingVibeId(null);
    }
  };

  const handleOpenPlaylistModal = async (playlist: PlaylistSummary) => {
    setOpenPlaylist(playlist);
    setLoadingPlaylistTracks(true);
    try {
      const res = await getPlaylistTracks(playlist.id);
      if (res.playlist) setOpenPlaylist(res.playlist);
      setPlaylistTracks(res.tracks);
    } finally {
      setLoadingPlaylistTracks(false);
    }
  };

  const handlePlayPlaylist = async (
    playlist: PlaylistSummary,
    shuffle: boolean = false,
  ) => {
    const res = await getPlaylistTracks(playlist.id);
    const tracks = res.tracks.map(playlistItemToTrack);
    if (tracks.length === 0) {
      handleOpenPlaylistModal(playlist);
      return;
    }
    if (shuffle) {
      const copy = [...tracks];
      for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
      }
      globalPlayer.playQueue(copy, 0);
      return;
    }
    globalPlayer.playQueue(tracks, 0);
  };

  const handleCreatePlaylist = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPlaylistName.trim() || creatingPlaylist) return;
    setCreatingPlaylist(true);
    try {
      const created = await createPlaylist(newPlaylistName.trim());
      if (created) {
        setNewPlaylistName("");
        setShowNewPlaylist(false);
      }
    } finally {
      setCreatingPlaylist(false);
    }
  };

  const handleRemoveFromOpenPlaylist = async (item: PlaylistTrackItem) => {
    if (!openPlaylist) return;
    const trackObj = playlistItemToTrack(item);
    if (openPlaylist.isLiked) {
      await toggleLike(trackObj);
      setPlaylistTracks((prev) => prev.filter((t) => t.videoId !== item.videoId));
    } else {
      const ok = await removeTrackFromPlaylist(openPlaylist.id, item.videoId);
      if (ok) {
        setPlaylistTracks((prev) => prev.filter((t) => t.videoId !== item.videoId));
      }
    }
  };

  const firstName = user?.name?.split(" ")[0] || "Listener";
  const heroTrack =
    globalPlayer.nowPlaying ?? globalPlayer.lastSnapshot?.nowPlaying ?? null;
  const isPlayingSoloNow = Boolean(globalPlayer.nowPlaying && globalPlayer.playing);

  return (
    <div className="min-h-dvh bg-linear-to-b from-black to-blue-950 text-white">
      {/* Instant Room Transition Overlay */}
      {enteringRoom && (
        <div className="fixed inset-0 z-[70] bg-linear-to-b from-black to-blue-950 flex flex-col items-center justify-center gap-4">
          <img src="/logo/tvlogo.svg" alt="JamIt" className="w-16 opacity-90" />
          <div className="flex items-center gap-2.5 text-sm font-medium text-white/80">
            <Loader2 size={16} className="animate-spin text-blue-100" />
            <span>{enteringRoom}</span>
          </div>
        </div>
      )}

      {/* Quiet Arc-style Sticky Command Header — iOS Dynamic Island Safe Area Aware */}
      <header className="sticky top-0 z-30 safe-area-top safe-area-left safe-area-right border-b border-white/[0.08] bg-black/55 backdrop-blur-2xl">
        <div className="max-w-6xl mx-auto px-4 sm:px-8">
          <div className="h-14 sm:h-16 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 shrink-0">
              <img src="/logo/tvlogo.svg" alt="JamIt" className="w-12 sm:w-14" />
              {user?.isGuest && (
                <span className="hidden sm:inline-flex text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-md bg-white/10 text-white/70 border border-white/10">
                  Guest
                </span>
              )}
            </div>

            {/* Desktop/Tablet Inline Search Command Bar */}
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              className="hidden sm:flex flex-1 max-w-md items-center gap-2.5 px-3.5 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.11] border border-white/10 text-left text-sm text-white/60 transition-all cursor-pointer"
            >
              <Search size={15} className="text-white/55 shrink-0" />
              <span className="truncate flex-1">
                Search songs, artists, albums...
              </span>
              <kbd className="hidden md:inline-block text-[10px] font-mono text-white/50 bg-black/40 px-1.5 py-0.5 rounded border border-white/10">
                /
              </kbd>
            </button>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setJoinOpen(true)}
                className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white/10 hover:bg-white/15 border border-white/10 text-xs font-medium text-white transition-all cursor-pointer"
              >
                <KeyRound size={14} />
                <span>Join Code</span>
              </button>

              <button
                type="button"
                onClick={handleStartJam}
                disabled={Boolean(enteringRoom) || globalPlayer.isStartingJam}
                className="inline-flex items-center gap-1.5 px-3.5 sm:px-4 py-2 rounded-lg bg-blue-100 text-black hover:bg-blue-200 text-xs font-bold tracking-wide shadow-[0_0_20px_rgba(255,255,255,0.12)] transition-all cursor-pointer disabled:opacity-60"
              >
                <Users size={14} />
                <span className="hidden sm:inline">Start Jam</span>
                <span className="sm:hidden">Start Jam</span>
              </button>

              <Profile size="md" />
            </div>
          </div>

          {/* Mobile Full-Width Search Bar cleanly below header row & Dynamic Island */}
          <div className="sm:hidden pb-3 pt-0.5">
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              className="w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl bg-white/[0.08] active:bg-white/[0.14] border border-white/10 text-left text-sm text-white/65 transition-all"
            >
              <Search size={16} className="text-white/60 shrink-0" />
              <span className="truncate flex-1">
                Search songs, artists, albums...
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-6xl mx-auto px-4 sm:px-8 pt-6 pb-[calc(7.5rem+env(safe-area-inset-bottom,0px))] space-y-10">
        {/* Hero Greeting + Personal Cards */}
        <section className="space-y-4">
          <div className="flex items-end justify-between gap-4">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-white/45">
                Your Music
              </p>
              <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-white mt-1">
                {getGreeting()}, {firstName}
              </h1>
            </div>
            <button
              type="button"
              onClick={() => setJoinOpen(true)}
              className="sm:hidden inline-flex items-center gap-1 text-xs font-medium text-white/75 hover:text-white cursor-pointer"
            >
              <KeyRound size={13} />
              Join Code
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Card 1: Jump Back In / Active Solo Session — Adaptive Album Ambient Color */}
            <div className="relative overflow-hidden rounded-2xl border border-white/15 bg-white/[0.04] backdrop-blur-xl p-5 flex items-center gap-4">
              {heroTrack && (
                <div className="absolute inset-0 pointer-events-none overflow-hidden z-0">
                  <ArtworkImg
                    src={heroTrack.image}
                    videoId={heroTrack.videoId}
                    fallbackSrc="/queue/pfp.jpg"
                    alt=""
                    className="w-full h-full object-cover scale-150 blur-[44px] saturate-[2.4] brightness-[0.65] transition-all duration-700"
                  />
                  <div className="absolute inset-0 bg-gradient-to-r from-black/75 via-black/50 to-black/35" />
                </div>
              )}

              {heroTrack ? (
                <div className="relative z-10 flex items-center gap-4 w-full">
                  <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-xl overflow-hidden bg-white/10 shrink-0 border border-white/15 shadow-2xl">
                    <ArtworkImg
                      src={heroTrack.image}
                      videoId={heroTrack.videoId}
                      fallbackSrc="/queue/pfp.jpg"
                      alt={heroTrack.name}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <span className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-md bg-white/15 backdrop-blur-md text-white/90">
                      <Radio size={10} />
                      {globalPlayer.nowPlaying ? "Playing Solo" : "Jump Back In"}
                    </span>
                    <h2 className="text-base sm:text-lg font-semibold text-white truncate">
                      {heroTrack.name}
                    </h2>
                    <p className="text-xs text-white/65 truncate">
                      {heroTrack.artists?.map((a) => a.name).join(", ") || "Unknown"}
                    </p>
                    <div className="flex flex-wrap items-center gap-2 pt-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          if (globalPlayer.nowPlaying) {
                            globalPlayer.setIsExpanded(true);
                          } else {
                            globalPlayer.resumeSnapshot();
                          }
                        }}
                        className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-white text-black hover:bg-white/90 text-xs font-bold transition-all cursor-pointer shadow-lg"
                      >
                        <Play size={13} className="fill-black" />
                        <span>
                          {isPlayingSoloNow
                            ? "Open Player"
                            : globalPlayer.nowPlaying
                              ? "Resume"
                              : "Play Again"}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={handleStartJam}
                        disabled={Boolean(enteringRoom) || globalPlayer.isStartingJam}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 backdrop-blur-md border border-white/15 text-xs font-medium text-white transition-all cursor-pointer"
                      >
                        <Users size={13} />
                        <span>Invite Friends</span>
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="relative z-10 flex items-center justify-between gap-4 w-full py-1">
                  <div className="space-y-1.5">
                    <span className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-md bg-white/10 text-white/75">
                      <Sparkles size={10} />
                      Autoplay Radio
                    </span>
                    <h2 className="text-lg font-semibold text-white">
                      Press play on anything
                    </h2>
                    <p className="text-xs text-white/55 max-w-sm leading-relaxed">
                      Listen solo with seamless Crossfade & Autoplay Radio, or start a synced Jam Room anytime.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSearchOpen(true)}
                    className="shrink-0 w-12 h-12 rounded-xl bg-blue-100 hover:bg-blue-200 text-black flex items-center justify-center shadow-lg transition-transform hover:scale-105 cursor-pointer"
                    aria-label="Search music"
                  >
                    <Search size={19} />
                  </button>
                </div>
              )}
            </div>

            {/* Card 2: Liked Songs — Iconic Gradient Cover + Warm Matching Bloom */}
            <div className="relative overflow-hidden rounded-2xl border border-white/15 bg-white/[0.04] backdrop-blur-xl p-5 flex items-center gap-4">
              <div className="absolute inset-0 pointer-events-none bg-[radial-gradient(circle_at_18%_50%,rgba(109,40,217,0.34),transparent_68%)] z-0" />
              <div className="relative z-10 flex items-center gap-4 w-full">
                <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-xl bg-gradient-to-br from-[#450af5] via-[#6d28d9] to-[#a78bfa] ring-1 ring-white/25 shadow-[0_8px_28px_rgba(109,40,217,0.45)] flex items-center justify-center shrink-0 overflow-hidden">
                  <Heart size={32} className="text-white fill-white drop-shadow-[0_2px_10px_rgba(255,255,255,0.4)]" />
                </div>
                <div className="min-w-0 flex-1 space-y-1.5">
                  <span className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-md bg-white/15 text-white/85">
                    Collection
                  </span>
                  <h2 className="text-base sm:text-lg font-semibold text-white truncate">
                    Liked Songs
                  </h2>
                  <p className="text-xs text-white/60">
                    {likedPlaylist?.trackCount ?? likedTrackIds.size}{" "}
                    {(likedPlaylist?.trackCount ?? likedTrackIds.size) === 1 ? "song" : "songs"}
                  </p>
                  <div className="flex flex-wrap items-center gap-2 pt-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        likedPlaylist
                          ? handlePlayPlaylist(likedPlaylist, false)
                          : setSearchOpen(true)
                      }
                      className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-white text-black hover:bg-white/90 text-xs font-bold transition-all cursor-pointer shadow-lg"
                    >
                      <Play size={13} className="fill-black" />
                      <span>Play</span>
                    </button>
                    {likedPlaylist && (
                      <button
                        type="button"
                        onClick={() => handleOpenPlaylistModal(likedPlaylist)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 border border-white/15 text-xs font-medium text-white transition-all cursor-pointer"
                      >
                        <ListMusic size={13} />
                        <span>View Songs</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Quick Vibe Mixes — Live Rotating Spotify Editorial Playlists */}
        <section className="space-y-3.5">
          <div>
            <h2 className="text-base sm:text-lg font-semibold text-white">
              Quick Vibe Mixes
            </h2>
            <p className="text-xs text-white/50">
              Curated Spotify genre playlists synced with Autoplay Radio
            </p>
          </div>

          <div className="flex gap-3.5 overflow-x-auto snap-x snap-mandatory -mx-4 px-4 pb-1 sm:grid sm:grid-cols-3 lg:grid-cols-6 sm:gap-4 sm:mx-0 sm:px-0 sm:overflow-visible [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {vibeMixes.map((vibe) => {
              const busy = loadingVibeId === vibe.id;
              return (
                <button
                  key={vibe.id}
                  type="button"
                  onClick={() => handlePlayVibe(vibe)}
                  disabled={Boolean(loadingVibeId)}
                  className="group text-left shrink-0 w-[42vw] min-w-[144px] max-w-[172px] snap-start sm:w-auto sm:min-w-0 sm:max-w-none cursor-pointer disabled:opacity-70 focus:outline-none"
                >
                  <div className="relative aspect-square rounded-2xl overflow-hidden bg-white/[0.06] border border-white/10 group-hover:border-white/25 shadow-xl transition-all duration-300">
                    {vibe.coverImage ? (
                      <ArtworkImg
                        src={vibe.coverImage}
                        fallbackSrc="/queue/pfp.jpg"
                        alt={vibe.title}
                        className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                      />
                    ) : (
                      <div className="w-full h-full bg-gradient-to-br from-white/10 via-white/[0.04] to-transparent animate-pulse flex items-center justify-center">
                        <Music2 size={28} className="text-white/25" />
                      </div>
                    )}

                    <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/10 to-transparent pointer-events-none" />

                    {/* Genre chip top-left */}
                    <span className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded-md bg-black/60 backdrop-blur-md border border-white/10 text-[10px] font-semibold uppercase tracking-wider text-white/85">
                      {vibe.genreLabel}
                    </span>

                    {/* Hover Play Button (desktop) / Tap Play Badge (mobile) */}
                    <span
                      className={`absolute bottom-2.5 right-2.5 w-10 h-10 rounded-full bg-blue-100 hover:bg-blue-200 text-black flex items-center justify-center shadow-[0_8px_24px_rgba(0,0,0,0.65)] transition-all duration-200 ${
                        busy
                          ? "opacity-100 translate-y-0"
                          : "opacity-95 sm:opacity-0 sm:translate-y-2 sm:group-hover:opacity-100 sm:group-hover:translate-y-0 sm:group-focus-visible:opacity-100 sm:group-focus-visible:translate-y-0"
                      }`}
                    >
                      {busy ? (
                        <Loader2 size={16} className="animate-spin" />
                      ) : (
                        <Play size={16} className="fill-black ml-0.5" />
                      )}
                    </span>
                  </div>

                  <p className="mt-2.5 text-xs sm:text-sm font-semibold text-white truncate">
                    {vibe.title}
                  </p>
                  <p className="text-[11px] text-white/50 truncate mt-0.5">
                    {vibe.subtitle}
                  </p>
                </button>
              );
            })}
          </div>
        </section>

        {/* Your Playlists */}
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base sm:text-lg font-semibold text-white">
                Your Playlists
              </h2>
              <p className="text-xs text-white/50">
                Custom collections for solo sessions or Jam Rooms
              </p>
            </div>

            <button
              type="button"
              onClick={() => setShowNewPlaylist((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white/10 hover:bg-white/15 border border-white/10 text-xs font-medium text-white transition-all cursor-pointer"
            >
              <Plus size={14} />
              <span>New Playlist</span>
            </button>
          </div>

          {showNewPlaylist && (
            <form
              onSubmit={handleCreatePlaylist}
              className="flex flex-wrap items-center gap-2 p-3 rounded-2xl bg-white/[0.05] border border-white/10 backdrop-blur-xl max-w-md"
            >
              <input
                type="text"
                value={newPlaylistName}
                onChange={(e) => setNewPlaylistName(e.target.value)}
                placeholder="Playlist name (e.g. Night Drive)..."
                autoFocus
                className="flex-1 min-w-[180px] bg-black/50 border border-white/10 rounded-lg px-3 py-2 text-xs text-white placeholder:text-white/40 outline-none focus:border-white/30"
              />
              <button
                type="submit"
                disabled={!newPlaylistName.trim() || creatingPlaylist}
                className="px-4 py-2 rounded-lg bg-blue-100 hover:bg-blue-200 text-xs font-bold text-black cursor-pointer disabled:opacity-50"
              >
                {creatingPlaylist ? "Creating..." : "Create"}
              </button>
              <button
                type="button"
                onClick={() => setShowNewPlaylist(false)}
                className="px-3 py-2 rounded-lg text-xs text-white/60 hover:text-white cursor-pointer"
              >
                Cancel
              </button>
            </form>
          )}

          {customPlaylists.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-white/15 bg-white/[0.02] p-6 text-center space-y-1.5">
              <Music2 size={22} className="mx-auto text-white/35" />
              <p className="text-sm font-medium text-white/75">
                No custom playlists yet
              </p>
              <p className="text-xs text-white/45">
                Create one above or save songs straight from the player.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
              {customPlaylists.map((pl) => (
                <div
                  key={pl.id}
                  onClick={() => handleOpenPlaylistModal(pl)}
                  className="group relative rounded-2xl border border-white/10 bg-white/[0.04] hover:bg-white/[0.08] backdrop-blur-xl p-3 transition-all cursor-pointer"
                >
                  <div className="relative aspect-square rounded-xl overflow-hidden bg-white/[0.06] mb-3 flex items-center justify-center">
                    {pl.coverImage ? (
                      <ArtworkImg
                        src={pl.coverImage}
                        fallbackSrc="/queue/pfp.jpg"
                        alt={pl.name}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <ListMusic size={26} className="text-white/40" />
                    )}

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handlePlayPlaylist(pl, false);
                      }}
                      aria-label={`Play ${pl.name}`}
                      className="absolute bottom-2 right-2 w-10 h-10 rounded-full bg-blue-100 hover:bg-blue-200 text-black flex items-center justify-center shadow-xl opacity-0 translate-y-1 group-hover:opacity-100 group-hover:translate-y-0 transition-all cursor-pointer"
                    >
                      <Play size={16} className="fill-black ml-0.5" />
                    </button>

                    <button
                      type="button"
                      onClick={async (e) => {
                        e.stopPropagation();
                        if (confirm(`Delete playlist "${pl.name}"?`)) {
                          await deletePlaylist(pl.id);
                        }
                      }}
                      aria-label={`Delete ${pl.name}`}
                      className="absolute top-2 right-2 w-7 h-7 rounded-full bg-black/70 text-white/75 hover:text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>

                  <p className="text-sm font-medium text-white truncate">
                    {pl.name}
                  </p>
                  <p className="text-xs text-white/50 mt-0.5">
                    {pl.trackCount} {pl.trackCount === 1 ? "track" : "tracks"}
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Jam Rooms Section */}
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base sm:text-lg font-semibold text-white">
                Jam Rooms
              </h2>
              <p className="text-xs text-white/50">
                Real-time synced rooms to listen with friends
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setJoinOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white/10 hover:bg-white/15 border border-white/10 text-xs font-medium text-white transition-all cursor-pointer"
              >
                <KeyRound size={13} />
                <span>Join Code</span>
              </button>
              <button
                type="button"
                onClick={handleCreateFreshRoom}
                disabled={Boolean(enteringRoom)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-100 hover:bg-blue-200 text-xs font-bold text-black tracking-wide transition-all cursor-pointer disabled:opacity-60"
              >
                <Plus size={14} />
                <span>Create Room</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
            {roomsLoading
              ? Array.from({ length: 4 }).map((_, i) => (
                  <div
                    key={i}
                    className="rounded-2xl border border-white/5 bg-white/[0.03] p-3 space-y-2"
                  >
                    <div className="aspect-square rounded-xl bg-white/5 animate-pulse" />
                    <div className="h-3 w-2/3 bg-white/5 rounded animate-pulse" />
                    <div className="h-2.5 w-1/2 bg-white/5 rounded animate-pulse" />
                  </div>
                ))
              : rooms.map((room) => {
                  const isHost = room.hostId === user?.id;
                  return (
                    <div
                      key={room.id}
                      onClick={() => handleEnterRoom(room.code)}
                      className="group relative rounded-2xl border border-white/10 bg-white/[0.04] hover:bg-white/[0.08] backdrop-blur-xl p-3 transition-all cursor-pointer"
                    >
                      <div className="relative aspect-square rounded-xl overflow-hidden bg-white/[0.06] mb-3">
                        <ArtworkImg
                          src={room.lastTrack?.image}
                          videoId={room.lastTrack?.videoId}
                          fallbackSrc="/queue/pfp.jpg"
                          alt={room.name}
                          className="w-full h-full object-cover"
                        />
                        <span className="absolute top-2 left-2 px-2 py-0.5 rounded-md bg-black/70 backdrop-blur-md text-[10px] font-mono font-bold text-white border border-white/15">
                          {room.code}
                        </span>
                        <button
                          type="button"
                          onClick={(e) =>
                            isHost
                              ? handleDeleteRoom(e, room)
                              : handleLeaveRoom(e, room)
                          }
                          title={isHost ? "Delete room" : "Leave room"}
                          className="absolute top-2 right-2 w-7 h-7 rounded-full bg-black/70 border border-white/10 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity hover:bg-red-600 cursor-pointer"
                        >
                          <X size={14} className="text-white" />
                        </button>
                      </div>
                      <p className="text-sm font-medium text-white truncate">
                        {room.name}
                      </p>
                      <p className="text-xs text-white/50 truncate mt-0.5">
                        {room.lastTrack?.trackName
                          ? room.lastTrack.trackName
                          : `Host: ${room.hostName}`}
                      </p>
                    </div>
                  );
                })}

            {!roomsLoading && (
              <button
                type="button"
                onClick={handleCreateFreshRoom}
                disabled={Boolean(enteringRoom)}
                className="rounded-2xl border border-dashed border-white/25 hover:border-white/45 bg-white/[0.02] hover:bg-white/[0.05] backdrop-blur-xl p-3 flex flex-col items-center justify-center text-center min-h-[180px] transition-all cursor-pointer"
              >
                <div className="w-12 h-12 rounded-full bg-white/10 flex items-center justify-center mb-2 text-white">
                  <Plus size={22} />
                </div>
                <p className="text-xs font-semibold uppercase tracking-wider text-white">
                  Create Room
                </p>
                <p className="text-[11px] text-white/45 mt-1">
                  Instant 6-letter code
                </p>
              </button>
            )}
          </div>
        </section>
      </main>

      {/* Search Overlay wired to Solo GlobalPlayer */}
      <SearchOverlay
        isOpen={searchOpen}
        onClose={() => {
          setSearchOpen(false);
          suggestState.hideSuggestions();
        }}
        searchQuery={searchState.searchQuery}
        suggestions={suggestState.suggestions}
        showSuggestions={suggestState.showSuggestions}
        results={searchState.results}
        isSearching={searchState.isSearching}
        searchError={searchState.searchError}
        recentTracks={recentAsTracks}
        activeTrackId={globalPlayer.activeVideoId}
        loadingTrackId={
          globalPlayer.playerState === "loading" ? globalPlayer.activeVideoId : null
        }
        isPlaying={globalPlayer.playing}
        onSearchInput={(val) => {
          searchState.onSearchInput(val);
          suggestState.onSuggestInput(val);
        }}
        onSearch={(q) => {
          suggestState.hideSuggestions();
          searchState.doSearch(q);
        }}
        onSuggestionSelect={(s) => {
          searchState.setSearchQuery(s);
          suggestState.hideSuggestions();
          searchState.doSearch(s);
        }}
        onTrackSelect={(track) => {
          globalPlayer.playTrack(track);
          setSearchOpen(false);
        }}
        onAddToQueue={(track) => {
          globalPlayer.addToQueue(track);
        }}
        avatarUrl={user?.avatar ?? undefined}
        avatarLabel={user?.name?.[0] || "U"}
      />

      {/* Playlist Detail Modal */}
      {openPlaylist && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-md flex items-center justify-center p-4"
          onClick={() => setOpenPlaylist(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl max-h-[82vh] flex flex-col rounded-3xl border border-white/15 bg-black/85 backdrop-blur-2xl shadow-2xl overflow-hidden"
          >
            <div className="flex items-center justify-between gap-4 p-5 border-b border-white/10">
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className={`w-14 h-14 rounded-xl border border-white/15 overflow-hidden flex items-center justify-center shrink-0 ${
                    openPlaylist.isLiked
                      ? "bg-gradient-to-br from-[#450af5] via-[#6d28d9] to-[#a78bfa]"
                      : "bg-white/10"
                  }`}
                >
                  {openPlaylist.isLiked ? (
                    <Heart size={22} className="text-white fill-white" />
                  ) : openPlaylist.coverImage ? (
                    <ArtworkImg
                      src={openPlaylist.coverImage}
                      fallbackSrc="/queue/pfp.jpg"
                      alt={openPlaylist.name}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <ListMusic size={22} className="text-white/80" />
                  )}
                </div>
                <div className="min-w-0">
                  <h3 className="text-lg font-semibold text-white truncate">
                    {openPlaylist.name}
                  </h3>
                  <p className="text-xs text-white/55">
                    {playlistTracks.length}{" "}
                    {playlistTracks.length === 1 ? "song" : "songs"}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setOpenPlaylist(null)}
                className="p-2 rounded-full text-white/60 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            {playlistTracks.length > 0 && (
              <div className="flex items-center gap-2 px-5 py-3 border-b border-white/10 bg-white/[0.02]">
                <button
                  type="button"
                  onClick={() => {
                    globalPlayer.playQueue(
                      playlistTracks.map(playlistItemToTrack),
                      0,
                    );
                    setOpenPlaylist(null);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-white text-black hover:bg-white/90 text-xs font-bold cursor-pointer"
                >
                  <Play size={13} className="fill-black" />
                  <span>Play All</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    handlePlayPlaylist(openPlaylist, true);
                    setOpenPlaylist(null);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-medium text-white cursor-pointer"
                >
                  <Shuffle size={13} />
                  <span>Shuffle</span>
                </button>
              </div>
            )}

            <div className="flex-1 overflow-y-auto p-3 space-y-1">
              {loadingPlaylistTracks ? (
                <div className="py-12 flex items-center justify-center gap-2 text-xs text-white/55">
                  <Loader2 size={16} className="animate-spin" />
                  <span>Loading songs...</span>
                </div>
              ) : playlistTracks.length === 0 ? (
                <div className="py-12 text-center space-y-3">
                  <p className="text-xs text-white/55">
                    No songs in this playlist yet.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setOpenPlaylist(null);
                      setSearchOpen(true);
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-100 hover:bg-blue-200 text-xs font-bold text-black cursor-pointer"
                  >
                    <Search size={13} />
                    <span>Find Songs</span>
                  </button>
                </div>
              ) : (
                playlistTracks.map((item, idx) => {
                  const trackObj = playlistItemToTrack(item);
                  return (
                    <div
                      key={`${item.videoId}-${idx}`}
                      className="group flex items-center gap-3 p-2 rounded-xl hover:bg-white/[0.07] transition-colors"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          globalPlayer.playQueue(
                            playlistTracks.map(playlistItemToTrack),
                            idx,
                          );
                          setOpenPlaylist(null);
                        }}
                        className="flex items-center gap-3 flex-1 min-w-0 text-left cursor-pointer"
                      >
                        <div className="w-10 h-10 rounded-lg overflow-hidden bg-white/10 shrink-0">
                          <ArtworkImg
                            src={item.image}
                            videoId={item.videoId}
                            fallbackSrc="/queue/pfp.jpg"
                            alt={item.trackName}
                            className="w-full h-full object-cover"
                          />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-medium text-white truncate">
                            {item.trackName}
                          </p>
                          <p className="text-[11px] text-white/55 truncate">
                            {item.artistName}
                          </p>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => globalPlayer.addToQueue(trackObj)}
                        title="Add to solo queue"
                        className="p-1.5 rounded-lg text-white/55 hover:text-white hover:bg-white/10 cursor-pointer"
                      >
                        <Plus size={14} />
                      </button>

                      <button
                        type="button"
                        onClick={() => handleRemoveFromOpenPlaylist(item)}
                        title="Remove from playlist"
                        className="p-1.5 rounded-lg text-white/50 hover:text-white hover:bg-white/10 cursor-pointer"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* Join Room Code Modal */}
      {joinOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-md flex items-center justify-center p-4"
          onClick={() => setJoinOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-3xl border border-white/15 bg-black/85 backdrop-blur-2xl p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-white">Join a Jam Room</h3>
              <button
                type="button"
                onClick={() => setJoinOpen(false)}
                className="p-1.5 rounded-full text-white/60 hover:text-white cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>
            <p className="text-xs text-white/55">
              Enter or paste the 6-character room code from a friend.
            </p>
            <div className="flex justify-between gap-2">
              {joinCode.map((digit, index) => (
                <input
                  key={index}
                  ref={(el) => {
                    if (el) joinRefs.current[index] = el;
                  }}
                  type="text"
                  inputMode="text"
                  maxLength={1}
                  value={digit}
                  onChange={(e) => handleJoinDigit(index, e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Backspace" && !joinCode[index] && index > 0) {
                      joinRefs.current[index - 1]?.focus();
                    } else if (e.key === "Enter") {
                      handleJoin(joinCode.join(""));
                    }
                  }}
                  onPaste={handleJoinPaste}
                  aria-label={`Room code character ${index + 1}`}
                  className="w-11 h-12 text-center text-lg font-bold rounded-xl bg-white/5 border border-white/25 text-white focus:border-white outline-none uppercase"
                />
              ))}
            </div>
            <button
              type="button"
              onClick={() => handleJoin(joinCode.join(""))}
              disabled={joinCode.some((c) => !c)}
              className="w-full py-2.5 rounded-lg bg-blue-100 hover:bg-blue-200 text-xs font-bold tracking-wider uppercase text-black transition-all cursor-pointer disabled:opacity-40"
            >
              Join Room
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
