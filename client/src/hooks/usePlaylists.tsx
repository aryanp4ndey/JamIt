"use client";

import React, { createContext, useContext, useState, useEffect, useCallback } from "react";
import { Track } from "@/utils/types";
import {
  AUTH_CHANGE_EVENT,
  getGuestLikedTracks,
  isGuestActive,
  toggleGuestLikedTrack,
} from "@/lib/guestStorage";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

interface PlaylistsContextType {
  likedTrackIds: Set<string>;
  toggleLike: (track: Track) => Promise<void>;
  loading: boolean;
  refreshLikedIds: () => Promise<void>;
}

const PlaylistsContext = createContext<PlaylistsContextType | undefined>(undefined);

export function PlaylistsProvider({ children }: { children: React.ReactNode }) {
  const [likedTrackIds, setLikedTrackIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);

  const refreshLikedIds = useCallback(async () => {
    if (isGuestActive()) {
      setLikedTrackIds(new Set(getGuestLikedTracks().map((t) => t.videoId)));
      setLoading(false);
      return;
    }

    const token = localStorage.getItem("jamit_token");
    if (!token) {
      setLikedTrackIds(new Set());
      setLoading(false);
      return;
    }

    try {
      const res = await fetch(`${API_URL}/api/playlists/liked/ids`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (data.ids) {
        setLikedTrackIds(new Set(data.ids));
      }
    } catch (err) {
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshLikedIds();
    const onAuthChange = () => {
      refreshLikedIds();
    };
    window.addEventListener(AUTH_CHANGE_EVENT, onAuthChange);
    return () => window.removeEventListener(AUTH_CHANGE_EVENT, onAuthChange);
  }, [refreshLikedIds]);

  const toggleLike = useCallback(async (track: Track) => {
    const token = localStorage.getItem("jamit_token");
    if (!token) return;

    const videoId = track.videoId;
    const artistName = track.artists?.map(a => a.name).join(", ") || "Unknown Artist";

    if (isGuestActive()) {
      const { tracks } = toggleGuestLikedTrack({
        id: `guest-liked-${videoId}`,
        videoId,
        source: track.source || (/^\d+$/.test(videoId) ? "jiosaavn" : "youtube"),
        trackName: track.name,
        artistName,
        image: track.image || "",
        durationMs: track.duration_ms || 0,
      });
      setLikedTrackIds(new Set(tracks.map((t) => t.videoId)));
      return;
    }

    setLikedTrackIds((prev) => {
      const next = new Set(prev);
      if (next.has(videoId)) {
        next.delete(videoId);
      } else {
        next.add(videoId);
      }
      return next;
    });

    try {
      const res = await fetch(`${API_URL}/api/playlists/liked/toggle`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          videoId,
          trackName: track.name,
          artistName,
          image: track.image || "",
          durationMs: track.duration_ms || 0,
        }),
      });

      const data = await res.json();
      if (data.liked !== undefined) {
        setLikedTrackIds((prev) => {
          const next = new Set(prev);
          if (data.liked) {
            next.add(videoId);
          } else {
            next.delete(videoId);
          }
          return next;
        });
      }
    } catch (err) {
      refreshLikedIds();
    }
  }, [refreshLikedIds]);

  return (
    <PlaylistsContext.Provider value={{ likedTrackIds, toggleLike, loading, refreshLikedIds }}>
      {children}
    </PlaylistsContext.Provider>
  );
}

export function usePlaylists() {
  const context = useContext(PlaylistsContext);
  if (context === undefined) {
    throw new Error("usePlaylists must be used within a PlaylistsProvider");
  }
  return context;
}
