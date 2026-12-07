/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * video-render.cjs — turning generated frames into a real video file.
 *
 * The studio could only make GIFs, which is why every "video" looked like a
 * slideshow. This module builds the ffmpeg command lines that turn a PNG
 * sequence into an H.264 MP4 and mux a soundtrack into it, and synthesises that
 * soundtrack (or an ambience bed) procedurally when the user has no music.
 *
 * Command builders and the synth are pure, so the whole file is tested without
 * ffmpeg installed; the server checks for the binary before using it.
 */

"use strict";

const path = require("path");
const { encodeWav, mulberry32 } = require("./audio.cjs");

const DEFAULT_FPS = 16;

// ── ffmpeg discovery ────────────────────────────────────────────────────────

function ffmpegCandidates({ platform = process.platform, env = process.env, root = "" } = {}) {
  const exe = platform === "win32" ? "ffmpeg.exe" : "ffmpeg";
  const list = [];
  if (env.STUDIO_FFMPEG) list.push(env.STUDIO_FFMPEG);
  if (root) {
    list.push(path.join(root, "tools", "ffmpeg", "bin", exe));
    list.push(path.join(root, "tools", "ffmpeg", exe));
    list.push(path.join(root, "app", "tools", "ffmpeg", exe));
  }
  list.push(exe); // PATH
  return list;
}

function installHint(platform = process.platform) {
  if (platform === "win32") return "Install ffmpeg (winget install Gyan.FFmpeg) or drop ffmpeg.exe in tools/ffmpeg/bin/ inside the studio folder.";
  if (platform === "darwin") return "Install ffmpeg with `brew install ffmpeg`, or drop the binary in tools/ffmpeg/bin/.";
  return "Install ffmpeg with your package manager (sudo apt install ffmpeg), or drop the binary in tools/ffmpeg/bin/.";
}

function parseFfmpegVersion(output) {
  const match = String(output || "").match(/ffmpeg version (\S+)/i);
  return match ? match[1] : "";
}

// ── Command builders ────────────────────────────────────────────────────────

function even(value, fallback) {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n) || n < 16) return fallback;
  return n % 2 === 0 ? n : n + 1;
}

/**
 * PNG sequence → H.264 MP4, optionally with an audio track.
 * @param {{framesDir?:string, pattern?:string, fps?:number, out:string, audio?:string,
 *          width?:number, height?:number, crf?:number, preset?:string, seconds?:number}} options
 */
function buildFramesToVideoArgs(options = {}) {
  const fps = Math.max(1, Math.min(60, Number(options.fps) || DEFAULT_FPS));
  const input = options.pattern || path.join(String(options.framesDir || "."), "frame_%06d.png");
  const out = String(options.out || "video.mp4");
  const args = ["-y", "-hide_banner", "-loglevel", "error", "-framerate", String(fps), "-i", input];
  if (options.audio) args.push("-i", String(options.audio));
  const filters = [];
  if (options.width && options.height) {
    filters.push(`scale=${even(options.width, 832)}:${even(options.height, 480)}:flags=lanczos`);
  } else {
    filters.push("scale=trunc(iw/2)*2:trunc(ih/2)*2");
  }
  filters.push("format=yuv420p");
  args.push("-vf", filters.join(","));
  args.push("-c:v", "libx264", "-preset", String(options.preset || "medium"), "-crf", String(Math.max(0, Math.min(51, Number(options.crf) || 18))));
  if (options.seconds) args.push("-t", String(Math.max(0.1, Number(options.seconds))));
  if (options.audio) args.push("-c:a", "aac", "-b:a", "192k", "-shortest");
  args.push("-movflags", "+faststart", out);
  return args;
}

/** Re-encode an existing GIF or clip into MP4 (used for the animation fallback). */
function buildConvertToMp4Args({ input, out, audio, seconds, fps } = {}) {
  const args = ["-y", "-hide_banner", "-loglevel", "error", "-i", String(input || "")];
  if (audio) args.push("-i", String(audio));
  args.push("-vf", "scale=trunc(iw/2)*2:trunc(ih/2)*2,format=yuv420p");
  if (fps) args.push("-r", String(Math.max(1, Math.min(60, Number(fps)))));
  args.push("-c:v", "libx264", "-preset", "medium", "-crf", "18");
  if (audio) args.push("-c:a", "aac", "-b:a", "192k", "-shortest");
  if (seconds) args.push("-t", String(Math.max(0.1, Number(seconds))));
  args.push("-movflags", "+faststart", String(out || "video.mp4"));
  return args;
}

/** Attach an audio file to an existing video without re-encoding the video. */
function buildMuxArgs({ video, audio, out, volume = 1 } = {}) {
  if (!video || !audio || !out) throw new Error("buildMuxArgs needs video, audio and out.");
  const gain = Math.max(0, Math.min(4, Number(volume) || 1));
  return [
    "-y", "-hide_banner", "-loglevel", "error",
    "-i", String(video),
    "-i", String(audio),
    "-map", "0:v:0", "-map", "1:a:0",
    "-c:v", "copy",
    "-af", `volume=${gain}`,
    "-c:a", "aac", "-b:a", "192k",
    "-shortest", "-movflags", "+faststart",
    String(out),
  ];
}

/** Extract the audio track of a clip so a soundtrack can replace it. */
function buildExtractAudioArgs({ video, out } = {}) {
  return ["-y", "-hide_banner", "-loglevel", "error", "-i", String(video || ""), "-vn", "-c:a", "pcm_s16le", "-ar", "44100", "-ac", "2", String(out || "audio.wav")];
}

function buildProbeArgs({ input } = {}) {
  return ["-hide_banner", "-v", "error", "-print_format", "json", "-show_format", "-show_streams", String(input || "")];
}

/** Which of the ffprobe JSON streams is audio? */
function hasAudioStream(probeJson) {
  const streams = probeJson?.streams;
  if (!Array.isArray(streams)) return false;
  return streams.some((stream) => stream?.codec_type === "audio");
}

function probeDurationSeconds(probeJson) {
  const value = Number(probeJson?.format?.duration);
  return Number.isFinite(value) && value > 0 ? value : 0;
}

// ── Procedural soundtracks ──────────────────────────────────────────────────

const SOUNDTRACK_STYLES = [
  { id: "cinematic", label: "Cinematic", bpm: 72, scale: [0, 2, 3, 5, 7, 8, 10], chords: [[0, 3, 7], [-2, 2, 5], [-5, -1, 2], [-3, 0, 4]], pad: 0.34, bass: 0.30, pulse: 0.06, air: 0.10, brightness: 0.55 },
  { id: "epic", label: "Epic", bpm: 92, scale: [0, 2, 3, 5, 7, 8, 10], chords: [[0, 4, 7, 12], [-3, 0, 4, 7], [-5, -1, 2, 7], [-1, 3, 6, 10]], pad: 0.30, bass: 0.34, pulse: 0.10, air: 0.08, brightness: 0.65 },
  { id: "ambient", label: "Ambient", bpm: 56, scale: [0, 2, 4, 7, 9], chords: [[0, 7, 12], [2, 9, 14], [-3, 4, 9], [0, 5, 12]], pad: 0.42, bass: 0.18, pulse: 0.0, air: 0.16, brightness: 0.35 },
  { id: "lofi", label: "Lo-fi", bpm: 78, scale: [0, 2, 3, 5, 7, 9, 10], chords: [[0, 3, 7, 10], [-2, 2, 5, 9], [-4, 0, 3, 7], [-5, -1, 2, 5]], pad: 0.26, bass: 0.30, pulse: 0.08, air: 0.12, brightness: 0.4 },
  { id: "dark", label: "Dark", bpm: 64, scale: [0, 1, 3, 5, 6, 8, 10], chords: [[0, 3, 6], [-1, 3, 8], [-4, 0, 3], [-5, -1, 4]], pad: 0.36, bass: 0.34, pulse: 0.0, air: 0.14, brightness: 0.3 },
  { id: "tension", label: "Tension", bpm: 118, scale: [0, 1, 3, 5, 6, 8, 10], chords: [[0, 6, 11], [0, 5, 10], [0, 6, 11], [1, 7, 12]], pad: 0.22, bass: 0.28, pulse: 0.16, air: 0.12, brightness: 0.45 },
  { id: "upbeat", label: "Upbeat", bpm: 112, scale: [0, 2, 4, 5, 7, 9, 11], chords: [[0, 4, 7], [-3, 0, 4], [-5, -1, 2], [-1, 3, 7]], pad: 0.24, bass: 0.32, pulse: 0.18, air: 0.06, brightness: 0.75 },
  { id: "playful", label: "Playful", bpm: 104, scale: [0, 2, 4, 5, 7, 9, 11], chords: [[0, 4, 9], [2, 5, 9], [-1, 4, 7], [-3, 0, 4]], pad: 0.2, bass: 0.26, pulse: 0.22, air: 0.05, brightness: 0.8 },
];

function findSoundtrackStyle(id) {
  return SOUNDTRACK_STYLES.find((style) => style.id === String(id || "").toLowerCase()) || null;
}

function midiToHz(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function softLimit(value) {
  return Math.tanh(value * 1.15) * 0.92;
}

/**
 * Render a music bed for a video.
 * @param {{seconds?:number, style?:string, seed?:number, sampleRate?:number, fadeOut?:number}} options
 * @returns {{buffer:Buffer, sampleRate:number, seconds:number, style:string, bpm:number}}
 */
function synthesizeSoundtrack(options = {}) {
  const style = findSoundtrackStyle(options.style) || SOUNDTRACK_STYLES[0];
  const sampleRate = Math.max(8000, Math.min(96000, Number(options.sampleRate) || 44100));
  const seconds = Math.max(0.5, Math.min(600, Number(options.seconds) || 5));
  const rng = mulberry32((Number(options.seed) || 7) >>> 0);
  const frames = Math.round(seconds * sampleRate);
  const left = new Float32Array(frames);
  const right = new Float32Array(frames);
  const beat = 60 / style.bpm;
  const bar = beat * 4;
  const bars = Math.max(1, Math.ceil(seconds / bar));
  const root = 45; // A2

  const addTone = (startSec, durSec, freq, gain, shape, detune = 0) => {
    const start = Math.max(0, Math.round(startSec * sampleRate));
    const len = Math.max(1, Math.round(durSec * sampleRate));
    const attack = Math.min(len * 0.35, Math.round(0.08 * sampleRate));
    const release = Math.min(len * 0.6, Math.round(0.5 * sampleRate));
    let phaseL = 0;
    let phaseR = 0;
    for (let i = 0; i < len; i++) {
      const at = start + i;
      if (at >= frames) break;
      const f = freq * (1 + detune);
      phaseL += (2 * Math.PI * f) / sampleRate;
      phaseR += (2 * Math.PI * f * 1.003) / sampleRate;
      let l;
      if (shape === "triangle") l = (2 / Math.PI) * Math.asin(Math.sin(phaseL));
      else if (shape === "saw") l = 2 * ((phaseL / (2 * Math.PI)) % 1) - 1;
      else if (shape === "square") l = Math.sin(phaseL) >= 0 ? 0.6 : -0.6;
      else l = Math.sin(phaseL);
      const r = shape === "sine" ? Math.sin(phaseR) : l;
      let env = 1;
      if (i < attack) env = i / attack;
      else if (i > len - release) env = Math.max(0, (len - i) / release);
      // Slow tremolo keeps pads from sounding like a test tone.
      const trem = 0.86 + 0.14 * Math.sin(2 * Math.PI * 0.6 * (at / sampleRate));
      left[at] += l * gain * env * trem;
      right[at] += r * gain * env * trem;
    }
  };

  const addAir = (gain) => {
    let lpL = 0;
    let lpR = 0;
    const alpha = 1 - Math.exp((-2 * Math.PI * (900 + style.brightness * 2600)) / sampleRate);
    for (let i = 0; i < frames; i++) {
      lpL += alpha * ((rng() * 2 - 1) - lpL);
      lpR += alpha * ((rng() * 2 - 1) - lpR);
      const t = i / frames;
      const swell = 0.4 + 0.6 * Math.sin(Math.PI * Math.min(1, t * 1.15));
      left[i] += lpL * gain * swell;
      right[i] += lpR * gain * swell;
    }
  };

  for (let b = 0; b < bars; b++) {
    const chord = style.chords[b % style.chords.length];
    const start = b * bar;
    if (start >= seconds) break;
    const dur = Math.min(bar * 1.02, seconds - start);
    // Pad: every chord tone, spread over the stereo field by detune.
    chord.forEach((semi, index) => {
      addTone(start, dur, midiToHz(root + 12 + semi), style.pad / Math.max(2, chord.length), "sine", (index - 1) * 0.002);
      if (index === 0) addTone(start, dur, midiToHz(root + 12 + semi) * 2, style.pad * 0.25, "triangle");
    });
    // Bass on the downbeat, two octaves below the pad.
    addTone(start, Math.min(beat * 1.8, dur), midiToHz(root + chord[0]), style.bass, "saw", 0);
    // Optional pulse: a short pluck on every beat, alternating fifths.
    if (style.pulse > 0) {
      for (let k = 0; k < 4; k++) {
        const at = start + k * beat;
        if (at >= seconds) break;
        const note = root + 24 + chord[k % chord.length] + (k % 2 === 0 ? 12 : 0);
        addTone(at, Math.min(beat * 0.9, seconds - at), midiToHz(note), style.pulse, "triangle");
      }
    }
  }

  addAir(style.air);

  // Fade in and out, then a soft limiter so the mux never clips.
  const fadeIn = Math.round(0.25 * sampleRate);
  const fadeOut = Math.round(Math.max(0.15, Math.min(2.5, Number(options.fadeOut) || 0.9)) * sampleRate);
  let peak = 0;
  for (let i = 0; i < frames; i++) {
    let gain = 1;
    if (i < fadeIn) gain *= i / fadeIn;
    if (i > frames - fadeOut) gain *= Math.max(0, (frames - i) / fadeOut);
    left[i] = softLimit(left[i] * gain);
    right[i] = softLimit(right[i] * gain);
    peak = Math.max(peak, Math.abs(left[i]), Math.abs(right[i]));
  }
  const scale = peak > 0.89 ? 0.89 / peak : 1;
  const interleaved = new Float32Array(frames * 2);
  for (let i = 0; i < frames; i++) {
    interleaved[i * 2] = left[i] * scale;
    interleaved[i * 2 + 1] = right[i] * scale;
  }
  return {
    buffer: encodeWav(interleaved, sampleRate, 2),
    sampleRate,
    seconds: Number((frames / sampleRate).toFixed(2)),
    style: style.id,
    bpm: style.bpm,
  };
}

function listSoundtrackStyles() {
  return SOUNDTRACK_STYLES.map(({ id, label, bpm }) => ({ id, label, bpm }));
}

module.exports = {
  DEFAULT_FPS,
  ffmpegCandidates,
  installHint,
  parseFfmpegVersion,
  buildFramesToVideoArgs,
  buildConvertToMp4Args,
  buildMuxArgs,
  buildExtractAudioArgs,
  buildProbeArgs,
  hasAudioStream,
  probeDurationSeconds,
  SOUNDTRACK_STYLES,
  findSoundtrackStyle,
  listSoundtrackStyles,
  synthesizeSoundtrack,
};
