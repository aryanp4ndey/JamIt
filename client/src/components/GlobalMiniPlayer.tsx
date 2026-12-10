"use client";

import React, { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Heart,
  ChevronUp,
  ChevronDown,
  Users,
  Shuffle,
  Repeat,
  Infinity as InfinityIcon,
  Moon,
  ListPlus,
  Trash2,
  Loader2,
  Check,
  Music2,
  X,
} from "lucide-react";
import { useGlobalPlayer } from "@/hooks/useGlobalPlayer";
import { usePlaylists } from "@/hooks/usePlaylists";
import { SquarePlayer } from "@/components/Player/ui/SquarePlayer";
import { RoomBackground } from "@/components/Player/ui/RoomBackground";
import { ArtworkImg } from "@/components/ArtworkImg";
import { getRoomThemeVars, asTrackFromRecent } from "@/utils/roomHelpers";
import { Track } from "@/utils/types";

function formatRemaining(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function GlobalMiniPlayer() {
  const pathname = usePathname();
  const isInRoom = Boolean(pathname?.startsWith("/room/"));

  const {
    nowPlaying,
    playerState,
    playing,
    activeVideoId,
    currentTime,
    duration,
    progress,
    volume,
    isMuted,
    queue,
    recentTracks,
    autoplay,
    shuffleEnabled,
    repeatMode,
    crossfadeSec,
    sleepTimerEndAt,
    sleepAtEndOfTrack,
    isExpanded,
    isRadioLoading,
    isStartingJam,
    setIsExpanded,
    playTrack,
    removeFromQueue,
    clearQueue,
    togglePlayPause,
    skipNext,
    skipBack,
    seekTo,
    handleVolume,
    toggleMute,
    toggleAutoplay,
    toggleShuffle,
    cycleRepeat,
    cycleCrossfade,
    setSleepTimer,
    startJamFromSolo,
  } = useGlobalPlayer();

  const {
    likedTrackIds,
    toggleLike,
    playlists,
    createPlaylist,
    addTrackToPlaylist,
  } = usePlaylists();

  const [rightTab, setRightTab] = useState<"queue" | "recent">("queue");
  const [showSleepMenu, setShowSleepMenu] = useState(false);
  const [showPlaylistPicker, setShowPlaylistPicker] = useState(false);
  const [newPlaylistName, setNewPlaylistName] = useState("");
  const [playlistFeedback, setPlaylistFeedback] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!sleepTimerEndAt) return;
    setNowMs(Date.now());
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, [sleepTimerEndAt]);

  useEffect(() => {
    if (!isExpanded) {
      setShowSleepMenu(false);
      setShowPlaylistPicker(false);
      return;
    }
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsExpanded(false);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [isExpanded, setIsExpanded]);

  if (isInRoom || !nowPlaying) {
    return null;
  }

  const isLiked = Boolean(nowPlaying.videoId && likedTrackIds.has(nowPlaying.videoId));
  const artistText = nowPlaying.artists?.map((a) => a.name).join(", ") || "Unknown";
  const isLoading = playerState === "loading";
  const customPlaylists = playlists.filter((p) => !p.isLiked);
  const hasSleepTimer = Boolean(sleepTimerEndAt || sleepAtEndOfTrack);
  const sleepLabel = sleepAtEndOfTrack
    ? "Track end"
    : sleepTimerEndAt
      ? formatRemaining(sleepTimerEndAt - nowMs)
      : "Sleep";

  const handleAddToPlaylist = async (playlistId: string, playlistName: string) => {
    const res = await addTrackToPlaylist(playlistId, nowPlaying);
    setPlaylistFeedback(
      res.duplicate ? `Already in ${playlistName}` : `Added to ${playlistName}`,
    );
    setShowPlaylistPicker(false);
    setTimeout(() => setPlaylistFeedback(null), 2200);
  };

  const handleCreateAndAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPlaylistName.trim()) return;
    const created = await createPlaylist(newPlaylistName.trim());
    if (created) {
      await addTrackToPlaylist(created.id, nowPlaying);
      setNewPlaylistName("");
      setPlaylistFeedback(`Added to ${created.name}`);
      setShowPlaylistPicker(false);
      setTimeout(() => setPlaylistFeedback(null), 2200);
    }
  };

  return (
    <>
      {/* Persistent Bottom Mini-Player */}
      <div className="fixed bottom-3 left-1/2 -translate-x-1/2 z-40 w-[calc(100%-24px)] max-w-4xl">
        <div
          onClick={() => setIsExpanded(true)}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") setIsExpanded(true);
          }}
          className="relative overflow-hidden rounded-2xl border border-white/15 bg-zinc-950/90 backdrop-blur-2xl shadow-[0_12px_40px_rgba(0,0,0,0.65)] cursor-pointer transition-all hover:border-white/25"
        >
          {/* Thin top progress track */}
          <div className="absolute top-0 left-0 right-0 h-[2px] bg-white/10">
            <div
              className="h-full bg-indigo-400 transition-[width] duration-200"
              style={{ width: `${Math.min(100, Math.max(0, progress))}%` }}
            />
          </div>

          <div className="flex items-center justify-between gap-3 px-3 py-2.5 sm:px-4">
            {/* Artwork + Track Metadata */}
            <div className="flex items-center gap-3 min-w-0 flex-1">
              <div className="w-11 h-11 rounded-xl overflow-hidden bg-zinc-800 shrink-0 border border-white/10">
                <ArtworkImg
                  src={nowPlaying.image}
                  alt={nowPlaying.name}
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <p className="text-sm font-semibold text-white truncate">
                    {nowPlaying.name}
                  </p>
                  {autoplay && (
                    <span
                      title="Autoplay Radio enabled"
                      className="hidden sm:inline-flex items-center gap-0.5 text-[10px] font-medium px-1.5 py-0.5 rounded-full bg-indigo-500/20 text-indigo-300 shrink-0"
                    >
                      <InfinityIcon size={10} />
                      Radio
                    </span>
                  )}
                </div>
                <p className="text-xs text-zinc-400 truncate">{artistText}</p>
              </div>
            </div>

            {/* Playback & Jam Controls */}
            <div
              className="flex items-center gap-1 sm:gap-2 shrink-0"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                onClick={() => toggleLike(nowPlaying)}
                aria-label={isLiked ? "Unlike song" : "Like song"}
                className={`p-2 rounded-full transition-colors cursor-pointer ${
                  isLiked
                    ? "text-rose-400 hover:bg-white/10"
                    : "text-zinc-400 hover:text-white hover:bg-white/10"
                }`}
              >
                <Heart size={17} className={isLiked ? "fill-rose-400" : ""} />
              </button>

              <button
                type="button"
                onClick={skipBack}
                aria-label="Previous track"
                className="hidden sm:inline-flex p-2 rounded-full text-zinc-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
              >
                <SkipBack size={17} />
              </button>

              <button
                type="button"
                onClick={togglePlayPause}
                aria-label={playing ? "Pause" : "Play"}
                className="w-9 h-9 rounded-full bg-white text-black flex items-center justify-center hover:scale-105 active:scale-95 transition-transform cursor-pointer"
              >
                {isLoading ? (
                  <Loader2 size={16} className="animate-spin" />
                ) : playing ? (
                  <Pause size={16} className="fill-black" />
                ) : (
                  <Play size={16} className="fill-black ml-0.5" />
                )}
              </button>

              <button
                type="button"
                onClick={skipNext}
                aria-label="Next track"
                className="p-2 rounded-full text-zinc-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
              >
                <SkipForward size={17} />
              </button>

              <button
                type="button"
                onClick={() => startJamFromSolo()}
                disabled={isStartingJam}
                title="Turn this solo session into a live Jam Room with friends"
                className="hidden md:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-500/90 hover:bg-indigo-400 text-white text-xs font-semibold transition-colors cursor-pointer disabled:opacity-60"
              >
                {isStartingJam ? (
                  <Loader2 size={13} className="animate-spin" />
                ) : (
                  <Users size={13} />
                )}
                <span>Start a Jam</span>
              </button>

              <button
                type="button"
                onClick={() => setIsExpanded(true)}
                aria-label="Expand player"
                className="p-2 rounded-full text-zinc-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
              >
                <ChevronUp size={18} />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Expanded Solo Now Playing Drawer */}
      {isExpanded && (
        <div
          style={getRoomThemeVars("purple")}
          className="fixed inset-0 z-50 h-dvh w-full bg-black overflow-hidden overscroll-none flex flex-col"
        >
          {/* Adaptive Album Art Ambient Background */}
          <div className="fixed inset-0 overflow-hidden pointer-events-none z-0">
            <RoomBackground isPlaying={playing} trackImage={nowPlaying.image} />
          </div>

          {/* Header */}
          <div className="relative z-20 flex items-center justify-between gap-3 px-4 sm:px-8 py-3 border-b border-white/10 bg-black/25 backdrop-blur-md shrink-0">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setIsExpanded(false)}
                className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-zinc-200 transition-colors cursor-pointer"
                aria-label="Collapse player"
              >
                <ChevronDown size={18} />
              </button>
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-indigo-300">
                  Solo Listening
                </p>
                <p className="text-[11px] text-zinc-400">
                  {autoplay ? "Autoplay Radio On" : "Manual Queue"}
                  {hasSleepTimer ? ` · Sleep ${sleepLabel}` : ""}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 relative">
              {playlistFeedback && (
                <span className="hidden sm:inline-flex items-center gap-1 text-xs font-medium text-emerald-300 bg-emerald-500/15 border border-emerald-500/30 px-2.5 py-1 rounded-full">
                  <Check size={12} />
                  {playlistFeedback}
                </span>
              )}

              {/* Add to Playlist Popover */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setShowPlaylistPicker((p) => !p);
                    setShowSleepMenu(false);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-medium text-zinc-200 transition-colors cursor-pointer"
                >
                  <ListPlus size={14} />
                  <span className="hidden sm:inline">Save to Playlist</span>
                </button>

                {showPlaylistPicker && (
                  <div className="absolute right-0 mt-2 w-64 rounded-2xl bg-zinc-900 border border-white/15 shadow-2xl p-3 z-50">
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-xs font-semibold text-zinc-200">
                        Add to Playlist
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowPlaylistPicker(false)}
                        className="text-zinc-400 hover:text-white"
                      >
                        <X size={14} />
                      </button>
                    </div>
                    <div className="max-h-40 overflow-y-auto space-y-1 mb-2">
                      {customPlaylists.length === 0 ? (
                        <p className="text-xs text-zinc-500 py-2 text-center">
                          No custom playlists yet
                        </p>
                      ) : (
                        customPlaylists.map((pl) => (
                          <button
                            key={pl.id}
                            type="button"
                            onClick={() => handleAddToPlaylist(pl.id, pl.name)}
                            className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs text-zinc-200 hover:bg-white/10 text-left cursor-pointer"
                          >
                            <span className="truncate">{pl.name}</span>
                            <span className="text-[10px] text-zinc-400 shrink-0 ml-2">
                              {pl.trackCount}
                            </span>
                          </button>
                        ))
                      )}
                    </div>
                    <form onSubmit={handleCreateAndAdd} className="flex gap-1.5 pt-2 border-t border-white/10">
                      <input
                        type="text"
                        value={newPlaylistName}
                        onChange={(e) => setNewPlaylistName(e.target.value)}
                        placeholder="New playlist..."
                        className="flex-1 min-w-0 bg-black/40 border border-white/10 rounded-lg px-2 py-1 text-xs text-white outline-none focus:border-indigo-400"
                      />
                      <button
                        type="submit"
                        className="px-2.5 py-1 rounded-lg bg-indigo-500 hover:bg-indigo-400 text-xs font-semibold text-white cursor-pointer"
                      >
                        Create
                      </button>
                    </form>
                  </div>
                )}
              </div>

              {/* Sleep Timer Popover */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setShowSleepMenu((s) => !s);
                    setShowPlaylistPicker(false);
                  }}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-medium transition-colors cursor-pointer ${
                    hasSleepTimer
                      ? "bg-indigo-500/20 border-indigo-400/50 text-indigo-200"
                      : "bg-white/5 hover:bg-white/10 border-white/10 text-zinc-200"
                  }`}
                >
                  <Moon size={14} />
                  <span>{sleepLabel}</span>
                </button>

                {showSleepMenu && (
                  <div className="absolute right-0 mt-2 w-48 rounded-2xl bg-zinc-900 border border-white/15 shadow-2xl p-2 z-50 space-y-1">
                    <p className="px-2 py-1 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                      Sleep Timer
                    </p>
                    {[
                      { label: "Off", value: null as null },
                      { label: "15 minutes", value: 15 },
                      { label: "30 minutes", value: 30 },
                      { label: "60 minutes", value: 60 },
                      { label: "End of track", value: "end_of_track" as const },
                    ].map((opt) => (
                      <button
                        key={String(opt.value)}
                        type="button"
                        onClick={() => {
                          setSleepTimer(opt.value);
                          setShowSleepMenu(false);
                        }}
                        className="w-full text-left px-2.5 py-1.5 rounded-lg text-xs text-zinc-200 hover:bg-white/10 cursor-pointer"
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Start a Jam CTA */}
              <button
                type="button"
                onClick={() => startJamFromSolo()}
                disabled={isStartingJam}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-indigo-500 hover:bg-indigo-400 text-white text-xs font-semibold transition-colors cursor-pointer disabled:opacity-60"
              >
                {isStartingJam ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : (
                  <Users size={14} />
                )}
                <span>Start a Jam</span>
              </button>
            </div>
          </div>

          {/* Main Content */}
          <div className="relative z-10 flex-1 min-h-0 flex items-center justify-center p-0 sm:p-6 overflow-hidden">
            <div className="mx-auto flex flex-col sm:flex-row gap-0 sm:gap-4 w-full max-w-5xl h-full sm:h-[90%] max-sm:overflow-y-auto sm:overflow-hidden min-h-0">
              {/* Left: SquarePlayer */}
              <aside className="w-full sm:w-[54%] sm:h-full shrink-0 min-h-[500px] sm:min-h-0 max-sm:rounded-none sm:rounded-3xl max-sm:border-0 sm:border sm:border-white/10 bg-white/5 backdrop-blur-2xl shadow-[0_0_50px_rgba(0,0,0,0.65)] overflow-hidden relative flex">
                <SquarePlayer
                  track={nowPlaying}
                  activeVideoId={activeVideoId}
                  playerState={playerState}
                  progress={progress}
                  currentTime={currentTime}
                  duration={duration}
                  volume={volume}
                  isMuted={isMuted}
                  onPlayPause={togglePlayPause}
                  onMute={toggleMute}
                  onVolume={handleVolume}
                  onSeek={seekTo}
                  onSkipBack={skipBack}
                  onSkipForward={skipNext}
                  isLiked={isLiked}
                  onToggleLike={() => toggleLike(nowPlaying)}
                  crossfadeSec={crossfadeSec}
                  onCycleCrossfade={cycleCrossfade}
                />
              </aside>

              {/* Right: Queue, Autoplay & Recent */}
              <aside className="flex-1 min-w-0 w-full sm:w-[46%] sm:h-full min-h-[340px] sm:min-h-0 max-sm:rounded-none sm:rounded-3xl max-sm:border-0 sm:border sm:border-white/10 bg-white/5 backdrop-blur-2xl shadow-[0_0_50px_rgba(0,0,0,0.55)] p-4 flex flex-col overflow-hidden">
              {/* Controls bar */}
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-white/10">
                <div className="flex items-center gap-1 bg-white/5 p-1 rounded-xl">
                  <button
                    type="button"
                    onClick={() => setRightTab("queue")}
                    className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                      rightTab === "queue"
                        ? "bg-indigo-500 text-white"
                        : "text-zinc-400 hover:text-white"
                    }`}
                  >
                    Up Next ({queue.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setRightTab("recent")}
                    className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                      rightTab === "recent"
                        ? "bg-indigo-500 text-white"
                        : "text-zinc-400 hover:text-white"
                    }`}
                  >
                    Recent ({recentTracks.length})
                  </button>
                </div>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={toggleAutoplay}
                    title={autoplay ? "Autoplay Radio On" : "Autoplay Radio Off"}
                    className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-[11px] font-medium transition-colors cursor-pointer ${
                      autoplay
                        ? "bg-indigo-500/20 text-indigo-300 border border-indigo-400/40"
                        : "text-zinc-400 hover:text-white hover:bg-white/5"
                    }`}
                  >
                    <InfinityIcon size={13} />
                    <span>Auto</span>
                  </button>

                  <button
                    type="button"
                    onClick={toggleShuffle}
                    title="Shuffle"
                    className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                      shuffleEnabled
                        ? "bg-indigo-500/20 text-indigo-300"
                        : "text-zinc-400 hover:text-white hover:bg-white/5"
                    }`}
                  >
                    <Shuffle size={14} />
                  </button>

                  <button
                    type="button"
                    onClick={cycleRepeat}
                    title={repeatMode === "all" ? "Repeat Queue On" : "Repeat Off"}
                    className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                      repeatMode === "all"
                        ? "bg-indigo-500/20 text-indigo-300"
                        : "text-zinc-400 hover:text-white hover:bg-white/5"
                    }`}
                  >
                    <Repeat size={14} />
                  </button>

                  {rightTab === "queue" && queue.length > 0 && (
                    <button
                      type="button"
                      onClick={clearQueue}
                      title="Clear Queue"
                      className="p-1.5 rounded-lg text-zinc-400 hover:text-rose-400 hover:bg-white/5 transition-colors cursor-pointer"
                    >
                      <Trash2 size={14} />
                    </button>
                  )}
                </div>
              </div>

              {/* List Body */}
              <div className="flex-1 overflow-y-auto pt-3 space-y-1.5">
                {rightTab === "queue" ? (
                  queue.length === 0 ? (
                    <div className="py-14 text-center text-zinc-500 text-xs flex flex-col items-center gap-2">
                      {isRadioLoading ? (
                        <>
                          <Loader2 size={20} className="animate-spin text-indigo-400" />
                          <span>Finding similar vibes for Autoplay Radio...</span>
                        </>
                      ) : (
                        <>
                          <Music2 size={22} className="text-zinc-600" />
                          <span>
                            {autoplay
                              ? "Autoplay Radio will pick the next song"
                              : "Queue is empty"}
                          </span>
                        </>
                      )}
                    </div>
                  ) : (
                    queue.map((item, idx) => (
                      <div
                        key={`${item.videoId}-${idx}`}
                        className="group flex items-center gap-3 p-2 rounded-xl hover:bg-white/5 transition-colors"
                      >
                        <button
                          type="button"
                          onClick={() => playTrack(item)}
                          className="flex items-center gap-3 flex-1 min-w-0 text-left cursor-pointer"
                        >
                          <div className="w-10 h-10 rounded-lg overflow-hidden bg-zinc-800 shrink-0">
                            <ArtworkImg
                              src={item.image}
                              alt={item.name}
                              className="w-full h-full object-cover"
                            />
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-semibold text-white truncate">
                              {item.name}
                            </p>
                            <p className="text-[11px] text-zinc-400 truncate">
                              {item.artists?.map((a) => a.name).join(", ") || "Unknown"}
                            </p>
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => removeFromQueue(item.id || item.videoId)}
                          title="Remove from queue"
                          className="opacity-0 group-hover:opacity-100 p-1.5 rounded-lg text-zinc-500 hover:text-rose-400 transition-all cursor-pointer"
                        >
                          <X size={14} />
                        </button>
                      </div>
                    ))
                  )
                ) : recentTracks.length === 0 ? (
                  <div className="py-14 text-center text-zinc-500 text-xs">
                    Songs you play solo will show up here
                  </div>
                ) : (
                  recentTracks.map((recent) => {
                    const track = asTrackFromRecent(recent) as Track | null;
                    if (!track) return null;
                    return (
                      <div
                        key={`${recent.videoId}-${recent.playedAt}`}
                        className="flex items-center gap-3 p-2 rounded-xl hover:bg-white/5 transition-colors"
                      >
                        <button
                          type="button"
                          onClick={() => playTrack(track)}
                          className="flex items-center gap-3 flex-1 min-w-0 text-left cursor-pointer"
                        >
                          <div className="w-10 h-10 rounded-lg overflow-hidden bg-zinc-800 shrink-0">
                            <ArtworkImg
                              src={recent.image}
                              alt={recent.trackName}
                              className="w-full h-full object-cover"
                            />
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-semibold text-white truncate">
                              {recent.trackName}
                            </p>
                            <p className="text-[11px] text-zinc-400 truncate">
                              {recent.artistName}
                            </p>
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleLike(track)}
                          className="p-1.5 rounded-lg text-zinc-400 hover:text-rose-400 cursor-pointer"
                        >
                          <Heart
                            size={14}
                            className={
                              likedTrackIds.has(recent.videoId)
                                ? "fill-rose-400 text-rose-400"
                                : ""
                            }
                          />
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
            </aside>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
