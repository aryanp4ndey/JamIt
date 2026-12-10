"use client";

import { useEffect, useMemo, useState } from "react";
import { Track } from "@/utils/types";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

export interface LyricLine {
  timeSec: number;
  text: string;
}

export interface LyricsData {
  found: boolean;
  synced: boolean;
  instrumental: boolean;
  trackName: string;
  artistName: string;
  lines: LyricLine[];
  plainLines: string[];
  source: "lrclib" | null;
}

const clientCache = new Map<string, LyricsData>();

export function findActiveLineIndex(lines: LyricLine[], playbackSec: number): number {
  if (lines.length === 0) return -1;
  const t = playbackSec + 0.15;
  if (t < lines[0].timeSec) return -1;

  let lo = 0;
  let hi = lines.length - 1;
  let ans = 0;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (lines[mid].timeSec <= t) {
      ans = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return ans;
}

export function useLyrics(
  track: Track | null,
  playbackSec: number,
  durationSec: number,
  enabled: boolean,
) {
  const trackName = track?.name?.trim() ?? "";
  const artistName = track?.artists?.map((a) => a.name).join(", ").trim() ?? "";
  const effectiveDuration =
    durationSec > 0
      ? Math.round(durationSec)
      : track?.duration_ms
        ? Math.round(track.duration_ms / 1000)
        : 0;

  const cacheKey = trackName
    ? `${trackName.toLowerCase()}|${artistName.toLowerCase()}|${Math.round(effectiveDuration / 5) * 5}`
    : "";

  const [lyrics, setLyrics] = useState<LyricsData | null>(null);
  const [loading, setLoading] = useState(false);
  const [offsetSec, setOffsetSec] = useState(0);

  useEffect(() => {
    setOffsetSec(0);
  }, [cacheKey]);

  useEffect(() => {
    if (!enabled || !trackName) {
      if (!trackName) setLyrics(null);
      return;
    }

    const cached = clientCache.get(cacheKey);
    if (cached) {
      setLyrics(cached);
      setLoading(false);
      return;
    }

    const token = typeof window !== "undefined" ? localStorage.getItem("jamit_token") : null;
    if (!token) return;

    const controller = new AbortController();
    setLoading(true);
    setLyrics(null);

    const params = new URLSearchParams({ trackName });
    if (artistName) params.set("artistName", artistName);
    if (effectiveDuration > 0) params.set("duration", String(effectiveDuration));

    fetch(`${API_URL}/api/lyrics?${params}`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: controller.signal,
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: LyricsData | null) => {
        if (controller.signal.aborted) return;
        if (data) {
          clientCache.set(cacheKey, data);
          setLyrics(data);
        } else {
          setLyrics({
            found: false,
            synced: false,
            instrumental: false,
            trackName,
            artistName,
            lines: [],
            plainLines: [],
            source: null,
          });
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [enabled, trackName, artistName, effectiveDuration, cacheKey]);

  const activeLineIndex = useMemo(() => {
    if (!lyrics?.synced || lyrics.lines.length === 0) return -1;
    return findActiveLineIndex(lyrics.lines, playbackSec + offsetSec);
  }, [lyrics, playbackSec, offsetSec]);

  return {
    lyrics,
    loading,
    activeLineIndex,
    offsetSec,
    setOffsetSec,
  };
}
