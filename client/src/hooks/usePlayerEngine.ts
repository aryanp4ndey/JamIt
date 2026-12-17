"use client";
import { useEffect, useRef, useState, useCallback } from "react";
import { Track } from "@/utils/types";
import { resolveTrackSource } from "@/utils/ytdl";

function getArtistHint(track: Track | null | undefined): string {
  if (!track?.artists?.length) return "";
  return track.artists
    .map((a) => a?.name?.trim() || "")
    .filter((name) => name.length > 0 && !/^(unknown|unknown artist|various artists)$/i.test(name))
    .join(", ");
}

interface PlayerEngineConfig {
  token?: string;
  nowPlaying: Track | null;
  isPlaying: boolean;
  volume: number;
  isMuted: boolean;
  crossfadeSec?: number;
  hasNextTrack?: boolean;
  pendingStartTimeRef: React.MutableRefObject<number>;
  onPlay: () => void;
  onPause: () => void;
  onTrackEnd: () => void;
}

export interface PlayerEngineResult {
  mode: "idle" | "resolving" | "audio" | "youtube";
  currentTime: number;
  duration: number;
  progress: number;
  audioRef: React.RefObject<HTMLAudioElement | null>;
  seekTo: (time: number) => void;
  cacheResolvedUrl: (videoId: string, url: string) => void;
  preloadAudioData: (url: string) => void;
  prefetchNextTrack: (track: Track) => void;
  armCrossfade: () => void;
}

declare global {
  interface Window {
    YT: any;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let playerCounter = 0;
const STALE_THRESHOLD_MS = 30 * 60 * 1000;
const YT_POLL_MS = 250;
const AUDIO_POLL_MS = 250;

function createSilentWavUrl(): string {
  const sampleRate = 8000;
  const numSamples = 4000; // 0.5s 16-bit mono PCM silence
  const dataBytes = numSamples * 2;
  const buffer = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buffer);
  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i));
  };
  writeStr(0, "RIFF");
  view.setUint32(4, 36 + dataBytes, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, "data");
  view.setUint32(40, dataBytes, true);
  return URL.createObjectURL(new Blob([buffer], { type: "audio/wav" }));
}

export function usePlayerEngine(config: PlayerEngineConfig): PlayerEngineResult {
  const configRef = useRef(config);
  configRef.current = config;

  const [mode, setMode] = useState<"idle" | "resolving" | "audio" | "youtube">("idle");
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [progress, setProgress] = useState(0);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audio2Ref = useRef<HTMLAudioElement | null>(null);
  const keepaliveRef = useRef<HTMLAudioElement | null>(null);
  const keepaliveUrlRef = useRef<string | null>(null);
  const keepaliveUnlockedRef = useRef(false);
  const primaryUnlockedRef = useRef(false);
  const secondaryUnlockedRef = useRef(false);
  const awaitingGesturePlayRef = useRef(false);
  const isCrossfadeStartingRef = useRef(false);
  const activeAudioRef = useRef<"a" | "b">("a");
  const playerRef = useRef<any>(null);
  const apiReadyRef = useRef(false);
  const containerIdRef = useRef(`yt-player-${++playerCounter}`);

  const lastVideoIdRef = useRef<string | null>(null);
  const lastModeRef = useRef<"idle" | "resolving" | "audio" | "youtube">("idle");
  const progressIntRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const abortCountRef = useRef(0);
  const resolveAbortRef = useRef<AbortController | null>(null);
  const prefetchAbortRef = useRef<AbortController | null>(null);
  const stopCountRef = useRef(0);
  const endedSentRef = useRef(false);
  const youtubeErrorRef = useRef(false);
  const suppressCallbacksRef = useRef(false);
  const trackStartWallRef = useRef(0);
  const trackDurationMsRef = useRef(0);
  const currentTimeRef = useRef(0);
  const pauseStartRef = useRef(0);
  const totalPausedRef = useRef(0);

  const resolvedUrlsRef = useRef(new Map<string, string>());
  const resolvedTimestampsRef = useRef(new Map<string, number>());
  const fallbackUrlsRef = useRef(new Map<string, string>());
  const resolvedYoutubeRef = useRef(new Set<string>());
  const crossfadeArmedRef = useRef(false);
  const crossfadeFromRef = useRef<{ audio: HTMLAudioElement; sec: number } | null>(null);
  const crossfadeIntRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const isCrossfadingRef = useRef(false);

  function buildStreamingUrl(url: string): string {
    if (url.startsWith("http://") || url.startsWith("https://")) return url;
    const token = configRef.current.token;
    const base = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";
    return `${base}${url}${token ? `?token=${encodeURIComponent(token)}` : ""}`;
  }

  function getActiveAudio(): HTMLAudioElement | null {
    return activeAudioRef.current === "a" ? audioRef.current : audio2Ref.current;
  }

  function getInactiveAudio(): HTMLAudioElement | null {
    return activeAudioRef.current === "a" ? audio2Ref.current : audioRef.current;
  }

  const cancelCrossfade = useCallback(() => {
    if (crossfadeIntRef.current) {
      clearInterval(crossfadeIntRef.current);
      crossfadeIntRef.current = null;
    }
    const fading = crossfadeFromRef.current?.audio;
    if (fading) {
      fading.pause();
    }
    crossfadeFromRef.current = null;
    isCrossfadingRef.current = false;
  }, []);

  const startYTRef = useRef<(videoId: string, startTime: number) => void>(() => {});
  const startAudioRef = useRef<(url: string, startTime: number) => void>(() => {});

  const startKeepalive = useCallback(() => {
    const ka = keepaliveRef.current;
    if (!ka || !configRef.current.isPlaying) return;
    try {
      ka.volume = 0.005;
      if (ka.paused) {
        ka.play().catch(() => {});
      }
    } catch {}
  }, []);

  const stopKeepalive = useCallback(() => {
    const ka = keepaliveRef.current;
    if (!ka) return;
    try {
      if (!ka.paused) ka.pause();
    } catch {}
  }, []);

  // ── Audio elements lifecycle ──
  useEffect(() => {
    const makeAudio = () => {
      const el = new Audio();
      el.preload = "auto";
      el.setAttribute("playsinline", "true");
      (el as any).playsInline = true;
      el.style.display = "none";
      document.body.appendChild(el);

      const guard = (fn: () => void) => () => {
        const expected = el === audioRef.current ? "a" : "b";
        if (activeAudioRef.current !== expected) return;
        if (suppressCallbacksRef.current) return;
        if (lastModeRef.current !== "audio") return;
        fn();
      };

      const isSilentKeepalive = () => Boolean(keepaliveUrlRef.current && el.src === keepaliveUrlRef.current);

      el.onplay = guard(() => {
        if (isSilentKeepalive()) return;
        awaitingGesturePlayRef.current = false;
        stopKeepalive();
        configRef.current.onPlay();
      });
      el.onpause = guard(() => {
        if (isSilentKeepalive()) return;
        configRef.current.onPause();
      });
      el.onended = guard(() => {
        if (isSilentKeepalive()) return;
        if (!endedSentRef.current && !youtubeErrorRef.current) {
          endedSentRef.current = true;
          configRef.current.onTrackEnd();
        }
      });
      el.onerror = guard(() => {
        if (isSilentKeepalive()) return;
        el.pause();
        const vid = lastVideoIdRef.current;
        const fallbackRel = vid ? fallbackUrlsRef.current.get(vid) : undefined;
        if (vid && fallbackRel) {
          fallbackUrlsRef.current.delete(vid);
          resolvedUrlsRef.current.set(vid, fallbackRel);
          resolvedTimestampsRef.current.set(vid, Date.now());
          const resumeAt = el.currentTime > 0.5 ? el.currentTime : currentTimeRef.current;
          startAudioRef.current(fallbackRel, resumeAt);
          return;
        }
        if (vid && /^[a-zA-Z0-9_-]{11}$/.test(vid) && !resolvedYoutubeRef.current.has(vid)) {
          resolvedYoutubeRef.current.add(vid);
          resolvedUrlsRef.current.delete(vid);
          startYTRef.current(vid, currentTimeRef.current);
          return;
        }
        if (!endedSentRef.current && !youtubeErrorRef.current) {
          endedSentRef.current = true;
          configRef.current.onTrackEnd();
        }
      });

      return el;
    };

    const elA = makeAudio();
    const elB = makeAudio();

    const silentUrl = createSilentWavUrl();
    keepaliveUrlRef.current = silentUrl;
    const ka = new Audio();
    ka.src = silentUrl;
    ka.loop = true;
    ka.volume = 0.005;
    ka.preload = "auto";
    ka.setAttribute("playsinline", "true");
    (ka as any).playsInline = true;
    ka.style.display = "none";
    document.body.appendChild(ka);
    keepaliveRef.current = ka;

    audioRef.current = elA;
    audio2Ref.current = elB;
    activeAudioRef.current = "a";

    const onTimeUpdateA = () => {
      if (activeAudioRef.current !== "a") return;
      if (lastModeRef.current !== "audio") return;
      try {
        const cur = elA.currentTime;
        const dur = elA.duration || 0;
        setCurrentTime(cur);
        currentTimeRef.current = cur;
        setDuration(dur);
        if (dur > 0) setProgress((cur / dur) * 100);
      } catch {}
    };
    elA.addEventListener("timeupdate", onTimeUpdateA);

    const onTimeUpdateB = () => {
      if (activeAudioRef.current !== "b") return;
      if (lastModeRef.current !== "audio") return;
      try {
        const cur = elB.currentTime;
        const dur = elB.duration || 0;
        setCurrentTime(cur);
        currentTimeRef.current = cur;
        setDuration(dur);
        if (dur > 0) setProgress((cur / dur) * 100);
      } catch {}
    };
    elB.addEventListener("timeupdate", onTimeUpdateB);

    return () => {
      elA.removeEventListener("timeupdate", onTimeUpdateA);
      elA.onplay = null;
      elA.onpause = null;
      elA.onended = null;
      elA.onerror = null;
      elA.pause();
      elA.src = "";
      document.body.removeChild(elA);

      elB.removeEventListener("timeupdate", onTimeUpdateB);
      elB.onplay = null;
      elB.onpause = null;
      elB.onended = null;
      elB.onerror = null;
      elB.pause();
      elB.src = "";
      document.body.removeChild(elB);

      audioRef.current = null;
      audio2Ref.current = null;

      ka.pause();
      ka.src = "";
      document.body.removeChild(ka);
      keepaliveRef.current = null;
      if (keepaliveUrlRef.current) {
        URL.revokeObjectURL(keepaliveUrlRef.current);
        keepaliveUrlRef.current = null;
      }
    };
  }, [stopKeepalive]);

  // ── YouTube IFrame API script ──
  useEffect(() => {
    if (window.YT?.Player) { apiReadyRef.current = true; return; }
    const tag = document.createElement("script");
    tag.src = "https://www.youtube.com/iframe_api";
    document.head.appendChild(tag);
    window.onYouTubeIframeAPIReady = () => { apiReadyRef.current = true; };
  }, []);

  // ── YouTube IFrame container div ──
  useEffect(() => {
    const div = document.createElement("div");
    div.id = containerIdRef.current;
    div.style.cssText = "position:fixed;top:-9999px;left:-9999px;width:1px;height:1px;opacity:0;pointer-events:none";
    document.body.appendChild(div);
    return () => { div.remove(); };
  }, []);

  // ── Safe audio play (calls play immediately to keep Android/Samsung background audio focus) ──
  const unlockMediaElement = useCallback((
    el: HTMLAudioElement | null,
    flagRef: { current: boolean },
    pauseWhenDone = true,
  ) => {
    if (!el || flagRef.current) return;
    const silentUrl = keepaliveUrlRef.current;
    if (!silentUrl) return;
    if (typeof document !== "undefined" && document.hidden) return;

    flagRef.current = true;
    const rawSrc = el.getAttribute("src");
    // Only prime with silent WAV if no real track URL is loaded yet.
    if (!rawSrc || el.src === silentUrl) {
      el.muted = false;
      el.volume = 0.001;
      if (el.src !== silentUrl) {
        el.src = silentUrl;
      }
      el.play().then(() => {
        // Keep the unlocked element intact without removeAttribute("src") or .load(); don't pause if a real track replaced it.
        if (pauseWhenDone && el.src === silentUrl) {
          el.pause();
        }
      }).catch((err: DOMException) => {
        if (err?.name !== "AbortError") {
          flagRef.current = false;
        }
      });
    }
  }, []);

  // Synchronously unlock audio elements on user gestures for iOS Safari / iOS PWA,
  // and resume playback after click handlers if an earlier async play() hit NotAllowedError.
  useEffect(() => {
    const onGestureUnlock = () => {
      unlockMediaElement(audioRef.current, primaryUnlockedRef, true);
      unlockMediaElement(audio2Ref.current, secondaryUnlockedRef, true);
      unlockMediaElement(keepaliveRef.current, keepaliveUnlockedRef, lastModeRef.current !== "youtube");
    };

    const onGestureResume = () => {
      if (!awaitingGesturePlayRef.current) return;
      const active = activeAudioRef.current === "b" ? audio2Ref.current : audioRef.current;
      if (!active || !active.getAttribute("src") || !configRef.current.isPlaying) return;
      awaitingGesturePlayRef.current = false;
      primaryUnlockedRef.current = true;
      active.muted = false;
      active.volume = configRef.current.isMuted ? 0 : configRef.current.volume / 100;
      active.play().catch((err: DOMException) => {
        if (err?.name === "NotAllowedError") {
          awaitingGesturePlayRef.current = true;
          primaryUnlockedRef.current = false;
          configRef.current.onPause();
        }
      });
    };

    const unlockEvents = ["touchstart", "pointerdown", "mousedown", "keydown"] as const;
    unlockEvents.forEach((evt) => window.addEventListener(evt, onGestureUnlock, { capture: true, passive: true }));
    window.addEventListener("click", onGestureResume, { capture: false });
    window.addEventListener("keydown", onGestureResume, { capture: false });
    return () => {
      unlockEvents.forEach((evt) => window.removeEventListener(evt, onGestureUnlock, { capture: true }));
      window.removeEventListener("click", onGestureResume, { capture: false });
      window.removeEventListener("keydown", onGestureResume, { capture: false });
    };
  }, [unlockMediaElement]);

  const safePlay = useCallback((audio: HTMLAudioElement) => {
    if (!audio.getAttribute("src") || audio.src === "") { return Promise.resolve(); }

    unlockMediaElement(keepaliveRef.current, keepaliveUnlockedRef, lastModeRef.current !== "youtube");
    if (audio !== audio2Ref.current) {
      unlockMediaElement(audio2Ref.current, secondaryUnlockedRef, true);
    }

    audio.volume = configRef.current.isMuted ? 0 : configRef.current.volume / 100;
    return audio.play().catch((err: DOMException) => {
      if (err.name === "AbortError") {
        abortCountRef.current++;
        return;
      }
      if (err.name === "NotAllowedError") {
        // Fallback to primary element (elA) if secondary crossfade element lacks background gesture activation
        const primary = audioRef.current;
        if (primary && audio !== primary && audio.getAttribute("src")) {
          activeAudioRef.current = "a";
          primary.muted = false;
          primary.preload = "auto";
          if (primary.src !== audio.src) {
            primary.src = audio.src;
            primary.load();
          }
          primary.volume = configRef.current.isMuted ? 0 : configRef.current.volume / 100;
          return primary.play().catch((primaryErr: DOMException) => {
            if (primaryErr?.name === "NotAllowedError") {
              awaitingGesturePlayRef.current = true;
              primaryUnlockedRef.current = false;
              configRef.current.onPause();
            }
          });
        }
        awaitingGesturePlayRef.current = true;
        if (audio === audioRef.current) {
          primaryUnlockedRef.current = false;
        } else if (audio === audio2Ref.current) {
          secondaryUnlockedRef.current = false;
        }
        configRef.current.onPause();
        return;
      }
      abortCountRef.current = 0;

      const vid = lastVideoIdRef.current;
      const fallbackRel = vid ? fallbackUrlsRef.current.get(vid) : undefined;
      if (vid && fallbackRel) {
        fallbackUrlsRef.current.delete(vid);
        resolvedUrlsRef.current.set(vid, fallbackRel);
        resolvedTimestampsRef.current.set(vid, Date.now());
        const resumeAt = audio.currentTime > 0.5 ? audio.currentTime : currentTimeRef.current;
        startAudioRef.current(fallbackRel, resumeAt);
        return;
      }
      if (vid && /^[a-zA-Z0-9_-]{11}$/.test(vid) && !resolvedYoutubeRef.current.has(vid)) {
        resolvedYoutubeRef.current.add(vid);
        resolvedUrlsRef.current.delete(vid);
        startYTRef.current(vid, currentTimeRef.current);
      }
    });
  }, [unlockMediaElement]);

  // ── Cleanup current audio (keep element alive for overlap) ──
  const cleanupCurrentAudio = useCallback(() => {
    if (progressIntRef.current) { clearInterval(progressIntRef.current); progressIntRef.current = null; }
    if (playerRef.current) { try { playerRef.current.destroy(); } catch {} playerRef.current = null; }
    lastModeRef.current = "idle";
  }, []);

  // ── Stop both engines (full teardown) ──
  const stopBothRef = useRef<() => void>(() => {});
  stopBothRef.current = () => {
    resolveAbortRef.current?.abort();
    resolveAbortRef.current = new AbortController();
    suppressCallbacksRef.current = true;
    cancelCrossfade();
    cleanupCurrentAudio();
    awaitingGesturePlayRef.current = false;
    const a1 = audioRef.current;
    if (a1) { a1.pause(); a1.src = ""; a1.load(); primaryUnlockedRef.current = false; }
    const a2 = audio2Ref.current;
    if (a2) { a2.pause(); a2.src = ""; a2.load(); secondaryUnlockedRef.current = false; }
  };

  // ── YT progress polling ──
  const startYTProgress = useCallback(() => {
    if (progressIntRef.current) clearInterval(progressIntRef.current);
    progressIntRef.current = setInterval(() => {
      if (lastModeRef.current !== "youtube" || !playerRef.current) return;
      const cur = playerRef.current.getCurrentTime?.() ?? 0;
      const dur = playerRef.current.getDuration?.() ?? 0;
      setCurrentTime(cur);
      currentTimeRef.current = cur;
      setDuration(dur);
      setProgress(dur > 0 ? (cur / dur) * 100 : 0);
      if (dur > 0 && configRef.current.isPlaying) {
        const state = playerRef.current.getPlayerState?.();
        if (state !== undefined
            && state !== window.YT.PlayerState.PLAYING
            && state !== window.YT.PlayerState.ENDED) {
          playerRef.current.playVideo?.();
        }
      }
      if (dur > 0 && cur >= dur - 1 && !endedSentRef.current && !youtubeErrorRef.current) {
        endedSentRef.current = true;
        configRef.current.onTrackEnd();
        return;
      }
      if (!configRef.current.isPlaying) return;
      const currentPause = pauseStartRef.current > 0 ? Date.now() - pauseStartRef.current : 0;
      const wallElapsed = Date.now() - trackStartWallRef.current - totalPausedRef.current - currentPause;
      const wallDur = trackDurationMsRef.current;
      if (wallDur > 0 && wallElapsed >= wallDur - 1000 && !endedSentRef.current && !youtubeErrorRef.current) {
        endedSentRef.current = true;
        configRef.current.onTrackEnd();
      }
    }, YT_POLL_MS);
  }, []);

  // ── Start audio playback (equal-power crossfade when armed in foreground, single-element in bg) ──
  const startAudio = useCallback((url: string, startTime: number) => {
    cleanupCurrentAudio();

    suppressCallbacksRef.current = false;
    endedSentRef.current = false;
    setMode("audio");
    lastModeRef.current = "audio";

    const streamingUrl = buildStreamingUrl(url);
    const pendingFade = crossfadeFromRef.current;
    const getTargetVolume = () => (configRef.current.isMuted ? 0 : configRef.current.volume / 100);

    if (
      pendingFade &&
      !pendingFade.audio.paused &&
      pendingFade.sec > 0 &&
      typeof document !== "undefined" &&
      !document.hidden
    ) {
      const nextSlot = pendingFade.audio === audioRef.current ? "b" : "a";
      const incoming = nextSlot === "a" ? audioRef.current : audio2Ref.current;
      if (incoming) {
        activeAudioRef.current = nextSlot;
        incoming.muted = false;
        incoming.preload = "auto";
        if (incoming.src !== streamingUrl) {
          incoming.src = streamingUrl;
          incoming.load();
        }
        incoming.volume = 0;

        const onLoaded = () => {
          incoming.removeEventListener("loadedmetadata", onLoaded);
          if (startTime > 0 && Math.abs(incoming.currentTime - startTime) > 0.5) {
            incoming.currentTime = startTime;
          }
        };
        incoming.addEventListener("loadedmetadata", onLoaded);

        const durationMs = pendingFade.sec * 1000;
        isCrossfadingRef.current = true;
        isCrossfadeStartingRef.current = true;
        if (crossfadeIntRef.current) clearInterval(crossfadeIntRef.current);

        incoming.play().then(() => {
          isCrossfadeStartingRef.current = false;
          const startedAt = Date.now();
          startAudioProgress(lastVideoIdRef.current ?? "");
          crossfadeIntRef.current = setInterval(() => {
            const p = Math.min(1, (Date.now() - startedAt) / durationMs);
            const targetVol = getTargetVolume();
            try {
              pendingFade.audio.volume = targetVol * Math.cos((p * Math.PI) / 2);
              incoming.volume = targetVol * Math.sin((p * Math.PI) / 2);
            } catch {}

            if (p >= 1) {
              if (crossfadeIntRef.current) {
                clearInterval(crossfadeIntRef.current);
                crossfadeIntRef.current = null;
              }
              try {
                pendingFade.audio.pause();
                pendingFade.audio.volume = targetVol;
                incoming.volume = targetVol;
              } catch {}
              crossfadeFromRef.current = null;
              isCrossfadingRef.current = false;
            }
          }, 50);
        }).catch(() => {
          isCrossfadeStartingRef.current = false;
          // Fallback to active unlocked element if browser blocks play on incoming
          cancelCrossfade();
          try {
            pendingFade.audio.pause();
          } catch {}
          activeAudioRef.current = pendingFade.audio === audioRef.current ? "a" : "b";
          const fallbackEl = pendingFade.audio;
          fallbackEl.muted = false;
          fallbackEl.preload = "auto";
          fallbackEl.src = streamingUrl;
          fallbackEl.volume = getTargetVolume();
          if (configRef.current.isPlaying) {
            safePlay(fallbackEl)?.then(() => startAudioProgress(lastVideoIdRef.current ?? ""));
          } else {
            startAudioProgress(lastVideoIdRef.current ?? "");
          }
        });
        abortCountRef.current = 0;
        return;
      }
    }

    crossfadeFromRef.current = null;
    isCrossfadingRef.current = false;

    const inactiveSlot = activeAudioRef.current === "a" ? "b" : "a";
    const inactiveEl = inactiveSlot === "a" ? audioRef.current : audio2Ref.current;
    const prevActiveEl = getActiveAudio();
    if (inactiveEl && inactiveEl.src === streamingUrl && inactiveEl.readyState >= 2) {
      if (prevActiveEl && prevActiveEl !== inactiveEl) {
        try {
          prevActiveEl.pause();
          prevActiveEl.removeAttribute("src");
          prevActiveEl.load();
        } catch {}
      }
      activeAudioRef.current = inactiveSlot;
      inactiveEl.muted = false;
      inactiveEl.preload = "auto";
      inactiveEl.volume = getTargetVolume();
      if (startTime > 0 && Math.abs(inactiveEl.currentTime - startTime) > 0.5) {
        inactiveEl.currentTime = startTime;
      }
      if (configRef.current.isPlaying) {
        safePlay(inactiveEl)?.then(() => startAudioProgress(lastVideoIdRef.current ?? ""));
      } else {
        startAudioProgress(lastVideoIdRef.current ?? "");
      }
      abortCountRef.current = 0;
      return;
    }

    const target = getActiveAudio();
    if (!target) { return; }
    target.muted = false;
    target.preload = "auto";
    if (target.src !== streamingUrl) {
      target.src = streamingUrl;
      target.load();
    }
    target.volume = getTargetVolume();

    const onLoaded = () => {
      target.removeEventListener("loadedmetadata", onLoaded);
      if (startTime > 0 && Math.abs(target.currentTime - startTime) > 0.5) {
        target.currentTime = startTime;
      }
    };
    target.addEventListener("loadedmetadata", onLoaded);

    if (configRef.current.isPlaying) {
      safePlay(target)?.then(() => startAudioProgress(lastVideoIdRef.current ?? ""));
    } else {
      startAudioProgress(lastVideoIdRef.current ?? "");
    }
    abortCountRef.current = 0;
  }, [safePlay, cleanupCurrentAudio, cancelCrossfade]);
  startAudioRef.current = startAudio;

  // ── Audio progress polling ──
  const startAudioProgress = useCallback((expectedVideoId: string) => {
    if (progressIntRef.current) clearInterval(progressIntRef.current);
    progressIntRef.current = setInterval(() => {
      if (lastVideoIdRef.current !== expectedVideoId) {
        clearInterval(progressIntRef.current!);
        progressIntRef.current = null;
        return;
      }
      try {
        const a = getActiveAudio();
        if (!a || !a.src || a.src === "" || a.readyState < 2 || isNaN(a.duration)) {
          return;
        }
        if (a.paused) {
          if (configRef.current.isPlaying && !awaitingGesturePlayRef.current) safePlay(a);
          return;
        }
        const cur = a.currentTime;
        const dur = a.duration || 0;
        setCurrentTime(cur);
        currentTimeRef.current = cur;
        setDuration(dur);
        if (dur > 0) setProgress((cur / dur) * 100);
        const fadeSec = configRef.current.crossfadeSec ?? 0;
        const canEarlyFade =
          Boolean(configRef.current.hasNextTrack) &&
          fadeSec > 0 &&
          dur > fadeSec + 6 &&
          typeof document !== "undefined" &&
          !document.hidden;
        const leadSec = canEarlyFade ? fadeSec + 0.35 : 1;
        if (dur > 0 && cur >= dur - leadSec && !endedSentRef.current && !youtubeErrorRef.current) {
          endedSentRef.current = true;
          if (canEarlyFade) crossfadeArmedRef.current = true;
          configRef.current.onTrackEnd();
          return;
        }
        if (!configRef.current.isPlaying) return;
        const currentPause = pauseStartRef.current > 0 ? Date.now() - pauseStartRef.current : 0;
        const wallElapsed = Date.now() - trackStartWallRef.current - totalPausedRef.current - currentPause;
        const wallDur = trackDurationMsRef.current;
        if (wallDur > 0 && wallElapsed >= wallDur - 1000 && !endedSentRef.current && !youtubeErrorRef.current) {
          endedSentRef.current = true;
          configRef.current.onTrackEnd();
        }
      } catch {}
    }, AUDIO_POLL_MS);
  }, []);

  // ── Start YouTube playback ──
  const startYT = useCallback((videoId: string, startTime: number) => {
    stopBothRef.current();
    setMode("youtube");
    lastModeRef.current = "youtube";
    const ytVideoId = videoId;
    youtubeErrorRef.current = false;

    const tryInit = () => {
      if (!apiReadyRef.current || !window.YT?.Player) {
        setTimeout(tryInit, 100);
        return;
      }
      suppressCallbacksRef.current = false;
      endedSentRef.current = false;
      youtubeErrorRef.current = false;
      playerRef.current = new window.YT.Player(containerIdRef.current, {
        videoId,
        height: 1,
        width: 1,
        playerVars: {
          autoplay: configRef.current.isPlaying ? 1 : 0,
          controls: 0,
          disablekb: 1,
          fs: 0,
          iv_load_policy: 3,
          modestbranding: 1,
          rel: 0,
        },
        events: {
          onReady: () => {
            if (lastVideoIdRef.current !== ytVideoId) {
              playerRef.current?.destroy();
              return;
            }
            if (startTime > 0) playerRef.current?.seekTo?.(startTime, true);
            startYTProgress();
          },
          onStateChange: (e: any) => {
            if (lastVideoIdRef.current !== ytVideoId) { return; }
            if (suppressCallbacksRef.current) { return; }
            const S = window.YT.PlayerState;
            const stateNames: Record<number, string> = { [-1]: "UNSTARTED", [0]: "ENDED", [1]: "PLAYING", [2]: "PAUSED", [3]: "BUFFERING", [5]: "CUED" };
            if (e.data === S.PLAYING) {
              configRef.current.onPlay();
              startYTProgress();
            } else if (e.data === S.PAUSED || e.data === S.ENDED) {
              configRef.current.onPause();
                if (e.data === S.ENDED) {
                  if (progressIntRef.current) { clearInterval(progressIntRef.current); progressIntRef.current = null; }
                  if (!endedSentRef.current && !youtubeErrorRef.current) {
                    endedSentRef.current = true;
                    configRef.current.onTrackEnd();
                  }
                }
            }
          },
          onError: (err: any) => {
            if (lastVideoIdRef.current !== ytVideoId) {
              playerRef.current?.destroy();
              playerRef.current = null;
              return;
            }
            if (progressIntRef.current) { clearInterval(progressIntRef.current); progressIntRef.current = null; }
            endedSentRef.current = true;
            youtubeErrorRef.current = true;
            playerRef.current?.destroy();
            playerRef.current = null;
            setMode("idle");
            const track = configRef.current.nowPlaying;
            if (track?.videoId === videoId) {
              resolveTrackSource(videoId, track.name ?? "", getArtistHint(track), configRef.current.token, track.duration_ms, "youtube", resolveAbortRef.current?.signal)
                .then((result) => {
                  if (lastVideoIdRef.current !== ytVideoId) { return; }
                  if (result.audioUrl) {
                    if (result.fallbackAudioUrl) {
                      fallbackUrlsRef.current.set(videoId, result.fallbackAudioUrl);
                    }
                    youtubeErrorRef.current = false;
                    endedSentRef.current = false;
                    startAudio(result.audioUrl, startTime);
                  }
                })
                .catch(() => {});
            }
          },
        },
      });
    };
    tryInit();
  }, [startYTProgress, startAudio]);
  startYTRef.current = startYT;

  // ── Stop current audio immediately (keep element activation + preloaded buffer intact) ──
  const stopCurrentImmediately = useCallback((clearCompletely = false) => {
    resolveAbortRef.current?.abort();
    resolveAbortRef.current = new AbortController();
    prefetchAbortRef.current?.abort();
    prefetchAbortRef.current = new AbortController();
    stopCountRef.current++;
    cancelCrossfade();

    const active = getActiveAudio();
    if (active) {
      active.pause();
      if (clearCompletely) {
        active.src = "";
        active.load();
      }
    }
    if (clearCompletely) {
      const inactive = getInactiveAudio();
      if (inactive) {
        inactive.pause();
        inactive.src = "";
        inactive.load();
      }
    }

    if (playerRef.current) { try { playerRef.current.stopVideo?.(); } catch {} }
    if (progressIntRef.current) { clearInterval(progressIntRef.current); progressIntRef.current = null; }
    lastModeRef.current = "idle";
    suppressCallbacksRef.current = true;
  }, [cancelCrossfade]);

  // ── Main effect: track change triggers resolve ──
  useEffect(() => {
    const track = config.nowPlaying;
    const videoId = track?.videoId ?? null;

    if (!videoId) {
      crossfadeArmedRef.current = false;
      stopKeepalive();
      stopCurrentImmediately(true);
      setMode("idle");
      lastVideoIdRef.current = null;
      return;
    }

    if (videoId === lastVideoIdRef.current) { return; }
    lastVideoIdRef.current = videoId;

    const wantCrossfade = crossfadeArmedRef.current;
    crossfadeArmedRef.current = false;
    const fadeSec = configRef.current.crossfadeSec ?? 0;
    const activeEl = getActiveAudio();
    const cachedUrl = resolvedUrlsRef.current.get(videoId);
    const cachedTs = resolvedTimestampsRef.current.get(videoId);
    const hasFreshCachedUrl = Boolean(cachedUrl && cachedTs && Date.now() - cachedTs < STALE_THRESHOLD_MS);

    const canOverlapFade =
      wantCrossfade &&
      fadeSec > 0 &&
      lastModeRef.current === "audio" &&
      activeEl &&
      !activeEl.paused &&
      typeof document !== "undefined" &&
      !document.hidden;

    if (canOverlapFade && activeEl) {
      resolveAbortRef.current?.abort();
      resolveAbortRef.current = new AbortController();
      cancelCrossfade();
      cleanupCurrentAudio();
      crossfadeFromRef.current = { audio: activeEl, sec: fadeSec };
    } else {
      if (configRef.current.isPlaying) {
        startKeepalive();
      }
      stopCurrentImmediately();
    }

    setCurrentTime(0);
    setDuration(0);
    setProgress(0);
    currentTimeRef.current = 0;
    endedSentRef.current = false;
    trackStartWallRef.current = Date.now();
    trackDurationMsRef.current = track?.duration_ms ?? 0;
    pauseStartRef.current = 0;
    totalPausedRef.current = 0;
    const cfg1 = configRef.current;
    const startTime = cfg1.pendingStartTimeRef.current;

    if (hasFreshCachedUrl && cachedUrl) {
      startAudio(cachedUrl, startTime);
      return;
    }
    if (resolvedYoutubeRef.current.has(videoId)) {
      startYT(videoId, startTime);
      return;
    }

    if (!canOverlapFade) {
      setMode("resolving");
    }

    const signal = resolveAbortRef.current?.signal;

    resolveTrackSource(videoId, track?.name ?? "", getArtistHint(track), cfg1.token, track?.duration_ms, track?.source, signal)
      .then((result) => {
        if (videoId !== lastVideoIdRef.current) { return; }
        if (result.audioUrl) {
          resolvedUrlsRef.current.set(videoId, result.audioUrl);
          resolvedTimestampsRef.current.set(videoId, Date.now());
          if (result.fallbackAudioUrl) {
            fallbackUrlsRef.current.set(videoId, result.fallbackAudioUrl);
          } else {
            fallbackUrlsRef.current.delete(videoId);
          }
          startAudio(result.audioUrl, cfg1.pendingStartTimeRef.current);
        } else {
          resolvedYoutubeRef.current.add(videoId);
          startYT(videoId, cfg1.pendingStartTimeRef.current);
        }
      })
      .catch(() => {
        if (videoId !== lastVideoIdRef.current) { return; }
        startYT(videoId, 0);
      });
  }, [config.nowPlaying?.videoId, startAudio, startYT, stopCurrentImmediately]);

  // ── Play/pause effect ──
  useEffect(() => {
    if (mode === "audio") {
      const audio = getActiveAudio();
      if (!audio || !audio.src) return;
      if (config.isPlaying) {
        if (audio.paused && !isCrossfadeStartingRef.current) safePlay(audio);
      } else {
        cancelCrossfade();
        stopKeepalive();
        if (!audio.paused) audio.pause();
      }
    } else if (mode === "youtube") {
      if (!playerRef.current) return;
      if (config.isPlaying) {
        playerRef.current.playVideo?.();
      } else {
        playerRef.current.pauseVideo?.();
      }
    } else if (!config.isPlaying) {
      stopKeepalive();
    }
  }, [config.isPlaying, mode, safePlay, cancelCrossfade, stopKeepalive]);

  // ── Volume effect ──
  useEffect(() => {
    if (mode === "audio") {
      if (isCrossfadingRef.current) return;
      const audio = getActiveAudio();
      if (audio) audio.volume = config.isMuted ? 0 : config.volume / 100;
    } else if (mode === "youtube") {
      if (playerRef.current) playerRef.current.setVolume?.(config.isMuted ? 0 : config.volume);
    }
  }, [config.volume, config.isMuted, mode]);

  // ── Track pause time so the wall-clock guard doesn't fire after resume ──
  useEffect(() => {
    if (config.isPlaying) {
      if (pauseStartRef.current > 0) {
        totalPausedRef.current += Date.now() - pauseStartRef.current;
        pauseStartRef.current = 0;
      }
    } else {
      if (pauseStartRef.current === 0) {
        pauseStartRef.current = Date.now();
      }
    }
  }, [config.isPlaying]);

  // ── Visibility: detect ended-in-background and resume if paused ──
  useEffect(() => {
    const onShow = () => {
      if (document.hidden) return;

      if (!configRef.current.isPlaying) return;
      const currentPause = pauseStartRef.current > 0 ? Date.now() - pauseStartRef.current : 0;
      const wallElapsed = Date.now() - trackStartWallRef.current - totalPausedRef.current - currentPause;
      const wallDur = trackDurationMsRef.current;
      if (wallDur > 0 && wallElapsed >= wallDur - 1000 && !endedSentRef.current && !youtubeErrorRef.current) {
        endedSentRef.current = true;
        configRef.current.onTrackEnd();
        return;
      }

      if (lastModeRef.current === "youtube") {
        // Re-create iframe if it was destroyed in background
        if (!playerRef.current) {
          const track = configRef.current.nowPlaying;
          if (track?.videoId) {
            startYT(track.videoId, currentTimeRef.current);
          }
          return;
        }
        const cur = playerRef.current.getCurrentTime?.() ?? 0;
        const dur = playerRef.current.getDuration?.() ?? 0;
        setCurrentTime(cur);
        currentTimeRef.current = cur;
        setDuration(dur);
        setProgress(dur > 0 ? (cur / dur) * 100 : 0);
        try {
          const state = playerRef.current.getPlayerState?.();
          if (state === window.YT.PlayerState.ENDED || (dur > 0 && cur >= dur - 1)) {
            if (!endedSentRef.current && !youtubeErrorRef.current) {
              endedSentRef.current = true;
              configRef.current.onTrackEnd();
            }
            return;
          }
          if (state !== undefined
              && state !== window.YT.PlayerState.PLAYING
              && state !== window.YT.PlayerState.ENDED
              && configRef.current.isPlaying) {
            playerRef.current.playVideo?.();
          }
        } catch {}
        return;
      }

      if (lastModeRef.current === "audio") {
        const a = getActiveAudio();
        if (a) {
          const cur = a.currentTime;
          const dur = a.duration || 0;
          setCurrentTime(cur);
          setDuration(dur);
          setProgress(dur > 0 ? (cur / dur) * 100 : 0);
          if (a.ended || (dur > 0 && cur >= dur - 1)) {
            if (!endedSentRef.current && !youtubeErrorRef.current) {
              endedSentRef.current = true;
              configRef.current.onTrackEnd();
            }
            return;
          }
          if (a.paused && configRef.current.isPlaying && (!dur || cur < dur - 1)) {
            safePlay(a);
          }
        }
      }
    };
    document.addEventListener("visibilitychange", onShow);
    return () => document.removeEventListener("visibilitychange", onShow);
  }, [safePlay, startYT]);

  // ── Cleanup on unmount ──
  useEffect(() => {
    return () => { stopBothRef.current(); };
  }, []);

  // ── Seek ──
  const seekTo = useCallback((time: number) => {
    if (mode === "audio") {
      const audio = getActiveAudio();
      if (audio) audio.currentTime = time;
    } else if (mode === "youtube") {
      if (playerRef.current) playerRef.current.seekTo?.(time, true);
    }
    setCurrentTime(time);
    currentTimeRef.current = time;
  }, [mode]);

  const cacheResolvedUrl = useCallback((videoId: string, url: string) => {
    resolvedUrlsRef.current.set(videoId, url);
    resolvedTimestampsRef.current.set(videoId, Date.now());
  }, []);

  // ── Preload audio into inactive element (warms browser cache with full URL + token) ──
  const preloadAudioData = useCallback((url: string) => {
    const inactive = getInactiveAudio();
    if (!inactive) return;
    if (inactive === audio2Ref.current && !secondaryUnlockedRef.current) return;
    const fullUrl = buildStreamingUrl(url);
    if (inactive.src === fullUrl) return;
    inactive.preload = "auto";
    inactive.muted = true;
    inactive.volume = 0;
    inactive.src = fullUrl;
    inactive.load();
  }, []);

  // ── Prefetch next track (resolve + preload into inactive element) ──
  const prefetchNextTrack = useCallback((track: Track) => {
    prefetchAbortRef.current?.abort();
    prefetchAbortRef.current = new AbortController();
    const signal = prefetchAbortRef.current.signal;

    const cachedUrl = resolvedUrlsRef.current.get(track.videoId);
    const cachedTs = resolvedTimestampsRef.current.get(track.videoId);
    if (cachedUrl && cachedTs && Date.now() - cachedTs < STALE_THRESHOLD_MS) {
      preloadAudioData(cachedUrl);
      return;
    }

    resolveTrackSource(
      track.videoId,
      track.name ?? "",
      getArtistHint(track),
      configRef.current.token,
      track.duration_ms,
      track.source,
      signal,
    ).then((result) => {
      if (signal.aborted) return;
      if (result.audioUrl) {
        resolvedUrlsRef.current.set(track.videoId, result.audioUrl);
        resolvedTimestampsRef.current.set(track.videoId, Date.now());
        if (result.fallbackAudioUrl) {
          fallbackUrlsRef.current.set(track.videoId, result.fallbackAudioUrl);
        } else {
          fallbackUrlsRef.current.delete(track.videoId);
        }
        preloadAudioData(result.audioUrl);
      }
    }).catch(() => {});
  }, [preloadAudioData]);

  const armCrossfade = useCallback(() => {
    crossfadeArmedRef.current = true;
  }, []);

  return { mode, currentTime, duration, progress, audioRef, seekTo, cacheResolvedUrl, preloadAudioData, prefetchNextTrack, armCrossfade };
}
