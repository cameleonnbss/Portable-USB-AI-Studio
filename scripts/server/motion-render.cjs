/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * motion-render.cjs — real video from a prompt with no model and no GPU.
 *
 * Until now the Video tab could only animate frames that a diffusion model had
 * already drawn, so on a machine without weights (or without a GPU) it could
 * not produce a video at all. This module draws every frame itself: the prompt
 * picks a scene (ocean, city, space, forest…), a palette and a camera move, and
 * a deterministic renderer paints sky, clouds, silhouettes, water, particles
 * and post-processing per pixel. The result is a real PNG sequence that ffmpeg
 * turns into H.264 — not a slideshow of somebody else's images.
 *
 * It is deliberately honest about what it is: a motion-graphics renderer, not
 * a latent-video model. The history entry says `Motion renderer (offline)`.
 *
 * Everything here is pure (no fs, no network), so it is testable without
 * ffmpeg and without a model.
 */

"use strict";

const zlib = require("node:zlib");
const { mulberry32 } = require("./audio.cjs");

// ── PNG encoder (RGBA, 8-bit) ────────────────────────────────────────────────

const CRC_TABLE = (() => {
  const table = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c;
  }
  return table;
})();

function crc32(buffer) {
  let crc = -1;
  for (let i = 0; i < buffer.length; i++) crc = CRC_TABLE[(crc ^ buffer[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ -1) >>> 0;
}

function pngChunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([length, body, crc]);
}

/** Encode one RGBA frame ({width, height, rgba}) as a PNG. */
function encodePng({ width, height, rgba }) {
  if (!width || !height) throw new Error("encodePng needs a width and a height.");
  if (!rgba || rgba.length !== width * height * 4) throw new Error("encodePng received the wrong buffer size.");
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0; // filter: none
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, y * stride + stride);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", zlib.deflateSync(raw, { level: 6 })),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

// ── Deterministic noise ─────────────────────────────────────────────────────

function hash2(ix, iy, seed) {
  let h = Math.imul(ix | 0, 374761393) + Math.imul(iy | 0, 668265263) + Math.imul(seed | 0, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

const smoothstep01 = (t) => t * t * (3 - 2 * t);

function noise2(x, y, seed) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const u = smoothstep01(fx);
  const v = smoothstep01(fy);
  const a = hash2(ix, iy, seed);
  const b = hash2(ix + 1, iy, seed);
  const c = hash2(ix, iy + 1, seed);
  const d = hash2(ix + 1, iy + 1, seed);
  return a * (1 - u) * (1 - v) + b * u * (1 - v) + c * (1 - u) * v + d * u * v;
}

function fbm(x, y, seed, octaves = 3) {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += noise2(x * freq, y * freq, seed + i * 101) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2.02;
  }
  return sum / norm;
}

// ── Scenes ──────────────────────────────────────────────────────────────────

/**
 * A scene is a palette plus the layers painted into it. Values are normalised:
 * x/y in 0..1 of the frame, amplitudes in 0..1 of the height, speeds in
 * cycles per clip.
 */
const SCENES = [
  {
    id: "ocean",
    label: "Ocean",
    keywords: ["ocean", "sea", "wave", "beach", "coast", "shore", "tide", "harbour", "harbor", "island", "lagoon", "océan", "mer", "vague", "plage"],
    sky: [[10, 16, 42], [78, 128, 170], [226, 222, 200]],
    horizon: 0.56,
    orb: { x: 0.68, y: 0.44, r: 0.055, color: [255, 238, 198], glow: 0.6, ring: 0 },
    clouds: { count: 6, color: [244, 246, 252], alpha: 0.22, y: [0.12, 0.46] },
    layers: [
      { kind: "ridge", amp: 0.05, freq: 2.4, color: [52, 70, 92], speed: 0.01, seed: 11 },
      { kind: "ridge", amp: 0.032, freq: 3.6, color: [34, 48, 66], speed: 0.02, seed: 23 },
    ],
    water: { color: [22, 62, 96], shimmer: 0.45, glint: 1.3, waves: 1.4 },
    particles: [{ kind: "birds", count: 5 }],
    camera: { zoom: 0.05, panX: 0.02 },
    tint: [0.96, 1.0, 1.04],
  },
  {
    id: "sunset",
    label: "Sunset",
    keywords: ["sunset", "sunrise", "dusk", "dawn", "golden", "coucher", "aube", "crépuscule", "atardecer"],
    sky: [[16, 10, 34], [128, 48, 74], [255, 146, 74]],
    horizon: 0.62,
    orb: { x: 0.5, y: 0.58, r: 0.085, color: [255, 214, 138], glow: 0.8, ring: 0 },
    clouds: { count: 7, color: [255, 196, 156], alpha: 0.18, y: [0.2, 0.5] },
    layers: [
      { kind: "ridge", amp: 0.14, freq: 1.7, color: [74, 34, 46], speed: 0.02, seed: 31, haze: 0.35 },
      { kind: "ridge", amp: 0.1, freq: 2.9, color: [38, 18, 28], speed: 0.04, seed: 47 },
    ],
    water: { color: [46, 22, 34], shimmer: 0.5, glint: 1.2, waves: 1 },
    particles: [{ kind: "dust", count: 70 }],
    camera: { zoom: 0.06, panX: 0.03 },
  },
  {
    id: "mountain",
    label: "Mountains",
    keywords: ["mountain", "peak", "alps", "valley", "snow", "ridge", "montagne", "vallée", "neige", "canyon", "cliff", "falaise"],
    sky: [[12, 20, 40], [78, 112, 146], [206, 214, 214]],
    horizon: 0.6,
    orb: { x: 0.24, y: 0.2, r: 0.04, color: [255, 250, 236], glow: 0.4, ring: 0 },
    clouds: { count: 5, color: [246, 248, 252], alpha: 0.22, y: [0.1, 0.36] },
    layers: [
      { kind: "ridge", amp: 0.44, freq: 3.2, color: [166, 182, 202], speed: 0.01, seed: 61, snowy: 0.9, sharp: 1.9 },
      { kind: "ridge", amp: 0.32, freq: 4.6, color: [76, 98, 128], speed: 0.02, seed: 71, snowy: 0.5, sharp: 1.7 },
      { kind: "ridge", amp: 0.22, freq: 6.4, color: [24, 34, 52], speed: 0.03, seed: 83, snowy: 0.2, sharp: 1.5 },
    ],
    water: null,
    particles: [{ kind: "snow", count: 120 }],
    camera: { zoom: 0.07, panX: 0.02 },
  },
  {
    id: "forest",
    label: "Forest",
    keywords: ["forest", "tree", "jungle", "wood", "pine", "leaf", "leaves", "forêt", "arbre", "bosque", "moss"],
    sky: [[30, 46, 46], [156, 158, 108], [244, 232, 178]],
    horizon: 0.74,
    orb: { x: 0.56, y: 0.2, r: 0.05, color: [255, 248, 208], glow: 0.7, ring: 0 },
    clouds: { count: 4, color: [236, 240, 204], alpha: 0.14, y: [0.16, 0.4] },
    rays: { x: 0.56, color: [255, 238, 168], strength: 0.45 },
    layers: [
      { kind: "trees", amp: 0.34, freq: 8, color: [52, 74, 52], speed: 0.02, seed: 97 },
      { kind: "trees", amp: 0.26, freq: 13, color: [28, 46, 30], speed: 0.04, seed: 109 },
      { kind: "trees", amp: 0.18, freq: 21, color: [12, 24, 14], speed: 0.07, seed: 127 },
    ],
    water: null,
    particles: [{ kind: "dust", count: 110, color: [255, 246, 190] }],
    camera: { zoom: 0.08, panX: 0.03 },
  },
  {
    id: "city",
    label: "City",
    keywords: ["city", "urban", "street", "building", "skyline", "tokyo", "neon", "cyberpunk", "ville", "rue", "immeuble", "ciudad", "metropolis"],
    sky: [[10, 8, 26], [42, 22, 66], [96, 42, 96]],
    horizon: 0.72,
    orb: { x: 0.78, y: 0.18, r: 0.045, color: [226, 240, 255], glow: 0.5, ring: 0 },
    clouds: { count: 3, color: [150, 130, 200], alpha: 0.14, y: [0.08, 0.3] },
    layers: [
      { kind: "city", color: [26, 18, 44], windows: [255, 206, 132], minH: 0.12, maxH: 0.34, seed: 151 },
      { kind: "city", color: [7, 5, 14], windows: [142, 226, 255], minH: 0.2, maxH: 0.5, seed: 167 },
    ],
    water: null,
    particles: [
      { kind: "trails", count: 7, color: [255, 196, 120] },
      { kind: "trails", count: 5, color: [255, 96, 140], dir: -1 },
    ],
    camera: { zoom: 0.05, panX: 0.04 },
  },
  {
    id: "space",
    label: "Space",
    keywords: ["space", "star", "galaxy", "nebula", "planet", "cosmos", "orbit", "astronaut", "moon", "espace", "étoile", "nébuleuse", "lune", "univers"],
    sky: [[3, 5, 16], [12, 8, 34], [26, 16, 52]],
    horizon: 0.999,
    orb: { x: 0.66, y: 0.42, r: 0.16, color: [72, 120, 210], glow: 0.5, ring: 0.22 },
    nebula: { strength: 0.5, colors: [[96, 40, 160], [24, 84, 150], [190, 60, 120]] },
    stars: { count: 620, twinkle: 1 },
    clouds: null,
    layers: [],
    water: null,
    particles: [{ kind: "shooting", count: 2 }],
    camera: { zoom: 0.09, panX: 0.02 },
  },
  {
    id: "desert",
    label: "Desert",
    keywords: ["desert", "dune", "sand", "sahara", "canyon", "désert", "sable", "dune"],
    sky: [[36, 26, 54], [154, 106, 84], [246, 206, 150]],
    horizon: 0.55,
    orb: { x: 0.34, y: 0.36, r: 0.06, color: [255, 244, 214], glow: 0.75, ring: 0 },
    clouds: { count: 2, color: [255, 232, 200], alpha: 0.12, y: [0.14, 0.28] },
    layers: [
      { kind: "dunes", amp: 0.1, freq: 1.3, color: [214, 166, 116], speed: 0.01, seed: 181 },
      { kind: "dunes", amp: 0.14, freq: 0.9, color: [170, 116, 78], speed: 0.02, seed: 193 },
      { kind: "dunes", amp: 0.18, freq: 0.7, color: [112, 72, 48], speed: 0.03, seed: 199 },
    ],
    water: null,
    particles: [{ kind: "dust", count: 90, color: [255, 224, 180] }],
    camera: { zoom: 0.06, panX: 0.03 },
  },
  {
    id: "rain",
    label: "Rain",
    keywords: ["rain", "storm", "fog", "mist", "thunder", "pluie", "orage", "brouillard", "brume", "lluvia", "noir"],
    sky: [[18, 22, 30], [52, 60, 72], [104, 112, 122]],
    horizon: 0.66,
    orb: null,
    clouds: { count: 8, color: [140, 148, 160], alpha: 0.24, y: [0.06, 0.42] },
    lightning: { chance: 0.35, color: [210, 226, 255] },
    layers: [
      { kind: "city", color: [34, 38, 48], windows: [255, 218, 150], minH: 0.12, maxH: 0.34, seed: 211 },
      { kind: "city", color: [18, 20, 28], windows: [188, 214, 255], minH: 0.2, maxH: 0.46, seed: 223 },
    ],
    water: { color: [30, 36, 46], shimmer: 0.7, glint: 0.6, waves: 2.4, puddle: true },
    particles: [{ kind: "rain", count: 420 }],
    camera: { zoom: 0.04, panX: 0.02 },
  },
  {
    id: "fire",
    label: "Fire",
    keywords: ["fire", "flame", "lava", "volcano", "ember", "inferno", "feu", "flamme", "lave", "volcan", "brasa"],
    sky: [[9, 3, 5], [96, 22, 12], [232, 104, 34]],
    horizon: 0.8,
    orb: { x: 0.5, y: 0.86, r: 0.2, color: [255, 156, 56], glow: 1.3, ring: 0 },
    clouds: { count: 6, color: [120, 42, 26], alpha: 0.34, y: [0.08, 0.5] },
    layers: [
      { kind: "ridge", amp: 0.16, freq: 2.6, color: [48, 12, 8], speed: 0.02, seed: 233 },
      { kind: "ridge", amp: 0.1, freq: 3.8, color: [18, 4, 4], speed: 0.04, seed: 239 },
    ],
    water: null,
    particles: [{ kind: "embers", count: 260, color: [255, 156, 56] }],
    camera: { zoom: 0.07, panX: 0.02 },
  },
  {
    id: "abstract",
    label: "Abstract",
    keywords: ["abstract", "pattern", "gradient", "fluid", "geometry", "abstrait", "mouvement", "color", "couleur"],
    sky: [[12, 10, 26], [40, 24, 68], [24, 56, 84]],
    horizon: 0.999,
    orb: null,
    nebula: { strength: 0.55, colors: [[72, 220, 200], [150, 80, 230], [255, 120, 160]] },
    stars: { count: 140, twinkle: 0.4 },
    clouds: null,
    layers: [],
    water: null,
    particles: [{ kind: "dust", count: 80, color: [220, 240, 255] }],
    flow: { strength: 1.6 },
    camera: { zoom: 0.1, panX: 0.05 },
  },
];

const MODIFIERS = [
  { id: "night", keywords: ["night", "nuit", "midnight", "nocturne", "dark", "noche"], sky: 0.45, stars: 220 },
  { id: "neon", keywords: ["neon", "néon", "cyber", "synthwave", "vaporwave", "retrowave"], neon: true },
  { id: "winter", keywords: ["winter", "hiver", "snow", "neige", "frost", "glacier", "invierno"], cool: true, snow: 90 },
  { id: "autumn", keywords: ["autumn", "automne", "fall", "october", "octobre"], warm: true },
  { id: "fog", keywords: ["fog", "mist", "brume", "brouillard", "haze", "misty"], fog: 0.22 },
];

function detectScene(prompt) {
  const text = String(prompt || "").toLowerCase();
  let best = null;
  let bestScore = 0;
  for (const scene of SCENES) {
    let score = 0;
    for (const keyword of scene.keywords) {
      if (text.includes(keyword)) score += keyword.length > 4 ? 2 : 1;
    }
    if (score > bestScore) {
      best = scene;
      bestScore = score;
    }
  }
  const scene = best || SCENES[SCENES.length - 1];
  const modifiers = MODIFIERS.filter((entry) => entry.keywords.some((keyword) => text.includes(keyword))).map((entry) => entry.id);
  return { scene, modifiers, score: bestScore };
}

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

function evenDimension(value, fallback) {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n) || n < 32) return fallback;
  return n % 2 === 0 ? n : n + 1;
}

/** Turn user input into a frozen render plan (all numbers clamped). */
function planMotion(input = {}) {
  const { scene, modifiers } = detectScene(input.prompt);
  const seconds = clamp(Number(input.seconds) || 4, 0.5, 30);
  const fps = clamp(Math.round(Number(input.fps) || 24), 4, 30);
  const width = clamp(evenDimension(input.width, 640), 96, 1920);
  const height = clamp(evenDimension(input.height, 360), 54, 1080);
  const frames = clamp(Math.round(seconds * fps), 2, 900);
  return {
    prompt: String(input.prompt || ""),
    sceneId: scene.id,
    sceneLabel: scene.label,
    modifiers,
    seed: (Number(input.seed) || 7) >>> 0,
    speed: clamp(Number(input.speed) || 1, 0.25, 3),
    seconds: Number((frames / fps).toFixed(2)),
    fps,
    frames,
    width,
    height,
  };
}

// ── Frame renderer ──────────────────────────────────────────────────────────

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function mixColor(out, index, color, alpha) {
  if (alpha <= 0) return;
  out[index] = out[index] * (1 - alpha) + color[0] * alpha;
  out[index + 1] = out[index + 1] * (1 - alpha) + color[1] * alpha;
  out[index + 2] = out[index + 2] * (1 - alpha) + color[2] * alpha;
}

function addColor(out, index, color, amount) {
  if (amount <= 0) return;
  out[index] += color[0] * amount;
  out[index + 1] += color[1] * amount;
  out[index + 2] += color[2] * amount;
}

/** Sky colour for a normalised row, from the scene's three stops. */
function skyColor(scene, v, tint) {
  const stops = scene.sky;
  let a;
  let b;
  let t;
  if (v < 0.5) {
    a = stops[0];
    b = stops[1];
    t = v / 0.5;
  } else {
    a = stops[1];
    b = stops[2];
    t = (v - 0.5) / 0.5;
  }
  return [lerp(a[0], b[0], t) * tint[0], lerp(a[1], b[1], t) * tint[1], lerp(a[2], b[2], t) * tint[2]];
}

/** Height of a silhouette layer in normalised units (0 = top, 1 = bottom). */
function layerTop(layer, u, t, plan) {
  const speed = t * (layer.speed || 0) * plan.speed;
  if (layer.kind === "dunes") {
    return layer.amp * (0.55 + 0.45 * Math.sin(u * Math.PI * layer.freq * 2 + speed * 6 + layer.seed));
  }
  if (layer.kind === "trees") {
    const spike = Math.pow(Math.abs(Math.sin(u * Math.PI * layer.freq + layer.seed)), 0.55);
    const jitter = noise2(u * layer.freq * 2.2 + speed * 10, layer.seed, layer.seed) * 0.5;
    return layer.amp * (0.25 + 0.75 * spike) * (0.7 + jitter * 0.6);
  }
  if (layer.kind === "city") {
    return cityHeight(layer, u);
  }
  const jag = fbm(u * layer.freq + speed * 4, layer.seed * 0.37, layer.seed, 3);
  // `sharp` gives mountains pointy peaks instead of rolling hills.
  const shaped = layer.sharp ? Math.pow(jag, layer.sharp) : jag;
  return layer.amp * (0.28 + 0.72 * shaped);
}

/** Skyline: a handful of seeded buildings per layer, cached on the layer. */
function cityHeight(layer, u) {
  if (!layer._buildings) {
    const rng = mulberry32(layer.seed);
    const buildings = [];
    let x = 0;
    while (x < 1.2) {
                const width = 0.05 + rng() * 0.08;
      buildings.push({ x0: x, x1: x + width, h: layer.minH + rng() * (layer.maxH - layer.minH) });
      x += width + rng() * 0.02;
    }
    layer._buildings = buildings;
  }
  for (const building of layer._buildings) {
    if (u >= building.x0 && u < building.x1) return building.h;
  }
  return layer.minH * 0.6;
}

/** Draw one frame as an RGBA buffer. */
function drawFrame(plan, index) {
  const { width: w, height: h, sceneId, seed } = plan;
  const scene = SCENES.find((entry) => entry.id === sceneId) || SCENES[SCENES.length - 1];
  const t = plan.frames <= 1 ? 0 : index / plan.frames;
  const phase = t * plan.speed;
  const rgba = Buffer.alloc(w * h * 4);
  const rgb = new Float32Array(w * h * 3);
  const rng = mulberry32(seed + 1234);

  const tint = Array.isArray(scene.tint) ? scene.tint : [1, 1, 1];
  let brightness = 1;
  if (plan.modifiers.includes("night")) brightness = 0.62;
  if (plan.modifiers.includes("winter")) {
    brightness = 1.02;
  }
  const skyTint = plan.modifiers.includes("neon") ? [1.08, 0.9, 1.22] : tint;

  // Sky, one colour per row.
  const skyRows = new Float32Array(h * 3);
  for (let y = 0; y < h; y++) {
    const v = y / h;
    const color = skyColor(scene, v, skyTint);
    skyRows[y * 3] = color[0] * brightness;
    skyRows[y * 3 + 1] = color[1] * brightness;
    skyRows[y * 3 + 2] = color[2] * brightness;
  }
  const horizonY = Math.round(scene.horizon * h);

  for (let y = 0; y < h; y++) {
    const rowBase = y * 3;
    const r = skyRows[rowBase];
    const g = skyRows[rowBase + 1];
    const b = skyRows[rowBase + 2];
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 3;
      rgb[i] = r;
      rgb[i + 1] = g;
      rgb[i + 2] = b;
    }
  }

  // Nebula / flowing colour field.
  if (scene.nebula) {
    const { strength, colors } = scene.nebula;
    for (let y = 0; y < h; y += 2) {
      for (let x = 0; x < w; x += 2) {
        const u = x / w;
        const v = y / h;
        const n = fbm(u * 3 + phase * 0.25, v * 2 - phase * 0.12, seed + 11, 4);
        const n2 = fbm(u * 4 - phase * 0.18, v * 3 + phase * 0.2, seed + 71, 3);
        const color = colors[Math.floor(n * colors.length) % colors.length];
        const amount = Math.pow(Math.max(0, n - 0.42) * 2.1, 1.6) * strength;
        const amount2 = Math.pow(Math.max(0, n2 - 0.55) * 2.4, 2) * strength * 0.6;
        for (let dy = 0; dy < 2 && y + dy < h; dy++) {
          for (let dx = 0; dx < 2 && x + dx < w; dx++) {
            const i = ((y + dy) * w + x + dx) * 3;
            addColor(rgb, i, color, amount * 0.5);
            addColor(rgb, i, colors[(colors.indexOf(color) + 1) % colors.length], amount2 * 0.35);
          }
        }
      }
    }
  }

  if (scene.flow) {
    for (let y = 0; y < h; y += 2) {
      for (let x = 0; x < w; x += 2) {
        const u = x / w;
        const v = y / h;
        const n = fbm(u * 2.2 + phase * 0.3, v * 2.2 - phase * 0.2, seed + 5, 4);
        // Ribbons: a sine through the noise field, cubed for soft-edged bands.
        const ribbon = Math.pow(0.5 + 0.5 * Math.sin((n * 7 + v * 2.4 + u * 1.6 + phase * 2.2) * Math.PI), 3);
        const angle = n * Math.PI * 2 + phase * 1.2;
        const color = [140 + 115 * Math.sin(angle), 120 + 115 * Math.sin(angle + 2.1), 160 + 95 * Math.sin(angle + 4.2)];
        const amount = ribbon * scene.flow.strength;
        for (let dy = 0; dy < 2 && y + dy < h; dy++) {
          for (let dx = 0; dx < 2 && x + dx < w; dx++) {
            addColor(rgb, ((y + dy) * w + x + dx) * 3, color, amount * 0.16);
            mixColor(rgb, ((y + dy) * w + x + dx) * 3, color, amount * 0.05);
          }
        }
      }
    }
  }

  // Stars.
  const starCount = (scene.stars?.count || 0) + (plan.modifiers.includes("night") ? 220 : 0);
  if (starCount && (scene.horizon > 0.9 || plan.modifiers.includes("night"))) {
    for (let s = 0; s < starCount; s++) {
      const sx = hash2(s, 1, seed) * w;
      const sy = hash2(s, 2, seed) * Math.min(h, horizonY - 4);
      const twinkle = scene.stars?.twinkle ? 0.55 + 0.45 * Math.sin(phase * 6 + s) : 0.95;
      const size = hash2(s, 3, seed) > 0.94 ? 2 : 1;
      const color = [220 + hash2(s, 4, seed) * 35, 226 + hash2(s, 5, seed) * 29, 255];
      for (let dy = 0; dy < size; dy++) {
        for (let dx = 0; dx < size; dx++) {
          const x = Math.floor(sx + dx);
          const y = Math.floor(sy + dy);
          if (x < 0 || y < 0 || x >= w || y >= h) continue;
          addColor(rgb, (y * w + x) * 3, color, 0.5 * twinkle);
        }
      }
    }
  }

  // Clouds.
  if (scene.clouds) {
    const { count, color, alpha, y: yRange } = scene.clouds;
    const cloudRng = mulberry32(seed + 909);
    for (let c = 0; c < count; c++) {
      const baseX = cloudRng() * 1.3 - 0.15;
      const baseY = lerp(yRange[0], yRange[1], cloudRng());
      const scale = 0.08 + cloudRng() * 0.14;
      const speed = 0.02 + cloudRng() * 0.05;
      const cx = ((baseX + phase * speed) % 1.3) * w - 0.15 * w;
      const cy = baseY * h;
      const rx = scale * w;
      const ry = rx * (0.22 + cloudRng() * 0.18);
      const blobs = 3 + Math.floor(cloudRng() * 3);
      for (let b = 0; b < blobs; b++) {
        const ox = (cloudRng() - 0.5) * rx * 1.4;
        const oy = (cloudRng() - 0.5) * ry;
        const br = rx * (0.45 + cloudRng() * 0.45);
        const bry = br * (0.5 + cloudRng() * 0.3);
        const x0 = Math.max(0, Math.floor(cx + ox - br));
        const x1 = Math.min(w - 1, Math.ceil(cx + ox + br));
        const y0 = Math.max(0, Math.floor(cy + oy - bry));
        const y1 = Math.min(h - 1, Math.ceil(cy + oy + bry));
        for (let y = y0; y <= y1; y++) {
          for (let x = x0; x <= x1; x++) {
            const dx = (x - (cx + ox)) / br;
            const dy = (y - (cy + oy)) / bry;
            const d2 = dx * dx + dy * dy;
            if (d2 > 1) continue;
            const fall = Math.pow(1 - d2, 1.6) * alpha;
            mixColor(rgb, (y * w + x) * 3, color, fall);
          }
        }
      }
    }
  }

  // God rays in a forest.
  if (scene.rays) {
    const originX = scene.rays.x * w;
    for (let y = 0; y < horizonY; y++) {
      for (let x = 0; x < w; x++) {
        const u = x / w;
        const spread = Math.abs(u - scene.rays.x) * 3.2;
        const flick = 0.55 + 0.45 * Math.sin(phase * 5 + u * 12);
        const amount = Math.max(0, 1 - spread) * scene.rays.strength * flick * (1 - y / horizonY);
        if (amount > 0.002) addColor(rgb, (y * w + x) * 3, scene.rays.color, amount * 0.55);
      }
    }
    void originX;
  }

  // Sun / moon / planet with its glow.
  if (scene.orb) {
    const orb = scene.orb;
    const cx = orb.x * w;
    const cy = orb.y * h;
    const radius = orb.r * Math.min(w, h);
    const reach = radius * 4.2;
    const x0 = Math.max(0, Math.floor(cx - reach));
    const x1 = Math.min(w - 1, Math.ceil(cx + reach));
    const y0 = Math.max(0, Math.floor(cy - reach));
    const y1 = Math.min(h - 1, Math.ceil(cy + reach));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const dx = x - cx;
        const dy = y - cy;
        const d = Math.sqrt(dx * dx + dy * dy);
        const i = (y * w + x) * 3;
        if (d <= radius) {
          const limb = 1 - smoothstep01(clamp((d - radius * 0.82) / (radius * 0.18), 0, 1));
          mixColor(rgb, i, orb.color, 0.85 * limb + 0.15);
          // A soft band structure keeps the disc from reading as a flat circle.
          const band = 0.08 * Math.sin((y - cy) / radius * 9 + phase * 2);
          addColor(rgb, i, orb.color, band * 0.08);
        } else {
          const glow = Math.exp(-Math.pow((d - radius) / (radius * 1.6), 2)) * orb.glow;
          addColor(rgb, i, orb.color, glow * 0.24);
        }
        if (orb.ring) {
          const ringR = radius * 2.1;
          const ellipse = Math.sqrt((dx / (ringR * 1.5)) ** 2 + (dy / (ringR * 0.32)) ** 2);
          const band = Math.exp(-Math.pow((ellipse - 1) * 7, 2)) * orb.ring;
          if (band > 0.01) addColor(rgb, i, orb.color, band * 0.35);
        }
      }
    }
  }

  // Silhouette layers, back to front.
  for (const layer of scene.layers || []) {
    const tops = new Float32Array(w);
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const top = layerTop(layer, u, t, plan);
      tops[x] = Math.min(h - 1, Math.max(-1, horizonY - top * h));
    }
    const color = layer.color;
    for (let x = 0; x < w; x++) {
      const top = tops[x];
      const start = Math.max(0, Math.floor(top));
      for (let y = start; y < h; y++) {
        const i = (y * w + x) * 3;
        const depth = clamp((y - top) / 2.2, 0, 1); // 2 px anti-aliased edge
        mixColor(rgb, i, color, depth);
      }
      if (layer.snowy) {
        // Snow caps: only the high peaks, a few pixels down from the ridge line.
        const peak = clamp((horizonY - layer.amp * h * 0.55 - top) / (layer.amp * h * 0.6), 0, 1);
        const cap = layer.snowy * peak * 0.6;
        if (cap > 0.03) {
          const depthPx = 3 + Math.round(peak * 4);
          for (let y = start; y < Math.min(h, start + depthPx); y++) {
            addColor(rgb, (y * w + x) * 3, [236, 242, 255], cap * 0.3 * (1 - (y - start) / depthPx));
          }
        }
      }
    }
    if (layer.windows) {
      // Lit windows: a regular grid inside each building, some of them dark.
      for (const building of layer._buildings || []) {
        const x0 = Math.floor(building.x0 * w) + 2;
        const x1 = Math.floor(building.x1 * w) - 2;
        const top = Math.floor(horizonY - building.h * h) + 4;
        for (let y = top; y < h - 3; y += 8) {
          for (let x = x0; x < x1; x += 6) {
            if (hash2(x * 31 + 7, y * 17 + 3, layer.seed) > 0.34) continue;
            const warm = 0.4 + hash2(x, y, layer.seed + 5) * 0.55;
            for (let dy = 0; dy < 2; dy++) {
              for (let dx = 0; dx < 2; dx++) {
                const px = x + dx;
                const py = y + dy;
                if (px < 0 || py < 0 || px >= w || py >= h) continue;
                addColor(rgb, (py * w + px) * 3, layer.windows, warm * 0.5);
              }
            }
          }
        }
      }
    }
  }

  // Water below the horizon: reflected sky, wave lines, sun glitter.
  if (scene.water) {
    const water = scene.water;
    for (let y = horizonY; y < h; y++) {
      const depth = (y - horizonY) / Math.max(1, h - horizonY);
      const reflect = scene.sky[2];
      for (let x = 0; x < w; x++) {
        const u = x / w;
        const wave = Math.sin(u * 18 * water.waves + depth * 26 + phase * 9) * 0.5 + 0.5;
        const wave2 = Math.sin(u * 7 * water.waves - depth * 12 - phase * 4) * 0.5 + 0.5;
        const base = water.color;
        const i = (y * w + x) * 3;
        const mixt = 0.25 + 0.55 * depth;
        rgb[i] = lerp(base[0], reflect[0] * 0.55 + base[0], mixt) * (0.85 + wave * 0.2 * water.shimmer);
        rgb[i + 1] = lerp(base[1], reflect[1] * 0.55 + base[1], mixt) * (0.85 + wave2 * 0.2 * water.shimmer);
        rgb[i + 2] = lerp(base[2], reflect[2] * 0.55 + base[2], mixt) * (0.9 + wave * 0.18 * water.shimmer);
        if (scene.orb) {
          const du = u - scene.orb.x;
          const path = Math.exp(-(du * du) / 0.0022) * Math.pow(Math.abs(Math.sin(depth * 52 + phase * 14 + u * 3)), 10);
          addColor(rgb, i, scene.orb.color, path * water.glint * 0.6);
        }
        if (water.puddle && hash2(x, y, seed + 31) > 0.985) {
          addColor(rgb, i, [190, 210, 235], 0.12);
        }
      }
    }
  }

  // Particles.
  for (const particle of scene.particles || []) {
    const count = particle.count || 100;
    const color = particle.color || [255, 250, 235];
    const prng = mulberry32(seed + particle.kind.length * 977 + count);
    for (let p = 0; p < count; p++) {
      const px = prng();
      const py = prng();
      const life = prng();
      const size = 0.6 + prng() * 1.6;
      if (particle.kind === "rain") {
        const x = ((px + phase * 0.12) % 1.15) * w;
        const y = ((py + phase * (1.6 + life)) % 1.1) * h;
        const len = 4 + life * 9;
        for (let k = 0; k < len; k++) {
          const xx = Math.floor(x + k * 0.35);
          const yy = Math.floor(y + k);
          if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
          addColor(rgb, (yy * w + xx) * 3, [190, 214, 240], 0.16 * (1 - k / len));
        }
        continue;
      }
      if (particle.kind === "embers") {
        const x = ((px + Math.sin(phase * 4 + life * 6.28) * 0.05) % 1.2) * w;
        const y = (1.05 - ((py + phase * (0.35 + life * 0.5)) % 1.15)) * h;
        const lifeFade = Math.max(0, 1 - ((py + phase * 0.4) % 1));
        const flick = 0.6 + 0.4 * Math.sin(phase * 20 + life * 30);
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const xx = Math.floor(x + dx * size);
            const yy = Math.floor(y + dy * size);
            if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
            addColor(rgb, (yy * w + xx) * 3, [255, 150 + life * 80, 60], 0.35 * lifeFade * flick / (1 + Math.abs(dx) + Math.abs(dy)));
          }
        }
        continue;
      }
      if (particle.kind === "trails") {
        const dir = particle.dir || 1;
        const y = Math.floor((0.86 + py * 0.1) * h);
        const span = 0.12 + life * 0.2;
        const head = ((px + phase * (0.5 + life)) % 1.2);
        const x0 = Math.floor((head - span) * w);
        for (let k = 0; k < span * w; k++) {
          const x = dir > 0 ? x0 + k : Math.floor(head * w) - k;
          if (x < 0 || x >= w) continue;
          const fade = 1 - k / (span * w);
          addColor(rgb, (y * w + x) * 3, color, fade * fade * 0.35);
        }
        continue;
      }
      if (particle.kind === "snow" || particle.kind === "dust") {
        const drift = particle.kind === "snow" ? 0.03 : 0.015;
        const x = ((px + Math.sin(phase * 2 + life * 9) * drift + phase * drift * 0.4) % 1.05) * w;
        const y = particle.kind === "snow"
          ? ((py + phase * (0.12 + life * 0.12)) % 1.05) * h
          : ((py - phase * (0.03 + life * 0.05) + 1) % 1.05) * h;
        const alpha = particle.kind === "snow" ? 0.5 : 0.22;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const xx = Math.floor(x + dx);
            const yy = Math.floor(y + dy);
            if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
            addColor(rgb, (yy * w + xx) * 3, color, alpha / (1 + Math.abs(dx) + Math.abs(dy)));
          }
        }
        continue;
      }
      if (particle.kind === "shooting") {
        const travel = ((phase * (0.7 + life * 0.6) + px) % 1.4) - 0.2;
        const x = travel * w;
        const y = (0.12 + py * 0.5 + travel * 0.25) * h;
        if (x < 0 || y < 0 || x >= w || y >= h) continue;
        for (let k = 0; k < 26; k++) {
          const xx = Math.floor(x - k * 1.4);
          const yy = Math.floor(y - k * 0.5);
          if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
          addColor(rgb, (yy * w + xx) * 3, [226, 236, 255], 0.4 * (1 - k / 26));
        }
        continue;
      }
      if (particle.kind === "birds") {
        const x = (px + phase * (0.15 + life * 0.2)) % 1.1 * w;
        const y = (0.18 + py * 0.3) * h;
        const flap = Math.sin(phase * 12 + p) * 2;
        for (let s = -2; s <= 2; s++) {
          const xx = Math.floor(x + s * 2);
          const yy = Math.floor(y + Math.abs(s) * flap * 0.4);
          if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
          addColor(rgb, (yy * w + xx) * 3, [24, 26, 30], 0.5);
        }
      }
    }
  }

  // Fog/haze veil requested by the prompt.
  if (plan.modifiers.includes("fog")) {
    const fog = [186, 196, 206];
    const horizonBand = scene.horizon;
    for (let y = 0; y < h; y++) {
      const band = Math.exp(-Math.pow((y / h - horizonBand) / 0.12, 2)) * 0.15;
      for (let x = 0; x < w; x++) {
        mixColor(rgb, (y * w + x) * 3, fog, band);
      }
    }
  }

  // Lightning: a short global flash, deterministic in the clip.
  if (scene.lightning) {
    const strikes = Math.max(1, Math.round(plan.seconds / 6));
    let flash = 0;
    for (let s = 0; s < strikes; s++) {
      const at = ((s + 0.35) / strikes) * 0.86 + 0.02;
      const d = Math.abs(t - at);
      if (d < 0.05) flash = Math.max(flash, (1 - d / 0.05) * scene.lightning.chance);
    }
    if (flash > 0) {
      for (let i = 0; i < rgb.length; i += 3) addColor(rgb, i, scene.lightning.color, flash * 0.5);
    }
  }

  // Vignette, gamma, grain → RGBA.
  const grainRng = mulberry32(seed + 4242 + index);
  const cx = w / 2;
  const cy = h / 2;
  const maxR = Math.sqrt(cx * cx + cy * cy);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 3;
      const o = (y * w + x) * 4;
      const dx = x - cx;
      const dy = y - cy;
      const vignette = 1 - 0.26 * Math.pow(Math.sqrt(dx * dx + dy * dy) / maxR, 2.4);
      const grain = (grainRng() - 0.5) * 0.03;
      for (let c = 0; c < 3; c++) {
        let value = rgb[i + c] * vignette + grain * 255;
        // Soft filmic shoulder instead of clipping highlights to flat white.
        if (value > 232) value = 232 + (value - 232) * 0.6;
        if (value < 0) value = 0;
        if (value > 255) value = 255;
        rgba[o + c] = value | 0;
      }
      rgba[o + 3] = 255;
    }
  }
  return rgba;
}

/**
 * One still frame as a PNG — what the clip will look like at `at` (0..1).
 * The Video tab shows it before a render so nobody waits five seconds to find
 * out the prompt picked a scene they did not want.
 */
function renderStill(plan, at = 0.5) {
  const index = Math.max(0, Math.min(plan.frames - 1, Math.round((Number(at) || 0) * (plan.frames - 1))));
  return encodePng({ width: plan.width, height: plan.height, rgba: drawFrame(plan, index) });
}

/** Draw every frame, handing each RGBA buffer to `onFrame(index, rgba)`. */
function renderMotion(plan, { onFrame, onProgress } = {}) {
  if (typeof onFrame !== "function") throw new Error("renderMotion needs an onFrame callback.");
  for (let index = 0; index < plan.frames; index++) {
    onFrame(index, drawFrame(plan, index));
    if (onProgress && (index % 5 === 0 || index === plan.frames - 1)) {
      onProgress(Math.round(((index + 1) / plan.frames) * 100));
    }
  }
  return {
    frames: plan.frames,
    fps: plan.fps,
    seconds: plan.seconds,
    width: plan.width,
    height: plan.height,
    scene: plan.sceneId,
    sceneLabel: plan.sceneLabel,
    modifiers: plan.modifiers,
  };
}

function listScenes() {
  return SCENES.map(({ id, label }) => ({ id, label }));
}

module.exports = {
  SCENES,
  MODIFIERS,
  detectScene,
  planMotion,
  drawFrame,
  renderStill,
  renderMotion,
  encodePng,
  listScenes,
  noise2,
  fbm,
};
