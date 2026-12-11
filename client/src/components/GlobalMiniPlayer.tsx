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
  const [showAndroidBatteryTip, setShowAndroidBatteryTip] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (typeof window === "undefined") return;
    const isAndroid = /android/i.test(navigator.userAgent);
    const isStandalone =
      window.matchMedia?.("(display-mode: standalone)").matches ||
      document.referrer.startsWith("android-app://");
    const dismissed = localStorage.getItem("jamit_android_battery_tip_dismissed") === "1";
    if (isAndroid && isStandalone && !dismissed) {
      setShowAndroidBatteryTip(true);
    }
  }, []);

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
      res.duplicate ? `Already in ${playlistName}` : `Saved to ${playlistName}`,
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
      setPlaylistFeedback(`Saved to ${created.name}`);
      setShowPlaylistPicker(false);
      setTimeout(() => setPlaylistFeedback(null), 2200);
    }
  };

  return (
    <>
      {isStartingJam && (
        <div className="fixed inset-0 z-[70] bg-linear-to-b from-black to-blue-950 flex flex-col items-center justify-center gap-4">
          <img src="/logo/tvlogo.svg" alt="JamIt" className="w-16 opacity-90" />
          <div className="flex items-center gap-2.5 text-sm font-medium text-white/80">
            <Loader2 size={16} className="animate-spin text-blue-100" />
            <span>Creating your Jam Room...</span>
          </div>
        </div>
      )}

      {/* Persistent Bottom Mini-Player */}
      <div className="fixed bottom-[calc(0.75rem+env(safe-area-inset-bottom,0px))] left-1/2 -translate-x-1/2 z-40 w-[calc(100%-24px)] max-w-4xl">
        {showAndroidBatteryTip && (
          <div className="mb-2 flex items-center justify-between gap-2.5 rounded-xl border border-blue-200/20 bg-black/85 backdrop-blur-xl px-3.5 py-2 text-xs text-white/80 shadow-lg">
            <span>
              <strong className="text-blue-200 font-semibold">Samsung / Android tip:</strong>{" "}
              For nonstop lock-screen play, set App Info → Battery → <strong className="text-white">Unrestricted</strong>.
            </span>
            <button
              type="button"
              onClick={() => {
                setShowAndroidBatteryTip(false);
                try {
                  localStorage.setItem("jamit_android_battery_tip_dismissed", "1");
                } catch {}
              }}
              aria-label="Dismiss background playback tip"
              className="p-1 rounded-full text-white/50 hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0"
            >
              <X size={14} />
            </button>
          </div>
        )}
        <div
          onClick={() => setIsExpanded(true)}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") setIsExpanded(true);
          }}
          className="relative overflow-hidden rounded-2xl border border-white/15 bg-black/75 backdrop-blur-2xl shadow-[0_14px_45px_rgba(0,0,0,0.7)] cursor-pointer transition-all hover:border-white/25"
        >
          {/* Thin luminous progress bar */}
          <div className="absolute top-0 left-0 right-0 h-[2px] bg-white/10">
            <div
              className="h-full bg-blue-100 transition-[width] duration-200"
              style={{ width: `${Math.min(100, Math.max(0, progress))}%` }}
            />
          </div>

          <div className="flex items-center justify-between gap-3 px-3 py-2.5 sm:px-4">
            <div className="flex items-center gap-3 min-w-0 flex-1">
              <div className="w-11 h-11 rounded-xl overflow-hidden bg-white/10 shrink-0 border border-white/10">
                <ArtworkImg
                  src={nowPlaying.image}
                  videoId={nowPlaying.videoId}
                  fallbackSrc="/queue/pfp.jpg"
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
                      className="hidden sm:inline-flex items-center gap-1 text-[10px] font-medium px-1.5 py-0.5 rounded-md bg-white/10 text-white/75 shrink-0"
                    >
                      <InfinityIcon size={10} />
                      Radio
                    </span>
                  )}
                </div>
                <p className="text-xs text-white/55 truncate">{artistText}</p>
              </div>
            </div>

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
                    ? "text-white hover:bg-white/10"
                    : "text-white/55 hover:text-white hover:bg-white/10"
                }`}
              >
                <Heart size={17} className={isLiked ? "fill-white" : ""} />
              </button>

              <button
                type="button"
                onClick={skipBack}
                aria-label="Previous track"
                className="hidden sm:inline-flex p-2 rounded-full text-white/75 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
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
                className="p-2 rounded-full text-white/75 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
              >
                <SkipForward size={17} />
              </button>

              <button
                type="button"
                onClick={() => startJamFromSolo()}
                disabled={isStartingJam}
                title="Create a synced Jam Room with this session"
                className="hidden md:inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-100 text-black hover:bg-blue-200 text-xs font-bold tracking-wide transition-colors cursor-pointer disabled:opacity-60"
              >
                {isStartingJam ? (
                  <Loader2 size={13} className="animate-spin" />
                ) : (
                  <Users size={13} />
                )}
                <span>Start Jam</span>
              </button>

              <button
                type="button"
                onClick={() => setIsExpanded(true)}
                aria-label="Expand player"
                className="p-2 rounded-full text-white/60 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
              >
                <ChevronUp size={18} />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Expanded Solo Player — Matches Room Stage Aesthetic */}
      {isExpanded && (
        <div
          style={getRoomThemeVars("purple")}
          className="fixed inset-0 z-50 h-dvh w-full bg-black overflow-hidden overscroll-none flex flex-col safe-area-top safe-area-bottom"
        >
          {/* Adaptive Album Art Ambient Background */}
          <div className="fixed inset-0 overflow-hidden pointer-events-none z-0">
            <RoomBackground isPlaying={playing} trackImage={nowPlaying.image} />
          </div>

          {/* Subtle Floating Minimize Pill (top-left) */}
          <button
            type="button"
            onClick={() => setIsExpanded(false)}
            aria-label="Minimize player"
            title="Minimize to Home"
            className="fixed top-[calc(1rem+env(safe-area-inset-top,0px))] left-[calc(1rem+env(safe-area-inset-left,0px))] z-30 w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 border border-white/15 backdrop-blur-xl text-white flex items-center justify-center transition-all cursor-pointer shadow-lg"
          >
            <ChevronDown size={18} />
          </button>

          {/* Centered Floating Two-Panel Stage */}
          <div className="relative z-10 flex-1 min-h-0 flex items-center justify-center sm:p-6 overflow-hidden">
            <div className="mx-auto flex flex-col sm:flex-row gap-0 sm:gap-3 h-full sm:h-[82%] w-[55%] max-2xl:w-[62%] max-xl:w-[clamp(1rem,120vh,500rem)] max-lg:w-[92%] max-sm:w-full max-sm:overflow-y-auto sm:overflow-hidden min-h-0">
              {/* Left Panel: Exact Room SquarePlayer */}
              <aside className="w-full sm:w-[55%] h-full lg:h-full shrink-0 min-h-125 sm:min-h-0 max-sm:rounded-none sm:rounded-3xl max-sm:border-0 sm:border sm:border-white/10 bg-white/5 backdrop-blur-2xl filter drop-shadow-[0_0_40px_rgba(0,0,0,1)] sm:drop-shadow-[0_0_60px_rgba(0,0,0,1)] overflow-visible relative flex sm:before:absolute sm:before:inset-0 sm:before:rounded-3xl sm:before:pointer-events-none sm:before:bg-linear-to-b sm:before:from-white/4 sm:before:to-transparent">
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

              {/* Right Panel: Room-Matched Glass Queue & Solo Controls */}
              <aside className="flex-1 min-w-0 w-full sm:w-[45%] h-full lg:h-full shrink-0 min-h-95 sm:min-h-0 max-sm:rounded-none sm:rounded-3xl max-sm:border-0 sm:border-2 sm:border-white/8 bg-white/5 backdrop-blur-2xl filter drop-shadow-[0_0_40px_rgba(0,0,0,1)] sm:drop-shadow-[0_0_60px_rgba(0,0,0,0.6)] overflow-hidden flex flex-col p-3.5 sm:p-4 sm:before:absolute sm:before:inset-0 sm:before:rounded-3xl sm:before:pointer-events-none sm:before:bg-gradient-to-b sm:before:from-white/[0.04] sm:before:to-transparent relative">
                {/* Row 1: Queue / Recent Segmented Pill + Audio Controls */}
                <div className="relative z-10 flex items-center gap-1.5 pb-2.5">
                  <div className="flex items-center gap-1 bg-white/10 rounded-lg p-0.5">
                    <button
                      type="button"
                      onClick={() => setRightTab("queue")}
                      className={`px-2.5 py-1 rounded-md text-xs sm:text-sm font-medium transition-all cursor-pointer ${
                        rightTab === "queue"
                          ? "bg-white text-black"
                          : "text-white/75 hover:text-white"
                      }`}
                    >
                      Queue ({queue.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setRightTab("recent")}
                      className={`px-2.5 py-1 rounded-md text-xs sm:text-sm font-medium transition-all cursor-pointer ${
                        rightTab === "recent"
                          ? "bg-white text-black"
                          : "text-white/75 hover:text-white"
                      }`}
                    >
                      Recent{recentTracks.length > 0 ? ` (${recentTracks.length})` : ""}
                    </button>
                  </div>

                  <div className="ml-auto flex items-center gap-1">
                    <button
                      type="button"
                      onClick={toggleAutoplay}
                      title={autoplay ? "Autoplay Radio: ON" : "Autoplay Radio: OFF"}
                      className={`flex h-9 w-9 items-center justify-center rounded-lg backdrop-blur-md transition-all cursor-pointer ${
                        autoplay
                          ? "bg-white text-black shadow-sm"
                          : "bg-white/20 text-white hover:bg-white/30"
                      }`}
                    >
                      <InfinityIcon size={17} />
                    </button>

                    <button
                      type="button"
                      onClick={toggleShuffle}
                      title="Shuffle Queue"
                      className={`flex h-9 w-9 items-center justify-center rounded-lg backdrop-blur-md transition-all cursor-pointer ${
                        shuffleEnabled
                          ? "bg-white text-black shadow-sm"
                          : "bg-white/20 text-white hover:bg-white/30"
                      }`}
                    >
                      <Shuffle size={16} />
                    </button>

                    <button
                      type="button"
                      onClick={cycleRepeat}
                      title={repeatMode === "all" ? "Repeat Queue: ON" : "Repeat Queue: OFF"}
                      className={`flex h-9 w-9 items-center justify-center rounded-lg backdrop-blur-md transition-all cursor-pointer ${
                        repeatMode === "all"
                          ? "bg-white text-black shadow-sm"
                          : "bg-white/20 text-white hover:bg-white/30"
                      }`}
                    >
                      <Repeat size={16} />
                    </button>

                    {rightTab === "queue" && queue.length > 0 && (
                      <button
                        type="button"
                        onClick={clearQueue}
                        title="Clear Queue"
                        className="flex h-9 w-9 items-center justify-center rounded-lg bg-white/20 hover:bg-red-500/70 text-white backdrop-blur-md transition-all cursor-pointer"
                      >
                        <Trash2 size={16} />
                      </button>
                    )}
                  </div>
                </div>

                {/* Row 2: Utility Bar — Save to Playlist, Sleep Timer, Start Jam */}
                <div className="relative z-20 flex items-center gap-2 pb-3 mb-1 border-b border-white/10">
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => {
                        setShowPlaylistPicker((p) => !p);
                        setShowSleepMenu(false);
                      }}
                      className="flex h-8 px-2.5 gap-1.5 items-center justify-center rounded-lg bg-white/15 hover:bg-white/25 backdrop-blur-md text-xs font-medium text-white transition-all cursor-pointer"
                    >
                      <ListPlus size={14} />
                      <span>Save</span>
                    </button>

                    {showPlaylistPicker && (
                      <div className="absolute left-0 mt-2 w-64 rounded-2xl bg-black/85 backdrop-blur-2xl border border-white/15 shadow-2xl p-3 z-50">
                        <div className="flex items-center justify-between mb-2">
                          <span className="text-xs font-semibold text-white">
                            Add to Playlist
                          </span>
                          <button
                            type="button"
                            onClick={() => setShowPlaylistPicker(false)}
                            className="text-white/60 hover:text-white cursor-pointer"
                          >
                            <X size={14} />
                          </button>
                        </div>
                        <div className="max-h-40 overflow-y-auto space-y-1 mb-2">
                          {customPlaylists.length === 0 ? (
                            <p className="text-xs text-white/50 py-2 text-center">
                              No custom playlists yet
                            </p>
                          ) : (
                            customPlaylists.map((pl) => (
                              <button
                                key={pl.id}
                                type="button"
                                onClick={() => handleAddToPlaylist(pl.id, pl.name)}
                                className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs text-white/90 hover:bg-white/15 text-left cursor-pointer"
                              >
                                <span className="truncate">{pl.name}</span>
                                <span className="text-[10px] text-white/50 shrink-0 ml-2">
                                  {pl.trackCount}
                                </span>
                              </button>
                            ))
                          )}
                        </div>
                        <form
                          onSubmit={handleCreateAndAdd}
                          className="flex gap-1.5 pt-2 border-t border-white/10"
                        >
                          <input
                            type="text"
                            value={newPlaylistName}
                            onChange={(e) => setNewPlaylistName(e.target.value)}
                            placeholder="New playlist..."
                            className="flex-1 min-w-0 bg-white/10 border border-white/15 rounded-lg px-2 py-1 text-xs text-white placeholder:text-white/40 outline-none focus:border-white/40"
                          />
                          <button
                            type="submit"
                            className="px-2.5 py-1 rounded-lg bg-blue-100 hover:bg-blue-200 text-xs font-bold text-black cursor-pointer"
                          >
                            Create
                          </button>
                        </form>
                      </div>
                    )}
                  </div>

                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => {
                        setShowSleepMenu((s) => !s);
                        setShowPlaylistPicker(false);
                      }}
                      className={`flex h-8 px-2.5 gap-1.5 items-center justify-center rounded-lg backdrop-blur-md text-xs font-medium transition-all cursor-pointer ${
                        hasSleepTimer
                          ? "bg-white text-black"
                          : "bg-white/15 hover:bg-white/25 text-white"
                      }`}
                    >
                      <Moon size={13} />
                      <span>{sleepLabel}</span>
                    </button>

                    {showSleepMenu && (
                      <div className="absolute left-0 mt-2 w-44 rounded-2xl bg-black/85 backdrop-blur-2xl border border-white/15 shadow-2xl p-2 z-50 space-y-1">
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
                            className="w-full text-left px-2.5 py-1.5 rounded-lg text-xs text-white/90 hover:bg-white/15 cursor-pointer"
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {playlistFeedback && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-white bg-white/15 px-2 py-1 rounded-lg">
                      <Check size={11} />
                      {playlistFeedback}
                    </span>
                  )}

                  <button
                    type="button"
                    onClick={() => startJamFromSolo()}
                    disabled={isStartingJam}
                    className="ml-auto inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-blue-100 hover:bg-blue-200 text-black text-xs font-bold tracking-wide transition-all cursor-pointer disabled:opacity-60 shadow-sm"
                  >
                    {isStartingJam ? (
                      <Loader2 size={13} className="animate-spin" />
                    ) : (
                      <Users size={13} />
                    )}
                    <span>Start Jam</span>
                  </button>
                </div>

                {/* Inner Scrollable Track List */}
                <div className="relative z-10 flex-1 min-h-0 overflow-y-auto space-y-1 pr-1">
                  {rightTab === "queue" ? (
                    queue.length === 0 ? (
                      <div className="py-14 text-center text-white/50 text-xs flex flex-col items-center gap-2">
                        {isRadioLoading ? (
                          <>
                            <Loader2 size={20} className="animate-spin text-white/80" />
                            <span>Finding similar tracks...</span>
                          </>
                        ) : (
                          <>
                            <Music2 size={22} className="text-white/40" />
                            <span>
                              {autoplay
                                ? "Autoplay Radio will queue next"
                                : "Queue is empty"}
                            </span>
                          </>
                        )}
                      </div>
                    ) : (
                      queue.map((item, idx) => (
                        <div
                          key={`${item.videoId}-${idx}`}
                          className="group flex items-center gap-2.5 rounded-xl px-2 py-1.5 hover:bg-white/[0.08] transition-colors"
                        >
                          <button
                            type="button"
                            onClick={() => playTrack(item)}
                            className="flex items-center gap-3 flex-1 min-w-0 text-left cursor-pointer"
                          >
                            <div className="w-11 h-11 rounded-lg overflow-hidden bg-white/10 shrink-0">
                              <ArtworkImg
                                src={item.image}
                                videoId={item.videoId}
                                fallbackSrc="/queue/pfp.jpg"
                                alt={item.name}
                                className="w-full h-full object-cover"
                              />
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className="text-xs sm:text-sm font-medium text-white truncate">
                                {item.name}
                              </p>
                              <p className="text-[11px] text-white/55 truncate">
                                {item.artists?.map((a) => a.name).join(", ") || "Unknown"}
                              </p>
                            </div>
                          </button>
                          <button
                            type="button"
                            onClick={() => removeFromQueue(item.id || item.videoId)}
                            title="Remove from queue"
                            className="opacity-0 group-hover:opacity-100 p-1.5 rounded-lg text-white/50 hover:text-white hover:bg-white/10 transition-all cursor-pointer"
                          >
                            <X size={14} />
                          </button>
                        </div>
                      ))
                    )
                  ) : recentTracks.length === 0 ? (
                    <div className="py-14 text-center text-white/50 text-xs">
                      Songs you play solo will show up here
                    </div>
                  ) : (
                    recentTracks.map((recent) => {
                      const track = asTrackFromRecent(recent) as Track | null;
                      if (!track) return null;
                      return (
                        <div
                          key={`${recent.videoId}-${recent.playedAt}`}
                          className="flex items-center gap-2.5 rounded-xl px-2 py-1.5 hover:bg-white/[0.08] transition-colors"
                        >
                          <button
                            type="button"
                            onClick={() => playTrack(track)}
                            className="flex items-center gap-3 flex-1 min-w-0 text-left cursor-pointer"
                          >
                            <div className="w-11 h-11 rounded-lg overflow-hidden bg-white/10 shrink-0">
                              <ArtworkImg
                                src={recent.image}
                                videoId={recent.videoId}
                                fallbackSrc="/queue/pfp.jpg"
                                alt={recent.trackName}
                                className="w-full h-full object-cover"
                              />
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className="text-xs sm:text-sm font-medium text-white truncate">
                                {recent.trackName}
                              </p>
                              <p className="text-[11px] text-white/55 truncate">
                                {recent.artistName}
                              </p>
                            </div>
                          </button>
                          <button
                            type="button"
                            onClick={() => toggleLike(track)}
                            className="p-1.5 rounded-lg text-white/55 hover:text-white cursor-pointer"
                          >
                            <Heart
                              size={15}
                              className={
                                likedTrackIds.has(recent.videoId)
                                  ? "fill-white text-white"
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
