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

const VIBE_MIXES = [
  {
    id: "lofi",
    title: "Late Night Lo-Fi",
    subtitle: "Warm beats & mellow chill",
    query: "lofi chill beats to relax",
  },
  {
    id: "bollywood",
    title: "Bollywood Chill",
    subtitle: "Acoustic Hindi & soulful hits",
    query: "arijit singh chill acoustic hits",
  },
  {
    id: "pop",
    title: "Pop Hits",
    subtitle: "Chart toppers right now",
    query: "top pop hits 2025",
  },
  {
    id: "hiphop",
    title: "Hip-Hop Energy",
    subtitle: "Heavy bass & clean bounce",
    query: "hip hop rap hits",
  },
  {
    id: "focus",
    title: "Focus & Flow",
    subtitle: "Ambient instrumental deep work",
    query: "ambient instrumental focus music",
  },
  {
    id: "indie",
    title: "Indie Acoustics",
    subtitle: "Guitars, vocals & warm vibes",
    query: "indie acoustic chill",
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

  const handlePlayVibe = async (vibe: (typeof VIBE_MIXES)[number]) => {
    if (loadingVibeId) return;
    setLoadingVibeId(vibe.id);
    try {
      const res = await fetch(`/api/search?q=${encodeURIComponent(vibe.query)}`);
      const data = await res.json();
      const tracks: Track[] = Array.isArray(data.tracks) ? data.tracks : [];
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

      {/* Quiet Arc-style Sticky Command Header */}
      <header className="sticky top-0 z-30 border-b border-white/[0.08] bg-black/45 backdrop-blur-2xl">
        <div className="max-w-6xl mx-auto px-4 sm:px-8 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 shrink-0">
            <img src="/logo/tvlogo.svg" alt="JamIt" className="w-12 sm:w-14" />
            {user?.isGuest && (
              <span className="hidden sm:inline-flex text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-md bg-white/10 text-white/70 border border-white/10">
                Guest
              </span>
            )}
          </div>

          {/* Search Command Bar */}
          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            className="flex-1 max-w-md flex items-center gap-2.5 px-3.5 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.11] border border-white/10 text-left text-xs sm:text-sm text-white/60 transition-all cursor-pointer"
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
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-100 text-black hover:bg-blue-200 text-xs font-bold tracking-wide shadow-[0_0_20px_rgba(255,255,255,0.12)] transition-all cursor-pointer disabled:opacity-60"
            >
              <Users size={14} />
              <span className="hidden sm:inline">Start Jam</span>
              <span className="sm:hidden">Jam</span>
            </button>

            <Profile size="md" />
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-6xl mx-auto px-4 sm:px-8 pt-7 pb-32 space-y-10">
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
            {/* Card 1: Jump Back In / Active Solo Session */}
            <div className="relative overflow-hidden rounded-2xl border border-white/10 bg-white/[0.04] backdrop-blur-xl p-5 flex items-center gap-4">
              {heroTrack ? (
                <>
                  <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-xl overflow-hidden bg-white/10 shrink-0 border border-white/10 shadow-xl">
                    <ArtworkImg
                      src={heroTrack.image}
                      videoId={heroTrack.videoId}
                      fallbackSrc="/queue/pfp.jpg"
                      alt={heroTrack.name}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <span className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-md bg-white/10 text-white/75">
                      <Radio size={10} />
                      {globalPlayer.nowPlaying ? "Playing Solo" : "Jump Back In"}
                    </span>
                    <h2 className="text-base sm:text-lg font-semibold text-white truncate">
                      {heroTrack.name}
                    </h2>
                    <p className="text-xs text-white/55 truncate">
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
                        className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-white text-black hover:bg-white/90 text-xs font-bold transition-all cursor-pointer"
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
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 border border-white/10 text-xs font-medium text-white transition-all cursor-pointer"
                      >
                        <Users size={13} />
                        <span>Invite Friends</span>
                      </button>
                    </div>
                  </div>
                </>
              ) : (
                <div className="flex items-center justify-between gap-4 w-full py-1">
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

            {/* Card 2: Liked Songs */}
            <div className="relative overflow-hidden rounded-2xl border border-white/10 bg-white/[0.04] backdrop-blur-xl p-5 flex items-center gap-4">
              <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-xl bg-white/10 border border-white/10 flex items-center justify-center shrink-0 shadow-xl overflow-hidden">
                {likedPlaylist?.coverImage ? (
                  <ArtworkImg
                    src={likedPlaylist.coverImage}
                    fallbackSrc="/queue/pfp.jpg"
                    alt="Liked Songs"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <Heart size={28} className="text-white/80 fill-white/80" />
                )}
              </div>
              <div className="min-w-0 flex-1 space-y-1.5">
                <span className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-md bg-white/10 text-white/75">
                  Collection
                </span>
                <h2 className="text-base sm:text-lg font-semibold text-white truncate">
                  Liked Songs
                </h2>
                <p className="text-xs text-white/55">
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
                    className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-white text-black hover:bg-white/90 text-xs font-bold transition-all cursor-pointer"
                  >
                    <Play size={13} className="fill-black" />
                    <span>Play</span>
                  </button>
                  {likedPlaylist && (
                    <button
                      type="button"
                      onClick={() => handleOpenPlaylistModal(likedPlaylist)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 border border-white/10 text-xs font-medium text-white transition-all cursor-pointer"
                    >
                      <ListMusic size={13} />
                      <span>View Songs</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Quick Vibe Mixes (Calm Obsidian Glass Editorial Cards) */}
        <section className="space-y-3.5">
          <div>
            <h2 className="text-base sm:text-lg font-semibold text-white">
              Quick Vibe Mixes
            </h2>
            <p className="text-xs text-white/50">
              Instant mixes with continuous Autoplay Radio
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {VIBE_MIXES.map((vibe) => {
              const busy = loadingVibeId === vibe.id;
              return (
                <button
                  key={vibe.id}
                  type="button"
                  onClick={() => handlePlayVibe(vibe)}
                  disabled={Boolean(loadingVibeId)}
                  className="group relative overflow-hidden rounded-2xl border border-white/10 bg-white/[0.04] hover:bg-white/[0.09] backdrop-blur-xl p-4 text-left transition-all hover:border-white/20 hover:-translate-y-0.5 cursor-pointer disabled:opacity-60"
                >
                  <div className="flex items-center justify-between mb-6">
                    <span className="w-9 h-9 rounded-full bg-white/10 text-white flex items-center justify-center group-hover:bg-blue-100 group-hover:text-black transition-all">
                      {busy ? (
                        <Loader2 size={15} className="animate-spin" />
                      ) : (
                        <Play size={15} className="fill-current ml-0.5" />
                      )}
                    </span>
                  </div>
                  <p className="text-sm font-semibold text-white leading-snug">
                    {vibe.title}
                  </p>
                  <p className="text-[11px] text-white/50 mt-1 line-clamp-2">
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
                <div className="w-14 h-14 rounded-xl bg-white/10 border border-white/10 overflow-hidden flex items-center justify-center shrink-0">
                  {openPlaylist.coverImage ? (
                    <ArtworkImg
                      src={openPlaylist.coverImage}
                      fallbackSrc="/queue/pfp.jpg"
                      alt={openPlaylist.name}
                      className="w-full h-full object-cover"
                    />
                  ) : openPlaylist.isLiked ? (
                    <Heart size={22} className="text-white fill-white" />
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
