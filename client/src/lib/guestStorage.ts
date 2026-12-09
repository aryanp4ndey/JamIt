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

export const AUTH_CHANGE_EVENT = "jamit:auth-changed";

const GUEST_SESSION_KEY = "jamit_guest_session";
const GUEST_LIKED_KEY = "jamit_guest_liked";
const GUEST_ROOMS_KEY = "jamit_guest_rooms";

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
