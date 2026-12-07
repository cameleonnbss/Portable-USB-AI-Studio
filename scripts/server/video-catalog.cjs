/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * video-catalog.cjs — the real video models this studio can run.
 *
 * The video tab used to have one local mode: "animate a still image with
 * Stable Diffusion and call it a video". This catalog adds the actual
 * text-to-video families — Wan 2.1/2.2, LTX-Video, CogVideoX, HunyuanVideo,
 * Mochi, Stable Video Diffusion and AnimateDiff — plus the hosted APIs
 * (MiniMax Hailuo, Wan through DashScope), with the numbers needed to decide
 * what a given PC can actually render: weight size, minimum VRAM, resolution,
 * frame rate and speed tier.
 *
 * Everything here is pure (no fs, no network) so ranking and plans are testable
 * without a model, a GPU or internet.
 */

"use strict";

const SPEED = ["very-fast", "fast", "medium", "slow", "very-slow"];

// Approximate weight sizes as published on Hugging Face, rounded up. A diffusers
// repo also carries its text encoder, so 1.3B Wan is ~14 GB on disk, not 2.6.
const LOCAL_VIDEO_MODELS = [
  {
    id: "animatediff-lightning",
    label: "AnimateDiff Lightning",
    family: "AnimateDiff",
    pipeline: "AnimateDiffPipeline",
    repo: "ByteDance/AnimateDiff-Lightning",
    motionAdapter: "ByteDance/AnimateDiff-Lightning",
    baseModel: "emilianJR/epiCRealism",
    sizeGb: 4.2,
    vramGb: 6,
    ramGb: 12,
    resolution: "512x512",
    fps: 8,
    maxSeconds: 6,
    steps: 4,
    guidance: 1.0,
    speed: "very-fast",
    capabilities: ["t2v"],
    license: "Apache-2.0",
    note: "4 steps, SD1.5 based. The one to try first on a 6–8 GB GPU: a 3 s clip renders in about a minute.",
  },
  {
    id: "wan21-t2v-1.3b",
    label: "Wan 2.1 T2V 1.3B",
    family: "Wan",
    pipeline: "WanPipeline",
    repo: "Wan-AI/Wan2.1-T2V-1.3B-Diffusers",
    sizeGb: 14,
    vramGb: 8,
    ramGb: 16,
    resolution: "832x480",
    fps: 16,
    maxSeconds: 5,
    steps: 30,
    guidance: 5.0,
    speed: "slow",
    capabilities: ["t2v"],
    license: "Apache-2.0",
    note: "The open Wan text-to-video model for 8 GB cards. 832×480 at 16 fps, strongest on short cinematic shots.",
  },
  {
    id: "wan22-ti2v-5b",
    label: "Wan 2.2 TI2V 5B",
    family: "Wan",
    pipeline: "WanPipeline",
    repo: "Wan-AI/Wan2.2-TI2V-5B-Diffusers",
    sizeGb: 22,
    vramGb: 12,
    ramGb: 24,
    resolution: "1280x704",
    fps: 24,
    maxSeconds: 5,
    steps: 30,
    guidance: 5.0,
    speed: "medium",
    capabilities: ["t2v", "i2v"],
    license: "Apache-2.0",
    note: "720p at 24 fps from text or an image. The best quality/VRAM balance of the Wan family.",
  },
  {
    id: "wan21-t2v-14b",
    label: "Wan 2.1 T2V 14B",
    family: "Wan",
    pipeline: "WanPipeline",
    repo: "Wan-AI/Wan2.1-T2V-14B-Diffusers",
    sizeGb: 45,
    vramGb: 24,
    ramGb: 32,
    resolution: "1280x720",
    fps: 16,
    maxSeconds: 5,
    steps: 40,
    guidance: 5.0,
    speed: "very-slow",
    capabilities: ["t2v"],
    license: "Apache-2.0",
    note: "Highest Wan quality, needs a 24 GB card. Roughly 8–15 minutes for 5 seconds.",
  },
  {
    id: "ltx-video",
    label: "LTX-Video 0.9.5",
    family: "LTX",
    pipeline: "LTXPipeline",
    repo: "Lightricks/LTX-Video",
    sizeGb: 9,
    vramGb: 12,
    ramGb: 24,
    resolution: "768x512",
    fps: 24,
    maxSeconds: 8,
    steps: 30,
    guidance: 3.0,
    speed: "fast",
    capabilities: ["t2v", "i2v"],
    license: "LTXV Open Weights",
    note: "DiT video model from Lightricks: many steps fewer than the Wan models and 24 fps output.",
  },
  {
    id: "cogvideox-2b",
    label: "CogVideoX 2B",
    family: "CogVideoX",
    pipeline: "CogVideoXPipeline",
    repo: "THUDM/CogVideoX-2b",
    sizeGb: 5.4,
    vramGb: 8,
    ramGb: 16,
    resolution: "720x480",
    fps: 8,
    maxSeconds: 6,
    steps: 50,
    guidance: 6.0,
    speed: "medium",
    capabilities: ["t2v"],
    license: "Apache-2.0",
    note: "Compact Chinese/English text-to-video model, 6 s clips at 8 fps.",
  },
  {
    id: "cogvideox-5b",
    label: "CogVideoX 5B",
    family: "CogVideoX",
    pipeline: "CogVideoXPipeline",
    repo: "THUDM/CogVideoX-5b",
    sizeGb: 12,
    vramGb: 16,
    ramGb: 24,
    resolution: "720x480",
    fps: 8,
    maxSeconds: 6,
    steps: 50,
    guidance: 6.0,
    speed: "slow",
    capabilities: ["t2v"],
    license: "Apache-2.0",
    note: "Bigger CogVideoX for more detail; same 720×480, 8 fps output.",
  },
  {
    id: "svd-xt",
    label: "Stable Video Diffusion XT",
    family: "SVD",
    pipeline: "StableVideoDiffusionPipeline",
    repo: "stabilityai/stable-video-diffusion-img2vid-xt",
    sizeGb: 10,
    vramGb: 10,
    ramGb: 16,
    resolution: "1024x576",
    fps: 25,
    maxSeconds: 4,
    steps: 30,
    guidance: 3.0,
    speed: "fast",
    capabilities: ["i2v"],
    license: "Stability Community",
    note: "Image-to-video only: give it one generated image and it animates 25 frames of it.",
  },
  {
    id: "hunyuanvideo",
    label: "HunyuanVideo",
    family: "Hunyuan",
    pipeline: "HunyuanVideoPipeline",
    repo: "tencent/HunyuanVideo",
    sizeGb: 30,
    vramGb: 30,
    ramGb: 48,
    resolution: "1280x720",
    fps: 24,
    maxSeconds: 5,
    steps: 50,
    guidance: 6.0,
    speed: "very-slow",
    capabilities: ["t2v"],
    license: "Tencent Hunyuan Community",
    note: "A 13B model: beautiful motion, but budget 30 GB+ of VRAM or heavy offloading.",
  },
  {
    id: "mochi-1",
    label: "Mochi 1 (preview)",
    family: "Mochi",
    pipeline: "MochiPipeline",
    repo: "genmo/mochi-1-preview",
    sizeGb: 25,
    vramGb: 30,
    ramGb: 48,
    resolution: "848x480",
    fps: 30,
    maxSeconds: 5,
    steps: 50,
    guidance: 4.5,
    speed: "very-slow",
    capabilities: ["t2v"],
    license: "Apache-2.0",
    note: "Asymmetric DiT with strong prompt following, 30 fps. Needs a big card.",
  },
];

// Hosted models: no download, no GPU, but they need a key and internet.
const API_VIDEO_MODELS = [
  {
    id: "minimax-hailuo-02",
    label: "MiniMax Hailuo 02",
    family: "MiniMax",
    provider: "minimax",
    model: "MiniMax-Hailuo-02",
    sizeGb: 0,
    vramGb: 0,
    ramGb: 0,
    resolution: "1080P",
    fps: 24,
    maxSeconds: 10,
    speed: "fast",
    capabilities: ["t2v", "i2v"],
    license: "Commercial API",
    note: "MiniMax's video API: 6 or 10 second clips up to 1080P. Needs an API key.",
  },
  {
    id: "minimax-h3",
    label: "MiniMax H3",
    family: "MiniMax",
    provider: "minimax",
    model: "MiniMax-H3",
    sizeGb: 0,
    vramGb: 0,
    ramGb: 0,
    resolution: "2K",
    fps: 24,
    maxSeconds: 10,
    speed: "fast",
    capabilities: ["t2v", "i2v"],
    license: "Commercial API",
    note: "The H3 endpoint already supported by the Video tab, listed here so every model lives in one picker.",
  },
  {
    id: "wan-api",
    label: "Wan 2.5 (DashScope API)",
    family: "Wan",
    provider: "custom",
    model: "wan2.5-t2v",
    sizeGb: 0,
    vramGb: 0,
    ramGb: 0,
    resolution: "1080P",
    fps: 24,
    maxSeconds: 10,
    speed: "fast",
    capabilities: ["t2v"],
    license: "Commercial API",
    note: "Alibaba's hosted Wan: use a custom endpoint with your DashScope key in the provider settings.",
  },
];

function normalizeHardware(hardware = {}) {
  const ramGb = Number(hardware.ramGb) > 0 ? Number(hardware.ramGb) : 0;
  const vramGb = Number(hardware.vramGb) > 0 ? Number(hardware.vramGb) : 0;
  return { ramGb, vramGb };
}

function allVideoModels() {
  return [...LOCAL_VIDEO_MODELS, ...API_VIDEO_MODELS].map((model) => ({
    ...model,
    local: !model.provider,
    capabilities: [...model.capabilities],
  }));
}

function findVideoModel(id) {
  const wanted = String(id || "").toLowerCase();
  return allVideoModels().find((model) => model.id === wanted) || null;
}

/**
 * Can this machine run the model? VRAM is what matters for video; without a GPU
 * we say so instead of promising a 20 minute CPU render.
 */
function fitVideoModel(model, hardware) {
  if (!model) return { verdict: "unknown", score: 0, reason: "Unknown model." };
  if (!model.local) return { verdict: "api", score: 60, reason: "Runs on the provider's servers — needs a key and internet, not a GPU." };
  const hw = normalizeHardware(hardware);
  if (!hw.vramGb) {
    return {
      verdict: "cpu-only",
      score: 5,
      reason: `Needs a CUDA/Metal GPU (~${model.vramGb} GB VRAM). No GPU detected, so it would run on the CPU at minutes per frame.`,
    };
  }
  const ratio = model.vramGb / hw.vramGb;
  if (ratio <= 0.75) return { verdict: "great", score: 100, reason: `Fits comfortably: ${model.vramGb} GB needed of ${hw.vramGb} GB VRAM.` };
  if (ratio <= 1) return { verdict: "ok", score: 80, reason: `Fits: ${model.vramGb} GB needed of ${hw.vramGb} GB VRAM.` };
  if (ratio <= 1.3) {
    return {
      verdict: "tight",
      score: 45,
      reason: `${model.vramGb} GB needed vs ${hw.vramGb} GB VRAM — enable sequential offload (slower) or pick a smaller model.`,
    };
  }
  return { verdict: "too-big", score: 10, reason: `${model.vramGb} GB needed vs ${hw.vramGb} GB VRAM — too large for this GPU.` };
}

function rankVideoModels(models, hardware, { capability = "" } = {}) {
  return (Array.isArray(models) ? models : allVideoModels())
    .filter((model) => !capability || (model.capabilities || []).includes(capability))
    .map((model) => {
      const fit = fitVideoModel(model, hardware);
      const speedBonus = model.local ? (5 - SPEED.indexOf(model.speed)) * 4 : 20;
      const audioBonus = model.audio ? 10 : 0;
      return { ...model, fit, score: fit.score + speedBonus + audioBonus };
    })
    .sort((a, b) => b.score - a.score);
}

function recommendVideoModel(hardware, options = {}) {
  const ranked = rankVideoModels(allVideoModels(), hardware, options);
  const usable = ranked.filter((model) => model.fit.verdict === "great" || model.fit.verdict === "ok");
  return usable[0] || ranked[0] || null;
}

function parseRatio(ratio) {
  const match = String(ratio || "16:9").match(/^(\d{1,2}):(\d{1,2})$/);
  if (!match) return { w: 16, h: 9 };
  const w = Math.max(1, Number(match[1]));
  const h = Math.max(1, Number(match[2]));
  return { w, h };
}

/** Pick the render size for a model so the longest side matches its training size. */
function sizeForRatio(model, ratio) {
  const base = String(model?.resolution || "832x480").split("x").map((v) => Number(v) || 0);
  const baseW = base[0] || 832;
  const baseH = base[1] || 480;
  const { w, h } = parseRatio(ratio);
  const baseRatio = baseW / baseH;
  const wanted = w / h;
  // Keep the model's pixel budget, change the shape. Round to multiples of 16.
  const pixels = baseW * baseH;
  const outH = Math.round(Math.sqrt(pixels / wanted) / 16) * 16;
  const outW = Math.round((outH * wanted) / 16) * 16;
  return {
    width: Math.max(256, outW),
    height: Math.max(256, outH),
    baseWidth: baseW,
    baseHeight: baseH,
    sameShape: Math.abs(wanted - baseRatio) < 0.05,
  };
}

/** Everything the Python worker needs for one render. */
function renderPlan(model, { seconds = 5, ratio = "16:9", fps } = {}) {
  if (!model) throw new Error("Unknown video model.");
  const requested = Math.max(1, Math.min(Number(model.maxSeconds) || 5, Number(seconds) || 5));
  const rate = Math.max(1, Math.min(60, Number(fps) || model.fps || 16));
  const frames = Math.max(2, Math.min(257, Math.round(requested * rate)));
  const size = sizeForRatio(model, ratio);
  return {
    model: model.id,
    pipeline: model.pipeline,
    repo: model.repo,
    motionAdapter: model.motionAdapter || "",
    baseModel: model.baseModel || "",
    seconds: Number((frames / rate).toFixed(2)),
    fps: rate,
    frames,
    width: size.width,
    height: size.height,
    steps: Math.max(1, Math.min(100, Number(model.steps) || 30)),
    guidance: Number.isFinite(Number(model.guidance)) ? Number(model.guidance) : 5,
    capabilities: [...(model.capabilities || [])],
  };
}

/** Hugging Face file patterns to fetch for a diffusers repo (skip docs/onnx/CKPT). */
function downloadAllowPatterns() {
  return ["*.json", "*.safetensors", "*.txt", "*.model", "*.pth", "*.bin"];
}

function estimateDownloadGb(model) {
  if (!model || !model.local) return 0;
  return Math.round((Number(model.sizeGb) || 0) * 10) / 10;
}

function describeModel(model) {
  if (!model) return "";
  const caps = (model.capabilities || []).join(" + ");
  if (!model.local) return `${model.label} — hosted API, ${model.resolution}, up to ${model.maxSeconds}s (${caps}).`;
  return `${model.label} — ${model.resolution} at ${model.fps} fps, ~${model.sizeGb} GB weights, ${model.vramGb} GB VRAM, ${caps}.`;
}

module.exports = {
  LOCAL_VIDEO_MODELS,
  API_VIDEO_MODELS,
  SPEED,
  allVideoModels,
  findVideoModel,
  fitVideoModel,
  rankVideoModels,
  recommendVideoModel,
  parseRatio,
  sizeForRatio,
  renderPlan,
  downloadAllowPatterns,
  estimateDownloadGb,
  describeModel,
  normalizeHardware,
};
