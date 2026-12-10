"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2, MicVocal, Music2 } from "lucide-react";
import type { LyricsData } from "@/hooks/useLyrics";

interface LyricsViewProps {
  lyrics: LyricsData | null;
  loading: boolean;
  activeLineIndex: number;
  offsetSec: number;
  onChangeOffset: (next: number) => void;
  onSeek?: (timeSec: number) => void;
  albumArt?: string;
}

export function LyricsView({
  lyrics,
  loading,
  activeLineIndex,
  offsetSec,
  onChangeOffset,
  onSeek,
  albumArt,
}: LyricsViewProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const lineRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const manualScrollUntilRef = useRef(0);
  const programmaticScrollRef = useRef(false);
  const [userScrolledAway, setUserScrolledAway] = useState(false);

  const scrollToActiveLine = (behavior: ScrollBehavior = "smooth") => {
    const container = scrollRef.current;
    const activeEl = lineRefs.current[activeLineIndex];
    if (!container || !activeEl) return;

    const targetTop =
      activeEl.offsetTop - container.clientHeight / 2 + activeEl.clientHeight / 2;
    programmaticScrollRef.current = true;
    container.scrollTo({
      top: Math.max(0, targetTop),
      behavior,
    });
    setTimeout(() => {
      programmaticScrollRef.current = false;
    }, 350);
  };

  useEffect(() => {
    if (activeLineIndex < 0) return;
    if (Date.now() < manualScrollUntilRef.current) return;
    scrollToActiveLine("smooth");
  }, [activeLineIndex]);

  useEffect(() => {
    setUserScrolledAway(false);
    manualScrollUntilRef.current = 0;
  }, [lyrics?.trackName]);

  const handleUserScroll = () => {
    if (programmaticScrollRef.current || !lyrics?.synced) return;
    manualScrollUntilRef.current = Date.now() + 4000;
    setUserScrolledAway(true);
  };

  const handleResyncScroll = () => {
    manualScrollUntilRef.current = 0;
    setUserScrolledAway(false);
    scrollToActiveLine("smooth");
  };

  return (
    <div className="relative w-full h-full overflow-hidden bg-zinc-950/90 flex flex-col">
      {albumArt && (
        <img
          src={albumArt}
          alt=""
          onError={(e) => {
            e.currentTarget.style.display = "none";
          }}
          className="absolute inset-0 w-full h-full object-cover opacity-30 blur-2xl scale-125 pointer-events-none select-none"
        />
      )}
      <div className="absolute inset-0 bg-black/55 backdrop-blur-xl pointer-events-none" />

      <div className="relative z-10 flex items-center justify-between px-3 py-2 border-b border-white/10 shrink-0">
        <div className="flex items-center gap-1.5">
          <MicVocal size={13} className="text-white/80" />
          <span className="text-[11px] font-semibold uppercase tracking-wider text-white/80">
            {loading
              ? "Loading lyrics"
              : lyrics?.synced
                ? "Synced Lyrics"
                : lyrics?.instrumental
                  ? "Instrumental"
                  : lyrics?.found
                    ? "Plain Lyrics"
                    : "Lyrics"}
          </span>
        </div>

        {lyrics?.synced && (
          <div className="flex items-center gap-1 text-[10px] text-white/70">
            <button
              type="button"
              onClick={() => onChangeOffset(Math.round((offsetSec - 0.5) * 10) / 10)}
              className="px-1.5 py-0.5 rounded bg-white/10 hover:bg-white/20 transition-colors cursor-pointer"
              title="Delay lyrics 0.5s"
            >
              -0.5s
            </button>
            {offsetSec !== 0 && (
              <button
                type="button"
                onClick={() => onChangeOffset(0)}
                className="px-1.5 py-0.5 rounded bg-white/15 text-white tabular-nums cursor-pointer"
                title="Reset sync offset"
              >
                {offsetSec > 0 ? `+${offsetSec}s` : `${offsetSec}s`}
              </button>
            )}
            <button
              type="button"
              onClick={() => onChangeOffset(Math.round((offsetSec + 0.5) * 10) / 10)}
              className="px-1.5 py-0.5 rounded bg-white/10 hover:bg-white/20 transition-colors cursor-pointer"
              title="Advance lyrics 0.5s"
            >
              +0.5s
            </button>
          </div>
        )}
      </div>

      <div
        ref={scrollRef}
        onScroll={handleUserScroll}
        className="relative z-10 flex-1 min-h-0 overflow-y-auto px-4 py-6 space-y-3 scrollbar-none"
      >
        {loading ? (
          <div className="h-full flex flex-col items-center justify-center gap-2 text-white/60">
            <Loader2 size={20} className="animate-spin" />
            <p className="text-xs">Finding synced lyrics...</p>
          </div>
        ) : !lyrics || !lyrics.found ? (
          <div className="h-full flex flex-col items-center justify-center gap-2 text-center text-white/50 px-4">
            <Music2 size={22} className="text-white/35" />
            <p className="text-xs sm:text-sm font-medium text-white/70">
              No lyrics found for this track
            </p>
            <p className="text-[11px] text-white/40">
              Try a studio audio version if this is a live clip or remix.
            </p>
          </div>
        ) : lyrics.instrumental ? (
          <div className="h-full flex flex-col items-center justify-center gap-2 text-white/75">
            <Music2 size={24} className="text-white/60" />
            <p className="text-sm font-semibold">Instrumental track</p>
          </div>
        ) : lyrics.synced ? (
          <div className="py-[30%] flex flex-col gap-2.5 text-left">
            {lyrics.lines.map((line, i) => {
              const isActive = i === activeLineIndex;
              const isPast = activeLineIndex >= 0 && i < activeLineIndex;
              return (
                <button
                  key={`${line.timeSec}-${i}`}
                  ref={(el) => {
                    lineRefs.current[i] = el;
                  }}
                  type="button"
                  onClick={() => onSeek?.(Math.max(0, line.timeSec - offsetSec))}
                  disabled={!onSeek}
                  className={`text-left transition-all duration-300 origin-left leading-snug ${
                    onSeek ? "cursor-pointer hover:text-white" : "cursor-default"
                  } ${
                    isActive
                      ? "text-white font-bold text-base sm:text-lg scale-[1.02]"
                      : isPast
                        ? "text-white/38 text-sm font-medium"
                        : "text-white/62 text-sm font-medium"
                  }`}
                >
                  {line.text}
                </button>
              );
            })}
          </div>
        ) : (
          <div className="py-2 flex flex-col gap-2 text-left">
            {lyrics.plainLines.map((line, i) =>
              line ? (
                <p key={i} className="text-sm text-white/80 leading-relaxed">
                  {line}
                </p>
              ) : (
                <div key={i} className="h-2" />
              ),
            )}
          </div>
        )}
      </div>

      {userScrolledAway && lyrics?.synced && activeLineIndex >= 0 && (
        <button
          type="button"
          onClick={handleResyncScroll}
          className="absolute bottom-3 right-3 z-20 px-2.5 py-1 rounded-full bg-white text-black text-[11px] font-semibold shadow-lg hover:bg-white/90 transition-colors cursor-pointer"
        >
          Sync
        </button>
      )}
    </div>
  );
}
