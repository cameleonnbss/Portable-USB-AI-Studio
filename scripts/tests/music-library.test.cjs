/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const audioEngine = require("../server/audio.cjs");
const library = require("../server/music-library.cjs");

function tempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "music-library-"));
}

test("buildMusicTrack renders a WAV plus the metadata the studio lists", () => {
  const built = library.buildMusicTrack(
    { style: "lofi", key: "a", scale: "minor", tempo: 84, bars: 2, seed: 7 },
    { id: "music_test_0001", stamp: "20261208120000" },
  );
  assert.equal(built.track.id, "music_test_0001");
  assert.equal(built.track.audioFile, "music_test_0001.wav");
  assert.equal(built.track.url, "/music/music_test_0001.wav");
  assert.equal(built.track.kind, "generated");
  assert.equal(built.track.style, "lofi");
  assert.equal(built.track.tempo, 84);
  assert.equal(built.track.seed, 7);
  assert.ok(built.track.durationSeconds > 0);
  assert.ok(Array.isArray(built.track.peaks) && built.track.peaks.length > 0);
  assert.equal(typeof built.track.analysis.peakDb, "number");

  assert.equal(built.wav.toString("ascii", 0, 4), "RIFF");
  const decoded = audioEngine.decodeWav(built.wav);
  assert.equal(decoded.channels, 2);
});

test("saveMusicTrack writes the WAV and a metadata file for the same id", () => {
  const dir = tempDir();
  const built = library.buildMusicTrack({ style: "synthwave", bars: 1, seed: 3 }, { id: "music_saved_0001" });
  const saved = library.saveMusicTrack(dir, built);

  const wavPath = path.join(dir, "music_saved_0001.wav");
  const metaPath = path.join(dir, "music_saved_0001.json");
  assert.ok(fs.existsSync(wavPath));
  assert.ok(fs.existsSync(metaPath));
  const meta = JSON.parse(fs.readFileSync(metaPath, "utf8"));
  assert.equal(meta.id, saved.id);
  assert.equal(meta.audioFile, "music_saved_0001.wav");
  assert.equal(meta.style, "synthwave");
  assert.ok(meta.analysis && typeof meta.analysis.rmsDb === "number");
  assert.equal(fs.readdirSync(dir).filter((file) => file.endsWith(".tmp")).length, 0);
});

test("the same seed renders the same track and an unknown style still renders", () => {
  const options = { id: "music_same_0001" };
  const first = library.buildMusicTrack({ style: "ambient", bars: 1, seed: 42 }, options);
  const second = library.buildMusicTrack({ style: "ambient", bars: 1, seed: 42 }, options);
  assert.deepEqual(first.track.peaks, second.track.peaks);

  const fallback = library.buildMusicTrack({ style: "not-a-style", bars: 1 }, { id: "music_fallback_0001" });
  assert.equal(fallback.track.style, "lofi");
});

test("track ids are sanitised and an empty build is refused", () => {
  const built = library.buildMusicTrack({ bars: 1 }, { id: "../../etc/passwd" });
  assert.equal(built.track.id, "etcpasswd");
  assert.throws(() => library.saveMusicTrack(tempDir(), { track: { id: "x", audioFile: "x.wav" } }), /Nothing to save/);
});

test("processSavedTrack writes an edited copy and leaves the original alone", () => {
  const dir = tempDir();
  library.saveMusicTrack(dir, library.buildMusicTrack({ style: "lofi", bars: 1, seed: 5 }, { id: "music_orig_0001" }));
  const edited = library.processSavedTrack(dir, { id: "music_orig_0001", gainDb: 6, fadeInMs: 100, fadeOutMs: 100 });

  assert.match(edited.id, /^music_orig_0001_edit_/);
  assert.equal(edited.kind, "edited");
  assert.equal(edited.editedFrom, "music_orig_0001");
  assert.equal(edited.ops.gainDb, 6);
  assert.ok(edited.durationSeconds > 0);
  assert.equal(edited.url, `/music/${encodeURIComponent(edited.audioFile)}`);

  assert.ok(fs.existsSync(path.join(dir, "music_orig_0001.wav")));
  assert.ok(fs.existsSync(path.join(dir, `${edited.id}.wav`)));
  const meta = JSON.parse(fs.readFileSync(path.join(dir, `${edited.id}.json`), "utf8"));
  assert.equal(meta.editedFrom, "music_orig_0001");
  assert.equal(meta.kind, "edited");
});

test("a missing track and the studio's default audio-tool options", () => {
  assert.throws(() => library.processSavedTrack(tempDir(), { id: "nope" }), /Track not found/);
  assert.throws(() => library.processSavedTrack(tempDir(), {}), /Missing track id/);
  const ops = library.normalizeProcessOps({ gainDb: "3", fadeCurve: "bogus" });
  assert.equal(ops.gainDb, 3);
  assert.equal(ops.fadeCurve, "linear");
  assert.equal(ops.trim, true);
  assert.equal(ops.normalize, true);
  assert.equal(ops.speed, 1);
});
