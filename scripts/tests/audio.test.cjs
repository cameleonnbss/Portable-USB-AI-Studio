/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const audio = require("../server/audio.cjs");

const SR = 8000;

function sine(seconds, frequency = 440, amplitude = 0.5, sampleRate = SR) {
  const length = Math.round(seconds * sampleRate);
  const samples = new Float32Array(length);
  for (let i = 0; i < length; i++) samples[i] = Math.sin((2 * Math.PI * frequency * i) / sampleRate) * amplitude;
  return samples;
}

function peak(samples) {
  let max = 0;
  for (const value of samples) max = Math.max(max, Math.abs(value));
  return max;
}

test("WAV round-trip keeps sample rate, duration and amplitude", () => {
  const samples = sine(0.5, 440, 0.5);
  const wav = audio.encodeWav(samples, SR);
  const decoded = audio.decodeWav(wav);
  assert.equal(decoded.sampleRate, SR);
  assert.equal(decoded.channels, 1);
  assert.equal(decoded.samples.length, samples.length);
  assert.ok(Math.abs(decoded.durationSeconds - 0.5) < 0.001);
  assert.ok(Math.abs(peak(decoded.samples) - 0.5) < 0.01, `peak ${peak(decoded.samples)}`);
  // Values survive quantisation within one 16-bit step.
  for (let i = 0; i < samples.length; i += 97) {
    assert.ok(Math.abs(decoded.samples[i] - samples[i]) < 1 / 32000);
  }
});

test("decodeWav rejects non-WAV and unsupported formats", () => {
  assert.throws(() => audio.decodeWav(Buffer.from("not a wav at all, definitely not")), /Not a WAV/);
  const wav = audio.encodeWav(sine(0.01), SR);
  const bad = Buffer.from(wav);
  bad.writeUInt16LE(8, 20); // 8-bit PCM
  assert.throws(() => audio.decodeWav(bad), /bit depth|format/);
});

test("trimSilence removes silence but keeps a pad", () => {
  const sr = 1000;
  const samples = new Float32Array(1000);
  for (let i = 300; i < 700; i++) samples[i] = 0.5;
  const trimmed = audio.trimSilence(samples, sr, { threshold: 0.01, padMs: 10 });
  // 400 audible samples plus 10 ms of pad on each side at 1 kHz.
  assert.equal(trimmed.length, 420);
  assert.equal(audio.trimSilence(new Float32Array(500), sr).length, 0);
});

test("applyFade ramps both ends", () => {
  const sr = 1000;
  const samples = new Float32Array(1000).fill(1);
  const faded = audio.applyFade(samples, sr, { inMs: 100, outMs: 200 });
  assert.equal(faded[0], 0);
  assert.equal(faded[faded.length - 1], 0);
  assert.ok(faded[50] < 0.6);
  assert.ok(faded[500] > 0.99);
});

test("normalize scales the peak without clipping", () => {
  const quiet = sine(0.1, 440, 0.1);
  const loud = audio.normalize(quiet, { peak: 0.89 });
  assert.ok(Math.abs(peak(loud) - 0.89) < 0.01);
  const silent = audio.normalize(new Float32Array(10));
  assert.equal(peak(silent), 0);
});

test("changeSpeed halves the length and rejects bad factors", () => {
  const samples = sine(1);
  assert.equal(audio.changeSpeed(samples, 2).length, 4000);
  assert.equal(audio.changeSpeed(samples, 0.5).length, 16000);
  assert.throws(() => audio.changeSpeed(samples, 0), /positive/);
});

test("processAudio trims, fades, speeds and normalises in order", () => {
  const sr = 1000;
  const samples = new Float32Array(1000);
  for (let i = 100; i < 900; i++) samples[i] = 0.2;
  const out = audio.processAudio(samples, sr, { fadeInMs: 50, fadeOutMs: 50, speed: 2, peak: 0.8 });
  assert.ok(out.length < 450, `length ${out.length}`);
  assert.ok(Math.abs(peak(out) - 0.8) < 0.05);
  assert.ok(Math.abs(out[0]) < 0.02);
});

test("renderMusic produces the requested duration, key and chords", () => {
  const track = audio.renderMusic({ style: "synthwave", key: "a", scale: "minor", tempo: 120, bars: 4, seed: 7, sampleRate: SR });
  assert.equal(track.durationSeconds, 8); // 4 bars * 4 beats at 120 bpm
  assert.equal(track.samples.length, 8 * SR);
  assert.equal(track.chords.length, 4);
  assert.equal(track.chords[0].bar, 1);
  assert.deepEqual(track.chords.map((chord) => chord.degree), [0, 5, 3, 4]);
  assert.ok(peak(track.samples) > 0.5 && peak(track.samples) <= 0.86, `peak ${peak(track.samples)}`);
});

test("every style renders audible audio at a sane length", () => {
  for (const style of Object.keys(audio.STYLES)) {
    const track = audio.renderMusic({ style, tempo: 90, bars: 2, sampleRate: SR, seed: 3 });
    assert.ok(track.samples.length > 0, `${style} produced nothing`);
    assert.ok(peak(track.samples) > 0.2, `${style} is too quiet`);
    assert.equal(track.durationSeconds, Number(((2 * 4 * 60) / 90).toFixed(2)), `${style} duration`);
  }
});

test("renderMusic is deterministic for a seed and varies with another", () => {
  const a = audio.renderMusic({ style: "chiptune", tempo: 100, bars: 2, seed: 11, sampleRate: SR });
  const b = audio.renderMusic({ style: "chiptune", tempo: 100, bars: 2, seed: 11, sampleRate: SR });
  const c = audio.renderMusic({ style: "chiptune", tempo: 100, bars: 2, seed: 12, sampleRate: SR });
  assert.deepEqual(Array.from(a.samples.slice(0, 500)), Array.from(b.samples.slice(0, 500)));
  assert.notDeepEqual(Array.from(a.samples.slice(0, 500)), Array.from(c.samples.slice(0, 500)));
});

test("renderMusic clamps silly parameters instead of failing", () => {
  const track = audio.renderMusic({ style: "nope", key: "zzz", scale: "nope", tempo: 1000, bars: 999, sampleRate: 999999 });
  assert.ok(audio.STYLES[track.style]);
  assert.equal(track.bars, 16);
  assert.equal(track.tempo, 200);
  assert.equal(track.sampleRate, 48000);
});
