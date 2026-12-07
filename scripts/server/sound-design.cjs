/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * sound-design.cjs — the studio's sound-effect bank.
 *
 * Before this module the only audio the studio could make was a text-to-speech
 * voice and full music tracks, which is not what "make me a whoosh" needs.
 * These are real synthesised effects — noise bursts shaped by filters, swept
 * oscillators, layered claps — rendered straight to 16-bit WAV, offline and in
 * milliseconds. No model, no GPU, no network.
 *
 * renderSfx() is pure (seed in, Buffer out), so every preset is testable.
 */

"use strict";

const { encodeWav, mulberry32 } = require("./audio.cjs");

const SAMPLE_RATE = 44100;

const PRESETS = [
  { id: "whoosh", label: "Whoosh", group: "Movement", seconds: 0.9 },
  { id: "riser", label: "Riser", group: "Movement", seconds: 2.2 },
  { id: "footstep", label: "Footsteps", group: "Movement", seconds: 1.6 },
  { id: "impact", label: "Impact", group: "Hits", seconds: 0.8 },
  { id: "explosion", label: "Explosion", group: "Hits", seconds: 2.4 },
  { id: "laser", label: "Laser", group: "Sci-fi", seconds: 0.6 },
  { id: "sci-fi-hum", label: "Sci-fi hum", group: "Ambience", seconds: 6 },
  { id: "glitch", label: "Glitch", group: "Sci-fi", seconds: 0.9 },
  { id: "ui-click", label: "UI click", group: "Interface", seconds: 0.14 },
  { id: "ui-error", label: "UI error", group: "Interface", seconds: 0.5 },
  { id: "coin", label: "Coin", group: "Interface", seconds: 0.5 },
  { id: "alarm", label: "Alarm", group: "Interface", seconds: 2 },
  { id: "rain", label: "Rain", group: "Nature", seconds: 8 },
  { id: "thunder", label: "Thunder", group: "Nature", seconds: 3.5 },
  { id: "wind", label: "Wind", group: "Nature", seconds: 8 },
  { id: "birds", label: "Birds", group: "Nature", seconds: 6 },
  { id: "city", label: "City street", group: "Ambience", seconds: 8 },
  { id: "engine", label: "Engine", group: "Machines", seconds: 4 },
  { id: "heartbeat", label: "Heartbeat", group: "Body", seconds: 3 },
  { id: "applause", label: "Applause", group: "Crowd", seconds: 3 },
];

const PRESET_IDS = PRESETS.map((preset) => preset.id);

function clamp01(value) {
  return Math.max(0, Math.min(1, value));
}

function makeRng(seed) {
  return mulberry32((Number(seed) || 1) >>> 0);
}

/** One-pole lowpass applied sample by sample, with a cutoff that can move. */
function lowpassInto(samples, startCutoff, endCutoff, sampleRate) {
  const out = new Float32Array(samples.length);
  let y = 0;
  for (let i = 0; i < samples.length; i++) {
    const t = samples.length > 1 ? i / (samples.length - 1) : 0;
    const cutoff = startCutoff + (endCutoff - startCutoff) * t;
    const alpha = 1 - Math.exp((-2 * Math.PI * cutoff) / sampleRate);
    y += alpha * (samples[i] - y);
    out[i] = y;
  }
  return out;
}

function highpassInto(samples, cutoff, sampleRate) {
  const out = new Float32Array(samples.length);
  const alpha = 1 - Math.exp((-2 * Math.PI * cutoff) / sampleRate);
  let y = 0;
  let prev = 0;
  for (let i = 0; i < samples.length; i++) {
    const x = samples[i];
    y += alpha * (x - y);
    out[i] = x - y;
    prev = x;
  }
  return out;
}

function noise(rng, length) {
  const out = new Float32Array(length);
  for (let i = 0; i < length; i++) out[i] = rng() * 2 - 1;
  return out;
}

/** Exponential decay envelope with a short attack, all in seconds. */
function hitEnvelope(length, sampleRate, { attack = 0.005, decay = 0.4, curve = 3 } = {}) {
  const out = new Float32Array(length);
  const attackSamples = Math.max(1, Math.round(attack * sampleRate));
  for (let i = 0; i < length; i++) {
    const t = i / sampleRate;
    const a = i < attackSamples ? i / attackSamples : 1;
    out[i] = a * Math.exp(-curve * (t / Math.max(0.01, decay)));
  }
  return out;
}

function sweptSine(length, sampleRate, fromHz, toHz, { curve = 2 } = {}) {
  const out = new Float32Array(length);
  let phase = 0;
  for (let i = 0; i < length; i++) {
    const t = length > 1 ? i / (length - 1) : 0;
    const freq = fromHz + (toHz - fromHz) * Math.pow(t, curve);
    phase += (2 * Math.PI * freq) / sampleRate;
    out[i] = Math.sin(phase);
  }
  return out;
}

function tone(length, sampleRate, freq, shape = "sine") {
  const out = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    const phase = (2 * Math.PI * freq * i) / sampleRate;
    if (shape === "square") out[i] = Math.sin(phase) >= 0 ? 0.7 : -0.7;
    else if (shape === "saw") out[i] = 2 * ((freq * i) / sampleRate % 1) - 1;
    else if (shape === "triangle") out[i] = (2 / Math.PI) * Math.asin(Math.sin(phase));
    else out[i] = Math.sin(phase);
  }
  return out;
}

function mixInto(target, source, gain = 1, offset = 0) {
  for (let i = 0; i < source.length; i++) {
    const at = i + offset;
    if (at >= target.length) break;
    target[at] += source[i] * gain;
  }
  return target;
}

function normalize(samples, peak = 0.9) {
  let max = 0;
  for (let i = 0; i < samples.length; i++) max = Math.max(max, Math.abs(samples[i]));
  if (max <= 1e-6) return samples;
  const scale = peak / max;
  for (let i = 0; i < samples.length; i++) samples[i] *= scale;
  return samples;
}

// ── Presets ─────────────────────────────────────────────────────────────────

function renderWhoosh(length, sampleRate, rng, seconds) {
  const out = new Float32Array(length);
  const source = noise(rng, length);
  // The filter opens then closes: that moving band is the "whoosh".
  const half = Math.floor(length / 2);
  const opening = lowpassInto(source.subarray(0, half), 300, 5200, sampleRate);
  const closing = lowpassInto(source.subarray(half), 5200, 220, sampleRate);
  mixInto(out, opening, 0.9);
  mixInto(out, closing, 0.9, half);
  const shape = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    const t = i / length;
    shape[i] = Math.sin(Math.PI * t) ** 1.4;
  }
  for (let i = 0; i < length; i++) out[i] *= shape[i];
  return normalize(out, 0.85);
}

function renderRiser(length, sampleRate, rng, seconds) {
  const out = new Float32Array(length);
  const air = lowpassInto(noise(rng, length), 400, 7000, sampleRate);
  const sweep = sweptSine(length, sampleRate, 110, 880, { curve: 1.6 });
  const trem = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    const t = i / length;
    trem[i] = Math.min(1, t * 1.4) * (0.65 + 0.35 * Math.sin(2 * Math.PI * (4 + 14 * t) * (i / sampleRate)));
  }
  for (let i = 0; i < length; i++) out[i] = (air[i] * 0.55 + sweep[i] * 0.45) * trem[i];
  return normalize(out, 0.88);
}

function renderImpact(length, sampleRate, rng, seconds) {
  const out = new Float32Array(length);
  const sub = sweptSine(length, sampleRate, 140, 38, { curve: 3 });
  const env = hitEnvelope(length, sampleRate, { attack: 0.002, decay: Math.min(seconds, 0.7), curve: 4 });
  for (let i = 0; i < length; i++) out[i] = sub[i] * env[i];
  const crackLength = Math.min(length, Math.round(0.09 * sampleRate));
  mixInto(out, highpassInto(noise(rng, crackLength), 1800, sampleRate), 0.5);
  return normalize(out, 0.95);
}

function renderExplosion(length, sampleRate, rng, seconds) {
  const out = new Float32Array(length);
  const rumble = lowpassInto(noise(rng, length), 900, 90, sampleRate);
  const env = hitEnvelope(length, sampleRate, { attack: 0.004, decay: seconds * 0.7, curve: 2.4 });
  for (let i = 0; i < length; i++) out[i] = rumble[i] * env[i] * 1.5;
  const sub = sweptSine(length, sampleRate, 90, 28, { curve: 2 });
  for (let i = 0; i < length; i++) out[i] += sub[i] * env[i] * 0.6;
  return normalize(out, 0.97);
}

function renderLaser(length, sampleRate, rng, seconds) {
  const out = new Float32Array(length);
  const sweep = sweptSine(length, sampleRate, 2400, 180, { curve: 0.55 });
  const env = hitEnvelope(length, sampleRate, { attack: 0.001, decay: seconds * 0.8, curve: 4 });
  for (let i = 0; i < length; i++) {
    const square = Math.sin(2 * Math.PI * 2400 * (i / sampleRate)) >= 0 ? 0.25 : -0.25;
    out[i] = (sweep[i] * 0.8 + square * 0.2) * env[i];
  }
  return normalize(out, 0.85);
}

function renderSciFiHum(length, sampleRate, rng, seconds) {
  const out = new Float32Array(length);
  const base = tone(length, sampleRate, 55, "saw");
  const fifth = tone(length, sampleRate, 82.4, "triangle");
  const octave = tone(length, sampleRate, 110.3, "sine");
  for (let i = 0; i < length; i++) {
    const t = i / sampleRate;
    const mod = 0.6 + 0.4 * Math.sin(2 * Math.PI * 0.18 * t);
    out[i] = (base[i] * 0.35 + fifth[i] * 0.28 + octave[i] * 0.2) * mod;
  }
  mixInto(out, lowpassInto(noise(rng, length), 240, 140, sampleRate), 0.05);
  return normalize(out, 0.6);
}

function renderGlitch(length, sampleRate, rng, seconds) {
  const out = new Float32Array(length);
  let cursor = 0;
  while (cursor < length) {
    const block = Math.min(length - cursor, Math.round((0.01 + rng() * 0.05) * sampleRate));
    const freq = 120 + Math.floor(rng() * 18) * 90;
    const piece = tone(block, sampleRate, freq, rng() > 0.5 ? "square" : "saw");
    mixInto(out, piece, 0.5, cursor);
    cursor += block + Math.round(rng() * 0.02 * sampleRate);
  }
  const gate = hitEnvelope(length, sampleRate, { attack: 0.001, decay: seconds, curve: 1.2 });
  for (let i = 0; i < length; i++) out[i] *= gate[i];
  return normalize(out, 0.8);
}

function renderUiClick(length, sampleRate, rng, seconds) {
  const out = new Float32Array(length);
  mixInto(out, tone(Math.min(length, Math.round(0.012 * sampleRate)), sampleRate, 2100, "square"), 0.55);
  mixInto(out, tone(Math.min(length, Math.round(0.03 * sampleRate)), sampleRate, 880), 0.35);
  const env = hitEnvelope(length, sampleRate, { attack: 0.0005, decay: 0.05, curve: 12 });
  for (let i = 0; i < length; i++) out[i] *= env[i];
  return normalize(out, 0.75);
}

function renderUiError(length, sampleRate, rng, seconds) {
  const out = new Float32Array(length);
  const step = tone(Math.round(length / 2), sampleRate, 320, "square");
  const step2 = tone(Math.round(length / 2), sampleRate, 210, "square");
  mixInto(out, step, 0.45);
  mixInto(out, step2, 0.45, Math.round(length / 2));
  return normalize(out, 0.7);
}

function renderCoin(length, sampleRate, rng, seconds) {
  const out = new Float32Array(length);
  const a = tone(Math.round(0.09 * sampleRate), sampleRate, 1046.5, "square");
  const b = tone(Math.round(0.28 * sampleRate), sampleRate, 1568, "square");
  mixInto(out, a, 0.4);
  mixInto(out, b, 0.4, Math.round(0.09 * sampleRate));
  const env = hitEnvelope(length, sampleRate, { attack: 0.001, decay: 0.35, curve: 4 });
  for (let i = 0; i < length; i++) out[i] *= env[i];
  return normalize(out, 0.7);
}

function renderAlarm(length, sampleRate, rng, seconds) {
  const out = new Float32Array(length);
  const beep = 0.22;
  for (let t = 0; t < seconds; t += beep * 2) {
    const freq = Math.round(t / (beep * 2)) % 2 === 0 ? 880 : 660;
    const start = Math.round(t * sampleRate);
    const piece = tone(Math.round(beep * sampleRate), sampleRate, freq, "square");
    const env = hitEnvelope(piece.length, sampleRate, { attack: 0.01, decay: beep, curve: 3 });
    for (let i = 0; i < piece.length; i++) piece[i] *= env[i];
    mixInto(out, piece, 0.4, start);
  }
  return normalize(out, 0.8);
}

function renderRain(length, sampleRate, rng, seconds) {
  const bed = highpassInto(lowpassInto(noise(rng, length), 5200, 4200, sampleRate), 500, sampleRate);
  const out = new Float32Array(length);
  for (let i = 0; i < length; i++) out[i] = bed[i] * 0.5;
  const drops = Math.round(seconds * 26);
  for (let d = 0; d < drops; d++) {
    const at = Math.floor(rng() * Math.max(1, length - 2000));
    const drop = highpassInto(noise(rng, 900), 2400, sampleRate);
    const env = hitEnvelope(drop.length, sampleRate, { attack: 0.001, decay: 0.02, curve: 18 });
    for (let i = 0; i < drop.length; i++) drop[i] *= env[i] * (0.15 + rng() * 0.2);
    mixInto(out, drop, 1, at);
  }
  return normalize(out, 0.7);
}

function renderThunder(length, sampleRate, rng, seconds) {
  const out = new Float32Array(length);
  const crack = highpassInto(noise(rng, Math.round(0.18 * sampleRate)), 900, sampleRate);
  const crackEnv = hitEnvelope(crack.length, sampleRate, { attack: 0.002, decay: 0.22, curve: 6 });
  for (let i = 0; i < crack.length; i++) crack[i] *= crackEnv[i];
  mixInto(out, crack, 0.7);
  const rumble = lowpassInto(noise(rng, length), 420, 60, sampleRate);
  const env = hitEnvelope(length, sampleRate, { attack: 0.08, decay: seconds * 0.75, curve: 2.2 });
  for (let i = 0; i < length; i++) out[i] += rumble[i] * env[i] * 1.8;
  return normalize(out, 0.95);
}

function renderWind(length, sampleRate, rng, seconds) {
  const source = noise(rng, length);
  const out = lowpassInto(source, 700, 320, sampleRate);
  for (let i = 0; i < length; i++) {
    const t = i / sampleRate;
    const gust = 0.35 + 0.3 * Math.sin(2 * Math.PI * 0.07 * t) + 0.2 * Math.sin(2 * Math.PI * 0.19 * t + 1.1);
    out[i] *= Math.max(0.05, gust);
  }
  return normalize(out, 0.6);
}

function renderBirds(length, sampleRate, rng, seconds) {
  const out = new Float32Array(length);
  const chirps = Math.round(seconds * 3.2);
  for (let c = 0; c < chirps; c++) {
    const notes = 2 + Math.floor(rng() * 3);
    let at = Math.floor(rng() * Math.max(1, length - sampleRate));
    for (let n = 0; n < notes; n++) {
      const dur = 0.05 + rng() * 0.06;
      const len = Math.round(dur * sampleRate);
      const from = 1800 + rng() * 1600;
      const to = from * (0.7 + rng() * 0.9);
      const chirp = sweptSine(len, sampleRate, from, to, { curve: 0.7 });
      const env = hitEnvelope(len, sampleRate, { attack: 0.008, decay: dur, curve: 5 });
      for (let i = 0; i < len; i++) chirp[i] *= env[i] * 0.35;
      mixInto(out, chirp, 1, at);
      at += len + Math.round(0.02 * sampleRate);
    }
  }
  return normalize(out, 0.55);
}

function renderCity(length, sampleRate, rng, seconds) {
  const out = lowpassInto(noise(rng, length), 800, 260, sampleRate);
  for (let i = 0; i < length; i++) out[i] *= 0.5;
  const honks = Math.max(1, Math.round(seconds / 3));
  for (let h = 0; h < honks; h++) {
    const at = Math.floor(rng() * Math.max(1, length - sampleRate));
    const len = Math.round(0.28 * sampleRate);
    const honk = tone(len, sampleRate, 380 + Math.floor(rng() * 3) * 40, "square");
    const env = hitEnvelope(len, sampleRate, { attack: 0.02, decay: 0.3, curve: 3 });
    for (let i = 0; i < len; i++) honk[i] *= env[i] * 0.25;
    mixInto(out, honk, 1, at);
  }
  return normalize(out, 0.6);
}

function renderEngine(length, sampleRate, rng, seconds) {
  const out = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    const t = i / sampleRate;
    const rpm = 48 + 10 * Math.sin(2 * Math.PI * 0.35 * t);
    const phase = 2 * Math.PI * rpm * t;
    out[i] = (2 * ((phase / (2 * Math.PI)) % 1) - 1) * 0.35 + Math.sin(phase * 2) * 0.2 + Math.sin(phase * 3) * 0.1;
  }
  mixInto(out, lowpassInto(noise(rng, length), 600, 500, sampleRate), 0.12);
  const env = hitEnvelope(length, sampleRate, { attack: 0.15, decay: seconds * 0.9, curve: 0.8 });
  for (let i = 0; i < length; i++) out[i] *= env[i];
  return normalize(out, 0.7);
}

function renderHeartbeat(length, sampleRate, rng, seconds) {
  const out = new Float32Array(length);
  const beat = 0.9;
  for (let t = 0.15; t < seconds; t += beat) {
    for (const [offset, gain] of [[0, 1], [0.22, 0.7]]) {
      const start = Math.round((t + offset) * sampleRate);
      const len = Math.round(0.16 * sampleRate);
      const thump = sweptSine(len, sampleRate, 90, 42, { curve: 2 });
      const env = hitEnvelope(len, sampleRate, { attack: 0.004, decay: 0.16, curve: 5 });
      for (let i = 0; i < len; i++) thump[i] *= env[i] * gain;
      mixInto(out, thump, 1, start);
    }
  }
  return normalize(out, 0.85);
}

function renderFootstep(length, sampleRate, rng, seconds) {
  const out = new Float32Array(length);
  const steps = Math.max(1, Math.round(seconds / 0.45));
  for (let s = 0; s < steps; s++) {
    const at = Math.round(s * 0.45 * sampleRate + rng() * 0.03 * sampleRate);
    const len = Math.round(0.18 * sampleRate);
    const body = lowpassInto(noise(rng, len), 1600, 300, sampleRate);
    const env = hitEnvelope(len, sampleRate, { attack: 0.002, decay: 0.12, curve: 7 });
    for (let i = 0; i < len; i++) body[i] *= env[i];
    mixInto(out, body, 0.8, at);
  }
  return normalize(out, 0.7);
}

function renderApplause(length, sampleRate, rng, seconds) {
  const out = new Float32Array(length);
  const claps = Math.round(seconds * 70);
  for (let c = 0; c < claps; c++) {
    const at = Math.floor(rng() * Math.max(1, length - 2000));
    const len = Math.round((0.02 + rng() * 0.05) * sampleRate);
    const clap = highpassInto(noise(rng, len), 1200, sampleRate);
    const env = hitEnvelope(len, sampleRate, { attack: 0.001, decay: 0.05, curve: 12 });
    for (let i = 0; i < len; i++) clap[i] *= env[i] * (0.1 + rng() * 0.15);
    mixInto(out, clap, 1, at);
  }
  // A small room tail makes it read as a crowd, not a bag of clicks.
  const tail = lowpassInto(out.slice ? out.slice() : Float32Array.from(out), 8000, 2000, sampleRate);
  for (let i = 0; i < length; i++) out[i] = out[i] * 0.85 + tail[i] * 0.15;
  return normalize(out, 0.75);
}

const RENDERERS = {
  whoosh: renderWhoosh,
  riser: renderRiser,
  impact: renderImpact,
  explosion: renderExplosion,
  laser: renderLaser,
  "sci-fi-hum": renderSciFiHum,
  glitch: renderGlitch,
  "ui-click": renderUiClick,
  "ui-error": renderUiError,
  coin: renderCoin,
  alarm: renderAlarm,
  rain: renderRain,
  thunder: renderThunder,
  wind: renderWind,
  birds: renderBirds,
  city: renderCity,
  engine: renderEngine,
  heartbeat: renderHeartbeat,
  footstep: renderFootstep,
  applause: renderApplause,
};

function findPreset(id) {
  return PRESETS.find((preset) => preset.id === String(id || "").toLowerCase()) || null;
}

function describePreset(id) {
  const preset = findPreset(id);
  return preset ? `${preset.label} — ${preset.group}, ${preset.seconds}s` : "";
}

/**
 * Render one effect as a mono 16-bit WAV.
 * @param {string} id preset id (see PRESETS)
 * @param {{seconds?:number, seed?:number, sampleRate?:number, gain?:number}} options
 * @returns {{buffer:Buffer, sampleRate:number, seconds:number, preset:object}}
 */
function renderSfx(id, options = {}) {
  const preset = findPreset(id);
  if (!preset) {
    throw new Error(`Unknown sound effect "${id}". Available: ${PRESET_IDS.join(", ")}.`);
  }
  const sampleRate = Math.max(8000, Math.min(96000, Number(options.sampleRate) || SAMPLE_RATE));
  const seconds = Math.max(0.05, Math.min(30, Number(options.seconds) || preset.seconds));
  const length = Math.max(1, Math.round(seconds * sampleRate));
  const rng = makeRng(options.seed || 1);
  const renderer = RENDERERS[preset.id];
  let samples = renderer(length, sampleRate, rng, seconds);
  const gain = Number.isFinite(Number(options.gain)) ? clamp01(Number(options.gain)) : 1;
  if (gain !== 1) {
    samples = Float32Array.from(samples, (value) => value * gain);
  }
  // Tiny fade in/out so the WAV never starts or ends on a click.
  const fade = Math.min(Math.round(0.004 * sampleRate), Math.floor(length / 2));
  for (let i = 0; i < fade; i++) {
    const k = i / fade;
    samples[i] *= k;
    samples[length - 1 - i] *= k;
  }
  return {
    buffer: encodeWav(samples, sampleRate, 1),
    sampleRate,
    seconds,
    preset,
  };
}

function listSfx() {
  return PRESETS.map((preset) => ({ ...preset }));
}

module.exports = {
  SAMPLE_RATE,
  PRESETS,
  PRESET_IDS,
  listSfx,
  findPreset,
  describePreset,
  renderSfx,
};
