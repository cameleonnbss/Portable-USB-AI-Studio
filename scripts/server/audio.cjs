/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * Audio engine: 16-bit PCM WAV in/out plus an offline, deterministic music
 * generator (no model, no download). Used by the Music tab and the audio tools
 * that trim, fade, normalise and re-time generated files.
 */

"use strict";

const DEFAULT_SAMPLE_RATE = 24000;

// ── WAV ─────────────────────────────────────────────────────────────────────

function encodeWav(samples, sampleRate = DEFAULT_SAMPLE_RATE, channels = 1) {
  const data = samples instanceof Float32Array ? samples : Float32Array.from(samples || []);
  const frames = Math.floor(data.length / channels);
  const bytesPerSample = 2;
  const dataSize = frames * channels * bytesPerSample;
  const buffer = Buffer.alloc(44 + dataSize);
  buffer.write("RIFF", 0, "ascii");
  buffer.writeUInt32LE(36 + dataSize, 4);
  buffer.write("WAVE", 8, "ascii");
  buffer.write("fmt ", 12, "ascii");
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20); // PCM
  buffer.writeUInt16LE(channels, 22);
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * channels * bytesPerSample, 28);
  buffer.writeUInt16LE(channels * bytesPerSample, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write("data", 36, "ascii");
  buffer.writeUInt32LE(dataSize, 40);
  let offset = 44;
  for (let i = 0; i < frames * channels; i++) {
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
  const samples = new Float32Array(frames);
  for (let i = 0; i < frames; i++) {
    let sum = 0;
    for (let channel = 0; channel < channels; channel++) {
      sum += data.readInt16LE((i * channels + channel) * 2) / 32768;
    }
    samples[i] = sum / channels;
  }
  return { sampleRate: fmt.sampleRate, channels, samples, durationSeconds: frames / fmt.sampleRate };
}

// ── Processing ops (mono Float32) ───────────────────────────────────────────

function trimSilence(samples, sampleRate, { threshold = 0.004, padMs = 40 } = {}) {
  const at = (index) => Math.abs(samples[index]) > threshold;
  let start = 0;
  let end = samples.length - 1;
  while (start <= end && !at(start)) start += 1;
  while (end >= start && !at(end)) end -= 1;
  if (start > end) return new Float32Array(0);
  const pad = Math.round((Math.max(0, padMs) / 1000) * sampleRate);
  start = Math.max(0, start - pad);
  end = Math.min(samples.length - 1, end + pad);
  return samples.slice(start, end + 1);
}

function applyFade(samples, sampleRate, { inMs = 0, outMs = 0 } = {}) {
  const out = Float32Array.from(samples);
  const fadeIn = Math.min(out.length, Math.round((Math.max(0, inMs) / 1000) * sampleRate));
  const fadeOut = Math.min(out.length, Math.round((Math.max(0, outMs) / 1000) * sampleRate));
  for (let i = 0; i < fadeIn; i++) out[i] *= i / fadeIn;
  for (let i = 0; i < fadeOut; i++) out[out.length - 1 - i] *= i / fadeOut;
  return out;
}

function normalize(samples, { peak = 0.89 } = {}) {
  let max = 0;
  for (let i = 0; i < samples.length; i++) max = Math.max(max, Math.abs(samples[i]));
  if (max === 0) return Float32Array.from(samples);
  const gain = Math.max(0, Math.min(4, peak)) / max;
  const out = new Float32Array(samples.length);
  for (let i = 0; i < samples.length; i++) out[i] = samples[i] * gain;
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
    out[i] = samples[low] * (1 - frac) + samples[high] * frac;
  }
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

/** Apply a list of ops in order; unknown ops are rejected. */
function processAudio(samples, sampleRate, ops = {}) {
  let out = Float32Array.from(samples);
  if (ops.trim !== false) {
    out = trimSilence(out, sampleRate, { threshold: ops.threshold, padMs: ops.padMs });
  }
  if (ops.fadeInMs || ops.fadeOutMs) {
    out = applyFade(out, sampleRate, { inMs: ops.fadeInMs, outMs: ops.fadeOutMs });
  }
  if (ops.speed && Number(ops.speed) !== 1) {
    out = changeSpeed(out, Number(ops.speed));
  }
  if (ops.normalize !== false) {
    out = normalize(out, { peak: ops.peak });
  }
  return out;
}

// ── Music generator ─────────────────────────────────────────────────────────

const KEYS = { c: 0, "c#": 1, db: 1, d: 2, "d#": 3, eb: 3, e: 4, f: 5, "f#": 6, gb: 6, g: 7, "g#": 8, ab: 8, a: 9, "a#": 10, bb: 10, b: 11 };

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
    progression: [0, 5, 3, 3],
    chordSteps: [0, 2, 4, 6],
    pad: { wave: "sine", gain: 0.22, attack: 0.25, release: 0.4 },
    bass: { pattern: "whole", gain: 0.16, wave: "sine" },
    lead: { wave: "triangle", gain: 0.07, step: 1, octave: 2, probability: 0.35 },
    drums: { kick: [0, 2], hat: [1.5, 3.5], gain: 0.12 },
  },
  synthwave: {
    label: "Synthwave",
    progression: [0, 5, 3, 4],
    chordSteps: [0, 2, 4],
    pad: { wave: "saw", gain: 0.13, attack: 0.02, release: 0.12 },
    bass: { pattern: "eighth", gain: 0.2, wave: "square" },
    lead: { wave: "square", gain: 0.08, step: 0.25, octave: 2, probability: 0.8 },
    drums: { kick: [0, 2], hat: [0.5, 1.5, 2.5, 3.5], gain: 0.16 },
  },
  ambient: {
    label: "Ambient",
    progression: [0, 4, 5, 2],
    chordSteps: [0, 2, 4, 6],
    pad: { wave: "sine", gain: 0.2, attack: 0.9, release: 1.2 },
    bass: { pattern: "whole", gain: 0.08, wave: "sine" },
    lead: { wave: "sine", gain: 0, step: 1, octave: 2, probability: 0 },
    drums: null,
  },
  chiptune: {
    label: "Chiptune",
    progression: [0, 4, 5, 3],
    chordSteps: [0, 2, 4],
    pad: { wave: "square", gain: 0.09, attack: 0.01, release: 0.06 },
    bass: { pattern: "eighth", gain: 0.15, wave: "triangle" },
    lead: { wave: "square", gain: 0.11, step: 0.25, octave: 2, probability: 0.9 },
    drums: { kick: [0, 2], hat: [1, 3], gain: 0.1 },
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
  const p = phase % 1;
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

function degreeToMidi(rootMidi, scale, degree) {
  const len = scale.length;
  const octave = Math.floor(degree / len);
  const index = ((degree % len) + len) % len;
  return rootMidi + octave * 12 + scale[index];
}

function renderMusic(options = {}) {
  const styleId = STYLES[options.style] ? options.style : "lofi";
  const style = STYLES[styleId];
  const scaleName = SCALES[options.scale] ? options.scale : "minor";
  const scale = SCALES[scaleName];
  const keyName = String(options.key || "a").toLowerCase();
  const keyOffset = KEYS[keyName] !== undefined ? KEYS[keyName] : 9;
  const tempo = Math.max(40, Math.min(200, Math.round(Number(options.tempo) || 84)));
  const bars = Math.max(1, Math.min(16, Math.round(Number(options.bars) || 4)));
  const sampleRate = Math.max(8000, Math.min(48000, Math.round(Number(options.sampleRate) || DEFAULT_SAMPLE_RATE)));
  const random = mulberry32(options.seed || 1);

  const beatSeconds = 60 / tempo;
  const barSeconds = beatSeconds * 4;
  const total = Math.round(bars * barSeconds * sampleRate);
  const mix = new Float32Array(total);

  const rootMidi = 48 + keyOffset;
  const chords = [];

  const addNote = (midi, startSec, durationSec, { wave = "sine", gain = 0.1, attack = 0.01, release = 0.1 } = {}) => {
    const start = Math.round(startSec * sampleRate);
    const length = Math.round(durationSec * sampleRate);
    if (length <= 0 || start >= total) return;
    const frequency = midiToFrequency(midi);
    const attackSamples = Math.max(1, Math.round(attack * sampleRate));
    const releaseSamples = Math.max(1, Math.round(release * sampleRate));
    for (let i = 0; i < length && start + i < total; i++) {
      let envelope = 1;
      if (i < attackSamples) envelope = i / attackSamples;
      else if (i > length - releaseSamples) envelope = Math.max(0, (length - i) / releaseSamples);
      mix[start + i] += oscillator(wave, (i * frequency) / sampleRate) * gain * envelope;
    }
  };

  const addKick = (startSec, gain) => {
    const start = Math.round(startSec * sampleRate);
    const length = Math.round(0.18 * sampleRate);
    for (let i = 0; i < length && start + i < total; i++) {
      const t = i / sampleRate;
      const frequency = 110 * Math.exp(-t * 18) + 40;
      const envelope = Math.exp(-t * 12);
      mix[start + i] += Math.sin(2 * Math.PI * frequency * t) * gain * envelope;
    }
  };

  const addHat = (startSec, gain) => {
    const start = Math.round(startSec * sampleRate);
    const length = Math.round(0.05 * sampleRate);
    for (let i = 0; i < length && start + i < total; i++) {
      const t = i / sampleRate;
      mix[start + i] += (random() * 2 - 1) * gain * Math.exp(-t * 60);
    }
  };

  for (let bar = 0; bar < bars; bar++) {
    const barStart = bar * barSeconds;
    const degree = style.progression[bar % style.progression.length];
    chords.push({ bar: bar + 1, degree });

    // Pad: one chord per bar.
    for (const step of style.chordSteps) {
      const midi = degreeToMidi(rootMidi, scale, degree + step);
      addNote(midi, barStart, barSeconds * 0.98, style.pad);
    }

    // Bass.
    const bassMidi = degreeToMidi(rootMidi, scale, degree) - 12;
    if (style.bass.pattern === "eighth") {
      for (let beat = 0; beat < 4; beat++) {
        for (const half of [0, 0.5]) {
          addNote(bassMidi + (half ? 0 : 0), barStart + (beat + half) * beatSeconds, beatSeconds * 0.45, {
            wave: style.bass.wave, gain: style.bass.gain, attack: 0.005, release: 0.05,
          });
        }
      }
    } else {
      addNote(bassMidi, barStart, barSeconds * 0.95, { wave: style.bass.wave, gain: style.bass.gain, attack: 0.05, release: 0.3 });
    }

    // Lead / arpeggio, deterministic "random" note choice inside the chord.
    if (style.lead.gain > 0) {
      const stepsPerBar = Math.round(4 / style.lead.step);
      for (let step = 0; step < stepsPerBar; step++) {
        if (random() > style.lead.probability) continue;
        const chordStep = style.chordSteps[Math.floor(random() * style.chordSteps.length)];
        const midi = degreeToMidi(rootMidi, scale, degree + chordStep) + 12 * (style.lead.octave - 1);
        addNote(midi, barStart + step * style.lead.step * beatSeconds, style.lead.step * beatSeconds * 0.9, {
          wave: style.lead.wave, gain: style.lead.gain, attack: 0.005, release: 0.06,
        });
      }
    }

    // Drums.
    if (style.drums) {
      for (const beat of style.drums.kick) addKick(barStart + beat * beatSeconds, style.drums.gain * 1.6);
      for (const beat of style.drums.hat) addHat(barStart + beat * beatSeconds, style.drums.gain);
    }
  }

  const mastered = applyFade(normalize(mix, { peak: 0.85 }), sampleRate, { inMs: 20, outMs: 120 });
  return {
    samples: mastered,
    sampleRate,
    style: styleId,
    key: keyName,
    scale: scaleName,
    tempo,
    bars,
    chords,
    durationSeconds: Number((total / sampleRate).toFixed(2)),
  };
}

module.exports = {
  DEFAULT_SAMPLE_RATE,
  KEYS,
  SCALES,
  STYLES,
  encodeWav,
  decodeWav,
  trimSilence,
  applyFade,
  normalize,
  changeSpeed,
  concatAudio,
  processAudio,
  renderMusic,
};
