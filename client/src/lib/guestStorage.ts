import type { RecentTrack, Track } from "@/utils/types";

export interface GuestUser {
  id: string;
  name: string;
  email: string;
  image: null;
  role: "guest";
  isGuest: true;
}

export interface GuestSession {
  token: string;
  user: GuestUser;
  expiresAt: string;
}

export interface GuestLikedTrack {
  id: string;
  videoId: string;
  source: string;
  trackName: string;
  artistName: string;
  image: string;
  durationMs: number;
}

export interface GuestRoomEntry {
  id: string;
  code: string;
  name: string;
  hostId: string;
  hostName: string;
  isActive: boolean;
  createdAt: string;
}

export interface GuestPlaylist {
  id: string;
  userId: string;
  name: string;
  isLiked: boolean;
  createdAt: string;
  tracks: GuestLikedTrack[];
}

export interface SoloPlayerSnapshot {
  nowPlaying: Track | null;
  queue: Track[];
  recentTracks: RecentTrack[];
  autoplay: boolean;
  shuffleEnabled: boolean;
  repeatMode: "off" | "all";
  crossfadeSec: 0 | 3 | 5;
  volume: number;
  isMuted: boolean;
}

export const AUTH_CHANGE_EVENT = "jamit:auth-changed";

const GUEST_SESSION_KEY = "jamit_guest_session";
const GUEST_LIKED_KEY = "jamit_guest_liked";
const GUEST_ROOMS_KEY = "jamit_guest_rooms";
const GUEST_PLAYLISTS_KEY = "jamit_guest_playlists";
const SOLO_PLAYER_KEY = "jamit_solo_state";

export function emitAuthChanged(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(AUTH_CHANGE_EVENT));
  }
}

export function getGuestSession(): GuestSession | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(GUEST_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as GuestSession;
    if (!parsed?.token || !parsed?.user?.id || !parsed?.expiresAt) {
      localStorage.removeItem(GUEST_SESSION_KEY);
      return null;
    }
    if (new Date(parsed.expiresAt).getTime() <= Date.now()) {
      localStorage.removeItem(GUEST_SESSION_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function saveGuestSession(session: GuestSession): void {
  if (typeof window === "undefined") return;
  localStorage.setItem(GUEST_SESSION_KEY, JSON.stringify(session));
  localStorage.setItem("jamit_token", session.token);
  emitAuthChanged();
}

export function clearGuestSession(): void {
  if (typeof window === "undefined") return;
  localStorage.removeItem(GUEST_SESSION_KEY);
}

export function isGuestActive(): boolean {
  return Boolean(getGuestSession());
}

export function getGuestLikedTracks(): GuestLikedTrack[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(GUEST_LIKED_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function toggleGuestLikedTrack(track: GuestLikedTrack): {
  liked: boolean;
  tracks: GuestLikedTrack[];
} {
  const existing = getGuestLikedTracks();
  const idx = existing.findIndex((t) => t.videoId === track.videoId);
  let liked: boolean;
  let next: GuestLikedTrack[];
  if (idx >= 0) {
    next = existing.filter((t) => t.videoId !== track.videoId);
    liked = false;
  } else {
    next = [track, ...existing];
    liked = true;
  }
  if (typeof window !== "undefined") {
    localStorage.setItem(GUEST_LIKED_KEY, JSON.stringify(next));
  }
  return { liked, tracks: next };
}

export function getGuestRooms(): GuestRoomEntry[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(GUEST_ROOMS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveGuestRoom(room: GuestRoomEntry): void {
  if (typeof window === "undefined" || !room?.code) return;
  const existing = getGuestRooms().filter((r) => r.code !== room.code);
  const next = [room, ...existing].slice(0, 20);
  localStorage.setItem(GUEST_ROOMS_KEY, JSON.stringify(next));
}

export function setGuestRoomsList(rooms: GuestRoomEntry[]): void {
  if (typeof window === "undefined") return;
  localStorage.setItem(GUEST_ROOMS_KEY, JSON.stringify(rooms.slice(0, 20)));
}

export function removeGuestRoom(codeOrId: string): void {
  if (typeof window === "undefined") return;
  const next = getGuestRooms().filter(
    (r) => r.id !== codeOrId && r.code !== codeOrId.toUpperCase(),
  );
  localStorage.setItem(GUEST_ROOMS_KEY, JSON.stringify(next));
}

export function getGuestPlaylists(): GuestPlaylist[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(GUEST_PLAYLISTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function createGuestPlaylist(name: string): GuestPlaylist {
  const session = getGuestSession();
  const cleanName = name.trim().slice(0, 60) || "Untitled Playlist";
  const playlist: GuestPlaylist = {
    id: `guest-pl-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    userId: session?.user?.id || "guest",
    name: cleanName,
    isLiked: false,
    createdAt: new Date().toISOString(),
    tracks: [],
  };
  if (typeof window !== "undefined") {
    const existing = getGuestPlaylists();
    localStorage.setItem(GUEST_PLAYLISTS_KEY, JSON.stringify([playlist, ...existing]));
  }
  return playlist;
}

export function deleteGuestPlaylist(id: string): boolean {
  if (typeof window === "undefined") return false;
  const existing = getGuestPlaylists();
  const next = existing.filter((p) => p.id !== id);
  if (next.length === existing.length) return false;
  localStorage.setItem(GUEST_PLAYLISTS_KEY, JSON.stringify(next));
  return true;
}

export function getGuestPlaylistById(id: string): GuestPlaylist | null {
  return getGuestPlaylists().find((p) => p.id === id) ?? null;
}

export function addTrackToGuestPlaylist(
  playlistId: string,
  track: GuestLikedTrack,
): { added: boolean; duplicate?: boolean; track: GuestLikedTrack } {
  const playlists = getGuestPlaylists();
  const target = playlists.find((p) => p.id === playlistId);
  if (!target) {
    return { added: false, track };
  }
  const existing = target.tracks.find((t) => t.videoId === track.videoId);
  if (existing) {
    return { added: false, duplicate: true, track: existing };
  }
  const updated = playlists.map((p) =>
    p.id === playlistId ? { ...p, tracks: [...p.tracks, track] } : p,
  );
  if (typeof window !== "undefined") {
    localStorage.setItem(GUEST_PLAYLISTS_KEY, JSON.stringify(updated));
  }
  return { added: true, track };
}

export function removeTrackFromGuestPlaylist(playlistId: string, videoId: string): boolean {
  if (typeof window === "undefined") return false;
  const playlists = getGuestPlaylists();
  const updated = playlists.map((p) =>
    p.id === playlistId
      ? { ...p, tracks: p.tracks.filter((t) => t.videoId !== videoId) }
      : p,
  );
  localStorage.setItem(GUEST_PLAYLISTS_KEY, JSON.stringify(updated));
  return true;
}

export function getSoloSnapshot(): SoloPlayerSnapshot | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(SOLO_PLAYER_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SoloPlayerSnapshot;
    if (!parsed || typeof parsed !== "object") return null;
    return {
      nowPlaying: parsed.nowPlaying ?? null,
      queue: Array.isArray(parsed.queue) ? parsed.queue : [],
      recentTracks: Array.isArray(parsed.recentTracks) ? parsed.recentTracks : [],
      autoplay: parsed.autoplay ?? true,
      shuffleEnabled: parsed.shuffleEnabled ?? false,
      repeatMode: parsed.repeatMode === "all" ? "all" : "off",
      crossfadeSec:
        parsed.crossfadeSec === 0 || parsed.crossfadeSec === 3 || parsed.crossfadeSec === 5
          ? parsed.crossfadeSec
          : 3,
      volume: typeof parsed.volume === "number" ? parsed.volume : 100,
      isMuted: Boolean(parsed.isMuted),
    };
  } catch {
    return null;
  }
}

export function saveSoloSnapshot(snapshot: SoloPlayerSnapshot): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(SOLO_PLAYER_KEY, JSON.stringify(snapshot));
  } catch {}
}
