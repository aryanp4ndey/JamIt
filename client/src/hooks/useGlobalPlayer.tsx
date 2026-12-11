"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { usePathname, useRouter } from "next/navigation";
import type { PlayerState, RecentTrack, Track } from "@/utils/types";
import { usePlayerState } from "@/hooks/usePlayerState";
import { usePlayerEngine } from "@/hooks/usePlayerEngine";
import { useAuth } from "@/hooks/useAuth";
import {
  getSoloSnapshot,
  isGuestActive,
  saveGuestRoom,
  saveSoloSnapshot,
  type SoloPlayerSnapshot,
} from "@/lib/guestStorage";
import { recordListeningPlay } from "@/lib/statsTracker";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

function toRecentTrack(track: Track): RecentTrack {
  return {
    videoId: track.videoId,
    source: track.source || (/^\d+$/.test(track.videoId) ? "jiosaavn" : "youtube"),
    trackName: track.name,
    artistName: track.artists?.map((a) => a.name).join(", ") || "Unknown Artist",
    image: track.image || "",
    playedAt: Date.now(),
  };
}

function appendRecent(prev: RecentTrack[], track: Track): RecentTrack[] {
  const entry = toRecentTrack(track);
  return [entry, ...prev.filter((r) => r.videoId !== entry.videoId)].slice(0, 30);
}

export interface GlobalPlayerContextType {
  nowPlaying: Track | null;
  lastSnapshot: SoloPlayerSnapshot | null;
  playerState: PlayerState;
  playing: boolean;
  activeVideoId: string | null;
  currentTime: number;
  duration: number;
  progress: number;
  volume: number;
  isMuted: boolean;
  queue: Track[];
  recentTracks: RecentTrack[];
  autoplay: boolean;
  shuffleEnabled: boolean;
  repeatMode: "off" | "all";
  crossfadeSec: 0 | 3 | 5;
  sleepTimerEndAt: number | null;
  sleepAtEndOfTrack: boolean;
  isExpanded: boolean;
  isRadioLoading: boolean;
  isStartingJam: boolean;

  setIsExpanded: (v: boolean) => void;
  playTrack: (track: Track) => void;
  playQueue: (tracks: Track[], startIndex?: number) => void;
  addToQueue: (track: Track) => void;
  removeFromQueue: (id: string) => void;
  clearQueue: () => void;
  togglePlayPause: () => void;
  skipNext: () => void;
  skipBack: () => void;
  seekTo: (sec: number) => void;
  handleVolume: (val: number) => void;
  toggleMute: () => void;
  toggleAutoplay: () => void;
  toggleShuffle: () => void;
  cycleRepeat: () => void;
  cycleCrossfade: () => void;
  setSleepTimer: (option: number | "end_of_track" | null) => void;
  resumeSnapshot: () => void;
  stopForRoom: () => void;
  startJamFromSolo: (roomName?: string) => Promise<void>;
}

const GlobalPlayerContext = createContext<GlobalPlayerContextType | undefined>(
  undefined,
);

export function GlobalPlayerProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { user } = useAuth();
  const isInRoom = Boolean(pathname?.startsWith("/room/"));

  const player = usePlayerState();

  const [queue, setQueue] = useState<Track[]>([]);
  const [recentTracks, setRecentTracks] = useState<RecentTrack[]>([]);
  const [autoplay, setAutoplay] = useState(true);
  const [shuffleEnabled, setShuffleEnabled] = useState(false);
  const [repeatMode, setRepeatMode] = useState<"off" | "all">("off");
  const [crossfadeSec, setCrossfadeSec] = useState<0 | 3 | 5>(3);
  const [sleepTimerEndAt, setSleepTimerEndAt] = useState<number | null>(null);
  const [sleepAtEndOfTrack, setSleepAtEndOfTrack] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const [isRadioLoading, setIsRadioLoading] = useState(false);
  const [isStartingJam, setIsStartingJam] = useState(false);
  const [lastSnapshot, setLastSnapshot] = useState<SoloPlayerSnapshot | null>(null);
  const [hydrated, setHydrated] = useState(false);

  const token =
    typeof window !== "undefined"
      ? localStorage.getItem("jamit_token") ?? undefined
      : undefined;

  const queueRef = useRef(queue);
  queueRef.current = queue;
  const recentRef = useRef(recentTracks);
  recentRef.current = recentTracks;
  const autoplayRef = useRef(autoplay);
  autoplayRef.current = autoplay;
  const shuffleRef = useRef(shuffleEnabled);
  shuffleRef.current = shuffleEnabled;
  const repeatRef = useRef(repeatMode);
  repeatRef.current = repeatMode;
  const crossfadeRef = useRef(crossfadeSec);
  crossfadeRef.current = crossfadeSec;
  const sleepAtEndRef = useRef(sleepAtEndOfTrack);
  sleepAtEndRef.current = sleepAtEndOfTrack;
  const nowPlayingRef = useRef(player.nowPlaying);
  nowPlayingRef.current = player.nowPlaying;
  const playingRef = useRef(player.playing);
  playingRef.current = player.playing;
  const isInRoomRef = useRef(isInRoom);
  isInRoomRef.current = isInRoom;

  const engineRef = useRef<ReturnType<typeof usePlayerEngine> | null>(null);
  const radioFetchedForRef = useRef<string | null>(null);
  const radioInFlightRef = useRef(false);

  // Hydrate persisted preferences & last snapshot once
  useEffect(() => {
    const snap = getSoloSnapshot();
    if (snap) {
      setLastSnapshot(snap);
      setQueue(snap.queue);
      setRecentTracks(snap.recentTracks);
      setAutoplay(snap.autoplay);
      setShuffleEnabled(snap.shuffleEnabled);
      setRepeatMode(snap.repeatMode);
      setCrossfadeSec(snap.crossfadeSec);
      player.handleVolume(snap.volume);
      if (snap.isMuted !== player.isMuted) {
        player.toggleMute();
      }
    }
    setHydrated(true);
    // Hydrate cross-device play history for signed-in users
    if (!isGuestActive()) {
      const authToken = localStorage.getItem("jamit_token");
      if (authToken) {
        fetch(`${API_URL}/api/stats/summary`, {
          headers: { Authorization: `Bearer ${authToken}` },
        })
          .then((r) => (r.ok ? r.json() : null))
          .then((data) => {
            if (Array.isArray(data?.recentPlays) && data.recentPlays.length > 0) {
              setRecentTracks((prev) => {
                const seen = new Set(prev.map((p) => p.videoId));
                const serverRecent: RecentTrack[] = data.recentPlays
                  .filter((rp: any) => rp?.videoId && !seen.has(rp.videoId))
                  .map((rp: any) => ({
                    videoId: rp.videoId,
                    source: rp.source || "youtube",
                    trackName: rp.trackName,
                    artistName: rp.artistName,
                    image: rp.image || "",
                    playedAt: new Date(rp.playedAt).getTime() || Date.now(),
                  }));
                return [...prev, ...serverRecent].slice(0, 30);
              });
            }
          })
          .catch(() => {});
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Persist snapshot whenever solo state updates
  useEffect(() => {
    if (!hydrated) return;
    if (!player.nowPlaying && !lastSnapshot?.nowPlaying) return;
    const snap: SoloPlayerSnapshot = {
      nowPlaying: player.nowPlaying ?? lastSnapshot?.nowPlaying ?? null,
      queue,
      recentTracks,
      autoplay,
      shuffleEnabled,
      repeatMode,
      crossfadeSec,
      volume: player.volume,
      isMuted: player.isMuted,
    };
    if (player.nowPlaying) {
      setLastSnapshot(snap);
    }
    saveSoloSnapshot(snap);
  }, [
    hydrated,
    player.nowPlaying,
    player.volume,
    player.isMuted,
    queue,
    recentTracks,
    autoplay,
    shuffleEnabled,
    repeatMode,
    crossfadeSec,
  ]);

  const fetchRadioFor = useCallback(async (seed: Track): Promise<Track[]> => {
    if (radioInFlightRef.current) return [];
    const authToken = localStorage.getItem("jamit_token");
    if (!authToken) return [];

    radioInFlightRef.current = true;
    setIsRadioLoading(true);
    try {
      const artist = seed.artists?.map((a) => a.name).join(", ") || "";
      const params = new URLSearchParams({
        videoId: seed.videoId,
        trackName: seed.name || "",
        artistName: artist,
      });
      const res = await fetch(`${API_URL}/api/radio?${params.toString()}`, {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (!res.ok) return [];
      const data = await res.json();
      const tracks: Track[] = Array.isArray(data.tracks) ? data.tracks : [];
      return tracks.filter((t) => t.videoId && t.videoId !== seed.videoId);
    } catch {
      return [];
    } finally {
      radioInFlightRef.current = false;
      setIsRadioLoading(false);
    }
  }, []);

  const advanceNext = useCallback(
    async (reason: "ended" | "skip") => {
      if (isInRoomRef.current) return;

      if (reason === "ended" && sleepAtEndRef.current) {
        setSleepAtEndOfTrack(false);
        player.pause();
        return;
      }

      const currentQueue = queueRef.current;
      const curTrack = nowPlayingRef.current;

      if (currentQueue.length > 0) {
        const pickIdx = shuffleRef.current
          ? Math.floor(Math.random() * currentQueue.length)
          : 0;
        const nextTrack = currentQueue[pickIdx];
        let remaining = currentQueue.filter((_, i) => i !== pickIdx);
        if (repeatRef.current === "all" && curTrack) {
          remaining = [...remaining, curTrack];
        }
        setQueue(remaining);
        if (curTrack && curTrack.videoId !== nextTrack.videoId) {
          setRecentTracks((prev) => appendRecent(prev, curTrack));
        }
        engineRef.current?.armCrossfade();
        player.playTrack(nextTrack, 0, true);
        return;
      }

      if (repeatRef.current === "all" && curTrack) {
        engineRef.current?.seekTo(0);
        player.playTrack(curTrack, 0, true);
        return;
      }

      if (autoplayRef.current && curTrack) {
        const radioTracks = await fetchRadioFor(curTrack);
        if (radioTracks.length > 0 && !isInRoomRef.current) {
          const [first, ...rest] = radioTracks;
          setRecentTracks((prev) => appendRecent(prev, curTrack));
          setQueue(rest.slice(0, 12));
          engineRef.current?.armCrossfade();
          player.playTrack(first, 0, true);
          return;
        }
      }

      player.pause();
    },
    [fetchRadioFor, player],
  );

  const onTrackEnd = useCallback(() => {
    advanceNext("ended");
  }, [advanceNext]);

  const engine = usePlayerEngine({
    token,
    nowPlaying: isInRoom ? null : player.nowPlaying,
    isPlaying: isInRoom ? false : player.playing,
    volume: player.volume,
    isMuted: player.isMuted,
    crossfadeSec,
    hasNextTrack: !sleepAtEndOfTrack && (queue.length > 0 || autoplay || repeatMode === "all"),
    pendingStartTimeRef: player.pendingStartTimeRef,
    onPlay: player.handlePlayEvent,
    onPause: player.handlePauseEvent,
    onTrackEnd,
  });
  engineRef.current = engine;

  // Prefetch next queued track AND auto-populate Radio when queue runs empty
  useEffect(() => {
    if (isInRoom || !player.nowPlaying) return;

    if (queue.length > 0) {
      engine.prefetchNextTrack(queue[0]);
      return;
    }

    if (autoplay && radioFetchedForRef.current !== player.nowPlaying.videoId) {
      const seed = player.nowPlaying;
      radioFetchedForRef.current = seed.videoId;
      fetchRadioFor(seed).then((tracks) => {
        if (isInRoomRef.current) return;
        if (nowPlayingRef.current?.videoId !== seed.videoId) return;
        if (queueRef.current.length > 0) return;
        if (tracks.length > 0) {
          const trimmed = tracks.slice(0, 10);
          setQueue(trimmed);
          engineRef.current?.prefetchNextTrack(trimmed[0]);
        }
      });
    }
  }, [isInRoom, player.nowPlaying, queue, autoplay, fetchRadioFor, engine]);

  // Sleep timer countdown
  useEffect(() => {
    if (!sleepTimerEndAt) return;
    const id = setInterval(() => {
      if (Date.now() >= sleepTimerEndAt) {
        setSleepTimerEndAt(null);
        player.pause();
      }
    }, 1000);
    return () => clearInterval(id);
  }, [sleepTimerEndAt, player]);

  const stopForRoom = useCallback(() => {
    if (nowPlayingRef.current) {
      const snap: SoloPlayerSnapshot = {
        nowPlaying: nowPlayingRef.current,
        queue: queueRef.current,
        recentTracks: recentRef.current,
        autoplay: autoplayRef.current,
        shuffleEnabled: shuffleRef.current,
        repeatMode: repeatRef.current,
        crossfadeSec: crossfadeRef.current,
        volume: player.volume,
        isMuted: player.isMuted,
      };
      setLastSnapshot(snap);
      saveSoloSnapshot(snap);
    }
    setIsExpanded(false);
    player.pause();
    player.setNowPlaying(null);
  }, [player]);

  // Auto-stop solo player whenever navigating into /room/[code]
  useEffect(() => {
    if (isInRoom && (player.nowPlaying || player.playing)) {
      stopForRoom();
    }
  }, [isInRoom, player.nowPlaying, player.playing, stopForRoom]);

  const playTrack = useCallback(
    (track: Track) => {
      const prev = nowPlayingRef.current;
      if (prev && prev.videoId !== track.videoId) {
        setRecentTracks((r) => appendRecent(r, prev));
        engineRef.current?.armCrossfade();
      }
      setQueue((q) => {
        const idx = q.findIndex((item) => item.videoId === track.videoId);
        return idx >= 0 ? q.filter((_, i) => i !== idx) : q;
      });
      radioFetchedForRef.current = null;
      player.playTrack(track, 0, true);
    },
    [player],
  );

  const playQueue = useCallback(
    (tracks: Track[], startIndex: number = 0) => {
      const valid = tracks.filter((t) => Boolean(t?.videoId));
      if (valid.length === 0) return;
      const idx = Math.max(0, Math.min(startIndex, valid.length - 1));
      const first = valid[idx];
      const rest = [...valid.slice(idx + 1), ...valid.slice(0, idx)];
      const prev = nowPlayingRef.current;
      if (prev && prev.videoId !== first.videoId) {
        setRecentTracks((r) => appendRecent(r, prev));
      }
      radioFetchedForRef.current = null;
      setQueue(rest);
      player.playTrack(first, 0, true);
    },
    [player],
  );

  const addToQueue = useCallback((track: Track) => {
    if (!track?.videoId) return;
    if (!nowPlayingRef.current) {
      radioFetchedForRef.current = null;
      player.playTrack(track, 0, true);
      return;
    }
    setQueue((prev) => {
      if (prev.some((t) => t.videoId === track.videoId)) return prev;
      return [...prev, track];
    });
  }, [player]);

  const removeFromQueue = useCallback((idOrVideoId: string) => {
    setQueue((prev) =>
      prev.filter((t) => t.id !== idOrVideoId && t.videoId !== idOrVideoId),
    );
  }, []);

  const clearQueue = useCallback(() => {
    setQueue([]);
  }, []);

  const skipNext = useCallback(() => {
    advanceNext("skip");
  }, [advanceNext]);

  const skipBack = useCallback(() => {
    if (engine.currentTime > 3) {
      engine.seekTo(0);
      return;
    }
    const last = recentRef.current[0];
    if (last) {
      const cur = nowPlayingRef.current;
      if (cur) {
        setQueue((q) => [cur, ...q.filter((t) => t.videoId !== cur.videoId)]);
      }
      setRecentTracks((prev) => prev.slice(1));
      player.playTrack(
        {
          id: last.videoId,
          source: last.source ?? "youtube",
          videoId: last.videoId,
          name: last.trackName,
          artists: [{ name: last.artistName }],
          album: { name: "" },
          image: last.image,
          duration_ms: 0,
          explicit: false,
        },
        0,
        true,
      );
      return;
    }
    engine.seekTo(0);
  }, [engine, player]);

  const resumeSnapshot = useCallback(() => {
    const snap = lastSnapshot ?? getSoloSnapshot();
    if (!snap?.nowPlaying) return;
    setQueue(snap.queue || []);
    player.playTrack(snap.nowPlaying, 0, true);
  }, [lastSnapshot, player]);

  const toggleAutoplay = useCallback(() => setAutoplay((a) => !a), []);
  const toggleShuffle = useCallback(() => setShuffleEnabled((s) => !s), []);
  const cycleRepeat = useCallback(
    () => setRepeatMode((r) => (r === "off" ? "all" : "off")),
    [],
  );
  const cycleCrossfade = useCallback(
    () => setCrossfadeSec((c) => (c === 0 ? 3 : c === 3 ? 5 : 0)),
    [],
  );
  const setSleepTimer = useCallback(
    (option: number | "end_of_track" | null) => {
      if (option === null) {
        setSleepTimerEndAt(null);
        setSleepAtEndOfTrack(false);
        return;
      }
      if (option === "end_of_track") {
        setSleepTimerEndAt(null);
        setSleepAtEndOfTrack(true);
        return;
      }
      setSleepAtEndOfTrack(false);
      setSleepTimerEndAt(Date.now() + option * 60_000);
    },
    [],
  );

  const skipNextRef = useRef(skipNext);
  skipNextRef.current = skipNext;
  const skipBackRef = useRef(skipBack);
  skipBackRef.current = skipBack;

  // Wire full OS lockscreen / notification MediaSession handlers & position sync for Solo mode
  useEffect(() => {
    if (isInRoom) return;
    player.mediaSessionCbsRef.current = {
      onNext: skipNext,
      onPrev: skipBack,
      onSeekTo: (time) => engine.seekTo(time),
      onSeekForward: () => engine.seekTo(engine.currentTime + 10),
      onSeekBackward: () => engine.seekTo(Math.max(0, engine.currentTime - 10)),
    };

    if (typeof navigator === "undefined" || !("mediaSession" in navigator)) return;
    try {
      navigator.mediaSession.setActionHandler("play", () => player.play());
      navigator.mediaSession.setActionHandler("pause", () => player.pause());
      navigator.mediaSession.setActionHandler("previoustrack", () =>
        skipBackRef.current(),
      );
      navigator.mediaSession.setActionHandler("nexttrack", () =>
        skipNextRef.current(),
      );
      navigator.mediaSession.setActionHandler("seekbackward", () => {
        const cur = engineRef.current?.currentTime ?? 0;
        engineRef.current?.seekTo(Math.max(0, cur - 10));
      });
      navigator.mediaSession.setActionHandler("seekforward", () => {
        const cur = engineRef.current?.currentTime ?? 0;
        const dur = engineRef.current?.duration ?? 0;
        engineRef.current?.seekTo(dur > 0 ? Math.min(dur, cur + 10) : cur + 10);
      });
      navigator.mediaSession.setActionHandler("seekto", (details) => {
        if (details.seekTime != null) {
          engineRef.current?.seekTo(details.seekTime);
        }
      });
    } catch {}
  }, [isInRoom, player, skipNext, skipBack, engine]);

  useEffect(() => {
    if (isInRoom || !player.nowPlaying) return;
    if (typeof navigator === "undefined" || !("mediaSession" in navigator)) return;
    const id = setInterval(() => {
      const dur = engineRef.current?.duration ?? 0;
      const cur = engineRef.current?.currentTime ?? 0;
      if (dur <= 0) return;
      try {
        navigator.mediaSession.setPositionState({
          duration: dur,
          playbackRate: 1,
          position: Math.min(dur, Math.max(0, cur)),
        });
      } catch {}
    }, 1000);
    return () => clearInterval(id);
  }, [isInRoom, player.nowPlaying]);

  const loggedPlayRef = useRef<string | null>(null);
  useEffect(() => {
    if (isInRoom || !player.nowPlaying?.videoId || player.playerState !== "playing") return;
    const track = player.nowPlaying;
    const key = track.videoId;
    if (loggedPlayRef.current === key) return;
    const timer = window.setTimeout(() => {
      if (nowPlayingRef.current?.videoId !== key) return;
      loggedPlayRef.current = key;
      recordListeningPlay(track, "solo", engineRef.current?.duration ? engineRef.current.duration * 1000 : track.duration_ms);
    }, 5000);
    return () => window.clearTimeout(timer);
  }, [isInRoom, player.nowPlaying, player.playerState]);

  const startJamFromSolo = useCallback(
    async (roomName?: string) => {
      if (isStartingJam) return;
      const authToken = localStorage.getItem("jamit_token");
      if (!authToken) {
        router.push("/browse");
        return;
      }
      setIsStartingJam(true);
      try {
        const cur = nowPlayingRef.current ?? lastSnapshot?.nowPlaying ?? null;
        const curQueue = nowPlayingRef.current
          ? queueRef.current
          : lastSnapshot?.queue ?? [];
        const defaultName = cur
          ? `${cur.name.slice(0, 24)} Jam`
          : `${user?.name?.split(" ")[0] || "My"}'s Jam`;

        const payload: Record<string, any> = {
          name: (roomName?.trim() || defaultName).slice(0, 60),
          queue: curQueue.slice(0, 50),
        };
        if (cur) {
          payload.initialTrack = {
            videoId: cur.videoId,
            source: cur.source || "youtube",
            trackName: cur.name,
            artistName: cur.artists?.map((a) => a.name).join(", ") || "Unknown",
            image: cur.image || "",
            currentTime: nowPlayingRef.current ? engine.currentTime : 0,
            isPlaying: nowPlayingRef.current ? playingRef.current : true,
          };
        }

        const res = await fetch(`${API_URL}/api/rooms`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify(payload),
        });
        const data = await res.json();
        if (res.ok && data.room?.code) {
          if (isGuestActive()) {
            saveGuestRoom({
              id: data.room.id,
              code: data.room.code,
              name: data.room.name,
              hostId: data.room.hostId || user?.id || "guest",
              hostName: data.room.hostName || user?.name || "Guest",
              isActive: true,
              createdAt: data.room.createdAt || new Date().toISOString(),
            });
          }
          stopForRoom();
          router.push(`/room/${data.room.code}`);
        }
      } catch {
      } finally {
        setIsStartingJam(false);
      }
    },
    [isStartingJam, lastSnapshot, user, engine.currentTime, stopForRoom, router],
  );

  return (
    <GlobalPlayerContext.Provider
      value={{
        nowPlaying: player.nowPlaying,
        lastSnapshot,
        playerState: player.playerState,
        playing: player.playing,
        activeVideoId: player.activeVideoId,
        currentTime: engine.currentTime,
        duration: engine.duration,
        progress: engine.progress,
        volume: player.volume,
        isMuted: player.isMuted,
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
        playQueue,
        addToQueue,
        removeFromQueue,
        clearQueue,
        togglePlayPause: player.togglePlayPause,
        skipNext,
        skipBack,
        seekTo: engine.seekTo,
        handleVolume: player.handleVolume,
        toggleMute: player.toggleMute,
        toggleAutoplay,
        toggleShuffle,
        cycleRepeat,
        cycleCrossfade,
        setSleepTimer,
        resumeSnapshot,
        stopForRoom,
        startJamFromSolo,
      }}
    >
      {children}
    </GlobalPlayerContext.Provider>
  );
}

export function useGlobalPlayer() {
  const ctx = useContext(GlobalPlayerContext);
  if (!ctx) {
    throw new Error("useGlobalPlayer must be used within GlobalPlayerProvider");
  }
  return ctx;
}
