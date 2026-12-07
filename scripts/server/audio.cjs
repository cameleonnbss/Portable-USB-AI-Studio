/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * Audio engine (v2): 16-bit PCM WAV in/out, stereo, a small subtractive synth
 * with ADSR envelopes and filters, and a deterministic music generator.
 * Everything is pure math over Float32 buffers, so it is testable without a
 * sound card, a model or a browser.
 */

"use strict";

const DEFAULT_SAMPLE_RATE = 44100;
const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];

// ── WAV ─────────────────────────────────────────────────────────────────────

/** Encode interleaved Float32 samples as 16-bit PCM WAV. */
function encodeWav(samples, sampleRate = DEFAULT_SAMPLE_RATE, channels = 1) {
  const data = samples instanceof Float32Array ? samples : Float32Array.from(samples || []);
  const channelCount = Math.max(1, Math.round(channels) || 1);
  const frames = Math.floor(data.length / channelCount);
  const dataSize = frames * channelCount * 2;
  const buffer = Buffer.alloc(44 + dataSize);
  buffer.write("RIFF", 0, "ascii");
  buffer.writeUInt32LE(36 + dataSize, 4);
  buffer.write("WAVE", 8, "ascii");
  buffer.write("fmt ", 12, "ascii");
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(channelCount, 22);
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * channelCount * 2, 28);
  buffer.writeUInt16LE(channelCount * 2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write("data", 36, "ascii");
  buffer.writeUInt32LE(dataSize, 40);
  let offset = 44;
  for (let i = 0; i < frames * channelCount; i++) {
    const value = Math.max(-1, Math.min(1, Number(data[i]) || 0));
    buffer.writeInt16LE(Math.round(value * 32767), offset);
    offset += 2;
  }
  return buffer;
}

function decodeWav(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 44) throw new Error("Not a WAV file (too short).");
  if (buffer.toString("ascii", 0, 4) !== "RIFF" || buffer.toString("ascii", 8, 12) !== "WAVE") {
    throw new Error("Not a WAV file (missing RIFF/WAVE header).");
  }
  let pos = 12;
  let fmt = null;
  let data = null;
  while (pos + 8 <= buffer.length) {
    const id = buffer.toString("ascii", pos, pos + 4);
    const size = buffer.readUInt32LE(pos + 4);
    const start = pos + 8;
    if (id === "fmt ") {
      fmt = {
        format: buffer.readUInt16LE(start),
        channels: buffer.readUInt16LE(start + 2),
        sampleRate: buffer.readUInt32LE(start + 4),
        bits: buffer.readUInt16LE(start + 14),
      };
    } else if (id === "data") {
      data = buffer.subarray(start, Math.min(start + size, buffer.length));
      break;
    }
    pos = start + size + (size % 2);
  }
  if (!fmt) throw new Error("WAV has no fmt chunk.");
  if (!data) throw new Error("WAV has no data chunk.");
  if (fmt.format !== 1) throw new Error(`Unsupported WAV format ${fmt.format} (only PCM).`);
  if (fmt.bits !== 16) throw new Error(`Unsupported WAV bit depth ${fmt.bits} (only 16-bit).`);
  const channels = fmt.channels || 1;
  const frames = Math.floor(data.length / (2 * channels));
  const left = new Float32Array(frames);
  const right = new Float32Array(frames);
  const mono = new Float32Array(frames);
  for (let i = 0; i < frames; i++) {
    const l = data.readInt16LE(i * channels * 2) / 32768;
    const r = channels > 1 ? data.readInt16LE((i * channels + 1) * 2) / 32768 : l;
    left[i] = l;
    right[i] = r;
    mono[i] = (l + r) / 2;
  }
  return {
    sampleRate: fmt.sampleRate,
    channels,
    left,
    right,
    samples: mono,
    durationSeconds: frames / fmt.sampleRate,
  };
}

function interleave(left, right) {
  const frames = Math.min(left.length, right.length);
  const out = new Float32Array(frames * 2);
  for (let i = 0; i < frames; i++) {
    out[i * 2] = left[i];
    out[i * 2 + 1] = right[i];
  }
  return out;
}

// ── Helpers ─────────────────────────────────────────────────────────────────

function mixdown(left, right) {
  const frames = Math.max(left.length, right.length);
  const mono = new Float32Array(frames);
  for (let i = 0; i < frames; i++) mono[i] = ((left[i] || 0) + (right[i] || 0)) / 2;
  return mono;
}

function peakOf(samples) {
  let peak = 0;
  for (let i = 0; i < samples.length; i++) peak = Math.max(peak, Math.abs(samples[i]));
  return peak;
}

function rmsOf(samples) {
  if (!samples.length) return 0;
  let sum = 0;
  for (let i = 0; i < samples.length; i++) sum += samples[i] * samples[i];
  return Math.sqrt(sum / samples.length);
}

function analyze(left, right = left) {
  const mono = mixdown(left, right);
  const peak = peakOf(mono);
  const rms = rmsOf(mono);
  let clipped = 0;
  for (let i = 0; i < mono.length; i++) if (Math.abs(mono[i]) > 0.999) clipped += 1;
  return {
    peak: Number(peak.toFixed(4)),
    peakDb: Number((20 * Math.log10(Math.max(peak, 1e-6))).toFixed(2)),
    rms: Number(rms.toFixed(4)),
    rmsDb: Number((20 * Math.log10(Math.max(rms, 1e-6))).toFixed(2)),
    clippedSamples: clipped,
  };
}

/** Min/max envelope for a waveform display. */
function waveformPeaks(left, right = left, buckets = 140) {
  const mono = mixdown(left, right);
  const count = Math.max(1, Math.min(2000, Math.round(buckets) || 140));
  if (!mono.length) return Array.from({ length: count }, () => [0, 0]);
  const size = Math.max(1, Math.floor(mono.length / count));
  const out = [];
  for (let bucket = 0; bucket < count; bucket++) {
    const start = bucket * size;
    const end = Math.min(mono.length, start + size);
    let min = mono[start] || 0;
    let max = mono[start] || 0;
    for (let i = start; i < end; i++) {
      if (mono[i] < min) min = mono[i];
      if (mono[i] > max) max = mono[i];
    }
    out.push([Number(min.toFixed(3)), Number(max.toFixed(3))]);
  }
  return out;
}

// ── Processing ops ──────────────────────────────────────────────────────────

function trimRange(samples, sampleRate, { threshold = 0.004, padMs = 40 } = {}) {
  const at = (index) => Math.abs(samples[index]) > threshold;
  let start = 0;
  let end = samples.length - 1;
  while (start <= end && !at(start)) start += 1;
  while (end >= start && !at(end)) end -= 1;
  if (start > end) return { start: 0, end: 0 };
  const pad = Math.round((Math.max(0, padMs) / 1000) * sampleRate);
  return { start: Math.max(0, start - pad), end: Math.min(samples.length - 1, end + pad) };
}

function trimSilence(samples, sampleRate, options = {}) {
  const { start, end } = trimRange(samples, sampleRate, options);
  if (end <= start) return new Float32Array(0);
  return samples.slice(start, end + 1);
}

function applyFade(samples, sampleRate, { inMs = 0, outMs = 0, curve = "linear" } = {}) {
  const out = Float32Array.from(samples);
  const fadeIn = Math.min(out.length, Math.round((Math.max(0, inMs) / 1000) * sampleRate));
  const fadeOut = Math.min(out.length, Math.round((Math.max(0, outMs) / 1000) * sampleRate));
  const shape = (t) => (curve === "exponential" ? t * t : curve === "logarithmic" ? Math.sqrt(t) : t);
  for (let i = 0; i < fadeIn; i++) out[i] *= shape(i / fadeIn);
  for (let i = 0; i < fadeOut; i++) out[out.length - 1 - i] *= shape(i / fadeOut);
  return out;
}

function applyGain(samples, db) {
  const gain = Math.pow(10, (Number(db) || 0) / 20);
  const out = new Float32Array(samples.length);
  for (let i = 0; i < samples.length; i++) out[i] = samples[i] * gain;
  return out;
}

function reverse(samples) {
  const out = new Float32Array(samples.length);
  for (let i = 0; i < samples.length; i++) out[i] = samples[samples.length - 1 - i];
  return out;
}

function onePoleLowpassCoef(cutoff, sampleRate) {
  const clamped = Math.max(10, Math.min(sampleRate / 2 - 10, Number(cutoff) || 1000));
  return 1 - Math.exp((-2 * Math.PI * clamped) / sampleRate);
}

function lowpass(samples, sampleRate, cutoff) {
  const a = onePoleLowpassCoef(cutoff, sampleRate);
  const out = new Float32Array(samples.length);
  let y = 0;
  for (let i = 0; i < samples.length; i++) {
    y += a * (samples[i] - y);
    out[i] = y;
  }
  return out;
}

function highpass(samples, sampleRate, cutoff) {
  const low = lowpass(samples, sampleRate, cutoff);
  const out = new Float32Array(samples.length);
  for (let i = 0; i < samples.length; i++) out[i] = samples[i] - low[i];
  return out;
}

function normalize(samples, { peak = 0.89 } = {}) {
  const max = peakOf(samples);
  if (max === 0) return Float32Array.from(samples);
  const gain = Math.max(0, Math.min(4, peak)) / max;
  const out = new Float32Array(samples.length);
  for (let i = 0; i < samples.length; i++) out[i] = samples[i] * gain;
  return out;
}

/**
 * Tame peaks above a threshold with a tanh knee. Signals below the threshold
 * pass through untouched, so normalising to 0.89 does not lose level.
 */
function softClip(samples, { ceiling = 1, threshold = 0.9 } = {}) {
  const top = Math.max(threshold + 1e-4, Math.min(1, ceiling));
  const out = new Float32Array(samples.length);
  for (let i = 0; i < samples.length; i++) {
    const value = samples[i];
    const magnitude = Math.abs(value);
    if (magnitude <= threshold) {
      out[i] = value;
      continue;
    }
    const headroom = top - threshold;
    const compressed = threshold + headroom * Math.tanh((magnitude - threshold) / headroom);
    out[i] = Math.sign(value) * Math.min(top, compressed);
  }
  return out;
}

/** Resample linearly: factor 2 plays twice as fast (half the length). */
function changeSpeed(samples, factor) {
  const rate = Number(factor);
  if (!Number.isFinite(rate) || rate <= 0) throw new Error("Speed must be a positive number.");
  const outLength = Math.max(1, Math.floor(samples.length / rate));
  const out = new Float32Array(outLength);
  for (let i = 0; i < outLength; i++) {
    const source = i * rate;
    const low = Math.floor(source);
    const high = Math.min(samples.length - 1, low + 1);
    const frac = source - low;
    out[i] = (samples[low] || 0) * (1 - frac) + (samples[high] || 0) * frac;
  }
  return out;
}

/** Repeat the buffer until it reaches `seconds` (handy for loops). */
function loopTo(samples, sampleRate, seconds) {
  const target = Math.max(0, Math.round((Number(seconds) || 0) * sampleRate));
  if (!samples.length || target <= 0) return new Float32Array(0);
  const out = new Float32Array(target);
  for (let i = 0; i < target; i++) out[i] = samples[i % samples.length];
  return out;
}

function concatAudio(list) {
  const total = list.reduce((sum, item) => sum + item.length, 0);
  const out = new Float32Array(total);
  let offset = 0;
  for (const item of list) {
    out.set(item, offset);
    offset += item.length;
  }
  return out;
}

/** Apply ops to one channel, in a fixed order. */
function processChannel(samples, sampleRate, ops = {}) {
  let out = Float32Array.from(samples);
  if (ops.lowpassHz) out = lowpass(out, sampleRate, ops.lowpassHz);
  if (ops.highpassHz) out = highpass(out, sampleRate, ops.highpassHz);
  if (ops.reverse) out = reverse(out);
  if (ops.fadeInMs || ops.fadeOutMs) {
    out = applyFade(out, sampleRate, { inMs: ops.fadeInMs, outMs: ops.fadeOutMs, curve: ops.fadeCurve });
  }
  if (ops.speed && Number(ops.speed) !== 1) out = changeSpeed(out, Number(ops.speed));
  if (ops.gainDb) out = applyGain(out, ops.gainDb);
  if (ops.loopSeconds) out = loopTo(out, sampleRate, ops.loopSeconds);
  if (ops.normalize !== false) out = normalize(out, { peak: ops.peak });
  return softClip(out);
}

/**
 * Process a mono buffer or a stereo pair. Trim is decided on the mono mix so
 * both channels stay aligned.
 */
function processAudio(input, sampleRate, ops = {}) {
  const isStereo = input && !(input instanceof Float32Array) && input.left && input.right;
  const left = isStereo ? input.left : input;
  const right = isStereo ? input.right : input;

  let start = 0;
  let end = Math.max(0, left.length - 1);
  if (ops.trim !== false) {
    const range = trimRange(mixdown(left, right), sampleRate, { threshold: ops.threshold, padMs: ops.padMs });
    start = range.start;
    end = range.end;
    if (end <= start) return isStereo ? { left: new Float32Array(0), right: new Float32Array(0) } : new Float32Array(0);
  }

  const processedLeft = processChannel(left.slice(start, end + 1), sampleRate, ops);
  if (!isStereo) return processedLeft;
  const processedRight = processChannel(right.slice(start, end + 1), sampleRate, ops);
  return { left: processedLeft, right: processedRight };
}

// ── Synth ───────────────────────────────────────────────────────────────────

const KEYS = {
  c: 0, "c#": 1, db: 1, d: 2, "d#": 3, eb: 3, e: 4, f: 5, "f#": 6, gb: 6,
  g: 7, "g#": 8, ab: 8, a: 9, "a#": 10, bb: 10, b: 11,
};

const SCALES = {
  major: [0, 2, 4, 5, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  pentatonic: [0, 2, 4, 7, 9],
  minorPentatonic: [0, 3, 5, 7, 10],
};

const STYLES = {
  lofi: {
    label: "Lo-fi",
    note: "Soft detuned pad, slow bass, swung dusty beat",
    progression: [0, 5, 3, 3],
    chordSteps: [0, 2, 4, 6],
    tempo: 84,
    swing: 0.12,
    pad: { wave: "saw", gain: 0.16, attack: 0.25, decay: 0.3, sustain: 0.7, release: 0.5, cutoff: 1600, detune: 6, pan: 0.35 },
    bass: { pattern: "half", gain: 0.2, wave: "sine", attack: 0.02, decay: 0.2, sustain: 0.6, release: 0.2, cutoff: 500 },
    lead: { wave: "triangle", gain: 0.07, step: 1, octave: 2, probability: 0.35, attack: 0.02, release: 0.2, delay: 0.25 },
    drums: { kick: 0.18, snare: 0, hat: 0.05, hatSteps: [1.5, 3.5] },
  },
  synthwave: {
    label: "Synthwave",
    note: "Wide saw pads, pulsing bass, arpeggio and gated drums",
    progression: [0, 5, 3, 4],
    chordSteps: [0, 2, 4],
    tempo: 104,
    swing: 0,
    pad: { wave: "saw", gain: 0.12, attack: 0.02, decay: 0.15, sustain: 0.55, release: 0.2, cutoff: 3200, detune: 9, pan: 0.5 },
    bass: { pattern: "eighth", gain: 0.22, wave: "square", attack: 0.005, decay: 0.08, sustain: 0.35, release: 0.06, cutoff: 900 },
    lead: { wave: "square", gain: 0.08, step: 0.25, octave: 2, probability: 0.8, attack: 0.005, release: 0.08, delay: 0.35 },
    drums: { kick: 0.22, snare: 0.1, hat: 0.06, hatSteps: [0.5, 1.5, 2.5, 3.5] },
  },
  ambient: {
    label: "Ambient",
    note: "Slow evolving pads, no drums, long tails",
    progression: [0, 4, 5, 2],
    chordSteps: [0, 2, 4, 6],
    tempo: 66,
    swing: 0,
    pad: { wave: "sine", gain: 0.2, attack: 0.9, decay: 0.6, sustain: 0.8, release: 1.4, cutoff: 2400, detune: 3, pan: 0.6 },
    bass: { pattern: "whole", gain: 0.1, wave: "sine", attack: 0.2, decay: 0.4, sustain: 0.6, release: 0.6, cutoff: 320 },
    lead: { wave: "sine", gain: 0, step: 1, octave: 2, probability: 0, attack: 0.05, release: 0.4, delay: 0 },
    drums: null,
  },
  chiptune: {
    label: "Chiptune",
    note: "Square leads, triangle bass, tight 8-bit drums",
    progression: [0, 4, 5, 3],
    chordSteps: [0, 2, 4],
    tempo: 138,
    swing: 0,
    pad: { wave: "square", gain: 0.08, attack: 0.005, decay: 0.05, sustain: 0.4, release: 0.05, cutoff: 5000, detune: 0, pan: 0.2 },
    bass: { pattern: "eighth", gain: 0.16, wave: "triangle", attack: 0.004, decay: 0.04, sustain: 0.3, release: 0.03, cutoff: 1800 },
    lead: { wave: "square", gain: 0.11, step: 0.25, octave: 2, probability: 0.9, attack: 0.003, release: 0.04, delay: 0.15 },
    drums: { kick: 0.16, snare: 0.06, hat: 0.04, hatSteps: [1, 3] },
  },
};

function mulberry32(seed) {
  let a = (Number(seed) || 1) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function oscillator(wave, phase) {
  const p = phase - Math.floor(phase);
  switch (wave) {
    case "square": return p < 0.5 ? 1 : -1;
    case "saw": return 2 * p - 1;
    case "triangle": return 4 * Math.abs(p - 0.5) - 1;
    default: return Math.sin(2 * Math.PI * p);
  }
}

function midiToFrequency(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function midiToName(midi) {
  const rounded = Math.round(midi);
  return `${NOTE_NAMES[((rounded % 12) + 12) % 12]}${Math.floor(rounded / 12) - 1}`;
}

function degreeToMidi(rootMidi, scale, degree) {
  const len = scale.length;
  const octave = Math.floor(degree / len);
  const index = ((degree % len) + len) % len;
  return rootMidi + octave * 12 + scale[index];
}

/** ADSR amplitude for a sample offset inside a note. */
function envelopeAt(index, length, sampleRate, { attack = 0.01, decay = 0.1, sustain = 0.7, release = 0.2 }) {
  const attackSamples = Math.max(1, Math.round(attack * sampleRate));
  const decaySamples = Math.max(1, Math.round(decay * sampleRate));
  const releaseSamples = Math.max(1, Math.round(release * sampleRate));
  if (index < attackSamples) return index / attackSamples;
  if (index < attackSamples + decaySamples) {
    const t = (index - attackSamples) / decaySamples;
    return 1 - (1 - sustain) * t;
  }
  const releaseStart = length - releaseSamples;
  if (index >= releaseStart) {
    const level = sustain;
    return Math.max(0, level * (1 - (index - releaseStart) / releaseSamples));
  }
  return sustain;
}

function renderMusic(options = {}) {
  const styleId = STYLES[options.style] ? options.style : "lofi";
  const style = STYLES[styleId];
  const scaleName = SCALES[options.scale] ? options.scale : "minor";
  const scale = SCALES[scaleName];
  const keyName = String(options.key || "a").toLowerCase();
  const keyOffset = KEYS[keyName] !== undefined ? KEYS[keyName] : 9;
  const tempo = Math.max(40, Math.min(200, Math.round(Number(options.tempo) || style.tempo)));
  const bars = Math.max(1, Math.min(16, Math.round(Number(options.bars) || 4)));
  const sampleRate = Math.max(8000, Math.min(48000, Math.round(Number(options.sampleRate) || DEFAULT_SAMPLE_RATE)));
  const random = mulberry32(options.seed || 1);

  const beatSeconds = 60 / tempo;
  const barSeconds = beatSeconds * 4;
  const frames = Math.round(bars * barSeconds * sampleRate);
  const pad = { left: new Float32Array(frames), right: new Float32Array(frames) };
  const bass = new Float32Array(frames);
  const lead = { left: new Float32Array(frames), right: new Float32Array(frames) };
  const drums = new Float32Array(frames);

  const rootMidi = 48 + keyOffset;
  const chords = [];
  const swing = Number(style.swing) || 0;

  const panGains = (pan) => {
    const clamped = Math.max(-1, Math.min(1, Number(pan) || 0));
    return [Math.cos(((clamped + 1) / 2) * (Math.PI / 2)), Math.sin(((clamped + 1) / 2) * (Math.PI / 2))];
  };

  const addTone = (target, midi, startSec, durationSec, voice, { detune = 0, pan = 0, filter = false } = {}) => {
    const start = Math.round(startSec * sampleRate);
    const length = Math.round(durationSec * sampleRate);
    if (length <= 0 || start >= frames) return;
    const [gainLeft, gainRight] = panGains(pan);
    const frequency = midiToFrequency(midi);
    const detuneRatio = Math.pow(2, detune / 1200);
    const coef = filter ? onePoleLowpassCoef(voice.cutoff || 4000, sampleRate) : 1;
    let filtered = 0;
    for (let i = 0; i < length && start + i < frames; i++) {
      const env = envelopeAt(i, length, sampleRate, voice);
      let value = 0;
      if (voice.detune) {
        value = (oscillator(voice.wave, ((i * frequency) / sampleRate)) + oscillator(voice.wave, (i * frequency * detuneRatio) / sampleRate)) * 0.5;
      } else {
        value = oscillator(voice.wave, (i * frequency) / sampleRate);
      }
      if (filter) {
        filtered += coef * (value - filtered);
        value = filtered;
      }
      const sample = value * env * (voice.gain || 0.1);
      if (target instanceof Float32Array) {
        target[start + i] += sample;
      } else {
        target.left[start + i] += sample * gainLeft;
        target.right[start + i] += sample * gainRight;
      }
    }
  };

  const addKick = (startSec, gain) => {
    const start = Math.round(startSec * sampleRate);
    const length = Math.round(0.22 * sampleRate);
    for (let i = 0; i < length && start + i < frames; i++) {
      const t = i / sampleRate;
      const frequency = 120 * Math.exp(-t * 22) + 38;
      const env = Math.exp(-t * 9);
      drums[start + i] += Math.sin(2 * Math.PI * frequency * t) * gain * env;
    }
  };

  const addSnare = (startSec, gain) => {
    if (!gain) return;
    const start = Math.round(startSec * sampleRate);
    const length = Math.round(0.18 * sampleRate);
    for (let i = 0; i < length && start + i < frames; i++) {
      const t = i / sampleRate;
      const env = Math.exp(-t * 24);
      drums[start + i] += ((random() * 2 - 1) * 0.7 + Math.sin(2 * Math.PI * 190 * t) * 0.5) * gain * env;
    }
  };

  const addHat = (startSec, gain) => {
    if (!gain) return;
    const start = Math.round(startSec * sampleRate);
    const length = Math.round(0.06 * sampleRate);
    let previous = 0;
    for (let i = 0; i < length && start + i < frames; i++) {
      const t = i / sampleRate;
      const noise = random() * 2 - 1;
      const high = noise - previous;
      previous = noise;
      drums[start + i] += high * gain * Math.exp(-t * 55);
    }
  };

  for (let bar = 0; bar < bars; bar++) {
    const barStart = bar * barSeconds;
    const degree = style.progression[bar % style.progression.length];
    const notes = style.chordSteps.map((step) => degreeToMidi(rootMidi, scale, degree + step));
    chords.push({ bar: bar + 1, degree, notes: notes.map(midiToName) });

    // Pad: chord held for the bar, wide stereo.
    for (const [index, midi] of notes.entries()) {
      const pan = (index % 2 === 0 ? -1 : 1) * (style.pad.pan || 0.4);
      addTone(pad, midi, barStart, barSeconds * 0.99, style.pad, { detune: style.pad.detune, pan, filter: true });
    }

    // Bass: root, with a fifth/octave walk on later bars.
    const bassDegrees = [0, 0, 4, 0];
    const bassDegree = degree + (style.bass.pattern === "half" ? bassDegrees[bar % 4] : 0);
    const bassMidi = degreeToMidi(rootMidi, scale, bassDegree) - 12;
    const bassVoice = { ...style.bass };
    if (style.bass.pattern === "eighth") {
      for (let step = 0; step < 8; step++) {
        const swingOffset = swing && step % 2 === 1 ? swing * beatSeconds * 0.5 : 0;
        addTone(bass, bassMidi + (step === 6 ? 12 : 0), barStart + step * 0.5 * beatSeconds + swingOffset, 0.5 * beatSeconds * 0.75, bassVoice, { filter: true });
      }
    } else if (style.bass.pattern === "half") {
      for (const step of [0, 2]) {
        addTone(bass, bassMidi, barStart + step * beatSeconds, beatSeconds * 0.9, bassVoice, { filter: true });
      }
    } else {
      addTone(bass, bassMidi, barStart, barSeconds * 0.95, bassVoice, { filter: true });
    }

    // Lead / arpeggio.
    if (style.lead.gain > 0) {
      const stepsPerBar = Math.round(4 / style.lead.step);
      for (let step = 0; step < stepsPerBar; step++) {
        const swingOffset = swing && step % 2 === 1 ? swing * beatSeconds * 0.3 : 0;
        if (random() > style.lead.probability) continue;
        const chordStep = style.chordSteps[Math.floor(random() * style.chordSteps.length)];
        const midi = degreeToMidi(rootMidi, scale, degree + chordStep) + 12 * (style.lead.octave - 1);
        addTone(lead, midi, barStart + step * style.lead.step * beatSeconds + swingOffset, style.lead.step * beatSeconds * 0.85, style.lead, { pan: 0.15 });
      }
    }

    // Drums.
    if (style.drums) {
      addKick(barStart, style.drums.kick);
      addKick(barStart + 2 * beatSeconds, style.drums.kick * 0.85);
      addSnare(barStart + beatSeconds, style.drums.snare);
      addSnare(barStart + 3 * beatSeconds, style.drums.snare);
      for (const step of style.drums.hatSteps) {
        const swingOffset = swing && step % 1 !== 0 ? swing * beatSeconds * 0.3 : 0;
        addHat(barStart + step * beatSeconds + swingOffset, style.drums.hat * (step % 1 === 0 ? 1 : 0.75));
      }
    }
  }

  // Ping-pong delay on the lead, then fold everything together.
  const delaySeconds = Math.max(0.05, Math.min(0.75, beatSeconds * (style.lead.delay || 0.25)));
  const delaySamples = Math.round(delaySeconds * sampleRate);
  const leadLeft = Float32Array.from(lead.left);
  const leadRight = Float32Array.from(lead.right);
  if (delaySamples > 0) {
    for (let i = delaySamples; i < frames; i++) {
      const feedback = 0.32;
      leadLeft[i] += leadRight[i - delaySamples] * feedback;
      leadRight[i] += leadLeft[i - delaySamples] * feedback;
    }
  }

  const left = new Float32Array(frames);
  const right = new Float32Array(frames);
  for (let i = 0; i < frames; i++) {
    left[i] = pad.left[i] + bass[i] + leadLeft[i] + drums[i];
    right[i] = pad.right[i] + bass[i] + leadRight[i] + drums[i];
  }

  const limitedLeft = softClip(normalize(left, { peak: 0.9 }));
  const limitedRight = softClip(normalize(right, { peak: 0.9 }));
  const fadedLeft = applyFade(limitedLeft, sampleRate, { inMs: 25, outMs: 150 });
  const fadedRight = applyFade(limitedRight, sampleRate, { inMs: 25, outMs: 150 });
  const analysis = analyze(fadedLeft, fadedRight);

  return {
    left: fadedLeft,
    right: fadedRight,
    samples: interleave(fadedLeft, fadedRight),
    channels: 2,
    sampleRate,
    style: styleId,
    key: keyName,
    scale: scaleName,
    tempo,
    bars,
    swing,
    chords,
    durationSeconds: Number((frames / sampleRate).toFixed(2)),
    analysis,
    peaks: waveformPeaks(fadedLeft, fadedRight, 160),
  };
}

module.exports = {
  DEFAULT_SAMPLE_RATE,
  NOTE_NAMES,
  KEYS,
  SCALES,
  STYLES,
  encodeWav,
  decodeWav,
  interleave,
  mixdown,
  analyze,
  waveformPeaks,
  trimRange,
  trimSilence,
  applyFade,
  applyGain,
  reverse,
  lowpass,
  highpass,
  normalize,
  softClip,
  changeSpeed,
  loopTo,
  concatAudio,
  processChannel,
  processAudio,
  mulberry32,
  midiToName,
  degreeToMidi,
  renderMusic,
};
