/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

// orchestrator.cjs — the studio's model brain.
//
// It answers three questions the rest of the app kept re-implementing:
//
//   1. What is this model?      classify() reads the filename once and returns
//                               kind, family, parameter size, quantization and
//                               whether it can see images.
//   2. Does it fit this PC?     estimateFootprintGb() + rankModels() score every
//                               model against the detected RAM/VRAM, so a 24B
//                               model is not offered on a 8 GB laptop.
//   3. Which one should load?   pickBestModel() ranks by task fit, hardware fit,
//                               quantization quality and the cost of reloading,
//                               and explains the choice in plain words.
//
// Everything here is pure and filesystem-free except the small permission store
// at the bottom, which makes the ranking testable without a running studio.

"use strict";

const fs = require("fs");
const path = require("path");

// ── Model classification ─────────────────────────────────────────────────────

const FAMILIES = [
  { id: "qwen", label: "Qwen", match: /qwen|qwq/i },
  { id: "llama", label: "Llama", match: /llama|vicuna|hermes/i },
  { id: "gemma", label: "Gemma", match: /gemma|paligemma/i },
  { id: "mistral", label: "Mistral", match: /mistral|mixtral|nemo|magistral/i },
  { id: "deepseek", label: "DeepSeek", match: /deepseek|r1/i },
  { id: "phi", label: "Phi", match: /phi-?\d|phi3|phi4/i },
  { id: "smol", label: "SmolLM", match: /smol|mobilellm/i },
  { id: "glm", label: "GLM", match: /glm|chatglm/i },
  { id: "command", label: "Command", match: /command-r|c4ai/i },
  { id: "yi", label: "Yi", match: /\byi[-_.]|yi-\d/i },
  { id: "stable-diffusion", label: "Stable Diffusion", match: /stable[-_ ]?diffusion|sd[-_]?1|sd15|sd21|sd[-_]?2/i },
  { id: "flux", label: "FLUX", match: /flux/i },
  { id: "sdxl", label: "SDXL", match: /sdxl|xl[-_ ]?lightning|dreamshaper|juggernaut|realvis|animagine/i },
  { id: "pony", label: "Pony", match: /pony/i },
  { id: "whisper", label: "Whisper", match: /whisper|ggml-.*\.bin/i },
  { id: "tts", label: "Kokoro TTS", match: /kokoro|tts/i },
];

const VISION_MATCH = /vision|vl[-_.]|llava|qwen2[-_.]?vl|minicpm[-_]?v|internvl|moondream|smolvlm|paligemma|gemma-?[34]-?e2b/i;

// Auxiliary files that live next to a real model but are not loadable alone.
const AUXILIARY_MATCH = /mmproj|projector|vae\.|^vae|clip[_ ]?l|text_encoder|taesd|encoder\.|\.bin\.json$/i;

// Embedding / reranker models cannot chat, and must never be auto-loaded for it.
const EMBEDDING_MATCH = /(^|[^a-z])(bge|e5|gte|jina|nomic|embed|rerank)[-_]/i;

const QUANTS = [
  { id: "q2_k", label: "Q2_K", size: 0.34, quality: 0 },
  { id: "iq2", label: "IQ2", size: 0.32, quality: 0 },
  { id: "q3_k", label: "Q3_K", size: 0.44, quality: 1 },
  { id: "iq3", label: "IQ3", size: 0.42, quality: 1 },
  { id: "q4_0", label: "Q4_0", size: 0.55, quality: 2 },
  { id: "q4_k", label: "Q4_K", size: 0.58, quality: 3 },
  { id: "iq4", label: "IQ4", size: 0.56, quality: 3 },
  { id: "q5_k", label: "Q5_K", size: 0.68, quality: 4 },
  { id: "q5_0", label: "Q5_0", size: 0.66, quality: 3 },
  { id: "q6_k", label: "Q6_K", size: 0.80, quality: 5 },
  { id: "q8_0", label: "Q8_0", size: 1.05, quality: 5 },
  { id: "f16", label: "F16", size: 1.95, quality: 6 },
  { id: "bf16", label: "BF16", size: 1.95, quality: 6 },
  { id: "f32", label: "F32", size: 3.9, quality: 7 },
];

function lower(value) {
  return String(value == null ? "" : value).toLowerCase();
}

function detectFamily(filename) {
  const name = lower(filename);
  const family = FAMILIES.find((entry) => entry.match.test(name));
  return family ? { id: family.id, label: family.label } : { id: "other", label: "Other" };
}

function detectQuant(filename) {
  const name = lower(filename);
  // "q4_k_m" must win over "q4_k"; test the longest ids first.
  const sorted = [...QUANTS].sort((a, b) => b.id.length - a.id.length);
  for (const quant of sorted) {
    const pattern = new RegExp(`(^|[^a-z0-9])${quant.id.replace(/_/g, "[-_]")}([-_.]|$)`, "i");
    if (pattern.test(name)) return quant;
  }
  return null;
}

function detectParamBillions(filename) {
  const name = lower(filename);
  // 7b, 7.6b, 32b, 235b-a22b (MoE: the first number is the total).
  const explicit = name.match(/(?:^|[^0-9])(\d{1,3}(?:\.\d{1,2})?)\s?b(?=[^a-z]|$)/);
  if (explicit) {
    const value = Number(explicit[1]);
    if (Number.isFinite(value) && value > 0.2 && value < 2000) return value;
  }
  const moe = name.match(/(\d{1,3})x(\d{1,3}(?:\.\d)?)b/);
  if (moe) {
    const value = Number(moe[1]) * Number(moe[2]);
    if (Number.isFinite(value)) return value;
  }
  return null;
}

function inferKind(filename, explicitKind) {
  const given = lower(explicitKind);
  const name = lower(filename);
  // Auxiliary files must be caught even when the caller labels the folder as
  // "text": a projector is not a standalone model in any directory.
  if (AUXILIARY_MATCH.test(name)) return "auxiliary";
  if (EMBEDDING_MATCH.test(name)) return "embedding";
  if (given === "text" || given === "image" || given === "audio" || given === "embedding") return given;
  if (/\.(safetensors|ckpt)$/i.test(name)) return "image";
  if (/\.(bin|wav|onnx)$/i.test(name)) return "audio";
  // GGUF is text in app/llm-models and image in app/models, so the caller's
  // directory hint is the only reliable signal — fall back to text.
  if (given === "llm") return "text";
  if (given === "diffusion" || given === "coreml") return "image";
  return "text";
}

/**
 * Describe one model file. Pure: takes the bytes, never stats the disk.
 *
 * @param {{filename:string, sizeBytes?:number, kind?:string, loaded?:boolean}} model
 * @returns {{filename:string, label:string, kind:string, family:object, quant:object|null,
 *            params:number|null, vision:boolean, auxiliary:boolean, sizeGb:number,
 *            footprintGb:number, loaded:boolean, format:string}}
 */
function classify(model = {}) {
  const filename = path.basename(String(model.filename || ""));
  const sizeBytes = Number(model.sizeBytes) || 0;
  const sizeGb = sizeBytes > 0 ? sizeBytes / (1024 ** 3) : 0;
  const kind = inferKind(filename, model.kind);
  const quant = detectQuant(filename);
  const family = detectFamily(filename);
  const params = detectParamBillions(filename);
  const vision = kind === "text" && VISION_MATCH.test(filename);
  const auxiliary = kind === "auxiliary";
  const isCoreMl = /\.coreml(\.zip)?$/i.test(filename);
  const label = filename
    .replace(/\.(gguf|safetensors|ckpt|bin|coreml|zip)$/i, "")
    .replace(/[_]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  return {
    filename,
    label: label || filename,
    kind,
    family,
    quant,
    params,
    vision,
    auxiliary,
    sizeGb: round(sizeGb, 2),
    // Loaded weights plus a rough KV-cache/overhead allowance.
    footprintGb: round(estimateFootprintGb({ sizeGb, params, kind }), 2),
    loaded: model.loaded === true,
    format: isCoreMl ? "CoreML" : (kind === "image" ? "Diffusion" : "GGUF"),
  };
}

/**
 * Weights in RAM, plus an allowance for the KV cache and runtime buffers.
 * A 7B Q4 model (~4.4 GB) needs roughly 5.4 GB free; that is what matters when
 * deciding whether it can be loaded.
 */
function estimateFootprintGb({ sizeGb = 0, params = null, kind = "text", contextSize = 8192 } = {}) {
  if (!Number.isFinite(sizeGb) || sizeGb <= 0) return 0;
  if (kind !== "text") return sizeGb * 1.08;
  const paramsB = Number(params) || Math.max(0.5, sizeGb / 0.6);
  // ~0.5 MB per 1k context per billion parameters for f16 KV, halved for q8.
  const kvGb = (paramsB * contextSize * 0.0000005) / 2;
  return sizeGb * 1.03 + Math.min(6, kvGb) + 0.45;
}

function round(value, digits = 0) {
  const factor = 10 ** digits;
  return Math.round((Number(value) || 0) * factor) / factor;
}

// ── Hardware fitting ─────────────────────────────────────────────────────────

function normalizeHardware(specs = {}) {
  const ramGb = Number(specs.ramGb ?? specs.ram_total_gb ?? 0) || 0;
  const vramGb = Number(specs.vramGb ?? specs.vram_total_gb ?? 0) || 0;
  return {
    ramGb: round(ramGb, 1),
    vramGb: round(vramGb, 1),
    gpu: String(specs.gpu || specs.gpu_name || "").trim(),
    cpu: String(specs.cpu || specs.cpu_name || "").trim(),
    cores: Number(specs.cores ?? specs.cpu_cores_logical ?? 0) || 0,
    platform: String(specs.platform || ""),
  };
}

/**
 * Where would this model run?
 * "gpu"  — fits comfortably in VRAM (fast)
 * "ram"  — CPU inference with some room (usable)
 * "swap" — technically loads but will crawl
 * "no"   — too big
 */
function fitVerdict(footprintGb, hardware = {}) {
  const hw = normalizeHardware(hardware);
  const vram = hw.vramGb;
  const ram = hw.ramGb;
  if (vram > 0 && footprintGb <= vram * 0.88) {
    return { level: "gpu", label: "Fits VRAM", headroomGb: round(vram - footprintGb, 1) };
  }
  if (ram > 0 && footprintGb <= ram * 0.7) {
    return { level: "ram", label: "Runs on CPU/RAM", headroomGb: round(ram - footprintGb, 1) };
  }
  if (ram > 0 && footprintGb <= ram * 0.95) {
    return { level: "swap", label: "Tight — will be slow", headroomGb: round(ram - footprintGb, 1) };
  }
  if (ram === 0 && vram === 0) {
    return { level: "ram", label: "Hardware unknown", headroomGb: 0 };
  }
  return { level: "no", label: "Too large for this PC", headroomGb: round((ram || vram) - footprintGb, 1) };
}

// ── Tasks and ranking ────────────────────────────────────────────────────────

const TASKS = {
  agent: {
    id: "agent",
    label: "Coding agent",
    description: "Reads files, edits code and runs tools — needs instruction following.",
    keywords: [/coder/i, /code/i, /instruct/i, /qwen/i, /deepseek/i, /devstral/i, /starcoder/i],
    minParams: 3,
    idealParams: 14,
    vision: false,
  },
  chat: {
    id: "chat",
    label: "Chat",
    description: "General conversation, writing and questions.",
    keywords: [/instruct/i, /chat/i, /it[-_.]/i, /dolphin/i, /hermes/i],
    minParams: 2,
    idealParams: 12,
    vision: false,
  },
  vision: {
    id: "vision",
    label: "Vision",
    description: "Describe and reason about images.",
    keywords: [/vision|vl/i, /llava/i, /minicpm/i],
    minParams: 2,
    idealParams: 8,
    vision: true,
  },
  image: {
    id: "image",
    label: "Image generation",
    description: "Text-to-image diffusion.",
    keywords: [/flux/i, /sdxl/i, /dreamshaper/i, /realvis/i, /juggernaut/i],
    kinds: ["image"],
    vision: false,
  },
  video: {
    id: "video",
    label: "Video generation",
    description: "Animated frames rendered with a diffusion model.",
    keywords: [/flux/i, /sdxl/i, /lightning/i, /dreamshaper/i],
    kinds: ["image"],
    vision: false,
  },
  embedding: {
    id: "embedding",
    label: "Embeddings",
    description: "Search and retrieval vectors.",
    kinds: ["embedding"],
    keywords: [/bge|e5|gte|nomic|jina/i],
    vision: false,
  },
};

function taskById(task) {
  const key = lower(task || "agent");
  return TASKS[key] || TASKS.agent;
}

function quantQuality(quant) {
  if (!quant) return 3;
  return quant.quality;
}

/**
 * Score one model from 0–100 for a task on this hardware, with human reasons.
 */
function scoreModel(model, task, hardware = {}) {
  const meta = model.kind && model.family ? model : classify(model);
  const wanted = taskById(task);
  const reasons = [];
  let score = 40;

  const allowedKinds = wanted.kinds || ["text"];
  if (!allowedKinds.includes(meta.kind)) {
    return { ...meta, score: 0, verdict: { level: "no", label: "Wrong model type", headroomGb: 0 }, reasons: [`Not a ${wanted.label.toLowerCase()} model`] };
  }

  if (wanted.vision && !meta.vision) {
    score -= 35;
    reasons.push("Cannot read images");
  } else if (wanted.vision && meta.vision) {
    score += 18;
    reasons.push("Vision projector available");
  }
  if (meta.auxiliary) {
    return { ...meta, score: 0, verdict: { level: "no", label: "Auxiliary file", headroomGb: 0 }, reasons: ["Projector or VAE file, not a model"] };
  }

  const verdict = fitVerdict(meta.footprintGb, hardware);
  if (verdict.level === "gpu") {
    score += 30;
    reasons.push(`Fits in ${round(hardware.vramGb || 0, 0)} GB VRAM`);
  } else if (verdict.level === "ram") {
    score += 16;
    reasons.push("Runs on CPU/RAM");
  } else if (verdict.level === "swap") {
    score -= 18;
    reasons.push("Memory is tight");
  } else {
    score -= 45;
    reasons.push("Too large for this PC");
  }

  const quality = quantQuality(meta.quant);
  score += (quality - 3) * 3;
  if (meta.quant && ["q4_k", "q5_k", "q6_k", "q8_0"].includes(meta.quant.id)) {
    reasons.push(`${meta.quant.label} — good size/quality balance`);
  } else if (meta.quant && ["q2_k", "iq2", "q3_k"].includes(meta.quant.id)) {
    reasons.push(`${meta.quant.label} — small but lossy`);
  }

  if (meta.kind === "text" && meta.params) {
    const ideal = wanted.idealParams || 12;
    const min = wanted.minParams || 2;
    if (meta.params >= min && meta.params <= ideal * 1.6) {
      score += 14;
      reasons.push(`${round(meta.params, 1)}B parameters — right size for ${wanted.label.toLowerCase()}`);
    } else if (meta.params < min) {
      score -= 10;
      reasons.push("Small model, weaker tool use");
    } else {
      score -= 6;
      reasons.push("Large model, slower to load");
    }
  }

  if ((wanted.keywords || []).some((pattern) => pattern.test(meta.filename))) {
    score += 8;
    reasons.push(`Tuned for ${wanted.label.toLowerCase()}`);
  }
  // Coding is a strong preference of its own: a coder model follows tool
  // formats far more reliably than a general instruct model of the same size.
  if (wanted.id === "agent" && /coder|code/i.test(meta.filename)) {
    score += 10;
    reasons.push("Code-tuned");
  }
  if (meta.loaded) {
    score += 25;
    reasons.push("Already loaded");
  }

  return { ...meta, score: Math.max(0, Math.min(100, Math.round(score))), verdict, reasons };
}

/**
 * Rank every candidate; the first entry is the recommendation.
 */
function rankModels(models = [], task = "agent", hardware = {}) {
  return models
    .filter((model) => model && model.filename)
    .map((model) => scoreModel(model, task, hardware))
    .filter((model) => model.score > 0)
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      // Tie-break on the smaller footprint: faster to load, less pressure.
      return (a.footprintGb || 0) - (b.footprintGb || 0);
    });
}

function pickBestModel(models = [], task = "agent", hardware = {}) {
  const ranked = rankModels(models, task, hardware);
  if (!ranked.length) {
    return {
      model: null,
      task: taskById(task).id,
      ranked: [],
      reason: `No ${taskById(task).label.toLowerCase()} model is downloaded yet.`,
    };
  }
  return {
    model: ranked[0],
    task: taskById(task).id,
    ranked: ranked.slice(0, 8),
    reason: ranked[0].reasons.slice(0, 3).join(" · ") || "Best available fit.",
  };
}

// ── Permissions ──────────────────────────────────────────────────────────────

const CAPABILITIES = [
  { id: "models.list", label: "See downloaded models", risk: "low", group: "Models", default: true, description: "List model files, sizes and hardware fit." },
  { id: "models.load", label: "Load a model", risk: "medium", group: "Models", default: true, description: "Start llama.cpp or the image backend with a chosen model." },
  { id: "models.unload", label: "Unload a model", risk: "medium", group: "Models", default: true, description: "Stop the running backend to free RAM/VRAM." },
  { id: "models.auto", label: "Pick models automatically", risk: "medium", group: "Models", default: true, description: "Let the agent choose and load the best model for a task." },
  { id: "models.download", label: "Download models", risk: "high", group: "Models", default: false, description: "Fetch new weights from the internet (uses disk and bandwidth)." },
  { id: "media.image", label: "Generate images", risk: "medium", group: "Media", default: false, description: "Render images with the local diffusion backend." },
  { id: "media.video", label: "Generate videos", risk: "high", group: "Media", default: false, description: "Render video frames, locally or through a configured API." },
  { id: "media.audio", label: "Generate speech & music", risk: "medium", group: "Media", default: false, description: "Synthesise speech or procedural music." },
  { id: "files.write", label: "Write files", risk: "high", group: "Workspace", default: false, description: "Create or modify files in the workspace." },
  { id: "shell.run", label: "Run shell commands", risk: "high", group: "Workspace", default: false, description: "Execute commands in the workspace." },
  { id: "network.fetch", label: "Reach the internet", risk: "medium", group: "Workspace", default: true, description: "Fetch pages and search the web." },
  { id: "usb.migrate", label: "Move to another USB", risk: "high", group: "System", default: false, description: "Copy the studio's data (and optionally models) to another drive." },
];

function capabilityIds() {
  return CAPABILITIES.map((entry) => entry.id);
}

function defaultPermissions() {
  return CAPABILITIES.filter((entry) => entry.default).map((entry) => entry.id);
}

/**
 * Accepts an array, an object map {id:boolean}, or a partial patch and returns a
 * clean, deduplicated list. Unknown capabilities are dropped, not trusted.
 */
function normalizePermissions(input, { base = null } = {}) {
  const known = new Set(capabilityIds());
  const expand = (id) => {
    const value = String(id || "").trim();
    if (!value) return [];
    if (value.endsWith(".*")) {
      const prefix = value.slice(0, -1); // keep the dot
      return capabilityIds().filter((cap) => cap.startsWith(prefix));
    }
    if (value === "*") return capabilityIds();
    return known.has(value) ? [value] : [];
  };

  // A provided list replaces; a missing one falls back to the safe defaults.
  const start = new Set(base === null ? (input == null ? defaultPermissions() : []) : base);
  if (Array.isArray(input)) {
    for (const id of input.flatMap(expand)) start.add(id);
  } else if (input && typeof input === "object") {
    for (const [id, value] of Object.entries(input)) {
      const caps = expand(id);
      for (const cap of caps) {
        if (value) start.add(cap);
        else start.delete(cap);
      }
    }
  }
  return [...start].sort();
}

function can(permissions, capability) {
  const granted = Array.isArray(permissions) ? permissions : normalizePermissions(permissions);
  const wanted = String(capability || "");
  if (granted.includes(wanted)) return true;
  const prefix = wanted.split(".")[0];
  return granted.includes(`${prefix}.*`) || granted.includes("*");
}

function describePermissions(permissions) {
  const granted = normalizePermissions(permissions);
  return CAPABILITIES.map((entry) => ({ ...entry, granted: granted.includes(entry.id) }));
}

function riskyGranted(permissions) {
  return describePermissions(permissions).filter((entry) => entry.granted && entry.risk === "high");
}

// Persisting permissions is the only side effect in this module.
function readPermissionStore(file) {
  try {
    const data = JSON.parse(fs.readFileSync(file, "utf8"));
    if (!data || typeof data !== "object") return { permissions: defaultPermissions(), updatedAt: null };
    return {
      permissions: normalizePermissions(data.permissions),
      updatedAt: data.updatedAt || null,
    };
  } catch (_) {
    return { permissions: defaultPermissions(), updatedAt: null };
  }
}

function writePermissionStore(file, permissions) {
  const payload = {
    permissions: normalizePermissions(permissions),
    updatedAt: new Date().toISOString(),
  };
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temp = `${file}.tmp`;
  fs.writeFileSync(temp, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
  fs.renameSync(temp, file);
  return payload;
}

// ── Suggested models for first-run setup ─────────────────────────────────────

// Curated, already-used-in-this-repo downloads. `sizeGb` is the file size, used
// to hide suggestions that cannot fit the detected hardware.
const SUGGESTIONS = [
  {
    id: "qwen25-3b",
    name: "Qwen2.5 3B Instruct",
    kind: "text",
    task: "chat",
    sizeGb: 1.9,
    minRamGb: 6,
    url: "https://huggingface.co/Qwen/Qwen2.5-3B-Instruct-GGUF/resolve/main/qwen2.5-3b-instruct-q4_k_m.gguf",
    why: "Small, fast and polite — a good first chat model on 8 GB laptops.",
  },
  {
    id: "llama32-3b",
    name: "Llama 3.2 3B Instruct",
    kind: "text",
    task: "chat",
    sizeGb: 2.0,
    minRamGb: 8,
    url: "https://huggingface.co/bartowski/Llama-3.2-3B-Instruct-GGUF/resolve/main/Llama-3.2-3B-Instruct-Q4_K_M.gguf",
    why: "Strong general chat and writing in a very small package.",
  },
  {
    id: "qwen25-coder-7b",
    name: "Qwen2.5 Coder 7B",
    kind: "text",
    task: "agent",
    sizeGb: 4.7,
    minRamGb: 12,
    url: "https://huggingface.co/Qwen/Qwen2.5-Coder-7B-Instruct-GGUF/resolve/main/qwen2.5-coder-7b-instruct-q4_k_m.gguf",
    why: "The default for the Code Agent: reliable tool calls and edits.",
  },
  {
    id: "qwen25-7b",
    name: "Qwen2.5 7B Instruct",
    kind: "text",
    task: "chat",
    sizeGb: 4.7,
    minRamGb: 12,
    url: "https://huggingface.co/bartowski/Qwen2.5-7B-Instruct-GGUF/resolve/main/Qwen2.5-7B-Instruct-Q4_K_M.gguf",
    why: "The best all-round 7B: reasoning, writing and long context.",
  },
  {
    id: "mistral-7b",
    name: "Mistral 7B Instruct v0.3",
    kind: "text",
    task: "chat",
    sizeGb: 4.4,
    minRamGb: 12,
    url: "https://huggingface.co/bartowski/Mistral-7B-Instruct-v0.3-GGUF/resolve/main/Mistral-7B-Instruct-v0.3-Q4_K_M.gguf",
    why: "Fast, dependable and widely supported by every backend.",
  },
  {
    id: "phi35-mini",
    name: "Phi-3.5 mini",
    kind: "text",
    task: "chat",
    sizeGb: 2.4,
    minRamGb: 8,
    url: "https://huggingface.co/bartowski/Phi-3.5-mini-instruct-GGUF/resolve/main/Phi-3.5-mini-instruct-Q4_K_M.gguf",
    why: "Punches above its weight on reasoning in a 2.4 GB file.",
  },
  {
    id: "smollm2-17b",
    name: "SmolLM2 1.7B",
    kind: "text",
    task: "chat",
    sizeGb: 1.1,
    minRamGb: 4,
    url: "https://huggingface.co/HuggingFaceTB/SmolLM2-1.7B-Instruct-GGUF/resolve/main/smollm2-1.7b-instruct-q4_k_m.gguf",
    why: "Runs on almost anything — useful on old laptops and USB sticks.",
  },
  {
    id: "dreamshaper-xl-lightning",
    name: "DreamShaper XL Lightning",
    kind: "image",
    task: "image",
    sizeGb: 6.5,
    minRamGb: 12,
    url: "https://huggingface.co/Lykon/dreamshaper-xl-lightning/resolve/main/DreamShaperXL_Lightning.safetensors",
    why: "4-step SDXL: high quality images in seconds, good for video frames.",
  },
  {
    id: "realvisxl-v4",
    name: "RealVisXL v4.0",
    kind: "image",
    task: "image",
    sizeGb: 6.5,
    minRamGb: 12,
    url: "https://huggingface.co/SG161222/RealVisXL_V4.0/resolve/main/RealVisXL_V4.0.safetensors",
    why: "Photorealistic portraits and product shots.",
  },
  {
    id: "dreamshaper-8",
    name: "DreamShaper 8",
    kind: "image",
    task: "image",
    sizeGb: 2.0,
    minRamGb: 6,
    url: "https://huggingface.co/Lykon/DreamShaper/resolve/main/DreamShaper_8_pruned.safetensors",
    why: "SD1.5 classic — light, fast, works on modest GPUs.",
  },
];

function suggestedModels(hardware = {}, ownedFilenames = []) {
  const hw = normalizeHardware(hardware);
  const owned = new Set((ownedFilenames || []).map((name) => lower(path.basename(String(name)))));
  return SUGGESTIONS.map((entry) => {
    const filename = lower(path.basename(new URL(entry.url).pathname));
    const fits = hw.ramGb === 0 ? true : entry.minRamGb <= hw.ramGb;
    return {
      ...entry,
      filename,
      installed: owned.has(filename),
      fits,
      footprintGb: round(estimateFootprintGb({ sizeGb: entry.sizeGb, kind: entry.kind }), 1),
    };
  }).sort((a, b) => Number(b.fits) - Number(a.fits) || a.sizeGb - b.sizeGb);
}

// ── Live orchestrator ────────────────────────────────────────────────────────

/**
 * Wraps the studio's real loaders into one small API used by HTTP routes, the
 * agent tools and Jarvis.
 *
 * @param {object} options
 * @param {() => Array} options.listModels         every local model (text + image)
 * @param {() => object} options.hardware          { ramGb, vramGb, ... }
 * @param {() => object} options.runtime           { text:{loaded,model}, image:{loaded,model} }
 * @param {(filename:string)=>Promise} options.loadText
 * @param {()=>Promise} [options.unloadText]
 * @param {(filename:string)=>Promise} [options.loadImage]
 * @param {()=>Promise} [options.unloadImage]
 * @param {string} [options.permissionFile]
 * @param {()=>number} [options.now]
 */
function createOrchestrator(options = {}) {
  const {
    listModels = () => [],
    hardware = () => ({}),
    runtime = () => ({}),
    loadText = null,
    unloadText = null,
    loadImage = null,
    unloadImage = null,
    permissionFile = "",
    now = () => Date.now(),
  } = options;

  let busy = null;

  const permissions = () => (
    permissionFile ? readPermissionStore(permissionFile).permissions : defaultPermissions()
  );

  const setPermissions = (patch, mode = "replace") => {
    const current = permissions();
    const next = mode === "merge"
      ? normalizePermissions(patch, { base: current })
      : normalizePermissions(patch);
    if (permissionFile) writePermissionStore(permissionFile, next);
    return { permissions: next, capabilities: describePermissions(next) };
  };

  const state = () => {
    const hw = normalizeHardware(hardware());
    const live = runtime() || {};
    const models = (listModels() || []).map((model) => classify(model));
    const text = models.filter((model) => model.kind === "text" && !model.auxiliary);
    const image = models.filter((model) => model.kind === "image" && !model.auxiliary);
    const loadedText = lower(live.text?.model || "");
    const loadedImage = lower(live.image?.model || "");
    const mark = (model) => ({
      ...model,
      verdict: fitVerdict(model.footprintGb, hw),
      loaded: (model.kind === "text" && model.filename.toLowerCase() === loadedText && live.text?.loaded)
        || (model.kind === "image" && model.filename.toLowerCase() === loadedImage && live.image?.loaded),
    });
    const annotated = models.map(mark);
    return {
      hardware: hw,
      runtime: {
        text: { loaded: Boolean(live.text?.loaded), model: live.text?.model || "", ready: Boolean(live.text?.ready) },
        image: { loaded: Boolean(live.image?.loaded), model: live.image?.model || "", ready: Boolean(live.image?.ready) },
      },
      counts: {
        text: text.length,
        image: image.length,
        vision: annotated.filter((model) => model.vision).length,
        total: models.length,
        totalGb: round(models.reduce((sum, model) => sum + model.sizeGb, 0), 1),
      },
      models: annotated,
      recommendations: Object.keys(TASKS)
        .filter((task) => ["agent", "chat", "vision", "image", "video"].includes(task))
        .map((task) => {
          const best = pickBestModel(annotated, task, hw);
          return {
            task,
            label: TASKS[task].label,
            model: best.model ? best.model.filename : "",
            score: best.model ? best.model.score : 0,
            reason: best.reason,
          };
        }),
      permissions: { granted: permissions(), capabilities: describePermissions(permissions()) },
      busy,
      suggestions: suggestedModels(hw, models.map((model) => model.filename)),
      updatedAt: new Date(now()).toISOString(),
    };
  };

  const auto = async (task = "agent", { force = false } = {}) => {
    const wanted = taskById(task);
    const hw = normalizeHardware(hardware());
    const models = (listModels() || []).map((model) => classify(model));
    const live = runtime() || {};
    const best = pickBestModel(models, wanted.id, hw);
    if (!best.model) {
      throw new Error(`No ${wanted.label.toLowerCase()} model is downloaded. Suggested downloads are listed in Setup.`);
    }
    const kind = best.model.kind === "image" ? "image" : "text";
    const current = kind === "image" ? lower(live.image?.model) : lower(live.text?.model);
    const isLoaded = kind === "image" ? live.image?.loaded : live.text?.loaded;
    if (!force && isLoaded && current === best.model.filename.toLowerCase()) {
      return { loaded: false, already: true, kind, model: best.model.filename, task: wanted.id, score: best.model.score, reason: "Already loaded." };
    }
    busy = { action: "load", kind, model: best.model.filename, task: wanted.id, startedAt: now() };
    try {
      if (kind === "image") {
        if (typeof loadImage !== "function") throw new Error("Image backend loading is unavailable in this build.");
        await loadImage(best.model.filename);
      } else {
        if (typeof loadText !== "function") throw new Error("Text backend loading is unavailable in this build.");
        await loadText(best.model.filename);
      }
      return {
        loaded: true,
        already: false,
        kind,
        model: best.model.filename,
        task: wanted.id,
        score: best.model.score,
        reason: best.model.reasons.slice(0, 3).join(" · "),
      };
    } finally {
      busy = null;
    }
  };

  const load = async (filename, kindHint) => {
    const name = path.basename(String(filename || ""));
    if (!name) throw new Error("A model filename is required.");
    const models = (listModels() || []).map((model) => classify(model));
    const match = models.find((model) => model.filename.toLowerCase() === name.toLowerCase());
    if (!match) throw new Error(`"${name}" is not downloaded.`);
    if (match.auxiliary) throw new Error(`"${name}" is an auxiliary file, not a model.`);
    const kind = kindHint || match.kind;
    busy = { action: "load", kind, model: match.filename, startedAt: now() };
    try {
      if (kind === "image") {
        if (typeof loadImage !== "function") throw new Error("Image backend loading is unavailable in this build.");
        await loadImage(match.filename);
      } else {
        if (typeof loadText !== "function") throw new Error("Text backend loading is unavailable in this build.");
        await loadText(match.filename);
      }
      return { loaded: true, kind, model: match.filename, footprintGb: match.footprintGb, verdict: fitVerdict(match.footprintGb, hardware()) };
    } finally {
      busy = null;
    }
  };

  const unload = async (kind = "text") => {
    const wanted = kind === "image" ? "image" : "text";
    busy = { action: "unload", kind: wanted, startedAt: now() };
    try {
      if (wanted === "image") {
        if (typeof unloadImage !== "function") throw new Error("Image backend unloading is unavailable in this build.");
        await unloadImage();
      } else {
        if (typeof unloadText !== "function") throw new Error("Text backend unloading is unavailable in this build.");
        await unloadText();
      }
      return { unloaded: true, kind: wanted };
    } finally {
      busy = null;
    }
  };

  const recommend = (task = "agent") => {
    const best = pickBestModel((listModels() || []).map((model) => classify(model)), task, hardware());
    return { task: taskById(task).id, ...best };
  };

  return { state, auto, load, unload, recommend, permissions, setPermissions, busy: () => busy };
}

module.exports = {
  FAMILIES,
  QUANTS,
  TASKS,
  CAPABILITIES,
  SUGGESTIONS,
  classify,
  detectFamily,
  detectQuant,
  detectParamBillions,
  estimateFootprintGb,
  normalizeHardware,
  fitVerdict,
  scoreModel,
  rankModels,
  pickBestModel,
  taskById,
  capabilityIds,
  defaultPermissions,
  normalizePermissions,
  can,
  describePermissions,
  riskyGranted,
  readPermissionStore,
  writePermissionStore,
  suggestedModels,
  createOrchestrator,
};
