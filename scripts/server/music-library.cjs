/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * Music library: turn generator settings into a track and write it to disk.
 *
 * The Music Studio route and the agent's `generate_music` tool both come
 * through here, so a track made by the agent looks exactly like one made by
 * hand: same id shape, same WAV, same metadata the library lists and the
 * waveform reads.
 */

"use strict";

const fs = require("node:fs");
const path = require("node:path");
const audioEngine = require("./audio.cjs");

function timestamp(date = new Date()) {
  return date.toISOString().replace(/[-:.TZ]/g, "").slice(0, 14);
}

function trackId(stamp, random = Math.random) {
  return `music_${stamp}_${random().toString(36).slice(2, 6)}`;
}

/**
 * Render a track in memory.
 *
 * `options.audio` lets a test pass a stub engine; `options.stamp` and
 * `options.id` make the name deterministic.
 */
function buildMusicTrack(input = {}, options = {}) {
  const audio = options.audio || audioEngine;
  const seed = Number(input.seed) || 1;
  const rendered = audio.renderMusic({
    style: input.style,
    key: input.key,
    scale: input.scale,
    tempo: input.tempo,
    bars: input.bars,
    seed,
    sampleRate: Number(input.sampleRate) || 44100,
  });
  const stamp = options.stamp || timestamp();
  const id = String(options.id || trackId(stamp, options.random)).replace(/[^a-z0-9_-]/gi, "");
  const audioFile = `${id}.wav`;
  const track = {
    id,
    audioFile,
    kind: "generated",
    style: rendered.style,
    key: rendered.key,
    scale: rendered.scale,
    tempo: rendered.tempo,
    bars: rendered.bars,
    chords: rendered.chords,
    swing: rendered.swing,
    durationSeconds: rendered.durationSeconds,
    sampleRate: rendered.sampleRate,
    channels: rendered.channels,
    analysis: rendered.analysis,
    peaks: rendered.peaks,
    seed,
    createdAt: (options.date || new Date()).toISOString(),
    url: `/music/${encodeURIComponent(audioFile)}`,
  };
  const wav = audio.encodeWav(rendered.samples, rendered.sampleRate, rendered.channels);
  return { track, wav, rendered };
}

/** Write the WAV and its metadata into `dir`. Returns the saved track. */
function saveMusicTrack(dir, built) {
  if (!built || !built.track || !built.wav) throw new Error("Nothing to save.");
  const audioFile = path.basename(String(built.track.audioFile || ""));
  const metaFile = `${path.basename(String(built.track.id || ""))}.json`;
  if (!audioFile || !metaFile || metaFile === ".json") throw new Error("Invalid track id.");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, audioFile), built.wav);
  const tmp = path.join(dir, `${metaFile}.tmp`);
  fs.writeFileSync(tmp, JSON.stringify(built.track, null, 2), "utf8");
  fs.renameSync(tmp, path.join(dir, metaFile));
  return built.track;
}

/** Build and save in one call — what both entry points actually need. */
function createMusicTrack(dir, input = {}, options = {}) {
  return saveMusicTrack(dir, buildMusicTrack(input, options));
}

/** Read a saved track's metadata and the WAV that goes with it. */
function readSavedTrack(dir, id) {
  const safe = path.basename(String(id || "").replace(/\.json$/i, ""));
  if (!safe) throw new Error("Missing track id.");
  const metaPath = path.join(dir, `${safe}.json`);
  if (!fs.existsSync(metaPath)) throw new Error("Track not found.");
  const meta = JSON.parse(fs.readFileSync(metaPath, "utf8"));
  const audioPath = path.join(dir, path.basename(String(meta.audioFile || "")));
  if (!fs.existsSync(audioPath)) throw new Error("Track audio is missing.");
  return { meta, audioPath };
}

/** The processing options, with the same defaults the studio form sends. */
function normalizeProcessOps(input = {}) {
  return {
    trim: input.trim !== false,
    threshold: input.threshold,
    padMs: input.padMs,
    fadeInMs: Number(input.fadeInMs) || 0,
    fadeOutMs: Number(input.fadeOutMs) || 0,
    fadeCurve: ["linear", "exponential", "logarithmic"].includes(input.fadeCurve) ? input.fadeCurve : "linear",
    speed: Number(input.speed) || 1,
    gainDb: Number(input.gainDb) || 0,
    lowpassHz: Number(input.lowpassHz) || 0,
    highpassHz: Number(input.highpassHz) || 0,
    reverse: Boolean(input.reverse),
    loopSeconds: Number(input.loopSeconds) || 0,
    normalize: input.normalize !== false,
    peak: Number(input.peak) || 0.89,
  };
}

/**
 * Apply the audio tools to a saved track and write the result as a new track.
 * The original WAV and metadata are never touched, exactly like the UI.
 */
function processSavedTrack(dir, input = {}, options = {}) {
  const audio = options.audio || audioEngine;
  const { meta, audioPath } = readSavedTrack(dir, input.id);
  const decoded = audio.decodeWav(fs.readFileSync(audioPath));
  const ops = normalizeProcessOps(input);
  const processed = audio.processAudio({ left: decoded.left, right: decoded.right }, decoded.sampleRate, ops);
  if (!processed.left.length) throw new Error("The result is empty — check the trim settings.");
  const stamp = options.stamp || timestamp();
  const id = `${meta.id}_edit_${stamp}_${(options.random || Math.random)().toString(36).slice(2, 6)}`.replace(/[^a-z0-9_-]/gi, "");
  const audioFile = `${id}.wav`;
  const track = {
    ...meta,
    id,
    audioFile,
    kind: "edited",
    editedFrom: meta.id,
    ops,
    durationSeconds: Number((processed.left.length / decoded.sampleRate).toFixed(2)),
    analysis: audio.analyze(processed.left, processed.right),
    peaks: audio.waveformPeaks(processed.left, processed.right, 160),
    createdAt: (options.date || new Date()).toISOString(),
    url: `/music/${encodeURIComponent(audioFile)}`,
  };
  fs.writeFileSync(path.join(dir, audioFile), audio.encodeWav(audio.interleave(processed.left, processed.right), decoded.sampleRate, 2));
  const metaFile = `${id}.json`;
  const tmp = path.join(dir, `${metaFile}.tmp`);
  fs.writeFileSync(tmp, JSON.stringify(track, null, 2), "utf8");
  fs.renameSync(tmp, path.join(dir, metaFile));
  return track;
}

module.exports = {
  timestamp,
  trackId,
  buildMusicTrack,
  saveMusicTrack,
  createMusicTrack,
  readSavedTrack,
  normalizeProcessOps,
  processSavedTrack,
};
