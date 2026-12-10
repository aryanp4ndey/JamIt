"use client";

import React, { createContext, useContext, useState, useEffect, useCallback } from "react";
import { Track } from "@/utils/types";
import {
  AUTH_CHANGE_EVENT,
  addTrackToGuestPlaylist,
  createGuestPlaylist,
  deleteGuestPlaylist,
  getGuestLikedTracks,
  getGuestPlaylistById,
  getGuestPlaylists,
  isGuestActive,
  removeTrackFromGuestPlaylist,
  toggleGuestLikedTrack,
} from "@/lib/guestStorage";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

export interface PlaylistSummary {
  id: string;
  userId: string;
  name: string;
  isLiked: boolean;
  createdAt: string;
  coverImage?: string | null;
  trackCount: number;
}

export interface PlaylistTrackItem {
  id: string;
  videoId: string;
  source?: string;
  trackName: string;
  artistName: string;
  image: string;
  durationMs: number;
  position?: number;
}

function serializeTrackPayload(track: Track) {
  const artistName = track.artists?.map((a) => a.name).join(", ") || "Unknown Artist";
  return {
    videoId: track.videoId,
    source: track.source || (/^\d+$/.test(track.videoId) ? "jiosaavn" : "youtube"),
    trackName: track.name,
    artistName,
    image: track.image || "",
    durationMs: track.duration_ms || 0,
  };
}

interface PlaylistsContextType {
  likedTrackIds: Set<string>;
  playlists: PlaylistSummary[];
  toggleLike: (track: Track) => Promise<void>;
  loading: boolean;
  refreshLikedIds: () => Promise<void>;
  refreshPlaylists: () => Promise<void>;
  createPlaylist: (name: string) => Promise<PlaylistSummary | null>;
  deletePlaylist: (id: string) => Promise<boolean>;
  getPlaylistTracks: (
    id: string,
  ) => Promise<{ playlist: PlaylistSummary | null; tracks: PlaylistTrackItem[] }>;
  addTrackToPlaylist: (
    playlistId: string,
    track: Track,
  ) => Promise<{ added: boolean; duplicate?: boolean }>;
  removeTrackFromPlaylist: (playlistId: string, videoId: string) => Promise<boolean>;
}

const PlaylistsContext = createContext<PlaylistsContextType | undefined>(undefined);

export function PlaylistsProvider({ children }: { children: React.ReactNode }) {
  const [likedTrackIds, setLikedTrackIds] = useState<Set<string>>(new Set());
  const [playlists, setPlaylists] = useState<PlaylistSummary[]>([]);
  const [loading, setLoading] = useState(true);

  const buildGuestPlaylists = useCallback((): PlaylistSummary[] => {
    const liked = getGuestLikedTracks();
    const likedSummary: PlaylistSummary = {
      id: "guest-liked",
      userId: "guest",
      name: "Liked Songs",
      isLiked: true,
      createdAt: new Date(0).toISOString(),
      coverImage: liked[0]?.image || null,
      trackCount: liked.length,
    };
    const custom = getGuestPlaylists().map((p) => ({
      id: p.id,
      userId: p.userId,
      name: p.name,
      isLiked: false,
      createdAt: p.createdAt,
      coverImage: p.tracks[0]?.image || null,
      trackCount: p.tracks.length,
    }));
    return [likedSummary, ...custom];
  }, []);

  const refreshPlaylists = useCallback(async () => {
    if (isGuestActive()) {
      setPlaylists(buildGuestPlaylists());
      return;
    }

    const token = localStorage.getItem("jamit_token");
    if (!token) {
      setPlaylists([]);
      return;
    }

    try {
      const res = await fetch(`${API_URL}/api/playlists`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (Array.isArray(data.playlists)) {
        setPlaylists(data.playlists);
      }
    } catch {}
  }, [buildGuestPlaylists]);

  const refreshLikedIds = useCallback(async () => {
    if (isGuestActive()) {
      setLikedTrackIds(new Set(getGuestLikedTracks().map((t) => t.videoId)));
      setPlaylists(buildGuestPlaylists());
      setLoading(false);
      return;
    }

    const token = localStorage.getItem("jamit_token");
    if (!token) {
      setLikedTrackIds(new Set());
      setPlaylists([]);
      setLoading(false);
      return;
    }

    try {
      const [idsRes] = await Promise.all([
        fetch(`${API_URL}/api/playlists/liked/ids`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
        refreshPlaylists(),
      ]);
      const data = await idsRes.json();
      if (data.ids) {
        setLikedTrackIds(new Set(data.ids));
      }
    } catch {
    } finally {
      setLoading(false);
    }
  }, [buildGuestPlaylists, refreshPlaylists]);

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

    const payload = serializeTrackPayload(track);
    const videoId = payload.videoId;

    if (isGuestActive()) {
      const { tracks } = toggleGuestLikedTrack({
        id: `guest-liked-${videoId}`,
        ...payload,
      });
      setLikedTrackIds(new Set(tracks.map((t) => t.videoId)));
      setPlaylists(buildGuestPlaylists());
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
        body: JSON.stringify(payload),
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
        refreshPlaylists();
      }
    } catch {
      refreshLikedIds();
    }
  }, [buildGuestPlaylists, refreshLikedIds, refreshPlaylists]);

  const createPlaylist = useCallback(
    async (name: string): Promise<PlaylistSummary | null> => {
      const cleanName = name.trim();
      if (!cleanName) return null;

      if (isGuestActive()) {
        const created = createGuestPlaylist(cleanName);
        const summary: PlaylistSummary = {
          id: created.id,
          userId: created.userId,
          name: created.name,
          isLiked: false,
          createdAt: created.createdAt,
          coverImage: null,
          trackCount: 0,
        };
        setPlaylists(buildGuestPlaylists());
        return summary;
      }

      const token = localStorage.getItem("jamit_token");
      if (!token) return null;
      const res = await fetch(`${API_URL}/api/playlists`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ name: cleanName }),
      });
      const data = await res.json();
      if (!res.ok || !data.playlist) return null;
      const created: PlaylistSummary = {
        ...data.playlist,
        coverImage: data.playlist.coverImage ?? null,
        trackCount: data.playlist.trackCount ?? 0,
      };
      setPlaylists((prev) => [created, ...prev]);
      return created;
    },
    [buildGuestPlaylists],
  );

  const deletePlaylist = useCallback(
    async (id: string): Promise<boolean> => {
      if (isGuestActive()) {
        const ok = deleteGuestPlaylist(id);
        setPlaylists(buildGuestPlaylists());
        return ok;
      }
      const token = localStorage.getItem("jamit_token");
      if (!token) return false;
      const res = await fetch(`${API_URL}/api/playlists/${id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) return false;
      setPlaylists((prev) => prev.filter((p) => p.id !== id));
      return true;
    },
    [buildGuestPlaylists],
  );

  const getPlaylistTracks = useCallback(
    async (
      id: string,
    ): Promise<{ playlist: PlaylistSummary | null; tracks: PlaylistTrackItem[] }> => {
      if (isGuestActive()) {
        if (id === "guest-liked") {
          const tracks = getGuestLikedTracks();
          return {
            playlist: {
              id: "guest-liked",
              userId: "guest",
              name: "Liked Songs",
              isLiked: true,
              createdAt: new Date(0).toISOString(),
              coverImage: tracks[0]?.image || null,
              trackCount: tracks.length,
            },
            tracks,
          };
        }
        const guestPl = getGuestPlaylistById(id);
        if (!guestPl) return { playlist: null, tracks: [] };
        return {
          playlist: {
            id: guestPl.id,
            userId: guestPl.userId,
            name: guestPl.name,
            isLiked: false,
            createdAt: guestPl.createdAt,
            coverImage: guestPl.tracks[0]?.image || null,
            trackCount: guestPl.tracks.length,
          },
          tracks: guestPl.tracks,
        };
      }

      const token = localStorage.getItem("jamit_token");
      if (!token) return { playlist: null, tracks: [] };
      const res = await fetch(`${API_URL}/api/playlists/${id}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) return { playlist: null, tracks: [] };
      return {
        playlist: data.playlist ?? null,
        tracks: Array.isArray(data.tracks) ? data.tracks : [],
      };
    },
    [],
  );

  const addTrackToPlaylist = useCallback(
    async (
      playlistId: string,
      track: Track,
    ): Promise<{ added: boolean; duplicate?: boolean }> => {
      const payload = serializeTrackPayload(track);
      if (isGuestActive()) {
        const result = addTrackToGuestPlaylist(playlistId, {
          id: `guest-pt-${Date.now()}-${payload.videoId}`,
          ...payload,
        });
        setPlaylists(buildGuestPlaylists());
        return { added: result.added, duplicate: result.duplicate };
      }
      const token = localStorage.getItem("jamit_token");
      if (!token) return { added: false };
      const res = await fetch(`${API_URL}/api/playlists/${playlistId}/tracks`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (res.ok) {
        refreshPlaylists();
        return { added: Boolean(data.added), duplicate: Boolean(data.duplicate) };
      }
      return { added: false };
    },
    [buildGuestPlaylists, refreshPlaylists],
  );

  const removeTrackFromPlaylist = useCallback(
    async (playlistId: string, videoId: string): Promise<boolean> => {
      if (isGuestActive()) {
        const ok = removeTrackFromGuestPlaylist(playlistId, videoId);
        setPlaylists(buildGuestPlaylists());
        return ok;
      }
      const token = localStorage.getItem("jamit_token");
      if (!token) return false;
      const res = await fetch(
        `${API_URL}/api/playlists/${playlistId}/tracks/${encodeURIComponent(videoId)}`,
        {
          method: "DELETE",
          headers: { Authorization: `Bearer ${token}` },
        },
      );
      if (!res.ok) return false;
      refreshPlaylists();
      return true;
    },
    [buildGuestPlaylists, refreshPlaylists],
  );

  return (
    <PlaylistsContext.Provider
      value={{
        likedTrackIds,
        playlists,
        toggleLike,
        loading,
        refreshLikedIds,
        refreshPlaylists,
        createPlaylist,
        deletePlaylist,
        getPlaylistTracks,
        addTrackToPlaylist,
        removeTrackFromPlaylist,
      }}
    >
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
