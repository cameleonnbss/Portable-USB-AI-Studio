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

test("stereo WAV round-trip keeps both channels", () => {
  const left = sine(0.05, 440, 0.5);
  const right = sine(0.05, 880, 0.25);
  const wav = audio.encodeWav(audio.interleave(left, right), SR, 2);
  const decoded = audio.decodeWav(wav);
  assert.equal(decoded.channels, 2);
  assert.equal(decoded.sampleRate, SR);
  assert.equal(decoded.left.length, left.length);
  assert.ok(Math.abs(peak(decoded.left) - 0.5) < 0.01);
  assert.ok(Math.abs(peak(decoded.right) - 0.25) < 0.01);
  for (let i = 0; i < left.length; i += 37) {
    assert.ok(Math.abs(decoded.left[i] - left[i]) < 1 / 30000);
    assert.ok(Math.abs(decoded.right[i] - right[i]) < 1 / 30000);
  }
  // Mono mixdown is the average of both channels.
  assert.ok(Math.abs(decoded.samples[3] - (decoded.left[3] + decoded.right[3]) / 2) < 1e-6);
});

test("mono WAV round-trip and header rejection", () => {
  const samples = sine(0.2, 440, 0.5);
  const decoded = audio.decodeWav(audio.encodeWav(samples, SR));
  assert.equal(decoded.channels, 1);
  assert.equal(decoded.samples.length, samples.length);
  assert.ok(Math.abs(decoded.durationSeconds - 0.2) < 0.001);
  assert.throws(() => audio.decodeWav(Buffer.from("definitely not a wav file at all")), /Not a WAV/);
  const bad = Buffer.from(audio.encodeWav(sine(0.01), SR));
  bad.writeUInt16LE(8, 20);
  assert.throws(() => audio.decodeWav(bad), /bit depth|format/);
});

test("trimSilence keeps an aligned pad around the audio", () => {
  const samples = new Float32Array(1000);
  for (let i = 300; i < 700; i++) samples[i] = 0.5;
  assert.equal(audio.trimSilence(samples, 1000, { threshold: 0.01, padMs: 10 }).length, 420);
  assert.equal(audio.trimSilence(new Float32Array(500), 1000).length, 0);
  const range = audio.trimRange(samples, 1000, { threshold: 0.01, padMs: 0 });
  assert.equal(range.start, 300);
  assert.equal(range.end, 699);
});

test("fades ramp with a selectable curve", () => {
  const samples = new Float32Array(1000).fill(1);
  const linear = audio.applyFade(samples, 1000, { inMs: 100, outMs: 100 });
  assert.equal(linear[0], 0);
  assert.equal(linear[999], 0);
  assert.ok(Math.abs(linear[50] - 0.5) < 0.02);
  const exponential = audio.applyFade(samples, 1000, { inMs: 100, curve: "exponential" });
  assert.ok(exponential[50] < linear[50] - 0.1, "exponential fades faster at the start");
  const logarithmic = audio.applyFade(samples, 1000, { inMs: 100, curve: "logarithmic" });
  assert.ok(logarithmic[50] > linear[50] + 0.1, "logarithmic fades slower at the start");
});

test("gain, reverse and normalise behave", () => {
  const samples = sine(0.1, 440, 0.2);
  const boosted = audio.applyGain(samples, 6);
  assert.ok(Math.abs(peak(boosted) / peak(samples) - 1.995) < 0.02);
  const reversed = audio.reverse(samples);
  assert.equal(reversed[0], samples[samples.length - 1]);
  const normalized = audio.normalize(samples, { peak: 0.89 });
  assert.ok(Math.abs(peak(normalized) - 0.89) < 0.01);
  const silent = audio.normalize(new Float32Array(10));
  assert.equal(peak(silent), 0);
  const clipped = audio.softClip(Float32Array.from([2, -2, 0.1]), 0.98);
  assert.ok(peak(clipped) <= 1);
  assert.ok(clipped[2] > 0.09, "quiet samples pass through");
  assert.ok(Math.abs(clipped[2] - 0.1) < 1e-6);
});

test("lowpass and highpass move the spectrum the right way", () => {
  const lowTone = sine(0.2, 200, 0.5);
  const highTone = sine(0.2, 3500, 0.5);
  const filteredLow = audio.lowpass(lowTone, SR, 600);
  const filteredHigh = audio.lowpass(highTone, SR, 600);
  assert.ok(peak(filteredLow) > 0.4, `low tone kept (${peak(filteredLow)})`);
  assert.ok(peak(filteredHigh) < 0.12, `high tone removed (${peak(filteredHigh)})`);
  const hpLow = audio.highpass(lowTone, SR, 600);
  const hpHigh = audio.highpass(highTone, SR, 600);
  assert.ok(peak(hpLow) < 0.15);
  assert.ok(peak(hpHigh) > 0.35, `high tone kept (${peak(hpHigh)})`);
});

test("changeSpeed and loopTo change length without breaking", () => {
  const samples = sine(1);
  assert.equal(audio.changeSpeed(samples, 2).length, 4000);
  assert.equal(audio.changeSpeed(samples, 0.5).length, 16000);
  assert.throws(() => audio.changeSpeed(samples, 0), /positive/);
  const looped = audio.loopTo(Float32Array.from([0, 1, 2, 3]), 1, 2);
  assert.equal(looped.length, 2);
  assert.deepEqual(Array.from(looped), [0, 1]);
  assert.equal(audio.loopTo(new Float32Array(0), 1, 5).length, 0);
});

test("processAudio handles stereo pairs and trims both channels together", () => {
  const left = new Float32Array(1000);
  const right = new Float32Array(1000);
  for (let i = 200; i < 800; i++) { left[i] = 0.3; right[i] = -0.2; }
  const result = audio.processAudio({ left, right }, 1000, { speed: 2, fadeInMs: 20, peak: 0.8 });
  assert.equal(result.left.length, result.right.length);
  assert.equal(result.left.length, 340, "400 trimmed samples + 80 pad, halved by 2x speed");
  assert.ok(Math.abs(peak(result.left) - 0.8) < 0.05);
  assert.ok(Math.abs(peak(result.right) - 0.8) < 0.05);
  assert.ok(result.left[0] < 0.05, "fade in starts at zero");
  const mono = audio.processAudio(sine(0.2, 440, 0.2), SR, { gainDb: 3 });
  assert.ok(mono instanceof Float32Array);
});

test("analyze reports peak, RMS and clipping", () => {
  const stats = audio.analyze(sine(0.5, 440, 0.5), sine(0.5, 440, 0.5));
  assert.ok(Math.abs(stats.peak - 0.5) < 0.01);
  assert.ok(stats.rmsDb < 0 && stats.rmsDb > -12, `rms ${stats.rmsDb} dB`);
  assert.equal(stats.clippedSamples, 0);
  const hot = audio.analyze(new Float32Array([1, -1, 1]), new Float32Array([1, -1, 1]));
  assert.equal(hot.clippedSamples, 3);
});

test("waveformPeaks returns a bounded min/max envelope", () => {
  const peaks = audio.waveformPeaks(sine(1, 440, 0.5), sine(1, 440, 0.5), 50);
  assert.equal(peaks.length, 50);
  for (const [min, max] of peaks) {
    assert.ok(min <= 0 && max >= 0);
    assert.ok(Math.abs(min) <= 0.51 && max <= 0.51);
  }
  const loud = audio.waveformPeaks(new Float32Array(1000).fill(0.5), new Float32Array(1000).fill(0.5), 4);
  assert.deepEqual(loud[0], [0.5, 0.5]);
  assert.equal(audio.waveformPeaks(new Float32Array(0), new Float32Array(0), 5).length, 5);
});

test("renderMusic produces stereo audio with the requested structure", () => {
  const track = audio.renderMusic({ style: "synthwave", key: "a", scale: "minor", tempo: 120, bars: 4, seed: 7, sampleRate: SR });
  assert.equal(track.channels, 2);
  assert.equal(track.durationSeconds, 8);
  assert.equal(track.left.length, 8 * SR);
  assert.equal(track.chords.length, 4);
  assert.deepEqual(track.chords.map((chord) => chord.degree), [0, 5, 3, 4]);
  assert.equal(track.chords[0].notes.length, 3);
  assert.match(track.chords[0].notes[0], /^[A-G]#?\d$/);
  assert.ok(track.analysis.peak > 0.5, `peak ${track.analysis.peak}`);
  assert.equal(track.peaks.length, 160);
  // Stereo field: the channels must differ (detuned, panned parts).
  let difference = 0;
  for (let i = 0; i < track.left.length; i += 97) difference += Math.abs(track.left[i] - track.right[i]);
  assert.ok(difference > 0.5, `channels differ (${difference.toFixed(3)})`);
});

test("renderMusic is deterministic per seed and varies with another", () => {
  const base = { style: "chiptune", tempo: 100, bars: 2, sampleRate: SR };
  const a = audio.renderMusic({ ...base, seed: 11 });
  const b = audio.renderMusic({ ...base, seed: 11 });
  const c = audio.renderMusic({ ...base, seed: 12 });
  assert.deepEqual(Array.from(a.left.slice(0, 800)), Array.from(b.left.slice(0, 800)));
  assert.notDeepEqual(Array.from(a.left.slice(0, 800)), Array.from(c.left.slice(0, 800)));
});

test("every style renders audible, non-clipped audio", () => {
  for (const style of Object.keys(audio.STYLES)) {
    const track = audio.renderMusic({ style, tempo: 90, bars: 2, sampleRate: SR, seed: 3 });
    assert.ok(track.analysis.peak > 0.5, `${style} too quiet (${track.analysis.peak})`);
    assert.equal(track.analysis.clippedSamples, 0, `${style} clips`);
    assert.equal(track.durationSeconds, Number(((2 * 4 * 60) / 90).toFixed(2)), `${style} duration`);
  }
});

test("renderMusic clamps silly parameters instead of failing", () => {
  const track = audio.renderMusic({ style: "nope", key: "zzz", scale: "nope", tempo: 1000, bars: 999, sampleRate: 999999 });
  assert.ok(audio.STYLES[track.style]);
  assert.equal(track.bars, 16);
  assert.equal(track.tempo, 200);
  assert.equal(track.sampleRate, 48000);
});

test("midiToName names notes correctly", () => {
  assert.equal(audio.midiToName(60), "C4");
  assert.equal(audio.midiToName(69), "A4");
  assert.equal(audio.midiToName(61), "C#4");
});
