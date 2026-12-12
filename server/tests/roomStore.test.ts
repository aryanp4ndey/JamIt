import test from "node:test";
import assert from "node:assert/strict";
import { MemoryRoomStore } from "../src/lib/roomStore.js";
import { getPlayback, getQueue, seedRoomState } from "../src/ws/roomManager.js";

test("MemoryRoomStore manages timeline, queue, members, and cleanup", async () => {
  const store = new MemoryRoomStore();
  const code = "TESTRM";

  const tl = await store.getTimeline(code);
  assert.equal(tl.videoId, null);
  assert.equal(tl.isPlaying, false);

  await store.addToQueue(code, {
    id: "q1",
    source: "jiosaavn",
    videoId: "123456",
    name: "Song A",
    artists: [{ name: "Artist A" }],
    image: "",
  });
  await store.addToQueue(code, {
    id: "q2",
    source: "youtube",
    videoId: "dQw4w9WgXcQ",
    name: "Song B",
    artists: [{ name: "Artist B" }],
    image: "",
  });
  assert.equal((await store.getQueue(code)).length, 2);

  await store.removeFromQueue(code, "q1");
  const remaining = await store.getQueue(code);
  assert.equal(remaining.length, 1);
  assert.equal(remaining[0].id, "q2");

  await store.addMember(code, { userId: "u1", name: "Nick", joinedAt: Date.now() });
  assert.equal((await store.getMembers(code)).length, 1);
  await store.removeMember(code, "u1");
  assert.equal((await store.getMembers(code)).length, 0);

  await store.clearQueue(code);
  assert.equal((await store.getQueue(code)).length, 0);

  await store.destroy(code);
});

test("seedRoomState pre-populates room playback and queue for solo-to-jam handoff", async () => {
  const code = `SEED${Date.now().toString().slice(-4)}`;
  await seedRoomState(code, "host_1", {
    initialTrack: {
      videoId: "dQw4w9WgXcQ",
      source: "youtube",
      trackName: "Seed Track",
      artistName: "Tester",
      image: "https://example.com/art.jpg",
      currentTime: 35,
      isPlaying: true,
      durationMs: 210_000,
    },
    queue: [
      {
        id: "seed-q1",
        source: "jiosaavn",
        videoId: "998877",
        name: "Up Next Song",
        artists: [{ name: "Artist 2" }],
        image: "",
      },
    ],
  });

  const pb = await getPlayback(code);
  const q = await getQueue(code);
  assert.equal(pb?.videoId, "dQw4w9WgXcQ");
  assert.equal(pb?.trackName, "Seed Track");
  assert.equal(pb?.isPlaying, true);
  assert.ok(pb && pb.currentTime >= 35 && pb.currentTime < 36);
  assert.equal(q.length, 1);
  assert.equal(q[0].videoId, "998877");
});
