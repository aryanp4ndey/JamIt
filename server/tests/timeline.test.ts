import test from "node:test";
import assert from "node:assert/strict";
import {
  createPauseSnapshot,
  createResumeSnapshot,
  currentPosition,
  effectiveElapsedMs,
  type TimelineSnapshot,
} from "../src/lib/timeline.js";

function makeSnapshot(overrides: Partial<TimelineSnapshot> = {}): TimelineSnapshot {
  return {
    videoId: "abc123def45",
    trackName: "Midnight City",
    artistName: "M83",
    image: "",
    isPlaying: true,
    positionSec: 10,
    anchorServerTime: 100_000,
    startedAt: 90_000,
    pausedDurationMs: 0,
    durationMs: 240_000,
    ...overrides,
  };
}

test("currentPosition stays fixed while paused and advances linearly while playing", () => {
  const paused = makeSnapshot({ isPlaying: false, positionSec: 42.5, anchorServerTime: 100_000 });
  assert.equal(currentPosition(paused, 125_000), 42.5);

  const playing = makeSnapshot({ isPlaying: true, positionSec: 10, anchorServerTime: 100_000 });
  assert.equal(currentPosition(playing, 105_500), 15.5);

  const earlyClock = makeSnapshot({ isPlaying: true, positionSec: 0, anchorServerTime: 100_000 });
  assert.equal(currentPosition(earlyClock, 95_000), 0);
});

test("createPauseSnapshot freezes computed playback position", () => {
  const playing = makeSnapshot({ isPlaying: true, positionSec: 20, anchorServerTime: 100_000 });
  const paused = createPauseSnapshot(playing, 108_000);
  assert.equal(paused.isPlaying, false);
  assert.equal(paused.positionSec, 28);
  assert.equal(paused.anchorServerTime, 108_000);
});

test("createResumeSnapshot accumulates pausedDurationMs accurately", () => {
  const paused = makeSnapshot({
    isPlaying: false,
    positionSec: 28,
    anchorServerTime: 108_000,
    pausedDurationMs: 2_000,
  });
  const resumed = createResumeSnapshot(paused, 113_000);
  assert.equal(resumed.isPlaying, true);
  assert.equal(resumed.positionSec, 28);
  assert.equal(resumed.anchorServerTime, 113_000);
  assert.equal(resumed.pausedDurationMs, 7_000);
});

test("effectiveElapsedMs subtracts past and active pause durations", () => {
  const paused = makeSnapshot({
    isPlaying: false,
    startedAt: 100_000,
    pausedDurationMs: 5_000,
    anchorServerTime: 120_000,
  });
  // Total wall: 30_000 - 5_000 past pause - 10_000 current pause = 15_000
  assert.equal(effectiveElapsedMs(paused, 130_000), 15_000);

  const unstarted = makeSnapshot({ startedAt: 0 });
  assert.equal(effectiveElapsedMs(unstarted, 130_000), 0);
});
