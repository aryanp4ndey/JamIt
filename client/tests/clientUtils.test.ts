import test, { afterEach, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { fmt, fmtSec } from "../src/utils/formatters";
import { computePosition } from "../src/utils/types";
import { getArtworkSrc } from "../src/utils/artwork";
import {
  addTrackToGuestPlaylist,
  createGuestPlaylist,
  deleteGuestPlaylist,
  getGuestLikedTracks,
  getGuestPlaylistById,
  getGuestSession,
  getSoloSnapshot,
  removeTrackFromGuestPlaylist,
  saveGuestSession,
  saveSoloSnapshot,
  toggleGuestLikedTrack,
} from "../src/lib/guestStorage";

const memoryStore = new Map<string, string>();
const mockStorage = {
  getItem: (k: string) => (memoryStore.has(k) ? memoryStore.get(k)! : null),
  setItem: (k: string, v: string) => {
    memoryStore.set(k, String(v));
  },
  removeItem: (k: string) => {
    memoryStore.delete(k);
  },
  clear: () => {
    memoryStore.clear();
  },
};

const origWindow = (globalThis as any).window;
const origLocalStorage = (globalThis as any).localStorage;

beforeEach(() => {
  memoryStore.clear();
  (globalThis as any).localStorage = mockStorage;
  (globalThis as any).window = {
    dispatchEvent: () => true,
  };
  (globalThis as any).Event = class MockEvent {
    type: string;
    constructor(type: string) {
      this.type = type;
    }
  };
});

afterEach(() => {
  (globalThis as any).window = origWindow;
  (globalThis as any).localStorage = origLocalStorage;
});

test("formatters format milliseconds and seconds safely", () => {
  assert.equal(fmt(0), "0:00");
  assert.equal(fmt(65_000), "1:05");
  assert.equal(fmtSec(NaN), "0:00");
  assert.equal(fmtSec(125), "2:05");
});

test("computePosition interpolates timeline smoothly while playing", () => {
  const base = {
    videoId: "abc",
    source: "youtube",
    trackName: "Song",
    artistName: "Artist",
    image: "",
    isPlaying: true,
    positionSec: 12,
    anchorServerTime: 50_000,
    shuffle: false,
    repeatMode: "off" as const,
  };
  assert.equal(computePosition(base, 54_000), 16);
  assert.equal(computePosition({ ...base, isPlaying: false }, 90_000), 12);
});

test("getArtworkSrc proxies supported CDNs and falls back to YouTube ID", () => {
  assert.equal(getArtworkSrc("/queue/pfp.jpg"), "/queue/pfp.jpg");
  assert.equal(getArtworkSrc("", "dQw4w9WgXcQ"), "/api/artwork?v=dQw4w9WgXcQ");
  assert.equal(
    getArtworkSrc("https://i.scdn.co/image/abc123"),
    "/api/artwork?url=https%3A%2F%2Fi.scdn.co%2Fimage%2Fabc123",
  );
  assert.equal(
    getArtworkSrc("https://image-cdn-ak.spotifycdn.com/image/xyz"),
    "/api/artwork?url=https%3A%2F%2Fimage-cdn-ak.spotifycdn.com%2Fimage%2Fxyz",
  );
});

test("guestStorage handles sessions, liked toggles, playlist CRUD, and solo snapshot", () => {
  saveGuestSession({
    token: "tok_guest",
    user: { id: "g1", name: "Guest", email: "Browser-only session", image: null, role: "guest", isGuest: true },
    expiresAt: new Date(Date.now() + 60_000).toISOString(),
  });
  assert.equal(getGuestSession()?.user.id, "g1");

  const track = {
    id: "t1",
    videoId: "dQw4w9WgXcQ",
    source: "youtube",
    trackName: "Never Gonna Give You Up",
    artistName: "Rick Astley",
    image: "",
    durationMs: 212_000,
  };
  const likedOn = toggleGuestLikedTrack(track);
  assert.equal(likedOn.liked, true);
  assert.equal(getGuestLikedTracks().length, 1);

  const likedOff = toggleGuestLikedTrack(track);
  assert.equal(likedOff.liked, false);
  assert.equal(getGuestLikedTracks().length, 0);

  const pl = createGuestPlaylist("Gym Mix");
  const add1 = addTrackToGuestPlaylist(pl.id, track);
  assert.equal(add1.added, true);
  const dup = addTrackToGuestPlaylist(pl.id, track);
  assert.equal(dup.duplicate, true);
  assert.equal(getGuestPlaylistById(pl.id)?.tracks.length, 1);

  removeTrackFromGuestPlaylist(pl.id, track.videoId);
  assert.equal(getGuestPlaylistById(pl.id)?.tracks.length, 0);
  assert.equal(deleteGuestPlaylist(pl.id), true);

  saveSoloSnapshot({
    nowPlaying: null,
    queue: [],
    recentTracks: [],
    autoplay: true,
    shuffleEnabled: false,
    repeatMode: "all",
    crossfadeSec: 5,
    volume: 85,
    isMuted: false,
  });
  const snap = getSoloSnapshot();
  assert.equal(snap?.crossfadeSec, 5);
  assert.equal(snap?.repeatMode, "all");
});
