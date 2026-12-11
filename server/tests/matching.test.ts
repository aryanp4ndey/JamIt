import test from "node:test";
import assert from "node:assert/strict";
import {
  extractArtistName,
  hasUnwantedVersionTag,
  isArtistMatch,
  isDurationMatchMs,
  isStrictTitleMatch,
  normalizeStr,
  parseDurationMs,
  sanitizeArtistHint,
  upscaleJioImage,
} from "../src/lib/matching.js";

test("normalizeStr strips punctuation and normalizes whitespace/case", () => {
  assert.equal(normalizeStr("  In Da Club (Explicit)!  "), "in da club explicit");
  assert.equal(normalizeStr("Still   D.R.E."), "still dre");
});

test("isDurationMatchMs accepts matches within 3s tolerance and optional bounds", () => {
  assert.equal(isDurationMatchMs(200_000, 202_500), true);
  assert.equal(isDurationMatchMs(200_000, 204_000), false);
  assert.equal(isDurationMatchMs(200_000, undefined), true);
  assert.equal(isDurationMatchMs(0, 200_000), true);
});

test("upscaleJioImage upgrades thumbnail dimensions cleanly", () => {
  assert.equal(
    upscaleJioImage("https://c.saavncdn.com/123/art_150x150.jpg"),
    "https://c.saavncdn.com/123/art_500x500.jpg",
  );
  assert.equal(
    upscaleJioImage("https://c.saavncdn.com/123/art_50x50.jpg"),
    "https://c.saavncdn.com/123/art_500x500.jpg",
  );
  assert.equal(upscaleJioImage(""), "");
});

test("sanitizeArtistHint strips placeholder artists like Unknown Artist", () => {
  assert.equal(sanitizeArtistHint("Unknown Artist"), "");
  assert.equal(sanitizeArtistHint("unknown"), "");
  assert.equal(sanitizeArtistHint("Karan Aujla, Unknown Artist"), "Karan Aujla");
  assert.equal(sanitizeArtistHint("  Karan Aujla  "), "Karan Aujla");
});

test("extractArtistName and parseDurationMs handle string, object, and array shapes", () => {
  assert.equal(extractArtistName("Karan Aujla"), "Karan Aujla");
  assert.equal(extractArtistName({ name: "Jxggi" }), "Jxggi");
  assert.equal(extractArtistName([{ name: "Karan Aujla" }, { name: "Ikky" }]), "Karan Aujla, Ikky");
  assert.equal(extractArtistName("Unknown Artist"), "");

  assert.equal(parseDurationMs("3:39"), 219_000);
  assert.equal(parseDurationMs("1:02:03"), 3_723_000);
  assert.equal(parseDurationMs(215), 215_000);
  assert.equal(parseDurationMs(undefined), 0);
});

test("isArtistMatch rejects unrelated artists and accepts shared primary artists", () => {
  assert.equal(isArtistMatch("Karan Aujla, MXRCI", "Karan Aujla"), true);
  assert.equal(isArtistMatch("Amrit Maan, Shipra Goyal", "Karan Aujla"), false);
  assert.equal(isArtistMatch("Tec 77", "Karan Aujla"), false);
  assert.equal(isArtistMatch("AR Rahman", "A.R. Rahman"), true);
});

test("isStrictTitleMatch and hasUnwantedVersionTag reject mashups/remixes when unrequested", () => {
  assert.equal(isStrictTitleMatch("Straight Up", "Straight Up"), true);
  assert.equal(isStrictTitleMatch("Straight Up (feat. Karan Aujla)", "Straight Up"), true);
  assert.equal(hasUnwantedVersionTag("AUJLA SZN 1 Nonstop Mashup", "Straight Up"), true);
  assert.equal(isStrictTitleMatch("Straight Up (Slowed + Reverb)", "Straight Up"), false);
  assert.equal(isStrictTitleMatch("Straight Up (Slowed + Reverb)", "Straight Up Slowed"), true);
  assert.equal(isStrictTitleMatch("She Move It Like (Straight Up Punjab Live Version)", "Straight Up"), false);
});
