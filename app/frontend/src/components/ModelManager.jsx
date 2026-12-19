/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

import React, { memo, useState, useEffect, useCallback } from "react";
import { tr, useLanguage } from "../i18n";
import { FolderOpen, DownloadCloud, RefreshCw, Database, Trash2, Square, HardDrive, Library, AlertTriangle, Search, X, ListChecks, CheckCircle2, Circle, Play, Pause, FlaskConical, Gauge, ArrowUp } from "lucide-react";
import { ModelBadge } from "./ModelIcons";
import { 
  listLocalModels, 
  startServer, 
  stopServer, 
  importModelFile, 
  deleteModel, 
  downloadModel, 
  downloadOpenVinoModel, 
  cancelModelDownload, 
  pauseModelDownload,
  resumeModelDownload,
  getDownloadProgress, 
  getBackendStatus, 
  pingServer, 
  formatBytes, 
  normalizeModel,
  listLlmModels,
  startLlm,
  stopLlm,
  testLocalLlm,
  benchmarkLlm,
  benchmarkAllLlmModels,
  downloadLlmModel,
  deleteLlmModel,
  verifyLlmModel,
  importLlmModel,
  browseLlmModelPath,
  inspectLlmModelPath,
  importLlmModelFromPath,
  getLlmStatus,
  getInstallCheck,
  searchHuggingFaceModels,
  listSpeechModels,
  startSpeech,
  stopSpeech,
  downloadSpeechModel,
  deleteSpeechModel,
  importSpeechModel,
  getSpeechStatus,
  listTtsModels,
  startTts,
  stopTts,
  downloadTtsModel,
  deleteTtsModel,
  importTtsModel,
  getTtsStatus,
  isLocalServerMode,
  importFromHuggingFace,
  getHfImportTasks,
  startParallelBatchDownload,
  getParallelBatchProgress,
  cancelParallelBatchDownload,
  resolveHuggingFaceLink
} from "../services/api";
import { ABLITERATED_MODEL_FAMILIES, ABLITERATED_QUANT_ORDER, defaultVariantForSize, downloadForVariant } from "../data/abliteratedModels";

const MODEL_FILTERS = [
  { id: "vision", label: "Vision" },
  { id: "uncensored", label: "Uncensored" },
];

const LLM_CONTEXT_CHOICES = [2048, 4096, 8192, 16384, 32768];

const MODEL_LIBRARY = [
  {
    group: "SDXL - Best Quality",
    items: [
      {
        name: "Juggernaut XL v9 Lightning",
        filename: "Juggernaut_RunDiffusionPhoto2_Lightning_4Steps.safetensors",
        format: "Safetensors",
        approxSize: "6.6 GB",
        resolution: "1024x1024",
        notes: "Photorealistic SDXL model tuned for 4-8 step Lightning generation.",
        url: "https://huggingface.co/RunDiffusion/Juggernaut-XL-Lightning/resolve/main/Juggernaut_RunDiffusionPhoto2_Lightning_4Steps.safetensors",
        recommendedTiers: ["Mid", "High"],
      },
      {
        name: "DreamShaper XL Lightning",
        filename: "DreamShaperXL_Lightning.safetensors",
        format: "Safetensors",
        approxSize: "6.6 GB",
        resolution: "1024x1024",
        notes: "All-around SDXL model for fantasy art, renders, illustration, and stylized images.",
        url: "https://huggingface.co/Lykon/dreamshaper-xl-lightning/resolve/main/DreamShaperXL_Lightning.safetensors",
        recommendedTiers: ["Mid", "High"],
      },
      {
        name: "RealVisXL V5.0",
        filename: "RealVisXL_V5.0_fp16.safetensors",
        format: "Safetensors",
        approxSize: "6.9 GB",
        resolution: "1024x1024",
        notes: "Top-tier photorealistic SDXL model — portraits, skin detail, and natural light.",
        url: "https://huggingface.co/SG161222/RealVisXL_V5.0/resolve/main/RealVisXL_V5.0_fp16.safetensors",
        recommendedTiers: ["Mid", "High"],
      },
      {
        name: "RealVisXL V4.0",
        filename: "RealVisXL_V4.0.safetensors",
        format: "Safetensors",
        approxSize: "6.9 GB",
        resolution: "1024x1024",
        notes: "The proven RealVisXL V4 checkpoint — excellent natural-light realism at 1024px.",
        url: "https://huggingface.co/SG161222/RealVisXL_V4.0/resolve/main/RealVisXL_V4.0.safetensors",
        recommendedTiers: ["Mid", "High"],
      },
      {
        name: "Stable Diffusion XL Base 1.0",
        filename: "sd_xl_base_1.0.safetensors",
        format: "Safetensors",
        approxSize: "6.9 GB",
        resolution: "1024x1024",
        notes: "The official SDXL base model — the foundation for most high-quality SDXL checkpoints.",
        url: "https://huggingface.co/stabilityai/stable-diffusion-xl-base-1.0/resolve/main/sd_xl_base_1.0.safetensors",
        recommendedTiers: ["Mid", "High"],
      },
      {
        name: "Animagine XL 3.1",
        filename: "animagine-xl-3.1.safetensors",
        format: "Safetensors",
        approxSize: "6.9 GB",
        resolution: "1024x1024",
        notes: "Premium anime / illustration SDXL model with strong character art and tags.",
        url: "https://huggingface.co/cagliostrolab/animagine-xl-3.1/resolve/main/animagine-xl-3.1.safetensors",
        recommendedTiers: ["Mid", "High"],
      },
    ],
  },
  {
    group: "SD 1.5 - Ultra Fast / Low Memory",
    items: [
      {
        name: "DreamShaper 8",
        filename: "DreamShaper_8_pruned.safetensors",
        format: "Safetensors",
        approxSize: "2.1 GB",
        resolution: "512x512",
        notes: "General-purpose SD 1.5 model for illustration, anime, and semi-realistic portraits.",
        url: "https://huggingface.co/Lykon/DreamShaper/resolve/main/DreamShaper_8_pruned.safetensors",
        recommendedTiers: ["Low"],
      },
      {
        name: "CyberRealistic V8",
        filename: "CyberRealistic_V8_FP16.safetensors",
        format: "Safetensors",
        approxSize: "2.1 GB",
        resolution: "512x512",
        notes: "High-fidelity realism and photorealism in the SD 1.5 ecosystem.",
        url: "https://huggingface.co/cyberdelia/CyberRealistic/resolve/main/CyberRealistic_V8_FP16.safetensors",
        recommendedTiers: ["Low"],
      },
      {
        name: "ReV Animated v1.2.2",
        filename: "rev-animated-v1-2-2.safetensors",
        format: "Safetensors",
        approxSize: "2.1 GB",
        resolution: "512x512",
        notes: "Semi-realistic, 2.5D, anime, fantasy, and stylized digital art.",
        url: "https://huggingface.co/danbrown/RevAnimated-v1-2-2/resolve/main/rev-animated-v1-2-2.safetensors",
        recommendedTiers: ["Low"],
      },
      {
        name: "Realistic Vision V5.1",
        filename: "Realistic_Vision_V5.1_fp16-no-ema.safetensors",
        format: "Safetensors",
        approxSize: "2.1 GB",
        resolution: "512x512",
        notes: "One of the most popular realistic SD 1.5 models — portraits, photos, and cinematic scenes.",
        url: "https://huggingface.co/SG161222/Realistic_Vision_V5.1_noVAE/resolve/main/Realistic_Vision_V5.1_fp16-no-ema.safetensors",
        recommendedTiers: ["Low", "Mid"],
      },
      {
        name: "Deliberate v2",
        filename: "Deliberate_v2.safetensors",
        format: "Safetensors",
        approxSize: "2.1 GB",
        resolution: "512x512",
        notes: "Versatile SD 1.5 model — great for fantasy, concept art, and semi-realistic renders.",
        url: "https://huggingface.co/XpucT/Deliberate/resolve/main/Deliberate_v2.safetensors",
        recommendedTiers: ["Low", "Mid"],
      },
      {
        name: "Counterfeit V3.0 (Anime)",
        filename: "Counterfeit-V3.0_fix_fp16.safetensors",
        format: "Safetensors",
        approxSize: "2.1 GB",
        resolution: "512x512",
        notes: "High-quality anime / illustration SD 1.5 model with clean linework and vivid colors.",
        url: "https://huggingface.co/gsdf/Counterfeit-V3.0/resolve/main/Counterfeit-V3.0_fix_fp16.safetensors",
        recommendedTiers: ["Low", "Mid"],
      },
      {
        name: "AbsoluteReality 1.8.1 Pruned",
        filename: "AbsoluteReality_1.8.1_pruned.safetensors",
        format: "Safetensors",
        approxSize: "2.0 GB",
        resolution: "512x512",
        notes: "One of the most downloaded realistic SD 1.5 bases — everyday realism, photos and faces.",
        url: "https://huggingface.co/Lykon/AbsoluteReality/resolve/main/AbsoluteReality_1.8.1_pruned.safetensors",
        recommendedTiers: ["Low", "Mid"],
      },
      {
        name: "majicMIX Realistic v7",
        filename: "majicmixRealistic_v7.safetensors",
        format: "Safetensors",
        approxSize: "2.0 GB",
        resolution: "512x512",
        notes: "Popular realistic SD 1.5 model — clean portraits, skin, and lighting with an artsy touch.",
        url: "https://huggingface.co/digiplay/majicMIX_realistic_v7/resolve/main/majicmixRealistic_v7.safetensors",
        recommendedTiers: ["Low", "Mid"],
      },
      {
        name: "Dreamlike Photoreal 2.0",
        filename: "dreamlike-photoreal-2.0.safetensors",
        format: "Safetensors",
        approxSize: "2.0 GB",
        resolution: "512x512",
        notes: "Photorealistic SD 1.5 model balanced between realism and painterly detail.",
        url: "https://huggingface.co/dreamlike-art/dreamlike-photoreal-2.0/resolve/main/dreamlike-photoreal-2.0.safetensors",
        recommendedTiers: ["Low", "Mid"],
      },
      {
        name: "OpenJourney v4",
        filename: "openjourney-v4.ckpt",
        format: "Checkpoint",
        approxSize: "2.0 GB",
        resolution: "512x512",
        notes: "Midjourney-style artistic rendering fine-tuned for SD 1.5 — expressive and stylized.",
        url: "https://huggingface.co/prompthero/openjourney-v4/resolve/main/openjourney-v4.ckpt",
        recommendedTiers: ["Low", "Mid"],
      },
    ],
  },
];

const TEXT_MODEL_LIBRARY = [
  {
    group: "Start here — 3 small local models (Q4_K_M)",
    items: [
      {
        name: "Qwen2.5 0.5B Instruct",
        filename: "qwen2.5-0.5b-instruct-q4_k_m.gguf",
        format: "GGUF Q4_K_M",
        approxSize: "491 MB",
        sizeBytes: 491400032,
        sha256: "74a4da8c9fdbcd15bd1f6d01d621410d31c6fc00986f5eb687824e7b93d7a9db",
        resolution: "N/A",
        notes: "Fastest general chat model. Small enough for almost any PC, and a good first local model.",
        url: "https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF/resolve/main/qwen2.5-0.5b-instruct-q4_k_m.gguf",
        recommendedFit: true,
        fitLabel: "Fastest",
      },
      {
        name: "Qwen2.5 1.5B Instruct",
        filename: "qwen2.5-1.5b-instruct-q4_k_m.gguf",
        format: "GGUF Q4_K_M",
        approxSize: "1.12 GB",
        sizeBytes: 1117320736,
        sha256: "6a1a2eb6d15622bf3c96857206351ba97e1af16c30d7a74ee38970e434e9407e",
        resolution: "N/A",
        notes: "Strong multilingual answers and good French. A clear quality step up when RAM allows.",
        url: "https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct-GGUF/resolve/main/qwen2.5-1.5b-instruct-q4_k_m.gguf",
        recommendedFit: true,
        fitLabel: "Best quality",
      },
      {
        name: "SmolLM2 1.7B Instruct",
        filename: "smollm2-1.7b-instruct-q4_k_m.gguf",
        format: "GGUF Q4_K_M",
        approxSize: "1.06 GB",
        sizeBytes: 1055609536,
        sha256: "decd2598bc2c8ed08c19adc3c8fdd461ee19ed5708679d1c54ef54a5a30d4f33",
        resolution: "N/A",
        notes: "Compact reasoning assistant. Good for short instructions and low-RAM machines.",
        url: "https://huggingface.co/HuggingFaceTB/SmolLM2-1.7B-Instruct-GGUF/resolve/main/smollm2-1.7b-instruct-q4_k_m.gguf",
        recommendedFit: true,
        fitLabel: "Compact",
      },
    ],
  },
  {
    group: "Larger text models (need more RAM)",
    items: [
      {
        name: "Qwen2.5-Coder-7B-Instruct",
        filename: "qwen2.5-coder-7b-instruct-q4_k_m.gguf",
        format: "GGUF",
        size: "4.7 GB",
        approxSize: "4.7 GB",
        resolution: "N/A",
        notes: "Highly intelligent coding and text assistant. Recommended for mid/high tier systems.",
        url: "https://huggingface.co/Qwen/Qwen2.5-Coder-7B-Instruct-GGUF/resolve/main/qwen2.5-coder-7b-instruct-q4_k_m.gguf",
        recommendedTiers: ["Mid", "High"],
      },
      {
        name: "CodeLlama 7B Instruct Q4_K_M",
        filename: "codellama-7b-instruct.Q4_K_M.gguf",
        format: "GGUF",
        size: "4.1 GB",
        approxSize: "4.1 GB",
        resolution: "N/A",
        notes: "Meta's coding assistant loaded locally — code gen, explanation, and refactoring.",
        url: "https://huggingface.co/TheBloke/CodeLlama-7B-Instruct-GGUF/resolve/main/codellama-7b-instruct.Q4_K_M.gguf",
        recommendedTiers: ["Mid", "High"],
      },
      {
        name: "Mistral 7B Instruct v0.2 Q4_K_M",
        filename: "mistral-7b-instruct-v0.2.Q4_K_M.gguf",
        format: "GGUF",
        size: "4.2 GB",
        approxSize: "4.2 GB",
        resolution: "N/A",
        notes: "Fast, multilingual 7B assistant — very good at French. A great mid-size pick for most PCs.",
        url: "https://huggingface.co/TheBloke/Mistral-7B-Instruct-v0.2-GGUF/resolve/main/mistral-7b-instruct-v0.2.Q4_K_M.gguf",
        recommendedTiers: ["Low", "Mid"],
      },
      {
        name: "Mixtral 8x7B Instruct Q4_K_M (Large)",
        filename: "mixtral-8x7b-instruct-v0.1.Q4_K_M.gguf",
        format: "GGUF",
        size: "26.4 GB",
        approxSize: "26.4 GB",
        resolution: "N/A",
        notes: "A big MoE model for high-end machines — strong multilingual/French reasoning. Needs 20-24 GB RAM/VRAM.",
        url: "https://huggingface.co/TheBloke/Mixtral-8x7B-Instruct-v0.1-GGUF/resolve/main/mixtral-8x7b-instruct-v0.1.Q4_K_M.gguf",
        recommendedTiers: ["High"],
      },
      {
        name: "Llama-3.1-8B-Instruct",
        filename: "Meta-Llama-3.1-8B-Instruct-Q4_K_M.gguf",
        format: "GGUF",
        size: "4.9 GB",
        approxSize: "4.9 GB",
        resolution: "N/A",
        notes: "Excellent general-purpose text model. Recommended for high-tier systems.",
        url: "https://huggingface.co/lmstudio-community/Meta-Llama-3.1-8B-Instruct-GGUF/resolve/main/Meta-Llama-3.1-8B-Instruct-Q4_K_M.gguf",
        recommendedTiers: ["High"],
      },
      {
        name: "LLaVA 1.5 7B",
        filename: "ggml-model-q4_k.gguf",
        format: "GGUF",
        size: "4.5 GB",
        approxSize: "4.5 GB",
        resolution: "N/A",
        notes: "Multimodal model capable of understanding images. Downloads companion vision projector automatically.",
        url: "https://huggingface.co/mys/ggml_llava-v1.5-7b/resolve/main/ggml-model-q4_k.gguf",
        projectorUrl: "https://huggingface.co/mys/ggml_llava-v1.5-7b/resolve/main/mmproj-model-f16.gguf",
        projectorFilename: "mmproj-model-f16.gguf",
        recommendedTiers: ["Mid", "High"],
      },
    ],
  },
];

const UNCENSORED_IMAGE_MODEL_LIBRARY = [
  {
    group: "Uncensored-capable Image Models (SD 1.5 / SDXL)",
    items: [
      {
        name: "Pony Diffusion V6 XL (Uncensored-capable)",
        filename: "v6.safetensors",
        format: "Safetensors",
        approxSize: "6.5 GB",
        resolution: "1024x1024",
        notes: "Pony Diffusion V6 XL — SDXL fine-tune trained on a huge dataset of character art. Uncensored-capable when prompted directly. Pair with pony-style tags for best results.",
        url: "https://huggingface.co/AstraliteHeart/pony-diffusion-v6/resolve/main/v6.safetensors",
        recommendedTiers: ["Mid", "High"],
      },
      {
        name: "CyberRealistic V8 (Realist / NSFW-capable)",
        filename: "CyberRealistic_V8_FP16.safetensors",
        format: "Safetensors",
        approxSize: "2.1 GB",
        resolution: "512x512",
        notes: "Top realistic SD 1.5 model — crisp faces and skin. Keeps a full range of output as long as you prompt directly (minimal built-in censor).",
        url: "https://huggingface.co/cyberdelia/CyberRealistic/resolve/main/CyberRealistic_V8_FP16.safetensors",
        recommendedTiers: ["Low", "Mid"],
      },
      {
        name: "Realistic Vision V5.1 (Realist / NSFW-capable)",
        filename: "Realistic_Vision_V5.1_fp16-no-ema.safetensors",
        format: "Safetensors",
        approxSize: "2.1 GB",
        resolution: "512x512",
        notes: "One of the most downloaded realistic SD 1.5 checkpoints; known for staying strong on explicit photorealistic prompts.",
        url: "https://huggingface.co/SG161222/Realistic_Vision_V5.1_noVAE/resolve/main/Realistic_Vision_V5.1_fp16-no-ema.safetensors",
        recommendedTiers: ["Low", "Mid"],
      },
      {
        name: "AbsoluteReality 1.8.1 Pruned (Realist)",
        filename: "AbsoluteReality_1.8.1_pruned.safetensors",
        format: "Safetensors",
        approxSize: "2.0 GB",
        resolution: "512x512",
        notes: "Everyday-photo realism with strong compliance to direct prompts — good all-round adult-art checkpoint.",
        url: "https://huggingface.co/Lykon/AbsoluteReality/resolve/main/AbsoluteReality_1.8.1_pruned.safetensors",
        recommendedTiers: ["Low", "Mid"],
      },
      {
        name: "majicMIX Realistic v7 (Realist)",
        filename: "majicmixRealistic_v7.safetensors",
        format: "Safetensors",
        approxSize: "2.0 GB",
        resolution: "512x512",
        notes: "Artsy realistic SD 1.5 base — clean lighting and skin; widely used for uncensored photographic work.",
        url: "https://huggingface.co/digiplay/majicMIX_realistic_v7/resolve/main/majicmixRealistic_v7.safetensors",
        recommendedTiers: ["Low", "Mid"],
      },
      {
        name: "Deliberate v2 (Versatile / NSFW-capable)",
        filename: "Deliberate_v2.safetensors",
        format: "Safetensors",
        approxSize: "2.1 GB",
        resolution: "512x512",
        notes: "Extremely versatile SD 1.5 model that follows mid-weight explicit tags well across realism and fantasy.",
        url: "https://huggingface.co/XpucT/Deliberate/resolve/main/Deliberate_v2.safetensors",
        recommendedTiers: ["Low", "Mid"],
      },
      {
        name: "Counterfeit V3.0 (Anime / NSFW-capable)",
        filename: "Counterfeit-V3.0_fix_fp16.safetensors",
        format: "Safetensors",
        approxSize: "2.1 GB",
        resolution: "512x512",
        notes: "High-quality anime SD 1.5 — a classic for unrestricted character art in western/illustration styles.",
        url: "https://huggingface.co/gsdf/Counterfeit-V3.0/resolve/main/Counterfeit-V3.0_fix_fp16.safetensors",
        recommendedTiers: ["Low", "Mid"],
      },
    ],
  },
];

const UNCENSORED_TEXT_MODEL_LIBRARY = [
  {
    group: "Uncensored Text Models (llama.cpp) — from USB-Uncensored-LLM & Portable-AI-USB",
    items: [
      {
        name: "Gemma 2 2B Abliterated (Uncensored)",
        filename: "gemma-2-2b-it-abliterated-Q4_K_M.gguf",
        format: "GGUF",
        approxSize: "1.6 GB",
        resolution: "N/A",
        notes: "Blazing fast 2B uncensored model with safety vectors purged. Recommended for all machines.",
        url: "https://huggingface.co/bartowski/gemma-2-2b-it-abliterated-GGUF/resolve/main/gemma-2-2b-it-abliterated-Q4_K_M.gguf",
        recommendedTiers: ["Low", "Mid", "High"],
      },
      {
        name: "OpenHermes 2.5 Mistral 7B (Uncensored)",
        filename: "openhermes-2.5-mistral-7b.Q4_K_M.gguf",
        format: "GGUF",
        approxSize: "4.4 GB",
        resolution: "N/A",
        notes: "Teknium's famous open-assistant — broad knowledge, strong instruct quality, and minimal refusals.",
        url: "https://huggingface.co/TheBloke/OpenHermes-2.5-Mistral-7B-GGUF/resolve/main/openhermes-2.5-mistral-7b.Q4_K_M.gguf",
        recommendedTiers: ["Low", "Mid", "High"],
      },
      {
        name: "Gemma 4 E4B Ultra Uncensored Heretic",
        filename: "gemma-4-E4B-it-ultra-uncensored-heretic-Q4_K_M.gguf",
        format: "GGUF",
        approxSize: "5.34 GB",
        resolution: "N/A",
        notes: "Heretic fine-tune that aggressively complies with all user queries.",
        url: "https://huggingface.co/llmfan46/gemma-4-E4B-it-ultra-uncensored-heretic-GGUF/resolve/main/gemma-4-E4B-it-ultra-uncensored-heretic-Q4_K_M.gguf",
        recommendedTiers: ["Mid", "High"],
      },
      {
        name: "Qwen 3.5 9B Uncensored Aggressive",
        filename: "Qwen3.5-9B-Uncensored-HauhauCS-Aggressive-Q4_K_M.gguf",
        format: "GGUF",
        approxSize: "5.2 GB",
        resolution: "N/A",
        notes: "Large, capable reasoning model with strict adherence to raw unbiased answers.",
        url: "https://huggingface.co/HauhauCS/Qwen3.5-9B-Uncensored-HauhauCS-Aggressive/resolve/main/Qwen3.5-9B-Uncensored-HauhauCS-Aggressive-Q4_K_M.gguf",
        recommendedTiers: ["Mid", "High"],
      },
      {
        name: "NemoMix Unleashed 12B",
        filename: "NemoMix-Unleashed-12B-Q4_K_M.gguf",
        format: "GGUF",
        approxSize: "7.0 GB",
        resolution: "N/A",
        notes: "High-quality 12B uncensored all-rounder. Best quality per GB on capable machines.",
        url: "https://huggingface.co/bartowski/NemoMix-Unleashed-12B-GGUF/resolve/main/NemoMix-Unleashed-12B-Q4_K_M.gguf",
        recommendedTiers: ["High"],
      },
      {
        name: "Dolphin 2.9 Llama 3 8B (Uncensored)",
        filename: "dolphin-2.9-llama3-8b-Q4_K_M.gguf",
        format: "GGUF",
        approxSize: "4.9 GB",
        resolution: "N/A",
        notes: "Classic uncensored 8B all-rounder from the Dolphin lineage.",
        url: "https://huggingface.co/bartowski/dolphin-2.9-llama3-8b-GGUF/resolve/main/dolphin-2.9-llama3-8b-Q4_K_M.gguf",
        recommendedTiers: ["Mid", "High"],
      },
      {
        name: "Mistral 7B Instruct v0.3",
        filename: "Mistral-7B-Instruct-v0.3-Q4_K_M.gguf",
        format: "GGUF",
        approxSize: "4.1 GB",
        resolution: "N/A",
        notes: "Strong reasoning and coding. Standard safety guidelines apply.",
        url: "https://huggingface.co/bartowski/Mistral-7B-Instruct-v0.3-GGUF/resolve/main/Mistral-7B-Instruct-v0.3-Q4_K_M.gguf",
        recommendedTiers: ["Mid", "High"],
      },
      {
        name: "Qwen 2.5 7B Instruct",
        filename: "Qwen2.5-7B-Instruct-Q4_K_M.gguf",
        format: "GGUF",
        approxSize: "4.7 GB",
        resolution: "N/A",
        notes: "Great multilingual support. Standard safety guidelines apply.",
        url: "https://huggingface.co/bartowski/Qwen2.5-7B-Instruct-GGUF/resolve/main/Qwen2.5-7B-Instruct-Q4_K_M.gguf",
        recommendedTiers: ["Mid", "High"],
      },
      {
        name: "WizardLM 7B Uncensored",
        filename: "WizardLM-7B-uncensored.Q4_K_M.gguf",
        format: "GGUF",
        approxSize: "4.1 GB",
        resolution: "N/A",
        notes: "Classic uncensored general assistant (WizardLM lineage) — freely answers without safety refusals.",
        url: "https://huggingface.co/TheBloke/WizardLM-7B-uncensored-GGUF/resolve/main/WizardLM-7B-uncensored.Q4_K_M.gguf",
        recommendedTiers: ["Low", "Mid", "High"],
      },
      {
        name: "Dolphin 2.2.1 Mistral 7B (Uncensored)",
        filename: "dolphin-2.2.1-mistral-7b.Q4_K_M.gguf",
        format: "GGUF",
        approxSize: "4.4 GB",
        resolution: "N/A",
        notes: "Uncensored Mistral-based all-rounder with strong instruction following.",
        url: "https://huggingface.co/TheBloke/dolphin-2.2.1-mistral-7B-GGUF/resolve/main/dolphin-2.2.1-mistral-7b.Q4_K_M.gguf",
        recommendedTiers: ["Low", "Mid", "High"],
      },
      {
        name: "Wizard-Vicuna 13B Uncensored",
        filename: "Wizard-Vicuna-13B-Uncensored.Q4_K_M.gguf",
        format: "GGUF",
        approxSize: "7.9 GB",
        resolution: "N/A",
        notes: "Bigger uncensored 13B model — more knowledge and creativity for capable machines.",
        url: "https://huggingface.co/TheBloke/Wizard-Vicuna-13B-Uncensored-GGUF/resolve/main/Wizard-Vicuna-13B-Uncensored.Q4_K_M.gguf",
        recommendedTiers: ["High"],
      },
      {
        name: "Dolphin 2.6 Mixtral 8x7B (Uncensored)",
        filename: "dolphin-2.6-mixtral-8x7b.Q4_K_M.gguf",
        format: "GGUF",
        approxSize: "26.4 GB",
        resolution: "N/A",
        notes: "Powerful uncensored MoE (8x7B) model — the strongest local open assistant for high-end machines.",
        url: "https://huggingface.co/TheBloke/dolphin-2.6-mixtral-8x7b-GGUF/resolve/main/dolphin-2.6-mixtral-8x7b.Q4_K_M.gguf",
        recommendedTiers: ["High"],
      },
      {
        name: "Llama 3.2 3B Instruct",
        filename: "Llama-3.2-3B-Instruct-Q4_K_M.gguf",
        format: "GGUF",
        approxSize: "2.0 GB",
        resolution: "N/A",
        notes: "Lightweight — fast on older PCs. Standard safety guidelines apply.",
        url: "https://huggingface.co/bartowski/Llama-3.2-3B-Instruct-GGUF/resolve/main/Llama-3.2-3B-Instruct-Q4_K_M.gguf",
        recommendedTiers: ["Low", "Mid"],
      },
      {
        name: "Phi-3.5 Mini 3.8B",
        filename: "Phi-3.5-mini-instruct-Q4_K_M.gguf",
        format: "GGUF",
        approxSize: "2.2 GB",
        resolution: "N/A",
        notes: "Lightweight with good reasoning. Standard safety guidelines apply.",
        url: "https://huggingface.co/bartowski/Phi-3.5-mini-instruct-GGUF/resolve/main/Phi-3.5-mini-instruct-Q4_K_M.gguf",
        recommendedTiers: ["Low", "Mid"],
      },
    ],
  },
];

const OPENVINO_MODEL_LIBRARY = [
  {
    group: "Intel NPU - OpenVINO Test",
    items: [
      {
        id: "lcm-dreamshaper-v7-fp16",
        name: "LCM DreamShaper v7 FP16",
        filename: "lcm-dreamshaper-v7-fp16",
        format: "OpenVINO",
        backendType: "openvino-npu",
        approxSize: "2.0 GB",
        resolution: "512x512",
        notes: "NPU test model for Windows and Linux. Runs the text encoder on CPU, UNet on Intel NPU, and VAE decoder on Intel GPU or CPU fallback.",
        url: "https://huggingface.co/OpenVINO/LCM_Dreamshaper_v7-fp16-ov",
      },
    ],
  },
];

const TTS_MODEL_LIBRARY = [
  {
    group: "Kokoro Text-to-Speech Models",
    items: [
      {
        id: "kokoro-onnx-q8",
        name: "Kokoro 82M ONNX Q8",
        filename: "kokoro-onnx-q8.json",
        format: "Kokoro ONNX",
        approxSize: "Model cache on first use",
        resolution: "24 kHz WAV",
        notes: "Recommended local TTS model. Good quality and faster startup than full precision on most PCs.",
        url: "kokoro://install/kokoro-onnx-q8",
        pageUrl: "https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX",
        recommendedTiers: ["Low", "Mid", "High"],
      },
      {
        id: "kokoro-onnx-fp32",
        name: "Kokoro 82M ONNX FP32",
        filename: "kokoro-onnx-fp32.json",
        format: "Kokoro ONNX",
        approxSize: "Model cache on first use",
        resolution: "24 kHz WAV",
        notes: "Full precision Kokoro ONNX path for quality testing. Uses more memory and disk cache.",
        url: "kokoro://install/kokoro-onnx-fp32",
        pageUrl: "https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX",
        recommendedTiers: ["Mid", "High"],
      },
    ],
  },
];

const COREML_MODEL_LIBRARY = [
  {
    group: "Apple Silicon NPU - CoreML Test",
    items: [
      {
        name: "Stable Diffusion v1.5 CoreML (split_einsum, palettized 6-bit)",
        filename: "coreml-stable-diffusion-v1-5-palettized_split_einsum_v2_compiled",
        format: "CoreML",
        approxSize: "2.0 GB",
        resolution: "512x512",
        notes: "Apple Silicon ANE (Neural Engine) optimized 6-bit palettized Stable Diffusion 1.5 model. Unzips automatically on download completion and runs extremely fast on Mac NPUs.",
        url: "https://huggingface.co/apple/coreml-stable-diffusion-v1-5-palettized/resolve/main/coreml-stable-diffusion-v1-5-palettized_split_einsum_v2_compiled.zip",
      },
      {
        name: "CyberRealistic v1.5 CoreML (6-bit palettized)",
        filename: "cyberrealistic-6bit.coreml",
        format: "CoreML",
        approxSize: "815 MB",
        resolution: "512x512",
        notes: "6-bit palettized CoreML version of CyberRealistic. Extremely fast and optimized for Apple Silicon Neural Engine (ANE).",
        url: "https://huggingface.co/orailnooor/cyberrealistic-coreml/resolve/main/cyberrealistic-6bit.coreml.zip",
      },
      {
        name: "CyberRealistic v1.5 CoreML (Standard)",
        filename: "cyberrealistic.coreml",
        format: "CoreML",
        approxSize: "1.8 GB",
        resolution: "512x512",
        notes: "Standard CoreML version of CyberRealistic. Provides high-fidelity realism optimized for Apple Silicon NPUs.",
        url: "https://huggingface.co/orailnooor/cyberrealistic-coreml/resolve/main/cyberrealistic.coreml.zip",
      },
    ],
  },
];

const getHardwareTier = (specs) => {
  if (!specs) return "Low";
  const ram = Number(specs.ram_total_gb) || 0;
  const vram = Number(specs.gpu_vram_gb) || 0;

  if (vram >= 12 || (vram >= 8 && ram >= 32)) {
    return "High";
  } else if (vram >= 6 || ram >= 16) {
    return "Mid";
  } else {
    return "Low";
  }
};

// One line under a download: speed, resume offset, retry count and ETA.
// A resumed download shows where it picked up instead of starting the numbers
// at zero, and a dropped connection says it is reconnecting.
function describeDownload(status) {
  if (!status) return "";
  if (Number(status.retrying) > 0) {
    return `Reconnecting (${status.retrying}/${status.retryMax || 3}) • the partial file is kept`;
  }
  const parts = [];
  if (status.speed) parts.push(status.speed);
  if (Number(status.resumedFrom) > 0) parts.push(`resumed at ${formatBytes(status.resumedFrom)}`);
  if (Number(status.eta) > 0) parts.push(`ETA ${status.eta}s`);
  return parts.join(" • ");
}

function ModelManager({ 
  activeModel, 
  setActiveModel, 
  serverRunning, 
  setServerRunning, 
  constraints, 
  setConstraints, 
  telemetry, 
  backendOptions, 
  showAlert = async ({ message }) => window.alert(message), 
  showConfirm = async ({ message }) => window.confirm(message), 
  activeTab,
  specs,
  textSettings,
  plugins = null,
}) {
  useLanguage();
  const [activeModelType, setActiveModelType] = useState("image"); // "image", "text", "speech", or "tts"
  const [localModels, setLocalModels] = useState([]);
  const [modelsFolderError, setModelsFolderError] = useState("");
  const [isLoadingModels, setIsLoadingModels] = useState(true);
  const [downloadingModelId, setDownloadingModelId] = useState(null);
  // Qwen sizes ticked for the batch queue, e.g. "qwen:qwen3-8b:Q4_K_M".
  const [selectedQwenKeys, setSelectedQwenKeys] = useState([]);

  // Chosen quantization per Qwen size, remembered across reloads.
  const [qwenQuants, setQwenQuants] = useState(() => {
    const map = {};
    for (const family of ABLITERATED_MODEL_FAMILIES) {
      for (const modelSize of family.sizes) {
        try {
          const saved = localStorage.getItem(`qwen_quant_${modelSize.id}`);
          if (saved) map[modelSize.id] = saved;
        } catch (_) {}
      }
    }
    return map;
  });

  const setQwenQuant = (sizeId, quant) => {
    setQwenQuants((previous) => ({ ...previous, [sizeId]: quant }));
    try { localStorage.setItem(`qwen_quant_${sizeId}`, quant); } catch (_) {}
    // A size already ticked for the batch follows the new quantization.
    setSelectedQwenKeys((current) => current.map((key) => (
      key.startsWith(`qwen:${sizeId}:`) ? `qwen:${sizeId}:${quant}` : key
    )));
  };

  // One click sets the same quantization for every size that publishes it.
  const setQwenQuantAll = (quant) => {
    const next = { ...qwenQuants };
    for (const family of ABLITERATED_MODEL_FAMILIES) {
      for (const modelSize of family.sizes) {
        if (!modelSize.variants.some((variant) => variant.quant === quant)) continue;
        next[modelSize.id] = quant;
        try { localStorage.setItem(`qwen_quant_${modelSize.id}`, quant); } catch (_) {}
      }
    }
    setQwenQuants(next);
    // Keep queued sizes pointing at the quantization they now show.
    setSelectedQwenKeys((current) => current.map((key) => {
      const match = /^qwen:(.+):([^:]+)$/.exec(key);
      if (!match) return key;
      const sizeId = match[1];
      return next[sizeId] ? `qwen:${sizeId}:${next[sizeId]}` : key;
    }));
  };
  const [downloadProgress, setDownloadProgress] = useState(0);
  const [downloadSpeed, setDownloadSpeed] = useState("");
  const [downloadPaused, setDownloadPaused] = useState(false);
  const [failedDownload, setFailedDownload] = useState(null);
  const failedDownloadRef = React.useRef(null);
  const [lastVerifiedDownload, setLastVerifiedDownload] = useState(null);
  const [hashChecks, setHashChecks] = useState({});
  const [verifyingModelId, setVerifyingModelId] = useState(null);
  const [localTestResult, setLocalTestResult] = useState(null);
  const [isTestingLocal, setIsTestingLocal] = useState(false);
  const [benchmarkModelId, setBenchmarkModelId] = useState(null);
  const [pathImport, setPathImport] = useState({ path: "", mode: "copy", busy: "", file: null, error: "" });
  const [pathBrowser, setPathBrowser] = useState({ open: false, loading: false, path: "", parent: null, roots: [], entries: [], error: "" });
  const [allBenchmark, setAllBenchmark] = useState({ busy: false, rows: [], error: "" });
  const [allBenchmarkPrompt, setAllBenchmarkPrompt] = useState("Reply with one short sentence about local AI performance.");
  const [spaceReport, setSpaceReport] = useState(null);
  const [loadingModelId, setLoadingModelId] = useState(null);
  const [modelLoadProgress, setModelLoadProgress] = useState(null);
  const [contextChoiceByModel, setContextChoiceByModel] = useState({});
  const [importProgress, setImportProgress] = useState(null); // null when not importing
  const [importInfo, setImportInfo] = useState({ filename: "", speed: "0.0", eta: 0, status: "" });
  const [downloadUrl, setDownloadUrl] = useState("");
  const [hfImportTasks, setHfImportTasks] = useState([]);
  const hfImportActiveRef = React.useRef(false);
  const [importAbortController, setImportAbortController] = useState(null);
  const [importReport, setImportReport] = useState(null);
  const [isUnloading, setIsUnloading] = useState(false);
  const [unloadProgress, setUnloadProgress] = useState({ progress: 0, phase: "" });
  const [pendingLoadModel, setPendingLoadModel] = useState(null);
  const [vramWarning, setVramWarning] = useState(null);
  const [backendInfo, setBackendInfo] = useState({ backendMode: "", backendBinary: "", backendDevice: "", llmHardware: null });
  const [activeLlmModel, setActiveLlmModel] = useState(null);
  const [llmRunning, setLlmRunning] = useState(false);
  const [activeSpeechModel, setActiveSpeechModel] = useState(null);
  const [speechRunning, setSpeechRunning] = useState(false);
  const [activeTtsModel, setActiveTtsModel] = useState(null);
  const [ttsRunning, setTtsRunning] = useState(false);
  const [modelSearch, setModelSearch] = useState("");
  const [selectedFilters, setSelectedFilters] = useState([]);
  // Batch download queue: select several library models, download them one after another.
  const [selectedKeys, setSelectedKeys] = useState([]);
  const [queueItems, setQueueItems] = useState([]);
  const [queueRunning, setQueueRunning] = useState(false);
  const [huggingFaceModels, setHuggingFaceModels] = useState([]);
  const [isSearchingModels, setIsSearchingModels] = useState(false);
  const [modelSearchError, setModelSearchError] = useState("");
  const [hasHuggingFaceResults, setHasHuggingFaceResults] = useState(false);
  const [modelSearchPage, setModelSearchPage] = useState(1);
  const [hasMoreModels, setHasMoreModels] = useState(false);
  const [isLoadingMoreModels, setIsLoadingMoreModels] = useState(false);
  const searchRequestRef = React.useRef(0);
  const pendingCompanionDownloadRef = React.useRef(null);

  const cancelLoadRef = React.useRef(false);
  
  const handleCancelLoad = async () => {
    cancelLoadRef.current = true;
    try {
      await stopServer();
    } catch (err) {
      console.warn("Failed to stop server on cancel:", err);
    }
  };

  const normalizedLocalModels = activeModelType === "speech" || activeModelType === "tts"
    ? localModels.filter((model) => model.filename)
    : localModels.map(normalizeModel).filter((model) => model.filename);
  const displayedLocalModels = activeModelType === "speech" || activeModelType === "tts"
    ? normalizedLocalModels.filter((model) => model.installed)
    : normalizedLocalModels.filter((model) => !model.isProjector);
  const allModelNames = activeModelType === "speech" || activeModelType === "tts"
    ? displayedLocalModels.map((model) => model.filename)
    : normalizedLocalModels.map((model) => model.filename);
  const modelNames = displayedLocalModels.map((model) => model.filename);
  const isBusy = loadingModelId !== null || isUnloading;
  
  const openvinoSupported = Boolean(backendOptions?.openvinoNpu?.supported) && plugins?.openvino?.enabled !== false;
  const appleNpuSupported = Boolean(
    backendOptions?.options?.some((opt) => opt.id === "apple-npu") ||
    backendOptions?.unavailable?.some((opt) => opt.id === "apple-npu")
  ) && plugins?.coreml?.enabled !== false;
  const displayedHuggingFaceModels = huggingFaceModels.filter((model) => (
    selectedFilters.every((filterId) => model.tags?.includes(filterId))
  ));

  const getModelTypeLabel = (type) => {
    if (type === "image") return "Image";
    if (type === "text") return "Text";
    if (type === "speech") return "Speech";
    if (type === "tts") return "TTS";
    return "Model";
  };

  const getRuntimeForType = (type) => {
    if (type === "image" && serverRunning && activeModel) {
      return { type: "image", model: activeModel, label: getModelTypeLabel("image") };
    }
    if (type === "text" && llmRunning && activeLlmModel) {
      return { type: "text", model: activeLlmModel, label: getModelTypeLabel("text") };
    }
    if (type === "speech" && speechRunning && activeSpeechModel) {
      return { type: "speech", model: activeSpeechModel, label: getModelTypeLabel("speech") };
    }
    if (type === "tts" && ttsRunning && activeTtsModel) {
      return { type: "tts", model: activeTtsModel, label: getModelTypeLabel("tts") };
    }
    return null;
  };

  const getActiveHeavyRuntime = () => (
    getRuntimeForType("image") ||
    getRuntimeForType("text")
  );

  const blockLoadIfOtherRuntimeActive = (modelId, targetType) => {
    if (targetType !== "image" && targetType !== "text") {
      return false;
    }

    const runtime = getActiveHeavyRuntime();
    if (!runtime || (runtime.type === targetType && runtime.model === modelId)) {
      return false;
    }
    setPendingLoadModel({
      modelId,
      targetType,
      activeRuntime: runtime,
    });
    return true;
  };
  
  const uncensoredEnabled = plugins?.uncensoredLibrary?.enabled !== false;

  let visibleModelLibrary = [];
  if (activeModelType === "image") {
    visibleModelLibrary = [...MODEL_LIBRARY];
    if (uncensoredEnabled) {
      visibleModelLibrary = [...visibleModelLibrary, ...UNCENSORED_IMAGE_MODEL_LIBRARY];
    }
    if (openvinoSupported) {
      visibleModelLibrary = [...visibleModelLibrary, ...OPENVINO_MODEL_LIBRARY];
    }
    if (appleNpuSupported) {
      visibleModelLibrary = [...visibleModelLibrary, ...COREML_MODEL_LIBRARY];
    }
  } else if (activeModelType === "text") {
    // Only a real typed search takes over the curated catalogs; on tab open
    // (empty query) the built-in recommended + uncensored libraries stay visible.
    const curatedLibrary = uncensoredEnabled
      ? [...TEXT_MODEL_LIBRARY, ...UNCENSORED_TEXT_MODEL_LIBRARY]
      : TEXT_MODEL_LIBRARY;
    visibleModelLibrary = hasHuggingFaceResults && modelSearch
      ? [{ group: "Recommended Text Models from Hugging Face", items: displayedHuggingFaceModels }]
      // The three starter models have their own card at the top of the tab.
      : curatedLibrary.filter((section) => !section.group.startsWith("Start here"));
  } else if (activeModelType === "speech") {
    visibleModelLibrary = [{
      group: "Whisper Speech Models",
      items: normalizedLocalModels.filter((model) => model.url).map((model) => ({
        ...model,
        format: "Whisper.cpp",
        approxSize: model.size,
        notes: `${model.language || "Speech"} transcription model. Stored in app/speech-models/.`,
        recommendedTiers: model.recommended ? ["Low", "Mid", "High"] : [],
      })),
    }];
  } else {
    visibleModelLibrary = TTS_MODEL_LIBRARY;
  }

  // Poll active Hugging Face import tasks; refresh model lists as they complete.
  useEffect(() => {
    const tick = async () => {
      try {
        const res = await getHfImportTasks();
        const tasks = res.tasks || [];
        const active = tasks.some((t) => t.status === "running");
        setHfImportTasks(tasks);
        if (active) {
          const wasActive = hfImportActiveRef.current;
          hfImportActiveRef.current = true;
          if (!wasActive) showAlert({ title: "Hugging Face Import", message: "Model download started — it may take a few minutes for large files." });
        } else if (hfImportActiveRef.current) {
          hfImportActiveRef.current = false;
          showAlert({ title: "Hugging Face Import", message: "Import finished. Your model is ready in the list." });
          loadLocalModels();
        }
      } catch (_) {}
    };
    tick();
    const t = setInterval(tick, 2500);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    if (activeModelType !== "text") return;
    const requestId = ++searchRequestRef.current;
    const timer = setTimeout(async () => {
      setIsSearchingModels(true);
      setModelSearchError("");
      try {
        const result = await searchHuggingFaceModels(modelSearch, selectedFilters, 1);
        if (requestId !== searchRequestRef.current) return;
        const matchingModels = result.models.filter((model) => (
          selectedFilters.every((filterId) => model.tags?.includes(filterId))
        ));
        setHuggingFaceModels(matchingModels);
        setHasHuggingFaceResults(true);
        setModelSearchPage(1);
        setHasMoreModels(result.hasMore);
      } catch (err) {
        if (requestId !== searchRequestRef.current) return;
        setHuggingFaceModels([]);
        setHasHuggingFaceResults(false);
        setHasMoreModels(false);
        setModelSearchError(err.message || "Could not search Hugging Face.");
      } finally {
        if (requestId === searchRequestRef.current) setIsSearchingModels(false);
      }
    }, modelSearch ? 400 : 0);
    return () => clearTimeout(timer);
  }, [activeModelType, modelSearch, selectedFilters]);

  const toggleModelFilter = (filterId) => {
    setSelectedFilters((current) => (
      current.includes(filterId)
        ? current.filter((id) => id !== filterId)
        : [...current, filterId]
    ));
  };

  const handleLoadMoreModels = async () => {
    if (isLoadingMoreModels || !hasMoreModels) return;
    const nextPage = modelSearchPage + 1;
    setIsLoadingMoreModels(true);
    setModelSearchError("");
    try {
      const [result] = await Promise.all([
        searchHuggingFaceModels(modelSearch, selectedFilters, nextPage),
        new Promise((resolve) => setTimeout(resolve, 350)),
      ]);
      const matchingModels = result.models.filter((model) => (
        selectedFilters.every((filterId) => model.tags?.includes(filterId))
      ));
      setHuggingFaceModels((current) => {
        const known = new Set(current.map((model) => model.id));
        return [...current, ...matchingModels.filter((model) => !known.has(model.id))];
      });
      setModelSearchPage(result.page);
      setHasMoreModels(result.hasMore);
    } catch (err) {
      setModelSearchError(err.message || "Could not load more Hugging Face models.");
    } finally {
      setIsLoadingMoreModels(false);
    }
  };
  
  const getLocalModelInfo = (modelId) => localModels.map(normalizeModel).find((model) => model.filename === modelId);

  const contextForModel = (model) => {
    const filename = model?.filename || "";
    const explicit = Number(contextChoiceByModel[filename] || 0);
    if (LLM_CONTEXT_CHOICES.includes(explicit)) return explicit;
    const maxContext = Number(model?.maxContext) || 32768;
    const preferred = Number(textSettings?.contextSize);
    const base = LLM_CONTEXT_CHOICES.includes(preferred) ? preferred : 4096;
    if (base <= maxContext) return base;
    return [...LLM_CONTEXT_CHOICES].reverse().find((value) => value <= maxContext) || LLM_CONTEXT_CHOICES[0];
  };

  const estimateMemoryLabel = (model, contextSize) => {
    const estimate = (model?.memoryEstimates || []).find((item) => Number(item.contextSize) === Number(contextSize));
    if (estimate?.requiredLabel) return estimate.requiredLabel;
    const bytes = Number(model?.sizeBytes) || 0;
    if (!bytes) return "";
    const factor = Math.max(0.18, Math.min(0.45, Number(contextSize) / 16384));
    const mib = 1024 * 1024;
    return formatBytes(Math.ceil((bytes * (1 + factor)) / mib) * mib);
  };

  const fetchModels = useCallback(async () => {
    setIsLoadingModels(true);
    try {
      if (activeModelType === "image") {
        const list = await listLocalModels();
        setLocalModels(list.map(normalizeModel).filter((model) => model.filename));
      } else if (activeModelType === "text") {
        const list = await listLlmModels();
        setLocalModels(list.map(normalizeModel).filter((model) => model.filename));
      } else if (activeModelType === "speech") {
        const list = await listSpeechModels();
        setLocalModels(list.filter((model) => model.filename));
      } else {
        const list = await listTtsModels();
        setLocalModels(list.filter((model) => model.filename));
      }
      setModelsFolderError("");
    } catch (e) {
      console.error(e);
      setLocalModels([]);
      setModelsFolderError(
        activeModelType === "text" && e.code === "MODELS_FOLDER_MISSING"
          ? (e.message || "The app/llm-models folder is not available. Reconnect the USB key.")
          : ""
      );
    } finally {
      setIsLoadingModels(false);
    }
  }, [activeModelType]);

  useEffect(() => {
    if (!modelsFolderError) return undefined;
    // The folder may come back when the USB key is reconnected. Retry quietly.
    const timer = setInterval(() => { fetchModels().catch(() => {}); }, 3000);
    return () => clearInterval(timer);
  }, [modelsFolderError, fetchModels]);

  useEffect(() => {
    if (activeTab === "models") {
      fetchModels();
      checkActiveDownload();
    }
  }, [activeTab, fetchModels]);

  useEffect(() => {
    fetchModels();
    checkActiveDownload();
  }, [activeModelType]);

  useEffect(() => {
    let cancelled = false;
    const updateBackendInfo = async () => {
      try {
        const [sdStatus, llmStatus, speechStatus, ttsStatus] = await Promise.all([
          getBackendStatus(),
          getLlmStatus(),
          getSpeechStatus(),
          getTtsStatus()
        ]);
        if (cancelled) return;
        
        setBackendInfo({
          backendMode: sdStatus.settings?.backendMode || sdStatus.loading?.backendMode || "",
          backendBinary: sdStatus.settings?.backendBinary || sdStatus.loading?.backendBinary || "",
          backendDevice: sdStatus.settings?.backendDevice || sdStatus.loading?.device || "",
          llmBackendMode: llmStatus.settings?.backendMode || llmStatus.settings?.backendBinary || "",
          llmHardware: llmStatus.hardware || null,
          speechBackendMode: speechStatus.settings?.backendMode || speechStatus.backendMode || "",
          ttsBackendMode: ttsStatus.settings?.backendMode || ttsStatus.backendMode || "",
        });
        
        if (llmStatus.ready) {
          setActiveLlmModel(llmStatus.settings?.model || null);
          setLlmRunning(true);
        } else {
          setActiveLlmModel(null);
          setLlmRunning(false);
        }
        if (speechStatus.ready) {
          setActiveSpeechModel(speechStatus.settings?.model || null);
          setSpeechRunning(true);
        } else {
          setActiveSpeechModel(null);
          setSpeechRunning(false);
        }
        if (ttsStatus.ready) {
          setActiveTtsModel(ttsStatus.settings?.model || null);
          setTtsRunning(true);
        } else {
          setActiveTtsModel(null);
          setTtsRunning(false);
        }
      } catch (_) {}
    };

    updateBackendInfo();
    const interval = setInterval(updateBackendInfo, 2000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [serverRunning, loadingModelId]);

  const checkActiveDownload = async () => {
    try {
      const status = await getDownloadProgress();
      if (status.active && status.filename) {
        startProgressPolling(status.filename);
      }
    } catch (e) {
      console.error("Check active download failed:", e);
    }
  };

  const downloadByUrl = async (url, expectedFilename, companion = null, options = {}) => {
    if (downloadingModelId) return;
    // Allow an explicit model kind (needed when a pasted Hugging Face link
    // resolves to a type other than the currently open tab).
    const kind = options.kind || activeModelType;
    const verification = kind === "text" && options.sha256
      ? { sha256: options.sha256, sizeBytes: options.sizeBytes || 0 }
      : null;

    if (!options.skipExistingConfirm && allModelNames.includes(expectedFilename)) {
      if (!(await showConfirm({
        title: "Overwrite Model?",
        message: `"${expectedFilename}" is already downloaded. Do you want to download and overwrite it?`,
        confirmLabel: "Overwrite",
      }))) {
        return;
      }
    }

    const isTauriDesktop = typeof window !== "undefined" && window.__TAURI_INTERNALS__ !== undefined;

    if (!isTauriDesktop && !isLocalServerMode()) {
      showAlert({ title: "Server Required", message: "Model download requires the local server.", danger: true });
      return;
    }

    try {
      pendingCompanionDownloadRef.current = companion;
      failedDownloadRef.current = { url, filename: expectedFilename, companion, options: { ...options, kind } };
      setFailedDownload(null);
      let res;
      if (kind === "image") {
        res = await downloadModel(url);
      } else if (kind === "text") {
        res = await downloadLlmModel(url, expectedFilename, companion, verification);
      } else if (kind === "speech") {
        res = await downloadSpeechModel(url, expectedFilename);
      } else {
        res = await downloadTtsModel(url, expectedFilename);
      }
      if (res && res.ok) {
        if (!companion && res.projectorUrl && res.projectorFilename) {
          pendingCompanionDownloadRef.current = {
            url: res.projectorUrl,
            filename: res.projectorFilename,
          };
        }
        startProgressPolling(expectedFilename);
      } else {
        pendingCompanionDownloadRef.current = null;
        setFailedDownload({ filename: expectedFilename, code: res.code || "", error: res.error || "Unknown error" });
        showAlert({ title: tr("Download failed"), message: downloadFailureText(res), danger: true });
      }
    } catch (err) {
      pendingCompanionDownloadRef.current = null;
      setFailedDownload({ filename: expectedFilename, code: err.code || "", error: err.message || String(err) });
      showAlert({ title: tr("Download failed"), message: downloadFailureText(err), danger: true });
    }
  };

  const handlePauseDownload = async () => {
    const result = await pauseModelDownload();
    if (result.ok) setDownloadPaused(true);
  };

  const handleResumeDownload = async () => {
    const result = await resumeModelDownload();
    if (result.ok) setDownloadPaused(false);
  };

  const renderDownloadControls = () => (
    <div className="download-controls">
      {downloadPaused ? (
        <button type="button" onClick={handleResumeDownload}>
          <Play size={12} /> {tr("Resume")}
        </button>
      ) : (
        <button type="button" onClick={handlePauseDownload}>
          <Pause size={12} /> {tr("Pause")}
        </button>
      )}
      <button type="button" className="danger" onClick={handleCancelDownload}>
        <X size={12} /> {tr("Cancel")}
      </button>
    </div>
  );

  const startProgressPolling = (modelId) => {
    setDownloadingModelId(modelId);
    setDownloadPaused(false);
    
    const interval = setInterval(async () => {
      try {
        const status = await getDownloadProgress();
        if (status.active || status.paused) {
          setDownloadPaused(Boolean(status.paused));
          setDownloadProgress(status.progress === -1 ? 0 : status.progress);
          setDownloadSpeed(status.paused ? tr("Paused — the partial file is kept") : describeDownload(status));
        } else {
          clearInterval(interval);
          setDownloadingModelId(null);
          if (status.error) {
            if (!String(status.error).toLowerCase().includes("cancelled")) {
              const failure = { filename: status.filename || modelId, code: status.code || "", error: status.error };
              setFailedDownload(failure);
              showAlert({ title: tr("Download failed"), message: downloadFailureText(failure), danger: true });
            }
          } else {
            setFailedDownload(null);
            failedDownloadRef.current = null;
            if (status.verified) {
              setLastVerifiedDownload({
                filename: status.filename || modelId,
                bytes: status.bytes || status.downloadedBytes || 0,
                sha256: status.actualSha256 || status.expectedSha256 || "",
              });
            }
            fetchModels();
            const companion = pendingCompanionDownloadRef.current;
            pendingCompanionDownloadRef.current = null;
            if (companion?.url && companion?.filename && !allModelNames.includes(companion.filename)) {
              setTimeout(() => {
                downloadByUrl(
                  companion.url,
                  companion.filename,
                  null,
                  { skipExistingConfirm: true }
                );
              }, 500);
            }
          }
        }
      } catch (e) {
        console.error("Polling error:", e);
      }
    }, 1000);
  };

  const downloadFailureText = (failure) => {
    if (!failure) return "";
    const code = String(failure.code || "");
    if (code === "SHA256_MISMATCH") return tr("The downloaded file is corrupt (SHA-256 mismatch) and was removed. Try again.");
    if (code === "SIZE_MISMATCH") return tr("The downloaded file is truncated: its size does not match the expected size. It was removed.");
    if (code === "DISK_FULL" || code === "ENOSPC") return tr("Not enough free disk space for this download. Free some space, then try again.");
    if (code === "MODEL_CORRUPTED") return tr("The model file is damaged and must be downloaded again.");
    return failure.error || tr("Unknown error");
  };

  const handleRetryDownload = () => {
    const request = failedDownloadRef.current;
    if (!request || downloadingModelId) return;
    setFailedDownload(null);
    downloadByUrl(request.url, request.filename, request.companion, request.options);
  };

  const handleUrlDownloadSubmit = async (e) => {
    e.preventDefault();
    const rawUrl = downloadUrl.trim();
    if (!rawUrl) return;

    let modelName = activeModelType === "image" ? "model.safetensors" : activeModelType === "text" ? "model.gguf" : activeModelType === "speech" ? "model.bin" : "model.json";
    try {
      const parsed = new URL(rawUrl);
      modelName = parsed.pathname.split("/").pop() || modelName;
    } catch (_) {
      showAlert({ title: "Invalid URL", message: "Please provide a valid HTTP/HTTPS link.", danger: true });
      return;
    }

    // Direct Hugging Face file link (/resolve/) goes through the smart importer,
    // which detects the model kind and saves it into the right folder.
    if (/huggingface\.co\/.*\/resolve\//i.test(rawUrl)) {
      try {
        const res = await importFromHuggingFace(rawUrl);
        const task = res.task || {};
        setHfImportTasks((prev) => [task, ...(prev || [])]);
        if (task.kind) setActiveModelType(task.kind);
        showAlert({
          title: "Hugging Face Import Started",
          message: `Downloading ${task.filename || modelName} as a ${task.kind || "text"} model. Watch the Model Manager list for it to appear.`,
        });
      } catch (err) {
        showAlert({ title: "Import Failed", message: err.message || String(err), danger: true });
      }
      setDownloadUrl("");
      return;
    }

    // Hugging Face *page* or blob link: resolve it to the best model file(s),
    // then download them. This lets you paste a model page and grab the model.
    let parsedUrl;
    try {
      parsedUrl = new URL(rawUrl);
    } catch (_) {
      parsedUrl = null;
    }
    const isHfHost = parsedUrl && /(?:^|\.)(?:huggingface\.co|hf\.co)$/i.test(parsedUrl.hostname.replace(/^www\./i, ""));
    if (isHfHost) {
      try {
        const resolved = await resolveHuggingFaceLink(rawUrl);
        if (!resolved.files || resolved.files.length === 0) {
          showAlert({ title: "Cannot Resolve", message: "Could not find a downloadable model in that link.", danger: true });
          setDownloadUrl("");
          return;
        }
        setActiveModelType(resolved.kind);
        showAlert({
          title: "Model Resolved",
          message: `${resolved.files.length} model file${resolved.files.length > 1 ? "s" : ""} found. Downloading ${resolved.files.map((f) => f.filename).join(", ")}.`,
        });
        // Download each resolved file, waiting for the previous one to finish so
        // the single-download progress box reads correctly.
        for (const file of resolved.files) {
          await downloadByUrl(file.url, file.filename, null, {
            kind: resolved.kind,
            skipExistingConfirm: false,
          });
          await new Promise((resolveWait) => {
            const iv = setInterval(async () => {
              try {
                const st = await getDownloadProgress();
                if (!st.active || (st.active && st.filename !== file.filename)) {
                  clearInterval(iv);
                  resolveWait();
                }
              } catch (_) {}
            }, 900);
            const safety = setTimeout(() => { clearInterval(iv); resolveWait(); }, 540000);
            if (typeof safety.unref === "function") safety.unref();
          });
        }
      } catch (err) {
        showAlert({ title: "Could Not Resolve Link", message: err.message || String(err), danger: true });
      }
      setDownloadUrl("");
      return;
    }

    await downloadByUrl(rawUrl, modelName);
    setDownloadUrl("");
  };

  const handleLibraryDownload = async (model) => {
    if (downloadingModelId) return;

    if (activeModelType === "speech") {
      const confirmed = await showConfirm({
        title: "Download Speech Model?",
        message: `Download "${model.name}" (${model.size || model.approxSize})?`,
        confirmLabel: "Download",
      });
      if (confirmed) {
        await downloadByUrl(model.url, model.filename);
      }
      return;
    }

    if (activeModelType === "tts") {
      const confirmed = await showConfirm({
        title: "Download TTS Model?",
        message: `Install "${model.name}"? Kokoro model files are cached on first generation.`,
        confirmLabel: "Install",
      });
      if (confirmed) {
        await downloadByUrl(model.id || model.url, model.filename);
      }
      return;
    }

    if (model.backendType === "openvino-npu") {
      const confirmed = await showConfirm({
        title: "Download OpenVINO Model?",
        message: `Download "${model.name}" (~${model.approxSize})? OpenVINO models are downloaded folder-by-folder via python script.`,
        confirmLabel: "Download",
      });
      if (!confirmed) return;
      try {
        await downloadOpenVinoModel(model.id);
        startProgressPolling(model.name);
      } catch (err) {
        showAlert({ title: "Download Failed", message: err.message, danger: true });
      }
      return;
    }

    const hasMainModel = modelNames.includes(model.filename);
    const hasProjector = !model.projectorFilename || allModelNames.includes(model.projectorFilename);
    if (hasMainModel && model.projectorUrl && model.projectorFilename && !hasProjector) {
      const confirmed = await showConfirm({
        title: "Download Vision Projector?",
        message: `"${model.name}" is downloaded, but image input needs the matching projector file (${model.projectorFilename}). Download it now?`,
        confirmLabel: "Download Projector",
      });
      if (confirmed) {
        await downloadByUrl(model.projectorUrl, model.projectorFilename, null, { skipExistingConfirm: true });
      }
      return;
    }

    const confirmed = await showConfirm({
      title: "Download Model?",
      message: model.projectorUrl
        ? `Download "${model.name}" (~${model.approxSize}) and its required vision projector?`
        : `Download "${model.name}" (~${model.approxSize})?`,
      confirmLabel: "Download",
    });
    if (confirmed) {
      await downloadByUrl(
        model.url,
        model.filename,
        model.projectorUrl && model.projectorFilename
          ? { url: model.projectorUrl, filename: model.projectorFilename }
          : null,
        { sha256: model.sha256, sizeBytes: model.sizeBytes }
      );
    }
  };

  // Qwen abliterated catalog: size card + selectable quantization.
  const qwenVariantFor = (modelSize) => {
    const chosen = (modelSize.variants || []).find((item) => item.quant === qwenQuants[modelSize.id]);
    return chosen || defaultVariantForSize(modelSize);
  };

  const handleQwenDownload = async (modelSize, modelVariant) => {
    const target = downloadForVariant(modelSize, modelVariant);
    if (!target) {
      showAlert({ title: "Download Unavailable", message: "This catalog entry has no downloadable file.", danger: true });
      return;
    }
    const confirmed = await showConfirm({
      title: "Download Qwen Model?",
      message: `Download ${modelSize.params} (${modelVariant.quant}, ${modelVariant.sizeLabel})? Plan for about ${modelVariant.minRamGb} GB of free RAM/VRAM (${modelVariant.recommendedRamGb} GB recommended for comfortable context).`,
      confirmLabel: "Download",
    });
    if (!confirmed) return;
    await downloadByUrl(target.url, target.filename);
  };

  const qwenKeyOf = (modelSize, modelVariant) => `qwen:${modelSize.id}:${modelVariant.quant}`;

  const toggleQwenSelection = (modelSize, modelVariant) => {
    const key = qwenKeyOf(modelSize, modelVariant);
    setSelectedQwenKeys((current) => (
      current.includes(key) ? current.filter((entry) => entry !== key) : [...current, key]
    ));
  };

  // Ticked Qwen sizes become normal queue items, so they download through the
  // same parallel batch as the library (text models land in the llama.cpp folder).
  const buildQwenQueueItems = () => {
    const items = [];
    for (const family of ABLITERATED_MODEL_FAMILIES) {
      for (const modelSize of family.sizes) {
        const chosen = qwenVariantFor(modelSize);
        if (!chosen) continue;
        const key = qwenKeyOf(modelSize, chosen);
        if (!selectedQwenKeys.includes(key)) continue;
        if (allModelNames.includes(chosen.filename)) continue;
        const target = downloadForVariant(modelSize, chosen);
        if (!target) continue;
        items.push({
          key,
          name: `${family.shortLabel || family.label} ${modelSize.params} · ${chosen.quant}`,
          filename: target.filename,
          url: target.url,
          id: null,
        });
      }
    }
    return items;
  };

  const selectAllQwenSizes = () => {
    const keys = [];
    for (const family of ABLITERATED_MODEL_FAMILIES) {
      for (const modelSize of family.sizes) {
        const chosen = qwenVariantFor(modelSize);
        if (!chosen || allModelNames.includes(chosen.filename)) continue;
        keys.push(qwenKeyOf(modelSize, chosen));
      }
    }
    setSelectedQwenKeys(keys);
  };

  const handleCancelDownload = async () => {
    try {
      await cancelModelDownload();
      setDownloadPaused(false);
      setDownloadingModelId(null);
      setDownloadProgress(0);
      setDownloadSpeed("");
    } catch (err) {
      console.error(err);
    }
  };

  // ── Batch download queue (multi-model selection) ────────────────────────────
  const queueRunningRef = React.useRef(false);
  const parallelPollRef = React.useRef(null);
  const batchEnabled = plugins?.batchDownloader?.enabled !== false;
  // Image and text models stream nicely in parallel; speech/tts stay sequential.
  const canRunParallelBatch = batchEnabled && (activeModelType === "image" || activeModelType === "text");

  const libraryKeyOf = (model) => `${model.id || model.filename}:${model.url || ""}`;

  const toggleLibrarySelection = (model) => {
    const key = libraryKeyOf(model);
    setSelectedKeys((current) => (
      current.includes(key) ? current.filter((k) => k !== key) : [...current, key]
    ));
  };

  const updateQueueItem = (key, patch) => {
    setQueueItems((current) => current.map((item) => item.key === key ? { ...item, ...patch } : item));
  };

  // Wait for the single server-side download to finish, mirroring its progress
  // onto the queue item. Resolves { ok } when the download completes or is cancelled.
  const pollQueueItem = (item) => new Promise((resolve) => {
    let checks = 0;
    const interval = setInterval(async () => {
      checks += 1;
      try {
        const status = await getDownloadProgress();
        if (status.active && status.filename === item.filename) {
          updateQueueItem(item.key, {
            progress: status.progress === -1 ? 0 : status.progress,
            speed: describeDownload(status),
          });
        } else if (!status.active || (status.active && status.filename !== item.filename)) {
          // Our download finished (idle) or the next queue item already started.
          clearInterval(interval);
          if (status.error && !String(status.error).toLowerCase().includes("cancelled")) {
            resolve({ ok: false, error: status.error });
          } else {
            resolve({ ok: true });
          }
        }
      } catch (_) {}
      // Safety valve: never let a queue item poll forever.
      if (checks > 600) {
        clearInterval(interval);
        resolve({ ok: true });
      }
    }, 1000);
  });

  const downloadQueueItem = async (item) => {
    updateQueueItem(item.key, { status: "downloading", progress: 0, speed: "", error: "" });
    setDownloadingModelId(item.filename);
    try {
      let res;
      if (activeModelType === "image") {
        res = await downloadModel(item.url);
      } else if (activeModelType === "text") {
        res = await downloadLlmModel(item.url, item.filename, null);
      } else if (activeModelType === "speech") {
        res = await downloadSpeechModel(item.url, item.filename);
      } else {
        res = await downloadTtsModel(item.url, item.filename);
      }
      if (!res || !res.ok) {
        updateQueueItem(item.key, { status: "error", error: res?.error || "Download failed to start" });
        setDownloadingModelId(null);
        return;
      }
      const result = await pollQueueItem(item);
      setDownloadingModelId(null);
      if (result.ok) {
        if (queueRunningRef.current) {
          updateQueueItem(item.key, { status: "done", progress: 100, speed: "Complete" });
        } else {
          updateQueueItem(item.key, { status: "cancelled", speed: "" });
        }
      } else {
        updateQueueItem(item.key, { status: "error", error: result.error || "Download failed" });
      }
    } catch (err) {
      setDownloadingModelId(null);
      updateQueueItem(item.key, { status: "error", error: err.message || String(err) });
    }
  };

  const buildQueueFromSelection = () => {
    // Qwen abliterated sizes are queued exactly like library text models.
    const items = [...buildQwenQueueItems()];
    for (const section of visibleModelLibrary) {
      for (const model of section.items) {
        const key = libraryKeyOf(model);
        if (!selectedKeys.includes(key)) continue;
        if (!allModelNames.includes(model.filename)) {
          items.push({
            key,
            name: model.name,
            filename: model.filename,
            url: model.id || model.url,
            id: model.id || null,
          });
        }
        // Vision models need a matching projector file to see images.
        if (model.projectorUrl && model.projectorFilename && !allModelNames.includes(model.projectorFilename)) {
          items.push({
            key: `${key}:projector`,
            name: `${model.name} (vision projector)`,
            filename: model.projectorFilename,
            url: model.projectorUrl,
            id: null,
            projector: true,
          });
        }
      }
    }
    return items;
  };

  // Poll a parallel server-side batch, mirroring each file's progress onto its
  // queue item. Resolves true when the batch finishes, false if it was cancelled.
  const pollParallelQueue = (items) => new Promise((resolve) => {
    const tick = async () => {
      if (!queueRunningRef.current) {
        if (parallelPollRef.current) { clearInterval(parallelPollRef.current); parallelPollRef.current = null; }
        resolve(false);
        return;
      }
      try {
        const progress = await getParallelBatchProgress();
        const stateMap = new Map((progress.items || []).map((st) => [st.filename, st]));
        setQueueItems((current) => current.map((item) => {
          const st = stateMap.get(item.filename);
          if (!st) return item;
          let status;
          if (st.active) status = "downloading";
          else if (st.error && String(st.error).toLowerCase().includes("cancelled")) status = "cancelled";
          else if (st.error) status = "error";
          else status = "done";
          return {
            ...item,
            status,
            progress: st.progress === -1 ? 0 : st.progress,
            speed: status === "downloading" ? describeDownload(st) : (status === "done" ? "Complete" : ""),
            error: status === "error" ? st.error : "",
          };
        }));
        if (!progress.running) {
          if (parallelPollRef.current) { clearInterval(parallelPollRef.current); parallelPollRef.current = null; }
          resolve(!progress.cancelled);
        }
      } catch (err) {
        console.warn("Parallel batch poll error:", err);
      }
    };
    tick();
    parallelPollRef.current = setInterval(tick, 900);
  });

  // Start the server-side parallel batch and follow it to completion.
  const runParallelQueue = async (items) => {
    setQueueRunning(true);
    queueRunningRef.current = true;
    try {
      const res = await startParallelBatchDownload(
        items.map((item) => ({ filename: item.filename, url: item.url })),
        activeModelType // "image" | "text"
      );
      if (!res.ok) {
        queueRunningRef.current = false;
        setQueueRunning(false);
        setQueueItems((current) => current.map((item) => ({ ...item, status: "error", error: res.error || "Could not start the batch." })));
        showAlert({ title: "Batch Failed", message: res.error || "Could not start the batch.", danger: true });
        return;
      }
      const finished = await pollParallelQueue(items);
      if (finished) {
        showAlert({
          title: "Batch Download Finished",
          message: "All selected models have been processed — image/text models downloaded in parallel automatically. See the queue panel for per-model results.",
        });
      }
    } catch (err) {
      setQueueItems((current) => current.map((item) => (
        item.status === "pending" || item.status === "downloading"
          ? { ...item, status: "error", error: err.message || String(err) }
          : item
      )));
      showAlert({ title: "Batch Failed", message: err.message || String(err), danger: true });
    } finally {
      queueRunningRef.current = false;
      setQueueRunning(false);
      setDownloadingModelId(null);
      await fetchModels();
    }
  };

  const startBatchQueue = async () => {
    if (queueRunning) return;
    const seenFilenames = new Set();
    const items = buildQueueFromSelection()
      .filter((item) => {
        if (seenFilenames.has(item.filename)) return false;
        seenFilenames.add(item.filename);
        return true;
      })
      .map((item) => ({
        ...item,
        status: "pending",
        progress: 0,
        speed: "",
        error: "",
      }));
    if (items.length === 0) {
      showAlert({ title: "Nothing to Download", message: "Every selected model is already downloaded. Clear the selection or pick new models." });
      setSelectedKeys([]);
      setSelectedQwenKeys([]);
      return;
    }
    setQueueItems(items);
    setSelectedKeys([]);
    setSelectedQwenKeys([]);

    if (canRunParallelBatch) {
      await runParallelQueue(items);
      return;
    }

    // Sequential fallback for speech / tts (server keeps those downloads simple).
    setQueueRunning(true);
    queueRunningRef.current = true;
    let cancelled = false;
    for (const item of items) {
      if (!queueRunningRef.current) { cancelled = true; break; }
      await downloadQueueItem(item);
    }
    queueRunningRef.current = false;
    setQueueRunning(false);
    setDownloadingModelId(null);
    await fetchModels();
    if (!cancelled) {
      showAlert({ title: "Batch Download Finished", message: "All selected models have been processed. See the queue panel for per-model results." });
    }
  };

  const cancelBatchQueue = async () => {
    queueRunningRef.current = false;
    if (canRunParallelBatch) {
      try { await cancelParallelBatchDownload(); } catch (err) { console.warn("Cancel parallel batch failed:", err); }
      if (parallelPollRef.current) { clearInterval(parallelPollRef.current); parallelPollRef.current = null; }
    } else {
      try { await cancelModelDownload(); } catch (err) { console.warn("Cancel batch download failed:", err); }
    }
    setDownloadingModelId(null);
    setQueueItems((current) => current.map((item) => (
      item.status === "pending" || item.status === "downloading"
        ? { ...item, status: "cancelled", speed: "" }
        : item
    )));
  };

  const clearQueue = () => {
    setQueueItems([]);
    setSelectedKeys([]);
    setQueueRunning(false);
    queueRunningRef.current = false;
    if (parallelPollRef.current) { clearInterval(parallelPollRef.current); parallelPollRef.current = null; }
    setDownloadingModelId(null);
  };

  const checkVramAndLoad = async (modelId, options = {}) => {
    if (!options.skipActiveGuard && blockLoadIfOtherRuntimeActive(modelId, "image")) {
      return;
    }

    const modelInfo = getLocalModelInfo(modelId);
    if (!modelInfo) {
      await performLoadModel(modelId);
      return;
    }

    const isOpenVinoSelected = constraints.backendType === "openvino-npu";
    const isOpenVinoModel = modelInfo.backendType === "openvino-npu";
    const isCoreMLModel = modelInfo.format === "CoreML" || modelInfo.backendType === "apple-npu";
    const isStandardWeights = /\.(safetensors|ckpt|gguf)$/i.test(modelId) || (!isOpenVinoModel && !isCoreMLModel);
    if (isOpenVinoSelected && isStandardWeights) {
      const gpuBackend = backendOptions?.options?.find((backend) =>
        ["vulkan", "cuda", "rocm", "metal"].includes(backend.id)
      );
      const cpuBackend = backendOptions?.options?.find((backend) => backend.id === "cpu");
      const targetBackend = gpuBackend || cpuBackend;

      if (!targetBackend) {
        await showAlert({
          title: "Switch Backend Required",
          message: `"${modelId}" is a standard weights file. OpenVINO NPU can only load downloaded OpenVINO model folders, and no GPU or CPU backend is currently installed.`,
          danger: true,
        });
        return;
      }

      const confirmed = await showConfirm({
        title: "Switch Accelerator?",
        message: `"${modelId}" cannot load on OpenVINO NPU. Switch to ${targetBackend.label} and load it there?`,
        confirmLabel: `Switch to ${targetBackend.label}`,
        cancelLabel: "Cancel",
      });
      if (!confirmed) return;

      const nextConstraints = {
        ...constraints,
        backendType: targetBackend.id,
        useGpu: targetBackend.id !== "cpu",
      };
      setConstraints(nextConstraints);
      await performLoadModel(modelId, nextConstraints);
      return;
    }

    const totalSizeBytes = Number(modelInfo.sizeBytes) || 0;
    if (totalSizeBytes <= 0) {
      await performLoadModel(modelId);
      return;
    }

    const freeVramGb = Number(telemetry.vram_total_gb - telemetry.vram_used_gb) || 0;
    const modelSizeGb = totalSizeBytes / (1024 ** 3);
    const hasNvidiaGpu = Boolean(telemetry.gpu_name && telemetry.gpu_name.toLowerCase().includes("nvidia"));
    
    const isCpuOnlyBackend = constraints.backendType === "cpu" || constraints.useGpu === false;

    if (hasNvidiaGpu && !isCpuOnlyBackend && modelInfo.backendType !== "openvino-npu" && modelInfo.format !== "CoreML") {
      const safetyMarginGb = 0.8;
      if (modelSizeGb + safetyMarginGb > freeVramGb) {
        setVramWarning({
          modelId,
          modelSizeGb,
          freeVramGb,
          totalVramGb: telemetry.vram_total_gb,
        });
        return;
      }
    }
    await performLoadModel(modelId);
  };

  const loadTextModel = async (modelId) => {
    const modelInfo = getLocalModelInfo(modelId) || { filename: modelId };
    const context = contextForModel(modelInfo);
    const maxContext = Number(modelInfo.maxContext) || 0;
    if (maxContext > 0 && context > maxContext) {
      showAlert({
        title: tr("Context window not supported"),
        message: `${modelId} ${tr("supports at most")} ${maxContext} ${tr("tokens of context.")} ${tr("Choose")} ${maxContext} ${tr("or less.")}`,
        danger: true,
      });
      return;
    }
    setLoadingModelId(modelId);
    setLocalTestResult(null);
    setModelLoadProgress({
      progress: 40,
      phase: "Starting llama.cpp server...",
      speed: "",
      current: 0,
      total: 0,
      model: modelId,
      backendMode: "",
      backendBinary: "",
      device: "",
    });
    try {
      const cores = textSettings?.threads || specs?.cpu_cores_physical || 4;
      await startLlm(modelId, {
        threads: cores,
        contextSize: context,
        gpuLayers: -1,
        preferredBackend: textSettings?.preferredBackend
      });
      setActiveLlmModel(modelId);
      setLlmRunning(true);
    } catch (err) {
      if (err.code === "MODEL_CORRUPTED") {
        showAlert({
          title: "Model File Damaged",
          message: err.message,
          danger: true,
        });
      } else {
        showAlert({ title: "Model Load Failed", message: err.message || String(err), danger: true });
      }
    } finally {
      setModelLoadProgress(null);
      setLoadingModelId(null);
    }
  };

  const handleTestLocalModel = async () => {
    if (isTestingLocal) return;
    setIsTestingLocal(true);
    setLocalTestResult(null);
    try {
      const result = await testLocalLlm();
      if (!result || !result.ok) throw new Error(result?.error || "The local model test failed.");
      setLocalTestResult(result);
    } catch (err) {
      showAlert({ title: "Local Model Test Failed", message: err.message || String(err), danger: true });
    } finally {
      setIsTestingLocal(false);
    }
  };

  const handleVerifyModelHash = async (filename) => {
    if (verifyingModelId) return;
    setVerifyingModelId(filename);
    try {
      const verification = await verifyLlmModel(filename);
      setHashChecks((current) => ({
        ...current,
        [filename]: { ok: true, sha256: verification.sha256, bytes: verification.bytes, at: verification.verifiedAt, baselineCreated: verification.baselineCreated === true },
      }));
      await fetchModels();
      const hashLines = String(verification.sha256 || "").replace(/(.{32})/g, "$1\n").trim();
      showAlert({
        title: tr("Hash verified"),
        message: `${filename}\n${formatBytes(verification.bytes)}\nSHA-256:\n${hashLines}${verification.baselineCreated ? `\n${tr("First checksum recorded for this file.")}` : ""}`,
      });
    } catch (err) {
      setHashChecks((current) => ({
        ...current,
        [filename]: { ok: false, error: err.message || String(err) },
      }));
      showAlert({ title: tr("Hash check failed"), message: `${filename}\n${err.message || String(err)}`, danger: true });
    } finally {
      setVerifyingModelId(null);
    }
  };

  const handleMeasureModel = async (modelId) => {
    if (benchmarkModelId) return;
    setBenchmarkModelId(modelId);
    try {
      const result = await benchmarkLlm(modelId, { includeCpu: true, contextSize: 2048 });
      if (!result?.winner) throw new Error(result?.results?.find((item) => item.error)?.error || "No backend returned timing data.");
      await fetchModels();
      const speed = Number(result.winner.predicted_per_second || 0).toFixed(2);
      const memory = result.winner.memoryBytes ? formatBytes(result.winner.memoryBytes) : "not reported";
      showAlert({
        title: "Speed measured",
        message: `${modelId}\n${speed} tokens/s this run · RAM ${memory} · ${result.winner.backendMode || result.winner.backendKey}\nSaved to the model's history. The card shows the average.`,
      });
    } catch (err) {
      showAlert({ title: "Measurement Failed", message: err.message || String(err), danger: true });
    } finally {
      setBenchmarkModelId(null);
    }
  };

  const loadSpeechModel = async (modelId) => {
    setLoadingModelId(modelId);
    setModelLoadProgress({
      progress: 30,
      phase: "Starting whisper.cpp speech runtime...",
      speed: "",
      current: 0,
      total: 0,
      model: modelId,
      backendMode: "",
      backendBinary: "",
      device: "",
    });
    try {
      await startSpeech(modelId, { threads: textSettings?.threads || specs?.cpu_cores_physical || 4 });
      setActiveSpeechModel(modelId);
      setSpeechRunning(true);
    } catch (err) {
      showAlert({ title: "Speech Model Load Failed", message: err.message || String(err), danger: true });
    } finally {
      setModelLoadProgress(null);
      setLoadingModelId(null);
    }
  };

  const loadTtsModel = async (modelId) => {
    setLoadingModelId(modelId);
    setModelLoadProgress({
      progress: 30,
      phase: "Starting Kokoro ONNX TTS runtime...",
      speed: "",
      current: 0,
      total: 0,
      model: modelId,
      backendMode: "",
      backendBinary: "",
      device: "",
    });
    try {
      await startTts(modelId);
      setActiveTtsModel(modelId);
      setTtsRunning(true);
    } catch (err) {
      showAlert({ title: "TTS Model Load Failed", message: err.message || String(err), danger: true });
    } finally {
      setModelLoadProgress(null);
      setLoadingModelId(null);
    }
  };

  const handleLoadModel = async (modelId) => {
    if (blockLoadIfOtherRuntimeActive(modelId, activeModelType)) {
      return;
    }

    if (activeModelType === "image") {
      await checkVramAndLoad(modelId);
    } else if (activeModelType === "text") {
      await loadTextModel(modelId);
    } else if (activeModelType === "speech") {
      await loadSpeechModel(modelId);
    } else {
      await loadTtsModel(modelId);
    }
  };

  const performLoadModel = async (modelId, forcedConstraints = null) => {
    const isTauriDesktop = typeof window !== "undefined" && window.__TAURI_INTERNALS__ !== undefined;
    const backendStatus = await getBackendStatus();
    const backendPort = backendStatus?.port || 8080;
    
    if (!isTauriDesktop && !isLocalServerMode()) {
      const isAlreadyRunning = await pingServer();
      const modelInfo = getLocalModelInfo(modelId);
      const isOpenVinoModel = modelInfo?.backendType === "openvino-npu";
      const cmd = isOpenVinoModel
        ? `Run the platform launcher and load "${modelId}" from Model Manager on a configured Intel NPU machine.`
        : `.\\backend\\win\\vulkan\\sd-vulkan.exe --listen-port ${backendPort} --model .\\models\\${modelId} --threads 8`;
      
      if (isAlreadyRunning) {
        if (await showConfirm({ title: "Web Browser Mode", message: `To load "${modelId}" on the active GPU server, restart your terminal backend with:\n\n${cmd}\n\nUpdate the UI status anyway?`, confirmLabel: "Update UI" })) {
          setActiveModel(modelId);
          setServerRunning(true);
        }
      } else {
        if (await showConfirm({ title: "Backend Not Running", message: `C++ backend server is not running on port ${backendPort}.\n\nTo run locally, start:\n\n${cmd}\n\nProceed in Simulation Mode instead?`, confirmLabel: "Proceed" })) {
          setActiveModel(modelId);
          setServerRunning(false);
        }
      }
      return;
    }

    cancelLoadRef.current = false;
    setLoadingModelId(modelId);
    setModelLoadProgress({
      progress: 0,
      phase: "Starting backend...",
      speed: "",
      current: 0,
      total: 0,
      model: modelId,
      backendMode: "",
      backendBinary: "",
      device: "",
    });
    try {
      const modelInfo = getLocalModelInfo(modelId);
      const isCoreMLModel = modelInfo?.format === "CoreML" || modelInfo?.backendType === "apple-npu";
      const activeConstraints = forcedConstraints || constraints;
      const loadConstraints = isCoreMLModel
        ? {
            ...activeConstraints,
            backendType: "apple-npu",
            useGpu: true,
            width: 512,
            height: 512,
            steps: activeConstraints.steps || 20,
            cfgScale: Number(activeConstraints.cfgScale) > 1 ? activeConstraints.cfgScale : 7,
          }
        : modelInfo?.backendType === "openvino-npu"
        ? {
            ...activeConstraints,
            backendType: "openvino-npu",
            useGpu: true,
            width: activeConstraints.width >= 1024 ? 1024 : 512,
            height: activeConstraints.height >= 1024 ? 1024 : 512,
            steps: Math.max(1, Math.min(8, activeConstraints.steps || 4)),
            cfgScale: activeConstraints.cfgScale || 1,
          }
        : activeConstraints;
      
      const response = await startServer(modelId, loadConstraints);
      console.log(response);
      
      let isReady = false;
      let crashError = null;
      let readyStatus = null;
      const isOpenVinoModel = modelInfo?.backendType === "openvino-npu";
      const maxStartupPolls = (isOpenVinoModel || isCoreMLModel) ? 1200 : 240;
      for (let i = 0; i < maxStartupPolls; i++) {
        if (cancelLoadRef.current) {
          crashError = "Model load cancelled by the user.";
          break;
        }
        const status = await getBackendStatus();
        if (status.loading) {
          setModelLoadProgress({
            progress: status.loading.progress || 0,
            phase: status.loading.phase || "Loading model...",
            speed: status.loading.speed || "",
            current: status.loading.current || 0,
            total: status.loading.total || 0,
            model: status.loading.model || modelId,
            backendMode: status.loading.backendMode || status.settings?.backendMode || "",
            backendBinary: status.loading.backendBinary || status.settings?.backendBinary || "",
            device: status.loading.device || status.settings?.backendDevice || "",
          });
        }
        if (status.ready) {
          isReady = true;
          readyStatus = status;
          break;
        }
        if (status.error) {
          crashError = status.error;
          break;
        }
        if (!status.running && !status.loading?.active && i > 3) {
          crashError = "The backend process terminated immediately on startup.";
          break;
        }
        await new Promise((r) => setTimeout(r, 500));
      }

      if (isReady) {
        const loadedModelId = readyStatus?.settings?.backendType === "openvino-npu"
          ? (readyStatus.settings.model || readyStatus.loading?.model || modelId)
          : modelId;
        setModelLoadProgress((prev) => ({
          ...(prev || {}),
          progress: 100,
          phase: "Model ready",
          speed: "",
          current: prev?.current || 0,
          total: prev?.total || 0,
          model: loadedModelId,
        }));
        setActiveModel(loadedModelId);
        setServerRunning(true);
      } else {
        throw new Error(crashError || `Model server failed to respond on port ${backendPort}.`);
      }
    } catch (e) {
      console.error("Failed to load model:", e);
      if (e.message !== "Model load cancelled by the user.") {
        showAlert({ title: "Model Load Failed", message: e.message || String(e), danger: true });
      }
    } finally {
      setTimeout(() => setModelLoadProgress(null), 800);
      setLoadingModelId(null);
    }
  };

  const handleUnloadThenLoad = async () => {
    const pendingLoad = pendingLoadModel;
    const nextModel = pendingLoad?.modelId;
    const targetType = pendingLoad?.targetType;
    setPendingLoadModel(null);
    await handleUnloadModel(pendingLoad?.activeRuntime);
    if (nextModel) {
      if (targetType === "image") {
        await checkVramAndLoad(nextModel, { skipActiveGuard: true });
      } else if (targetType === "text") {
        await loadTextModel(nextModel);
      } else if (targetType === "speech") {
        await loadSpeechModel(nextModel);
      } else if (targetType === "tts") {
        await loadTtsModel(nextModel);
      }
    }
  };

  const handleUnloadPendingOnly = async () => {
    const pendingLoad = pendingLoadModel;
    setPendingLoadModel(null);
    await handleUnloadModel(pendingLoad?.activeRuntime);
  };

  const handleUnloadModel = async (runtimeOverride = null) => {
    const runtime = runtimeOverride?.type ? runtimeOverride : getRuntimeForType(activeModelType);
    if (!runtime || isUnloading) return;

    if (runtime.type === "image") {
      if (isUnloading) return;
      setIsUnloading(true);
      setUnloadProgress({ progress: 10, phase: "Stopping backend process..." });

      const poll = setInterval(async () => {
        try {
          const status = await getBackendStatus();
          if (status.unloading?.active) {
            setUnloadProgress({
              progress: status.unloading.progress || 50,
              phase: status.unloading.phase || "Unloading model...",
            });
          } else {
            setUnloadProgress((prev) => ({
              progress: Math.min(95, prev.progress + 10),
              phase: prev.phase || "Unloading model...",
            }));
          }
        } catch (_) {}
      }, 300);

      try {
        await stopServer();
        setUnloadProgress({ progress: 100, phase: "Model unloaded" });
        setActiveModel(null);
        setPendingLoadModel(null);
        setServerRunning(false);
      } catch (e) {
        console.error(e);
        showAlert({ title: "Unload Failed", message: e.message || String(e), danger: true });
      } finally {
        clearInterval(poll);
        setTimeout(() => {
          setIsUnloading(false);
          setUnloadProgress({ progress: 0, phase: "" });
        }, 500);
      }
    } else if (runtime.type === "text") {
      setIsUnloading(true);
      setUnloadProgress({ progress: 50, phase: "Stopping llama.cpp backend process..." });
      try {
        await stopLlm();
        setActiveLlmModel(null);
        setLlmRunning(false);
      } catch (e) {
        showAlert({ title: "Unload Failed", message: e.message || String(e), danger: true });
      } finally {
        setIsUnloading(false);
        setUnloadProgress({ progress: 0, phase: "" });
      }
    } else if (runtime.type === "speech") {
      setIsUnloading(true);
      setUnloadProgress({ progress: 50, phase: "Stopping whisper.cpp speech runtime..." });
      try {
        await stopSpeech();
        setActiveSpeechModel(null);
        setSpeechRunning(false);
      } catch (e) {
        showAlert({ title: "Unload Failed", message: e.message || String(e), danger: true });
      } finally {
        setIsUnloading(false);
        setUnloadProgress({ progress: 0, phase: "" });
      }
    } else {
      setIsUnloading(true);
      setUnloadProgress({ progress: 50, phase: "Stopping Kokoro TTS runtime..." });
      try {
        await stopTts();
        setActiveTtsModel(null);
        setTtsRunning(false);
      } catch (e) {
        showAlert({ title: "Unload Failed", message: e.message || String(e), danger: true });
      } finally {
        setIsUnloading(false);
        setUnloadProgress({ progress: 0, phase: "" });
      }
    }
  };

  const deleteModelWithWarning = async (filename) => {
    const target = displayedLocalModels.find((model) => model.filename === filename);
    const sizeBytes = Number(target?.sizeBytes) || 0;
    const usedBy = Array.isArray(target?.usedBy) ? target.usedBy : [];
    const warning = usedBy.length > 0
      ? `\n\nWarning: ${usedBy.length} conversation${usedBy.length === 1 ? "" : "s"} used this model: ${usedBy.slice(0, 3).map((item) => item.title).join(", ")}${usedBy.length > 3 ? "…" : ""}. Their text stays, but they cannot use this model again.`
      : "";
    if (!(await showConfirm({
      title: usedBy.length > 0 ? "Delete a model in use?" : "Delete Model?",
      message: `Delete "${filename}" (${formatBytes(sizeBytes)}) from your drive? This frees that real size on disk.${warning}`,
      confirmLabel: usedBy.length > 0 ? "Delete anyway" : "Delete",
      danger: true,
    }))) return;
    try {
      let result = null;
      if (activeModelType === "image") {
        result = await deleteModel(filename);
        if (activeModel === filename) await handleUnloadModel();
      } else if (activeModelType === "text") {
        result = await deleteLlmModel(filename, usedBy.length > 0);
        if (activeLlmModel === filename) await handleUnloadModel();
      } else if (activeModelType === "speech") {
          result = await deleteSpeechModel(filename);
          if (activeSpeechModel === filename) {
            await handleUnloadModel();
          }
        } else {
          result = await deleteTtsModel(filename);
          if (activeTtsModel === filename) {
            await handleUnloadModel();
          }
        }
        await fetchModels();
        let before = result?.diskBefore || null;
        let after = result?.diskAfter || null;
        if (!after) {
          try {
            after = await getInstallCheck();
            before = before || after;
          } catch (_) {}
        }
        setSpaceReport({ filename, sizeBytes: Number(result?.sizeBytes) || sizeBytes, reclaimedBytes: Number(result?.reclaimedBytes) || Number(result?.sizeBytes) || sizeBytes, before, after });
    } catch (err) {
      if (err.code === "MODEL_IN_USE") {
        const forced = await showConfirm({
          title: "Model in use",
          message: err.message,
          confirmLabel: "Delete anyway",
          danger: true,
        });
        if (forced) {
          try {
            const result = await deleteLlmModel(filename, true);
            await fetchModels();
            setSpaceReport({ filename, sizeBytes: Number(result?.sizeBytes) || sizeBytes, reclaimedBytes: Number(result?.reclaimedBytes) || Number(result?.sizeBytes) || sizeBytes, before: result?.diskBefore || null, after: result?.diskAfter || null });
          } catch (forceErr) {
            showAlert({ title: "Delete Failed", message: forceErr.message || String(forceErr), danger: true });
          }
        }
        return;
      }
      console.error("Failed to delete model:", err);
      showAlert({ title: "Delete Failed", message: err.message || String(err), danger: true });
    }
  };

  const executeImport = async (sourcePath, displayName) => {
    setImportReport(null);
    const controller = new AbortController();
    setImportAbortController(controller);
    setImportProgress(0);
    setImportInfo({
      filename: displayName,
      speed: "0.0",
      eta: 0,
      status: "Initiating file copy..."
    });

    try {
      if (activeModelType === "image") {
        await importModelFile(sourcePath, (progressData) => {
          setImportProgress(Math.round(progressData.progress));
          setImportInfo({
            filename: progressData.filename,
            speed: progressData.speed_mb_s.toFixed(1),
            eta: Math.round(progressData.eta_secs),
            status: progressData.status
          });
        }, controller.signal);
      } else if (activeModelType === "text") {
        const result = await importLlmModel(sourcePath, (progressData) => {
          setImportProgress(Math.round(progressData.progress));
          setImportInfo({
            filename: progressData.filename,
            speed: progressData.speed_mb_s.toFixed(1),
            eta: Math.round(progressData.eta_secs),
            status: progressData.status
          });
        }, controller.signal);
        if (result?.model) setImportReport(result.model);
      } else if (activeModelType === "speech") {
        await importSpeechModel(sourcePath, (progressData) => {
          setImportProgress(Math.round(progressData.progress));
          setImportInfo({
            filename: progressData.filename,
            speed: progressData.speed_mb_s.toFixed(1),
            eta: Math.round(progressData.eta_secs),
            status: progressData.status
          });
        }, controller.signal);
      } else {
        await importTtsModel(sourcePath, (progressData) => {
          setImportProgress(Math.round(progressData.progress));
          setImportInfo({
            filename: progressData.filename,
            speed: progressData.speed_mb_s.toFixed(1),
            eta: Math.round(progressData.eta_secs),
            status: progressData.status
          });
        }, controller.signal);
      }

      await fetchModels();
    } catch (err) {
      console.error("Import failed:", err);
      if (err.name !== "AbortError") {
        showAlert({ title: "Import Failed", message: err.message || String(err), danger: true });
      }
    } finally {
      setImportProgress(null);
      setImportAbortController(null);
    }
  };

  const handleCancelImport = () => {
    if (importAbortController) {
      importAbortController.abort();
    }
  };

  const handleBenchmarkAll = async () => {
    if (allBenchmark.busy) return;
    setAllBenchmark({ busy: true, rows: [], error: "" });
    try {
      const result = await benchmarkAllLlmModels(allBenchmarkPrompt.trim());
      setAllBenchmark({ busy: false, rows: Array.isArray(result.rows) ? result.rows : [], error: "" });
      await fetchModels();
    } catch (err) {
      setAllBenchmark({ busy: false, rows: [], error: err.message || String(err) });
    }
  };

  const inspectPathImport = async (explicitPath = null) => {
    const target = String(explicitPath ?? pathImport.path).trim();
    if (!target || pathImport.busy) return;
    setPathImport((previous) => ({ ...previous, path: target, busy: "inspect", file: null, error: "" }));
    try {
      const file = await inspectLlmModelPath(target);
      setPathImport((previous) => ({
        ...previous,
        path: target,
        busy: "",
        file,
        mode: file.copyAllowed ? previous.mode : "link",
      }));
    } catch (err) {
      setPathImport((previous) => ({ ...previous, busy: "", file: null, error: err.message || String(err) }));
    }
  };

  const browsePathFolder = async (folderPath = "") => {
    setPathBrowser((previous) => ({ ...previous, open: true, loading: true, error: "" }));
    try {
      const listing = await browseLlmModelPath(folderPath);
      setPathBrowser({
        open: true,
        loading: false,
        path: listing.path || "",
        parent: listing.parent ?? null,
        roots: listing.roots || [],
        entries: listing.entries || [],
        error: "",
      });
    } catch (err) {
      setPathBrowser((previous) => ({ ...previous, open: true, loading: false, error: err.message || String(err) }));
    }
  };

  const pickBrowsedModel = (entry) => {
    setPathBrowser((previous) => ({ ...previous, open: false }));
    inspectPathImport(entry.path);
  };

  const runPathImport = async () => {
    if (!pathImport.file || pathImport.busy) return;
    const mode = pathImport.mode;
    if (mode === "copy" && !pathImport.file.copyAllowed) return;
    if (mode === "link" && !pathImport.file.linkAllowed) return;
    setPathImport((previous) => ({ ...previous, busy: "import", error: "" }));
    try {
      const result = await importLlmModelFromPath(pathImport.file.sourcePath, mode);
      setImportReport(result.model);
      setPathImport({ path: "", mode: "copy", busy: "", file: null, error: "" });
      await fetchModels();
      const importDone = result.model?.linked ? tr("was linked into the models folder.") : tr("was copied into the models folder.");
      showAlert({ title: tr("Model imported"), message: `${result.model?.filename || ""} ${importDone}`.trim() });
    } catch (err) {
      setPathImport((previous) => ({ ...previous, busy: "", error: err.message || String(err) }));
    }
  };

  const handleImportFile = (e) => {
    const file = e.target.files[0];
    if (file) {
      executeImport(file, file.name);
    }
    e.target.value = "";
  };

  const isUrlDownloading = Boolean(downloadingModelId);

  return (
    <div className="workspace-area model-manager-workspace">
      <div className="workspace-title-section">
        <h2 className="workspace-title">{tr("Model Manager")}</h2>
        <p className="workspace-subtitle">
          {tr("Manage local files and download recommended weights directly to your local models folder.")}
        </p>
      </div>

      {activeModelType === "text" && (
        <div className="model-library-hero">
          <div className="model-library-glow" aria-hidden="true" />
          <div className="model-library-hero-copy">
            <span className="model-library-eyebrow">{tr("ON THIS KEY")}</span>
            <h3>
              {displayedLocalModels.length === 0
                ? tr("Your library is empty")
                : `${displayedLocalModels.length} ${displayedLocalModels.length === 1 ? tr("model") : tr("models")} ${tr("ready to load")}`}
            </h3>
            <p>{tr("Files you import are hashed while they copy, so the list can prove what is on the key.")}</p>
          </div>
          <div className="model-library-hero-stats">
            <div>
              <strong>{formatBytes(displayedLocalModels.reduce((sum, model) => sum + (Number(model.sizeBytes) || 0), 0))}</strong>
              <span>{tr("Library size")}</span>
            </div>
            <div>
              <strong>{displayedLocalModels.filter((model) => model.sha256).length}</strong>
              <span>{tr("SHA-256 recorded")}</span>
            </div>
          </div>
        </div>
      )}

      {/* Tab Selector for Image vs Text */}
      <div className="model-type-tabs" style={{ display: "flex", gap: "12px", borderBottom: "1px solid var(--border-color)", paddingBottom: "16px", marginBottom: "20px" }}>
        <button
          className={`m3-btn ${activeModelType === "image" ? "m3-btn-filled" : "m3-btn-outlined"}`}
          onClick={() => setActiveModelType("image")}
          style={{ height: "40px", padding: "0 20px" }}
        >
          {tr("Image Models (SD)")}
        </button>
        <button
          className={`m3-btn ${activeModelType === "text" ? "m3-btn-filled" : "m3-btn-outlined"}`}
          onClick={() => setActiveModelType("text")}
          style={{ height: "40px", padding: "0 20px" }}
        >
          {tr("Text Models (GGUF)")}
        </button>
        <button
          className={`m3-btn ${activeModelType === "speech" ? "m3-btn-filled" : "m3-btn-outlined"}`}
          onClick={() => setActiveModelType("speech")}
          style={{ height: "40px", padding: "0 20px" }}
        >
          {tr("Speech Models (Whisper)")}
        </button>
        <button
          className={`m3-btn ${activeModelType === "tts" ? "m3-btn-filled" : "m3-btn-outlined"}`}
          onClick={() => setActiveModelType("tts")}
          style={{ height: "40px", padding: "0 20px" }}
        >
          {tr("TTS Models (Kokoro)")}
        </button>
      </div>



      {activeModelType === "text" && !activeLlmModel && backendInfo.llmHardware && (
        <div className="m3-card" style={{ borderLeft: "4px solid var(--md-sys-color-secondary)", display: "flex", gap: "12px", alignItems: "flex-start", flexWrap: "wrap" }}>
          <HardDrive size={19} style={{ flexShrink: 0, marginTop: 2 }} />
          <div style={{ flex: "1 1 260px", minWidth: 0 }}>
            <strong>{tr("Hardware acceleration")}: {backendInfo.llmHardware.mode}</strong>
            <div style={{ fontSize: "0.8rem", marginTop: 3 }}>
              {backendInfo.llmHardware.gpuLayers === -1
                ? tr("All layers")
                : `${backendInfo.llmHardware.gpuLayers} ${backendInfo.llmHardware.gpuLayers === 1 ? tr("layer offloaded") : tr("layers offloaded")}`}
            </div>
            <div style={{ fontSize: "0.74rem", opacity: 0.8, marginTop: 3 }}>
              {backendInfo.llmHardware.mode === "CPU"
                ? backendInfo.llmHardware.gpuDetected
                  ? `${backendInfo.llmHardware.gpuName}: ${tr("GPU present, but no usable llama.cpp GPU backend is installed. CPU is used.")}`
                  : tr("No usable GPU was detected. CPU is used with 0 layers.")
                : `${backendInfo.llmHardware.gpuName || "GPU"} · ${backendInfo.llmHardware.backendLabel}`}
            </div>
          </div>
        </div>
      )}

      {/* Active Model Status Tonal Box */}
      {activeModelType === "image" && activeModel && (
        <div className="m3-card" style={{ borderLeft: "4px solid var(--md-sys-color-primary)", background: "var(--md-sys-color-primary-container)", color: "var(--md-sys-color-on-primary-container)" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div>
              <h4 style={{ fontWeight: 700 }}>Active Model: {activeModel}</h4>
              <p style={{ fontSize: "0.85rem", marginTop: "2px", opacity: 0.9 }}>
                The local C++ stable-diffusion server is running. Real-time telemetry is displaying performance status in the top bar.
              </p>
              {(backendInfo.backendMode || backendInfo.backendDevice || backendInfo.backendBinary) && (
                <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", marginTop: "10px" }}>
                  {backendInfo.backendMode && (
                    <span className="status-chip" style={{ cursor: "default" }}>
                      <HardDrive size={14} />
                      <span>Loaded on {backendInfo.backendMode}</span>
                    </span>
                  )}
                  {backendInfo.backendDevice && (
                    <span className="status-chip" style={{ cursor: "default" }}>
                      <span>{backendInfo.backendDevice}</span>
                    </span>
                  )}
                  {backendInfo.backendBinary && (
                    <span className="status-chip" style={{ cursor: "default" }}>
                      <span>{backendInfo.backendBinary}</span>
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {activeModelType === "text" && failedDownload && (
        <div className="m3-card" role="alert" style={{ borderLeft: "4px solid var(--md-sys-color-error)", background: "var(--md-sys-color-error-container)", color: "var(--md-sys-color-on-error-container)", display: "flex", gap: "12px", alignItems: "flex-start", flexWrap: "wrap" }}>
          <AlertTriangle size={20} style={{ flexShrink: 0, marginTop: 2 }} />
          <div style={{ flex: 1, minWidth: 220 }}>
            <strong>{tr("Download failed")}: {failedDownload.filename}</strong>
            <p style={{ fontSize: "0.82rem", margin: "4px 0 2px", lineHeight: 1.4 }}>{downloadFailureText(failedDownload)}</p>
            <span style={{ fontSize: "0.72rem", opacity: 0.85 }}>{tr("Retry starts a new attempt. A transfer cut by the network resumes from the byte it reached.")}</span>
          </div>
          <button className="m3-btn m3-btn-filled" style={{ height: 34, display: "flex", gap: 6, alignItems: "center" }} onClick={handleRetryDownload} disabled={Boolean(downloadingModelId)}>
            <RefreshCw size={14} className={downloadingModelId ? "progress-spinner" : ""} /> {tr("Retry")}
          </button>
        </div>
      )}

      {activeModelType === "text" && lastVerifiedDownload && !failedDownload && (
        <div className="m3-card" style={{ borderLeft: "4px solid var(--md-sys-color-success)", display: "flex", gap: "10px", alignItems: "center" }}>
          <CheckCircle2 size={19} style={{ color: "var(--md-sys-color-success)", flexShrink: 0 }} />
          <div style={{ minWidth: 0 }}>
            <strong style={{ fontSize: "0.86rem" }}>{tr("Download verified")}: {lastVerifiedDownload.filename}</strong>
            <div style={{ fontSize: "0.72rem", color: "var(--md-sys-color-outline)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {formatBytes(lastVerifiedDownload.bytes)} • SHA-256 {lastVerifiedDownload.sha256.slice(0, 16)}…
            </div>
          </div>
        </div>
      )}

      {activeModelType === "text" && activeLlmModel && (
        <div className="m3-card" style={{ borderLeft: "4px solid var(--md-sys-color-primary)", background: "var(--md-sys-color-primary-container)", color: "var(--md-sys-color-on-primary-container)" }}>
          <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
            <div>
              <h4 style={{ fontWeight: 700 }}>{tr("Active Text Model")}: {activeLlmModel}</h4>
              <p style={{ fontSize: "0.85rem", marginTop: "2px", opacity: 0.9 }}>
                {tr("The local C++ llama.cpp server is running. Chat requests can be sent via the Text Chat interface.")}
              </p>
              <div style={{ display: "flex", gap: "8px", marginTop: "8px", flexWrap: "wrap" }}>
                {backendInfo.llmHardware && (
                  <span className="status-chip" style={{ cursor: "default", background: "rgba(255,255,255,0.15)", color: "inherit", border: "1px solid rgba(255,255,255,0.2)" }}>
                    <strong>{backendInfo.llmHardware.mode}</strong>
                    <span>·</span>
                    <span>
                      {backendInfo.llmHardware.gpuLayers === -1
                        ? tr("All layers")
                        : `${backendInfo.llmHardware.gpuLayers} ${backendInfo.llmHardware.gpuLayers === 1 ? tr("layer offloaded") : tr("layers offloaded")}`}
                    </span>
                  </span>
                )}
                {backendInfo.llmBackendMode && (
                  <span className="status-chip" style={{ cursor: "default", background: "rgba(255,255,255,0.15)", color: "inherit", border: "1px solid rgba(255,255,255,0.2)" }}>
                    <span>{backendInfo.llmBackendMode}</span>
                  </span>
                )}
              </div>
              {backendInfo.llmHardware && (
                <p style={{ fontSize: "0.74rem", marginTop: "6px", opacity: 0.82 }}>
                  {backendInfo.llmHardware.mode === "CPU"
                    ? backendInfo.llmHardware.gpuDetected
                      ? `${backendInfo.llmHardware.gpuName}: ${tr("GPU present, but no usable llama.cpp GPU backend is installed. CPU is used.")}`
                      : tr("No usable GPU was detected. CPU is used with 0 layers.")
                    : `${backendInfo.llmHardware.gpuName || "GPU"} · ${backendInfo.llmHardware.backendLabel}`}
                </p>
              )}
            </div>
            <div style={{ display: "flex", gap: "10px", alignItems: "center", flexWrap: "wrap" }}>
              <button className="m3-btn m3-btn-filled" style={{ height: 36, display: "flex", gap: 6, alignItems: "center" }} onClick={handleTestLocalModel} disabled={isTestingLocal}>
                <FlaskConical size={15} /> {isTestingLocal ? tr("Running a real local generation…") : tr("Test local model")}
              </button>
              {!localTestResult && !isTestingLocal && (
                <span style={{ fontSize: "0.74rem", opacity: 0.8 }}>{tr("One short answer from the loaded model, timed on this machine.")}</span>
              )}
            </div>
            {localTestResult && (
              <div style={{ background: "var(--md-sys-color-surface)", color: "var(--md-sys-color-on-surface)", borderRadius: "var(--md-shape-corner-medium)", padding: "12px 14px" }}>
                <div style={{ fontSize: "0.7rem", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.06em", color: "var(--md-sys-color-outline)" }}>Real local reply</div>
                <p style={{ fontSize: "0.92rem", lineHeight: 1.45, margin: "5px 0 8px" }}>“{localTestResult.reply}”</p>
                <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", fontSize: "0.76rem", fontWeight: 600 }}>
                  <span>{localTestResult.durationMs} ms response</span>
                  <span>•</span>
                  <span>{localTestResult.tokens} tokens</span>
                  <span>•</span>
                  <span>{Number(localTestResult.tokensPerSecond || 0).toFixed(1)} tokens/s</span>
                </div>
                <div style={{ fontSize: "0.68rem", color: "var(--md-sys-color-outline)", marginTop: 4 }}>{localTestResult.model}</div>
              </div>
            )}
          </div>
        </div>
      )}

      {activeModelType === "text" && (
        <div className="m3-card" style={{ borderLeft: "4px solid var(--md-sys-color-primary)" }}>
          <h3 className="m3-card-title">
            <DownloadCloud size={18} style={{ color: "var(--md-sys-color-primary)" }} />
            {tr("Start here — 3 small local models")}
          </h3>
          <p style={{ fontSize: "0.82rem", color: "var(--md-sys-color-outline)", margin: "0 0 14px", lineHeight: 1.45 }}>
            {tr("One click. The file is saved to")} <b>app/llm-models</b> {tr("on this USB key, never to the browser. The exact size and SHA-256 are checked when it finishes.")}
          </p>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "12px" }}>
            {TEXT_MODEL_LIBRARY[0].items.map((model) => {
              const installed = allModelNames.includes(model.filename);
              const downloading = downloadingModelId === model.filename;
              return (
                <div key={model.filename} style={{ display: "flex", flexDirection: "column", gap: "7px", padding: "14px", background: "var(--md-sys-color-surface-variant)", border: "1px solid var(--md-sys-color-outline-variant)", borderRadius: "var(--md-shape-corner-medium)" }}>
                  <strong style={{ fontSize: "0.92rem" }}>{model.name}</strong>
                  <span style={{ fontSize: "0.74rem", fontWeight: 600, color: "var(--md-sys-color-on-surface-variant)" }}>
                    {model.approxSize} • {Number(model.sizeBytes).toLocaleString()} bytes
                  </span>
                  <span title={model.sha256} style={{ fontSize: "0.65rem", fontFamily: "monospace", color: "var(--md-sys-color-outline)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    SHA-256 {model.sha256.slice(0, 16)}…
                  </span>
                  <p style={{ fontSize: "0.76rem", lineHeight: 1.35, margin: 0, flex: 1 }}>{tr(model.notes)}</p>
                  {downloading && (
                    <div className="model-progress-section" style={{ marginTop: 2 }}>
                      <div className="model-progress-label">
                        <span>{downloadPaused ? tr("Paused") : downloadProgress > 0 ? `${downloadProgress}%` : tr("Preparing")}</span>
                        <span>{downloadSpeed || tr("Starting…")}</span>
                      </div>
                      <div className="model-progress-bar">
                        <div className="model-progress-fill" style={{ width: `${Math.min(100, Math.max(0, downloadProgress))}%`, transition: "width 0.2s ease" }}></div>
                      </div>
                      {renderDownloadControls()}
                    </div>
                  )}
                  <button
                    className={installed ? "m3-btn m3-btn-tonal" : "m3-btn m3-btn-filled"}
                    style={{ height: 36, marginTop: "auto", display: "flex", gap: 6, alignItems: "center", justifyContent: "center" }}
                    onClick={() => handleLibraryDownload(model)}
                    disabled={installed || Boolean(downloadingModelId)}
                  >
                    {installed ? <HardDrive size={14} /> : downloading ? <RefreshCw className="progress-spinner" size={14} /> : <DownloadCloud size={14} />}
                    <span>{installed ? tr("Downloaded") : downloading ? tr("Downloading") : tr("Download")}</span>
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {activeModelType === "speech" && activeSpeechModel && (
        <div className="m3-card" style={{ borderLeft: "4px solid var(--md-sys-color-primary)", background: "var(--md-sys-color-primary-container)", color: "var(--md-sys-color-on-primary-container)" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div>
              <h4 style={{ fontWeight: 700 }}>Active Speech Model: {activeSpeechModel}</h4>
              <p style={{ fontSize: "0.85rem", marginTop: "2px", opacity: 0.9 }}>
                The local whisper.cpp runtime is ready. Speech Transcriber can process WAV recordings and uploads.
              </p>
              {backendInfo.speechBackendMode && (
                <div style={{ display: "flex", gap: "8px", marginTop: "8px", flexWrap: "wrap" }}>
                  <span className="status-chip" style={{ cursor: "default", background: "rgba(255,255,255,0.15)", color: "inherit", border: "1px solid rgba(255,255,255,0.2)" }}>
                    <span>{backendInfo.speechBackendMode}</span>
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {activeModelType === "tts" && activeTtsModel && (
        <div className="m3-card" style={{ borderLeft: "4px solid var(--md-sys-color-primary)", background: "var(--md-sys-color-primary-container)", color: "var(--md-sys-color-on-primary-container)" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div>
              <h4 style={{ fontWeight: 700 }}>Active TTS Model: {activeTtsModel}</h4>
              <p style={{ fontSize: "0.85rem", marginTop: "2px", opacity: 0.9 }}>
                The local Kokoro ONNX runtime is ready. Text to Speech can generate WAV narration.
              </p>
              {backendInfo.ttsBackendMode && (
                <div style={{ display: "flex", gap: "8px", marginTop: "8px", flexWrap: "wrap" }}>
                  <span className="status-chip" style={{ cursor: "default", background: "rgba(255,255,255,0.15)", color: "inherit", border: "1px solid rgba(255,255,255,0.2)" }}>
                    <span>{backendInfo.ttsBackendMode}</span>
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Loading Progress Bar */}
      {modelLoadProgress && (
        <div className="m3-card" style={{ borderLeft: "4px solid var(--md-sys-color-primary)", marginTop: "24px" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <h4 style={{ fontWeight: 600 }}>Loading Weights: {modelLoadProgress.model}</h4>
            <button className="m3-btn m3-btn-error" style={{ height: "34px", padding: "0 14px" }} onClick={handleCancelLoad}>
              <Square size={14} />
              <span>Cancel Load</span>
            </button>
          </div>
          <div className="model-progress-section" style={{ margin: "12px 0 6px 0" }}>
            <div className="model-progress-label">
              <span>
                {modelLoadProgress.phase}
                {modelLoadProgress.speed ? ` (${modelLoadProgress.speed})` : ""}
              </span>
              <span>
                {modelLoadProgress.total > 0
                  ? `Loaded ${modelLoadProgress.current} / ${modelLoadProgress.total} tensors`
                  : `${Math.round(modelLoadProgress.progress)}%`}
              </span>
            </div>
            <div className="model-progress-bar">
              <div className="model-progress-fill" style={{ width: `${Math.min(100, Math.max(0, modelLoadProgress.progress))}%`, transition: "width 0.2s ease" }}></div>
            </div>
            {(modelLoadProgress.backendMode || modelLoadProgress.device) && (
              <div style={{ fontSize: "0.75rem", color: "var(--md-sys-color-outline)", marginTop: "6px", lineHeight: "1.4" }}>
                <div>
                  Initializing {modelLoadProgress.backendMode || "backend"}
                  {modelLoadProgress.device ? ` • ${modelLoadProgress.device}` : ""}
                </div>
                {(modelLoadProgress.backendMode === "Apple NPU" || modelLoadProgress.backendMode === "Apple Neural Engine (NPU)") && (
                  <div style={{ color: "var(--md-sys-color-primary)", marginTop: "4px", fontWeight: "500" }}>
                    ⚠️ Note: The first time loading this model, compilation on the Apple Neural Engine (NPU) can take 3–4 minutes. Subsequent loads will be almost instant.
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Unloading Progress Bar */}
      {isUnloading && activeModelType === "image" && (
        <div className="m3-card" style={{ borderLeft: "4px solid var(--md-sys-color-error)", marginTop: "24px" }}>
          <h4 style={{ fontWeight: 600 }}>{unloadProgress.phase || "Unloading active model..."}</h4>
          <div className="model-progress-section" style={{ margin: "12px 0 0 0" }}>
            <div className="model-progress-bar">
              <div className="model-progress-fill" style={{ width: `${unloadProgress.progress}%`, background: "var(--md-sys-color-error)", transition: "width 0.15s ease" }}></div>
            </div>
          </div>
        </div>
      )}

      {spaceReport && spaceReport.after && (
        <div className="model-space-report" role="status">
          <div className="model-space-head">
            <HardDrive size={15} />
            <strong>{spaceReport.filename}</strong>
            <span>{formatBytes(spaceReport.sizeBytes)} {tr("deleted")}</span>
          </div>
          {[
            { label: tr("Before"), report: spaceReport.before },
            { label: tr("After"), report: spaceReport.after },
          ].map(({ label, report }) => {
            const total = Number(report.totalBytes) || 0;
            const free = Number(report.freeBytes) || 0;
            const freeLabel = report.freeSize || formatBytes(free);
            const freePercent = total > 0 ? Math.max(0, Math.min(100, (free / total) * 100)) : 0;
            return (
              <div className="model-space-row" key={label}>
                <span className="model-space-label">{label}</span>
                <div className="model-space-track" aria-label={`${label}: ${freeLabel} free of ${formatBytes(total)}`}>
                  <div className="model-space-used" style={{ width: `${100 - freePercent}%` }} />
                </div>
                <span className="model-space-value">{freeLabel} {tr("free")}</span>
              </div>
            );
          })}
          <div className="model-space-delta">
            {tr("Space reclaimed:")} <b>{formatBytes(Number(spaceReport.reclaimedBytes) || Number(spaceReport.sizeBytes) || 0)}</b>
            <span className="settings-option-desc" style={{ marginLeft: "8px" }}>
              {tr("(the size of the deleted file)")}
            </span>
          </div>
          <button type="button" className="model-space-close" onClick={() => setSpaceReport(null)} aria-label={tr("Close")}><X size={13} /></button>
        </div>
      )}

      {/* Detected Local Models Section */}
      <div className="m3-card" style={{ marginTop: "24px" }}>
        <h3 className="m3-card-title">
          <Database size={18} style={{ color: "var(--md-sys-color-primary)" }} />
          {tr("Local")} {activeModelType === "image" ? tr("Image") : activeModelType === "text" ? tr("Text") : activeModelType === "speech" ? tr("Speech") : tr("TTS")} {tr("Models")} ({displayedLocalModels.length})
        </h3>
        
        {modelsFolderError ? (
          <div className="chat-models-folder-banner" role="alert" style={{ margin: "8px 0 0" }}>
            <AlertTriangle size={17} />
            <div>
              <strong>{tr("Models folder unavailable")}</strong>
              <span>{modelsFolderError}</span>
            </div>
          </div>
        ) : isLoadingModels ? (
          <div style={{ display: "flex", justifyContent: "center", alignItems: "center", gap: "10px", padding: "24px 0", color: "var(--md-sys-color-outline)" }}>
            <RefreshCw className="progress-spinner" size={16} />
            <span style={{ fontSize: "0.9rem" }}>{tr("Scanning models folder...")}</span>
          </div>
        ) : displayedLocalModels.length === 0 ? (
          <p style={{ fontSize: "0.9rem", color: "var(--md-sys-color-outline)", textAlign: "center", padding: "16px 0" }}>
            {activeModelType === "image"
              ? tr("No image models detected in app/models/. Download from the library below or import a file.")
              : activeModelType === "text"
              ? tr("No text models detected in app/llm-models/. Download from the library below or import a file.")
              : activeModelType === "speech"
              ? tr("No speech models detected in app/speech-models/. Download from the library below or import a .bin file.")
              : tr("No TTS models detected in app/tts-models/. Install Kokoro from the library below or import a .json manifest.")}
          </p>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
            {displayedLocalModels.map((model) => {
              const filename = model.filename;
              const isActive = activeModelType === "image" ? activeModel === filename : activeModelType === "text" ? activeLlmModel === filename : activeModelType === "speech" ? activeSpeechModel === filename : activeTtsModel === filename;
              const selectedContext = activeModelType === "text" ? contextForModel(model) : 0;
              const maxContext = Number(model.maxContext) || 0;
              const contextUnsupported = activeModelType === "text" && maxContext > 0 && selectedContext > maxContext;
              const memoryEstimate = activeModelType === "text" ? estimateMemoryLabel(model, selectedContext) : "";
              
              return (
                <div 
                  key={filename} 
                  className={`local-model-card ${isActive ? "is-active" : ""}`}
                  style={{ 
                    display: "flex", 
                    flexDirection: "column",
                    gap: "10px",
                    padding: "14px 16px",
                    color: isActive ? "var(--md-sys-color-on-primary-container)" : "var(--md-sys-color-on-surface-variant)"
                  }}
                >
                  <div className="local-model-head" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "10px" }}>
                    <ModelBadge filename={filename} kind={activeModelType} size={15} />
                    <div className="local-model-name-block" style={{ display: "flex", flexDirection: "column", gap: "2px", minWidth: 0, flex: 1 }}>
                      <span className="local-model-name" style={{ fontWeight: 600, fontSize: "0.95rem", overflowWrap: "anywhere" }}>{filename}</span>
                      <span style={{ fontSize: "0.75rem", opacity: 0.8 }}>
                        {activeModelType === "image"
                          ? (model.backendType === "openvino-npu" ? tr("OpenVINO NPU Model") : model.format || tr("Local Weights File"))
                          : activeModelType === "text"
                          ? tr("llama.cpp GGUF Model")
                          : activeModelType === "speech"
                          ? `${model.language || "Whisper"} ${tr("Model")}`
                          : tr("Kokoro ONNX Model")
                        } • {model.size || formatBytes(model.sizeBytes)}
                        {model.addedAt ? ` • ${tr("Added")} ${new Date(model.addedAt).toLocaleDateString()}` : ""}
                      </span>
                    </div>

                    <div className="local-model-actions" style={{ display: "flex", gap: "8px" }}>
                      {isActive ? (
                        <button className="m3-btn m3-btn-error" style={{ height: "36px", padding: "0 16px" }} onClick={() => handleUnloadModel()} disabled={isUnloading}>
                          {isUnloading ? <RefreshCw className="progress-spinner" size={14} /> : <Trash2 size={14} />}
                          <span>{isUnloading ? tr("Unloading") : tr("Unload")}</span>
                        </button>
                      ) : (
                        <>
                          <button
                            className="m3-btn m3-btn-filled"
                            style={{ height: "36px", padding: "0 16px" }}
                            onClick={() => handleLoadModel(filename)}
                            disabled={isBusy || contextUnsupported}
                            title={contextUnsupported ? `${tr("This model supports at most")} ${maxContext} ${tr("tokens.")}` : ""}
                          >
                            {loadingModelId === filename ? (
                              <RefreshCw className="progress-spinner" size={14} />
                            ) : (
                              <Database size={14} />
                            )}
                            <span>{loadingModelId === filename ? tr("Loading") : tr("Load")}</span>
                          </button>
                          <button
                            className="m3-btn m3-btn-error"
                            style={{ height: "36px", width: "36px", padding: 0, minWidth: "36px" }}
                            onClick={() => deleteModelWithWarning(filename)}
                            disabled={isBusy}
                            title={tr("Delete from models folder")}
                          >
                            <Trash2 size={14} />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                  {activeModelType === "text" && (
                    <div className="local-model-facts">
                      <div className="model-context-row">
                        <label className="model-context-choice">
                          <span>{tr("Context window")}</span>
                          <select
                            className="chat-settings-select model-context-select"
                            value={selectedContext}
                            disabled={isBusy || isActive}
                            onChange={(event) => setContextChoiceByModel((previous) => ({
                              ...previous,
                              [filename]: Number(event.target.value),
                            }))}
                            aria-label={`${tr("Context window")} — ${filename}`}
                          >
                            {LLM_CONTEXT_CHOICES.map((value) => (
                              <option key={value} value={value}>{value.toLocaleString("fr-FR")} {tr("tokens")}</option>
                            ))}
                          </select>
                        </label>
                        <span className="model-context-memory"><b>{tr("Estimated memory")}</b> {memoryEstimate || "—"}</span>
                        {maxContext > 0 && (
                          <span className="model-context-max"><b>{tr("Supported maximum")}</b> {maxContext.toLocaleString("fr-FR")} {tr("tokens")}</span>
                        )}
                        {contextUnsupported && (
                          <span className="model-context-warning" role="alert">
                            {tr("This model supports at most")} {maxContext.toLocaleString("fr-FR")} {tr("tokens.")} {tr("Choose a smaller window.")}
                          </span>
                        )}
                      </div>
                      <span><b>{tr("Size")}</b> {formatBytes(model.sizeBytes)}</span>
                      <span className="model-fact-hash" title={model.sha256 || tr("No SHA-256 record yet")}>
                        <b>SHA-256</b>{" "}
                        <code className="model-hash model-hash-full">{model.sha256 || tr("Not recorded")}</code>
                      </span>
                      <div className="model-verify-row">
                        <button
                          type="button"
                          className="m3-btn m3-btn-outlined"
                          onClick={() => handleVerifyModelHash(filename)}
                          disabled={verifyingModelId !== null || isBusy}
                          title={tr("Recompute the SHA-256 and compare it with the saved checksum")}
                        >
                          {verifyingModelId === filename
                            ? <RefreshCw className="progress-spinner" size={13} />
                            : <CheckCircle2 size={13} />}
                          {verifyingModelId === filename ? tr("Checking hash…") : tr("Verify hash")}
                        </button>
                        {hashChecks[filename] && (
                          hashChecks[filename].ok ? (
                            <span className="model-verify-result ok"><CheckCircle2 size={13} /> {tr("Verified")}{hashChecks[filename].baselineCreated ? ` · ${tr("checksum recorded")}` : ""}</span>
                          ) : (
                            <span className="model-verify-result fail"><AlertTriangle size={13} /> {tr("Hash mismatch")}</span>
                          )
                        )}
                      </div>
                      <span title={model.addedAt ? new Date(model.addedAt).toLocaleString() : tr("Date unknown")}>
                        <b>{tr("Added")}</b> {model.addedAt ? new Date(model.addedAt).toLocaleDateString() : tr("Unknown")}
                      </span>
                      {model.usedBy?.length > 0 && (
                        <span className="model-fact-used" title={model.usedBy.map((item) => item.title).join("\n")}>
                          <b>{tr("Used by")}</b> {model.usedBy.length} {model.usedBy.length === 1 ? tr("conversation") : tr("conversations")}
                        </span>
                      )}
                      <span title={tr("Measured RAM of the llama.cpp process on this computer at 2K context.")}>
                        <b>{tr("RAM measured")}</b> {model.measured?.memoryBytes ? formatBytes(model.measured.memoryBytes) : tr("Not measured")}
                      </span>
                      <span title={tr("Average of completed local generations on this computer. Not an estimate.")}>
                        <b>{tr("Speed")}</b>{" "}
                        {model.measured?.tokensPerSecond
                          ? `${model.measured.tokensPerSecond.toFixed(2)} tokens/s ${tr("average")} (${model.measured.samples || 1} ${model.measured.samples === 1 ? tr("run") : tr("runs")})`
                          : tr("Not measured")}
                        {model.measured?.backendMode ? ` · ${model.measured.backendMode}` : ""}
                      </span>
                      <span title={tr("Time from the request to the first visible token, averaged over the runs that measured it.")}>
                        <b>{tr("First token")}</b>{" "}
                        {model.measured?.firstTokenMs > 0
                          ? `${model.measured.firstTokenMs} ms ${tr("average")}`
                          : tr("Not measured yet")}
                      </span>
                      {Array.isArray(model.measured?.history) && model.measured.history.length > 0 && (
                        <span className="model-metric-history" title={tr("Newest first. Kept per model on this computer.")}>
                          <b>{tr("History")}</b>{" "}
                          {model.measured.history.slice(0, 5).map((item) => (
                            `${item.tokensPerSecond.toFixed(1)} tok/s`
                          )).join(" · ")}
                        </span>
                      )}
                      <button
                        type="button"
                        className="m3-btn m3-btn-outlined"
                        onClick={() => handleMeasureModel(filename)}
                        disabled={benchmarkModelId !== null || isBusy}
                        title={tr("Load this model, run a real 64-token reply, then restore the model that was loaded.")}
                      >
                        {benchmarkModelId === filename
                          ? <><RefreshCw className="progress-spinner" size={13} /> {tr("Measuring…")}</>
                          : <><FlaskConical size={13} /> {tr("Measure on this PC")}</>}
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="workspace-title-section" style={{ marginTop: "32px", marginBottom: "16px" }}>
        <h3 className="m3-card-title">
          <Library size={20} style={{ color: "var(--md-sys-color-primary)" }} />
          {tr(activeModelType === "text" ? "Hugging Face Model Library" : activeModelType === "speech" ? "Speech Model Library" : activeModelType === "tts" ? "TTS Model Library" : "Model Library")}
        </h3>
        {batchEnabled && (
          <p style={{ fontSize: "0.75rem", color: "var(--md-sys-color-outline)", margin: "6px 0 0", maxWidth: 640 }}>
            <ListChecks size={13} style={{ verticalAlign: "-2px" }} /> Batch mode: tick several models below, then press <b>Download selected</b> — image and text models download <b>in parallel</b> (up to 3 at once) for maximum speed. Speech/TTS models download one after another.
          </p>
        )}
      </div>

      {/* Batch selection bar */}
      {batchEnabled && selectedKeys.length + selectedQwenKeys.length > 0 && !queueRunning && (
        <div className="m3-card batch-selection-bar" style={{ margin: "0 0 16px", padding: "12px 16px", display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", borderLeft: "4px solid var(--md-sys-color-primary)" }}>
          <ListChecks size={18} style={{ color: "var(--md-sys-color-primary)" }} />
          <span style={{ fontSize: "0.85rem", fontWeight: 600, flex: 1 }}>
            {selectedKeys.length + selectedQwenKeys.length} model{selectedKeys.length + selectedQwenKeys.length > 1 ? "s" : ""} selected
          </span>
          <button className="m3-btn m3-btn-filled" style={{ display: "flex", gap: 6, alignItems: "center", height: 36 }} onClick={startBatchQueue}>
            <Play size={14} />
            <span>Download selected</span>
          </button>
          <button className="m3-btn m3-btn-outlined" style={{ height: 36 }} onClick={() => { setSelectedKeys([]); setSelectedQwenKeys([]); }}>
            Clear selection
          </button>
        </div>
      )}

      {/* Batch queue panel */}
      {queueItems.length > 0 && (
        <div className="m3-card" style={{ margin: "0 0 16px", padding: "16px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10, flexWrap: "wrap" }}>
            <ListChecks size={18} style={{ color: "var(--md-sys-color-primary)" }} />
            <h4 style={{ fontWeight: 700, margin: 0, flex: 1 }}>
              Batch Download Queue
            </h4>
            <span style={{ fontSize: "0.78rem", color: "var(--md-sys-color-on-surface-variant)" }}>
              {queueItems.filter((i) => i.status === "done").length}/{queueItems.length} completed
            </span>
            {queueRunning ? (
              <button className="m3-btn m3-btn-error" style={{ display: "flex", gap: 6, alignItems: "center", height: 34 }} onClick={cancelBatchQueue}>
                <Square size={13} />
                <span>Stop queue</span>
              </button>
            ) : (
              <button className="m3-btn m3-btn-outlined" style={{ height: 34 }} onClick={clearQueue}>
                Clear
              </button>
            )}
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {queueItems.map((item) => (
              <div key={item.key} style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 12px", borderRadius: "var(--md-shape-corner-small)", background: "var(--md-sys-color-surface-variant)" }}>
                {item.status === "done" ? (
                  <CheckCircle2 size={16} style={{ color: "#2e7d32", flexShrink: 0 }} />
                ) : item.status === "error" ? (
                  <X size={16} style={{ color: "var(--md-sys-color-error)", flexShrink: 0 }} />
                ) : item.status === "cancelled" ? (
                  <Circle size={16} style={{ color: "var(--md-sys-color-outline)", flexShrink: 0 }} />
                ) : item.status === "downloading" ? (
                  <RefreshCw className="progress-spinner" size={16} style={{ flexShrink: 0 }} />
                ) : (
                  <Circle size={16} style={{ color: "var(--md-sys-color-outline)", flexShrink: 0 }} />
                )}
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                    <span style={{ fontSize: "0.78rem", fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={item.name}>
                      {item.name}
                    </span>
                    <span style={{ fontSize: "0.72rem", color: "var(--md-sys-color-outline)", textTransform: "capitalize", flexShrink: 0 }}>
                      {item.status === "error" ? "failed" : item.status}
                    </span>
                  </div>
                  {(item.status === "downloading" || item.status === "done") && (
                    <div className="model-progress-bar" style={{ marginTop: 4 }}>
                      <div className="model-progress-fill" style={{ width: `${Math.min(100, Math.max(0, item.progress))}%`, transition: "width 0.2s ease" }}></div>
                    </div>
                  )}
                  {item.speed && item.status === "downloading" && (
                    <div style={{ fontSize: "0.68rem", color: "var(--md-sys-color-outline)", marginTop: 2 }}>{item.speed}</div>
                  )}
                  {item.error && (
                    <div style={{ fontSize: "0.68rem", color: "var(--md-sys-color-error)", marginTop: 2 }}>{item.error}</div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {activeModelType === "text" && plugins?.hfSearch?.enabled !== false && (
        <div className="model-discovery-controls">
          <div className="model-search-box">
            <Search size={18} />
            <input
              type="search"
              value={modelSearch}
              onChange={(event) => setModelSearch(event.target.value)}
              placeholder={tr("Search Hugging Face GGUF models...")}
              aria-label={tr("Search Hugging Face models")}
            />
            {modelSearch && (
              <button type="button" onClick={() => setModelSearch("")} title={tr("Clear search")} aria-label={tr("Clear model search")}>
                <X size={16} />
              </button>
            )}
          </div>
          <div className="model-filter-row" aria-label={tr("Model filters")}>
            {MODEL_FILTERS.map((filter) => {
              const selected = selectedFilters.includes(filter.id);
              return (
                <button
                  key={filter.id}
                  type="button"
                  className={`model-filter-chip ${selected ? "selected" : ""}`}
                  onClick={() => toggleModelFilter(filter.id)}
                  aria-pressed={selected}
                >
                  {tr(filter.label)}
                  {selected && <X size={14} />}
                </button>
              );
            })}
            {selectedFilters.length > 0 && (
              <button type="button" className="model-filter-clear" onClick={() => setSelectedFilters([])}>
                {tr("Clear filters")}
              </button>
            )}
          </div>
          {isSearchingModels && (
            <div className="model-discovery-loading">
              <RefreshCw className="progress-spinner" size={16} />
              <span>{tr("Loading models from Hugging Face...")}</span>
            </div>
          )}
          {modelSearchError && (
            <div className="model-search-warning">
              {modelSearchError} {tr("Showing the built-in fallback catalog.")}
            </div>
          )}
        </div>
      )}

      <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
        {activeModelType === "text" && uncensoredEnabled && plugins?.modelDownloader?.enabled !== false && (
          <div className="m3-card" style={{ margin: 0, borderLeft: "4px solid var(--md-sys-color-primary)" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 6 }}>
              <h4 style={{ fontWeight: 700, margin: 0, flex: 1 }}>Qwen Abliterated — choose size &amp; quantization</h4>
              <span style={{ fontSize: "0.68rem", fontWeight: 700, color: "#2e7d32", background: "#e8f5e9", border: "1px solid #c8e6c9", padding: "2px 8px", borderRadius: "999px" }}>
                {tr("Uncensored")}
              </span>
            </div>
            <p style={{ fontSize: "0.76rem", color: "var(--md-sys-color-outline)", margin: "0 0 4px", lineHeight: 1.4 }}>
              Safety-refusal behaviour removed from the weights. Pick the size that fits your machine, then the quantization:
              Q4_K_M is the balanced default, Q5/Q6 are sharper, Q8_0 is the reference quality (roughly the file size in RAM/VRAM plus 2–5 GB of context).
            </p>

            <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", margin: "12px 0 2px" }}>
              <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: "0.75rem", fontWeight: 600 }}>
                Set every size to
                <select
                  className="m3-input"
                  value=""
                  onChange={(event) => { if (event.target.value) setQwenQuantAll(event.target.value); }}
                  disabled={downloadingModelId !== null || queueRunning}
                  aria-label={tr("Set the quantization for every Qwen size")}
                  style={{ height: 32, fontSize: "0.75rem" }}
                >
                  <option value="">choose…</option>
                  {ABLITERATED_QUANT_ORDER.map((quant) => (
                    <option key={quant} value={quant}>{quant}</option>
                  ))}
                </select>
              </label>
              {batchEnabled && (
                <>
                  <button
                    type="button"
                    className="m3-btn m3-btn-tonal"
                    style={{ height: 32, display: "flex", alignItems: "center", gap: 6 }}
                    onClick={selectAllQwenSizes}
                    disabled={queueRunning || downloadingModelId !== null}
                  >
                    <ListChecks size={14} />
                    <span>Select all sizes</span>
                  </button>
                  {selectedQwenKeys.length > 0 && (
                    <span style={{ fontSize: "0.72rem", color: "var(--md-sys-color-outline)" }}>
                      {selectedQwenKeys.length} selected for the batch ·{" "}
                      <button type="button" className="model-filter-clear" onClick={() => setSelectedQwenKeys([])}>Clear</button>
                    </span>
                  )}
                </>
              )}
            </div>

            {ABLITERATED_MODEL_FAMILIES.map((family) => (
              <div key={family.id} style={{ marginTop: 18 }}>
                <div style={{ fontWeight: 700, fontSize: "0.92rem" }}>{family.label}</div>
                <div style={{ fontSize: "0.72rem", color: "var(--md-sys-color-outline)", marginTop: 2 }}>
                  {family.vendor} · {family.description}
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: 12, marginTop: 10 }}>
                  {family.sizes.map((modelSize) => {
                    const selectedVariant = qwenVariantFor(modelSize);
                    if (!selectedVariant) return null;
                    const installed = modelNames.includes(selectedVariant.filename);
                    const downloading = downloadingModelId === selectedVariant.filename;
                    return (
                      <div
                        key={modelSize.id}
                        style={{
                          display: "flex",
                          flexDirection: "column",
                          gap: 8,
                          padding: 14,
                          background: "var(--md-sys-color-surface-variant)",
                          border: "1px solid var(--md-sys-color-outline-variant)",
                          borderRadius: "var(--md-shape-corner-medium)",
                        }}
                      >
                        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                          <span style={{ fontWeight: 700, fontSize: "0.88rem" }}>{modelSize.label}</span>
                          <span style={{ fontSize: "0.72rem", fontWeight: 700, color: "var(--md-sys-color-primary)" }}>{selectedVariant.sizeLabel}</span>
                        </div>
                        <div style={{ fontSize: "0.72rem", color: "var(--md-sys-color-outline)" }}>
                          {modelSize.params} · {Math.round(modelSize.context / 1024)}K context · GGUF
                        </div>
                        <p style={{ fontSize: "0.76rem", color: "var(--md-sys-color-on-surface-variant)", lineHeight: 1.35, margin: 0 }}>
                          {modelSize.notes}
                        </p>

                        <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: "0.75rem", fontWeight: 600 }}>
                          Quantization
                          <select
                            className="m3-input"
                            value={selectedVariant.quant}
                            onChange={(event) => setQwenQuant(modelSize.id, event.target.value)}
                            disabled={downloadingModelId !== null}
                            aria-label={`Quantization for ${modelSize.params}`}
                            style={{ flex: 1, height: 32, fontSize: "0.75rem" }}
                          >
                            {modelSize.variants.map((variant) => (
                              <option key={variant.quant} value={variant.quant}>
                                {variant.quant} — {variant.sizeLabel}{modelNames.includes(variant.filename) ? " · on disk" : ""}
                              </option>
                            ))}
                          </select>
                        </label>

                        <div style={{ fontSize: "0.7rem", color: "var(--md-sys-color-outline)", lineHeight: 1.4 }}>
                          {selectedVariant.note} Needs ≈ <b>{selectedVariant.minRamGb} GB</b> RAM/VRAM ({selectedVariant.recommendedRamGb} GB recommended).
                        </div>
                        <div
                          title={selectedVariant.filename}
                          style={{ fontSize: "0.66rem", color: "var(--md-sys-color-outline)", fontFamily: "monospace", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}
                        >
                          {selectedVariant.filename}
                        </div>

                        {batchEnabled && !installed && !queueRunning && (
                          <label style={{ display: "flex", alignItems: "center", gap: 6, cursor: "pointer", fontSize: "0.75rem", color: "var(--md-sys-color-on-surface-variant)", userSelect: "none" }}>
                            <input
                              type="checkbox"
                              checked={selectedQwenKeys.includes(qwenKeyOf(modelSize, selectedVariant))}
                              onChange={() => toggleQwenSelection(modelSize, selectedVariant)}
                              disabled={downloadingModelId !== null}
                              style={{ width: 16, height: 16, accentColor: "var(--md-sys-color-primary)" }}
                            />
                            Add to batch download
                          </label>
                        )}

                        {downloading && (
                          <div className="model-progress-section" style={{ marginTop: 2 }}>
                            <div className="model-progress-label">
                              <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                                <span className="loading-dot"></span>
                                {downloadPaused ? tr("Paused") : tr("Downloading")}
                              </span>
                              <span>{downloadProgress > 0 ? `${downloadProgress}%` : "Preparing"}</span>
                            </div>
                            <div className="model-progress-bar">
                              <div className="model-progress-fill" style={{ width: `${Math.min(100, Math.max(0, downloadProgress))}%`, transition: "width 0.2s ease" }}></div>
                            </div>
                            {downloadSpeed && (
                              <div style={{ fontSize: "0.7rem", color: "var(--md-sys-color-outline)", marginTop: 4 }}>{downloadSpeed}</div>
                            )}
                            {renderDownloadControls()}
                          </div>
                        )}

                        <button
                          className={installed ? "m3-btn m3-btn-tonal" : "m3-btn m3-btn-filled"}
                          style={{ height: 34, marginTop: "auto" }}
                          onClick={() => handleQwenDownload(modelSize, selectedVariant)}
                          disabled={installed || downloadingModelId !== null || queueRunning}
                        >
                          {installed ? <HardDrive size={14} /> : downloading ? <RefreshCw className="progress-spinner" size={14} /> : <DownloadCloud size={14} />}
                          <span>{installed ? tr("Downloaded") : downloading ? tr("Downloading") : `${tr("Download")} ${selectedVariant.quant}`}</span>
                        </button>
                        <a
                          href={`https://huggingface.co/${modelSize.repo}`}
                          target="_blank"
                          rel="noreferrer"
                          style={{ alignSelf: "center", color: "var(--md-sys-color-primary)", fontSize: "0.72rem", fontWeight: 600, textDecoration: "none" }}
                        >
                          View on Hugging Face
                        </a>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}

        {activeModelType === "text" && hasHuggingFaceResults && !isSearchingModels && displayedHuggingFaceModels.length === 0 && (
          <div className="m3-card model-search-empty">
            No downloadable single-file GGUF models matched this search and filter combination.
          </div>
        )}
        {visibleModelLibrary.filter((section) => section.items.length > 0).map((section) => (
          <div key={section.group} className="m3-card" style={{ margin: 0 }}>
            <h4 style={{ fontWeight: 700, marginBottom: "12px" }}>{section.group}</h4>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: "12px" }}>
              {section.items.map((model) => {
                const hasMainModel = modelNames.includes(model.filename);
                const hasProjector = !model.projectorFilename || allModelNames.includes(model.projectorFilename);
                const needsProjector = Boolean(hasMainModel && model.projectorFilename && !hasProjector);
                const installed = hasMainModel && hasProjector;
                const downloading = downloadingModelId === model.filename || downloadingModelId === model.projectorFilename || downloadingModelId === `${model.filename}.zip`;
                const systemTier = getHardwareTier(specs);
                const isRecommended = typeof model.recommendedFit === "boolean"
                  ? model.recommendedFit
                  : model.recommendedTiers && model.recommendedTiers.includes(systemTier);
                const fitLabel = model.fitLabel || "Recommended Fit";
                return (
                  <div key={`${model.id || section.group}:${model.filename}`} style={{ display: "flex", flexDirection: "column", gap: "10px", padding: "14px", background: "var(--md-sys-color-surface-variant)", border: "1px solid var(--md-sys-color-outline-variant)", borderRadius: "var(--md-shape-corner-medium)" }}>
                    {batchEnabled && !installed && model.backendType !== "openvino-npu" && !queueRunning && (
                      <label style={{ display: "flex", alignItems: "center", gap: 6, cursor: "pointer", fontSize: "0.75rem", color: "var(--md-sys-color-on-surface-variant)", userSelect: "none" }}>
                        <input
                          type="checkbox"
                          checked={selectedKeys.includes(libraryKeyOf(model))}
                          onChange={() => toggleLibrarySelection(model)}
                          disabled={downloadingModelId !== null}
                          style={{ width: 16, height: 16, accentColor: "var(--md-sys-color-primary)" }}
                        />
                        Add to batch download
                      </label>
                    )}
                    <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                      <span style={{ fontWeight: 700, display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                        {model.name}
                        {isRecommended && (
                          <span title={model.fitReason || `Recommended for ${systemTier} tier hardware`} style={{
                            fontSize: "0.68rem", 
                            color: "#2e7d32", 
                            background: "#e8f5e9", 
                            padding: "2px 6px", 
                            borderRadius: "4px", 
                            fontWeight: "bold",
                            border: "1px solid #c8e6c9" 
                          }}>
                            [{fitLabel}]
                          </span>
                        )}
                      </span>
                      <span style={{ fontSize: "0.75rem", color: "var(--md-sys-color-outline)" }}>
                        {model.format} {model.resolution && model.resolution !== "N/A" && `• ${model.resolution}`}
                      </span>
                      {model.size && model.size !== "Unknown" ? (
                        <span style={{ fontSize: "0.75rem", color: "var(--md-sys-color-on-surface-variant)", fontWeight: 600 }}>
                          File size: {model.size}
                        </span>
                      ) : model.approxSize ? (
                        <span style={{ fontSize: "0.75rem", color: "var(--md-sys-color-on-surface-variant)", fontWeight: 600 }}>
                          Expected size: {model.approxSize}{model.sizeBytes ? ` (${Number(model.sizeBytes).toLocaleString()} bytes)` : " (approx.)"}
                        </span>
                      ) : null}
                      {model.sha256 && (
                        <span title={model.sha256} style={{ fontSize: "0.68rem", fontFamily: "monospace", color: "var(--md-sys-color-outline)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          SHA-256 {model.sha256.slice(0, 16)}… checked after download
                        </span>
                      )}
                    </div>
                    <p style={{ fontSize: "0.78rem", color: "var(--md-sys-color-on-surface-variant)", lineHeight: 1.35, margin: 0 }}>
                      {model.notes}
                    </p>
                    {downloading && (
                      <div className="model-progress-section" style={{ marginTop: "2px" }}>
                        <div className="model-progress-label">
                          <span style={{ display: "inline-flex", alignItems: "center", gap: "8px" }}>
                            <span className="loading-dot"></span>
                            Downloading
                          </span>
                          <span>{downloadProgress > 0 ? `${downloadProgress}%` : "Preparing"}</span>
                        </div>
                        <div className="model-progress-bar">
                          <div className="model-progress-fill" style={{ width: `${Math.min(100, Math.max(0, downloadProgress))}%`, transition: "width 0.2s ease" }}></div>
                        </div>
                        {downloadSpeed && (
                          <div style={{ fontSize: "0.7rem", color: "var(--md-sys-color-outline)", marginTop: "4px" }}>
                            {downloadSpeed}
                          </div>
                        )}
                        {renderDownloadControls()}
                      </div>
                    )}
                    <button
                      className={installed ? "m3-btn m3-btn-tonal" : "m3-btn m3-btn-filled"}
                      style={{ height: "36px", marginTop: "auto" }}
                      onClick={() => handleLibraryDownload(model)}
                      disabled={installed || downloadingModelId !== null}
                    >
                      {installed ? <HardDrive size={14} /> : downloading ? <RefreshCw className="progress-spinner" size={14} /> : <DownloadCloud size={14} />}
                      <span>{installed ? tr("Downloaded") : downloading ? tr("Downloading") : needsProjector ? tr("Download Vision File") : tr("Download")}</span>
                    </button>
                    <a
                      href={model.pageUrl || model.url}
                      target="_blank"
                      rel="noreferrer"
                      style={{
                        alignSelf: "center",
                        color: "var(--md-sys-color-primary)",
                        fontSize: "0.75rem",
                        fontWeight: 600,
                        lineHeight: 1.2,
                        textDecoration: "none",
                      }}
                    >
                      {model.pageUrl ? "View on Hugging Face" : "Save to Downloads folder"}
                    </a>
                  </div>
                );
              })}
            </div>
          </div>
        ))}
        {activeModelType === "text" && hasHuggingFaceResults && hasMoreModels && !isSearchingModels && (
          <button
            type="button"
            className="m3-btn m3-btn-tonal model-load-more"
            onClick={handleLoadMoreModels}
            disabled={isLoadingMoreModels}
          >
            {isLoadingMoreModels && <RefreshCw className="progress-spinner" size={16} />}
            <span>{isLoadingMoreModels ? "Loading more models..." : "Load More"}</span>
          </button>
        )}
      </div>

      {/* Local Drag and Drop Importer */}
      <div className="workspace-title-section" style={{ marginTop: "32px", marginBottom: "16px" }}>
        <h3 className="m3-card-title">
          <FolderOpen size={20} style={{ color: "var(--md-sys-color-primary)" }} />
          {tr("Local Model Import")}
        </h3>
      </div>
      {/* Importing Progress Bar */}
      {importProgress !== null && (
        <div className="m3-card" style={{ borderLeft: "4px solid var(--md-sys-color-primary)", marginTop: "24px" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "12px" }}>
            <h4 style={{ fontWeight: 600 }}>Copying Model to local folder: {importInfo.filename}</h4>
            <button className="m3-btn m3-btn-error" style={{ height: "34px", padding: "0 14px" }} onClick={handleCancelImport}>
              <Square size={14} />
              <span>Stop Import</span>
            </button>
          </div>
          <div className="model-progress-section" style={{ margin: "12px 0 6px 0" }}>
            <div className="model-progress-label">
              <span>{importInfo.status} ({importInfo.speed} MB/s)</span>
              <span>{importProgress}% ({importInfo.eta}s remaining)</span>
            </div>
            <div className="model-progress-bar">
              <div className="model-progress-fill" style={{ width: `${importProgress}%`, transition: "width 0.15s ease" }}></div>
            </div>
          </div>
        </div>
      )}

      {activeModelType === "text" && (
        <div className="m3-card" style={{ marginTop: "24px" }}>
          <h4 style={{ fontWeight: 600, marginBottom: "8px", display: "flex", alignItems: "center", gap: "8px" }}>
            <Gauge size={16} /> {tr("Benchmark all models")}
          </h4>
          <p style={{ fontSize: "0.75rem", color: "var(--md-sys-color-outline)", marginBottom: "12px" }}>
            {tr("One prompt, every model, one after another. This can take several minutes.")}
          </p>
          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
            <input
              className="chat-settings-input"
              style={{ flex: "1 1 320px", minWidth: 0 }}
              value={allBenchmarkPrompt}
              onChange={(event) => setAllBenchmarkPrompt(event.target.value)}
              aria-label={tr("Benchmark prompt")}
              spellCheck={false}
            />
            <button type="button" className="m3-btn m3-btn-filled" onClick={handleBenchmarkAll} disabled={allBenchmark.busy || displayedLocalModels.length === 0}>
              {allBenchmark.busy ? <RefreshCw size={14} className="progress-spinner" /> : <Play size={14} />}
              {allBenchmark.busy ? tr("Benchmarking…") : tr("Run benchmark")}
            </button>
          </div>
          {allBenchmark.error && <div className="network-error" role="alert" style={{ marginTop: "10px" }}>{allBenchmark.error}</div>}
          {allBenchmark.rows.length > 0 && (
            <div style={{ overflowX: "auto", marginTop: "14px" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.78rem" }}>
                <thead>
                  <tr style={{ textAlign: "left", color: "var(--md-sys-color-outline)" }}>
                    <th style={{ padding: "6px 8px" }}>{tr("Model")}</th>
                    <th style={{ padding: "6px 8px" }}>{tr("Backend")}</th>
                    <th style={{ padding: "6px 8px", textAlign: "right" }}>{tr("Tokens/s")}</th>
                    <th style={{ padding: "6px 8px", textAlign: "right" }}>{tr("First token")}</th>
                    <th style={{ padding: "6px 8px" }}>{tr("Status")}</th>
                  </tr>
                </thead>
                <tbody>
                  {allBenchmark.rows.map((row) => (
                    <tr key={row.model} style={{ borderTop: "1px solid var(--md-sys-color-outline-variant)" }}>
                      <td style={{ padding: "6px 8px", overflowWrap: "anywhere" }}>{row.model}</td>
                      <td style={{ padding: "6px 8px" }}>{row.backend || "—"}</td>
                      <td style={{ padding: "6px 8px", textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{row.ok ? Number(row.tokensPerSecond).toFixed(2) : "—"}</td>
                      <td style={{ padding: "6px 8px", textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{row.firstTokenMs ? `${row.firstTokenMs} ms` : "—"}</td>
                      <td style={{ padding: "6px 8px", color: row.ok ? "var(--md-sys-color-success)" : "var(--md-sys-color-error)" }} title={row.error || ""}>
                        {row.ok ? tr("Done") : tr("Failed")}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {pathBrowser.open && (
        <div className="app-dialog-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setPathBrowser((previous) => ({ ...previous, open: false })); }}>
          <div className="app-dialog path-browser-dialog" role="dialog" aria-modal="true" aria-label={tr("Choose a GGUF on this key")}>
            <div className="chat-compare-head">
              <h3 style={{ display: "flex", alignItems: "center", gap: "8px", margin: 0 }}>
                <FolderOpen size={18} /> {tr("Choose a GGUF on this key")}
              </h3>
              <button type="button" className="chat-compare-close" onClick={() => setPathBrowser((previous) => ({ ...previous, open: false }))} aria-label={tr("Close")}>
                <X size={16} />
              </button>
            </div>
            <div className="path-browser-bar">
              <button type="button" className="m3-btn m3-btn-outlined" onClick={() => browsePathFolder(pathBrowser.parent === null || pathBrowser.parent === "" ? "" : pathBrowser.parent)} disabled={pathBrowser.loading || pathBrowser.path === ""}>
                <ArrowUp size={14} /> {pathBrowser.path === "" ? tr("This key") : tr("Up")}
              </button>
              <code className="path-browser-current" title={pathBrowser.path || tr("This key")}>{pathBrowser.path || tr("This key")}</code>
            </div>
            {pathBrowser.loading && <p className="settings-option-desc"><RefreshCw size={14} className="progress-spinner" /> {tr("Loading…")}</p>}
            {pathBrowser.error && <div className="network-error" role="alert">{tr(pathBrowser.error)}</div>}
            {!pathBrowser.loading && !pathBrowser.error && pathBrowser.entries.length === 0 && (
              <p className="settings-option-desc">{pathBrowser.path ? tr("No GGUF file or folder here.") : tr("No folder found on this key.")}</p>
            )}
            {!pathBrowser.loading && pathBrowser.entries.length > 0 && (
              <div className="path-browser-list">
                {pathBrowser.entries.map((entry) => (
                  <button
                    key={entry.path}
                    type="button"
                    className={`path-browser-entry ${entry.type === "file" ? "file" : "dir"}`}
                    onClick={() => (entry.type === "file" ? pickBrowsedModel(entry) : browsePathFolder(entry.path))}
                    title={entry.path}
                  >
                    {entry.type === "file" ? <HardDrive size={15} /> : <FolderOpen size={15} />}
                    <span className="path-browser-name">{entry.type === "root" ? tr(entry.name) : entry.name}</span>
                    {entry.type === "file" && <span className="path-browser-size">{formatBytes(entry.sizeBytes)}</span>}
                    {entry.type === "dir" && <span className="path-browser-size">→</span>}
                  </button>
                ))}
              </div>
            )}
            <p className="settings-option-desc" style={{ marginTop: "10px" }}>
              {tr("Only folders and .gguf files are shown. Pick a file to check it, then copy or link it without downloading.")}
            </p>
          </div>
        </div>
      )}

      {activeModelType === "text" && (
        <div className="m3-card" style={{ marginTop: "24px" }}>
          <h4 style={{ fontWeight: 600, marginBottom: "8px", display: "flex", alignItems: "center", gap: "8px" }}>
            <FolderOpen size={16} /> {tr("Import a GGUF already on this disk")}
          </h4>
          <p style={{ fontSize: "0.75rem", color: "var(--md-sys-color-outline)", marginBottom: "12px" }}>
            {tr("Paste the full path of a .gguf file. The file is checked before it is copied or linked into the models folder.")}
          </p>
          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
            <input
              className="chat-settings-input"
              style={{ flex: "1 1 320px", minWidth: 0 }}
              value={pathImport.path}
              onChange={(event) => setPathImport((previous) => ({ ...previous, path: event.target.value, file: null, error: "" }))}
              placeholder={navigator.platform?.startsWith("Win") ? "C:\\Users\\me\\Downloads\\model.gguf" : "/home/me/Downloads/model.gguf"}
              spellCheck={false}
              aria-label={tr("Path of the GGUF file")}
            />
            <button type="button" className="m3-btn m3-btn-outlined" onClick={() => browsePathFolder("")} disabled={pathImport.busy !== ""}>
              <FolderOpen size={14} /> {tr("Browse this key")}
            </button>
            <button type="button" className="m3-btn m3-btn-outlined" onClick={() => inspectPathImport()} disabled={pathImport.busy !== "" || !pathImport.path.trim()}>
              {pathImport.busy === "inspect" ? <RefreshCw size={14} className="progress-spinner" /> : <Search size={14} />}
              {tr("Check file")}
            </button>
          </div>
          {pathImport.error && <div className="network-error" role="alert" style={{ marginTop: "10px" }}>{tr(pathImport.error)}</div>}
          {pathImport.file && (
            <div style={{ marginTop: "12px", display: "grid", gap: "10px" }}>
              <div className="settings-option-desc" style={{ display: "flex", flexWrap: "wrap", gap: "12px" }}>
                <span><b>{tr("File")}</b> {pathImport.file.filename}</span>
                <span><b>{tr("Size")}</b> {pathImport.file.size}</span>
                <span><b>{tr("Free")}</b> {pathImport.file.free}</span>
                <span><b>{tr("Copy needs")}</b> {formatBytes(pathImport.file.neededCopy)}</span>
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: "14px", alignItems: "center" }}>
                <label style={{ display: "inline-flex", alignItems: "center", gap: "6px", fontSize: "0.8rem" }}>
                  <input
                    type="radio"
                    name="path-import-mode"
                    checked={pathImport.mode === "copy"}
                    disabled={!pathImport.file.copyAllowed}
                    onChange={() => setPathImport((previous) => ({ ...previous, mode: "copy" }))}
                  />
                  {tr("Copy")}
                </label>
                <label style={{ display: "inline-flex", alignItems: "center", gap: "6px", fontSize: "0.8rem" }}>
                  <input
                    type="radio"
                    name="path-import-mode"
                    checked={pathImport.mode === "link"}
                    disabled={!pathImport.file.linkAllowed}
                    onChange={() => setPathImport((previous) => ({ ...previous, mode: "link" }))}
                  />
                  {tr("Link (same disk, no second copy)")}
                </label>
                <button
                  type="button"
                  className="m3-btn m3-btn-filled"
                  onClick={runPathImport}
                  disabled={pathImport.busy !== "" || (pathImport.mode === "copy" ? !pathImport.file.copyAllowed : !pathImport.file.linkAllowed)}
                >
                  {pathImport.busy === "import" ? <RefreshCw size={14} className="progress-spinner" /> : <FolderOpen size={14} />}
                  {pathImport.busy === "import" ? tr("Importing…") : pathImport.mode === "link" ? tr("Link model") : tr("Copy model")}
                </button>
              </div>
              {!pathImport.file.copyAllowed && (
                <p className="settings-option-desc">{tr("Not enough free space for a copy. A link needs only the same disk.")}</p>
              )}
            </div>
          )}
        </div>
      )}

      {importReport && activeModelType === "text" && (
        <div className="import-report-card" role="status">
          <div className="import-report-head">
            <CheckCircle2 size={20} />
            <div>
              <strong>{tr("Import complete")}</strong>
              <span>{tr("The file is intact and now part of your library.")}</span>
            </div>
          </div>
          <dl className="import-report-grid">
            <div><dt>{tr("File")}</dt><dd>{importReport.filename}</dd></div>
            <div><dt>{tr("Size")}</dt><dd>{formatBytes(importReport.sizeBytes)}</dd></div>
            <div><dt>{tr("Added")}</dt><dd>{new Date(importReport.addedAt || Date.now()).toLocaleString()}</dd></div>
            <div className="import-report-hash"><dt>SHA-256</dt><dd><code>{importReport.sha256 || "—"}</code></dd></div>
          </dl>
        </div>
      )}

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: "16px", marginTop: "16px" }}>
        <label className="import-box" style={{ margin: 0, height: "100%", justifyContent: "center" }}>
          <input
            type="file"
            style={{ display: "none" }}
            accept={activeModelType === "image" ? ".safetensors,.ckpt" : activeModelType === "text" ? ".gguf" : activeModelType === "speech" ? ".bin" : ".json"}
            onChange={handleImportFile}
            disabled={importProgress !== null}
          />
          <FolderOpen className="import-icon" />
          <span style={{ fontWeight: 600 }}>Import a file</span>
          <span style={{ fontSize: "0.75rem", color: "var(--md-sys-color-outline)", textAlign: "center" }}>
            Select {activeModelType === "image" ? "`.safetensors` or `.ckpt` weights." : activeModelType === "text" ? "`.gguf` weights." : activeModelType === "speech" ? "`whisper.cpp .bin` weights." : "`Kokoro .json` manifest."}
          </span>
        </label>

        {plugins?.hfImport?.enabled !== false && (
        <div className="m3-card" style={{ display: "flex", flexDirection: "column", justifyContent: "center", margin: 0, padding: "20px" }}>
          <h4 style={{ fontWeight: 600, marginBottom: "8px", display: "flex", alignItems: "center", gap: "8px" }}>
            <DownloadCloud size={16} />
            Download Model from URL
          </h4>
          <p style={{ fontSize: "0.75rem", color: "var(--md-sys-color-outline)", marginBottom: "12px" }}>
            Paste a Hugging Face <b>model page</b> link (e.g. <code>https://huggingface.co/owner/repo</code>) or any direct file link and it is resolved and downloaded straight to the right models folder — no need to find the exact file.
          </p>
          {isUrlDownloading ? (
            <div className="model-progress-section" style={{ marginTop: "0px" }}>
              <div className="model-progress-label">
                <span style={{ fontSize: "0.75rem", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", maxWidth: "200px" }} title={downloadingModelId}>
                  {downloadingModelId}
                </span>
                <span>{downloadProgress}%</span>
              </div>
              <div className="model-progress-bar" style={{ margin: "4px 0" }}>
                <div className="model-progress-fill" style={{ width: `${downloadProgress}%`, transition: "width 0.15s ease" }}></div>
              </div>
              <div style={{ fontSize: "0.7rem", color: "var(--md-sys-color-outline)", marginTop: "2px" }}>
                {downloadSpeed}
              </div>
              <button className="m3-btn m3-btn-error" style={{ height: "34px", padding: "0 14px", marginTop: "10px" }} onClick={handleCancelDownload}>
                <Square size={14} />
                <span>{tr("Stop Download")}</span>
              </button>
            </div>
          ) : (
            <form onSubmit={handleUrlDownloadSubmit} style={{ display: "flex", gap: "8px" }}>
              <input
                type="text"
                className="m3-input"
                style={{ flex: 1, height: "40px" }}
                placeholder={tr("Paste a Hugging Face model link or direct URL...")}
                value={downloadUrl}
                onChange={(e) => setDownloadUrl(e.target.value)}
                disabled={downloadingModelId !== null}
              />
              <button 
                type="submit" 
                className="m3-btn m3-btn-filled" 
                style={{ height: "40px" }}
                disabled={downloadingModelId !== null}
              >
                {tr("Download")}
              </button>
            </form>
          )}
        </div>
        )}
      </div>

      {pendingLoadModel && (
        <div style={{ position: "fixed", inset: 0, zIndex: 50, background: "rgba(0,0,0,0.55)", display: "flex", alignItems: "center", justifyContent: "center", padding: "24px" }}>
          <div className="m3-card" style={{ maxWidth: "460px", width: "100%", margin: 0, border: "1px solid var(--md-sys-color-outline-variant)" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "10px" }}>
              <AlertTriangle size={22} style={{ color: "var(--md-sys-color-error)" }} />
              <h3 style={{ fontSize: "1.05rem", fontWeight: 700 }}>Model Already Active</h3>
            </div>
            <p style={{ fontSize: "0.9rem", color: "var(--md-sys-color-on-surface-variant)", lineHeight: 1.45, marginBottom: "16px" }}>
              "{pendingLoadModel.activeRuntime?.model}" is already loaded as a {pendingLoadModel.activeRuntime?.label || "model"} model. Unload it before loading "{pendingLoadModel.modelId}" as a {getModelTypeLabel(pendingLoadModel.targetType)} model.
            </p>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: "10px" }}>
              <button className="m3-btn m3-btn-outlined" onClick={() => setPendingLoadModel(null)} disabled={isUnloading}>
                Cancel
              </button>
              <button className="m3-btn m3-btn-error" onClick={handleUnloadPendingOnly} disabled={isUnloading}>
                <Trash2 size={14} />
                <span>Unload</span>
              </button>
              <button className="m3-btn m3-btn-filled" onClick={handleUnloadThenLoad} disabled={isUnloading}>
                {isUnloading ? <RefreshCw className="progress-spinner" size={14} /> : <RefreshCw size={14} />}
                <span>Unload and Load</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {vramWarning && (
        <div style={{ position: "fixed", inset: 0, zIndex: 100, background: "rgba(0,0,0,0.65)", backdropFilter: "blur(4px)", display: "flex", alignItems: "center", justifyContent: "center", padding: "24px" }}>
          <div className="m3-card" style={{ maxWidth: "480px", width: "100%", margin: 0, padding: "24px", border: "1px solid var(--md-sys-color-error)", boxShadow: "0 8px 32px rgba(0, 0, 0, 0.45)", background: "var(--md-sys-color-surface)" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "12px", marginBottom: "16px" }}>
              <AlertTriangle size={28} style={{ color: "var(--md-sys-color-error)" }} />
              <h3 style={{ fontSize: "1.2rem", fontWeight: 700, margin: 0, color: "var(--md-sys-color-on-surface)" }}>VRAM Limit Exceeded</h3>
            </div>
            <p style={{ fontSize: "0.92rem", color: "var(--md-sys-color-on-surface-variant)", lineHeight: 1.5, marginBottom: "20px", margin: 0 }}>
              The model <strong style={{ color: "var(--md-sys-color-on-surface)" }}>{vramWarning.modelId}</strong> is approximately <strong>{vramWarning.modelSizeGb.toFixed(1)} GB</strong>, which exceeds your currently available GPU VRAM of <strong>{vramWarning.freeVramGb.toFixed(1)} GB free</strong> (out of {vramWarning.totalVramGb.toFixed(1)} GB total).
              <br /><br />
              Loading this model on your GPU may fail, crash the backend, or cause extremely slow generation due to memory spilling.
            </p>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: "10px", flexWrap: "wrap" }}>
              <button 
                className="m3-btn m3-btn-outlined" 
                onClick={() => setVramWarning(null)}
              >
                Cancel
              </button>
              <button 
                className="m3-btn m3-btn-tonal"
                style={{ borderColor: "var(--md-sys-color-primary)", color: "var(--md-sys-color-primary)" }}
                onClick={async () => {
                  const targetModel = vramWarning.modelId;
                  setVramWarning(null);
                  if (setConstraints) {
                    setConstraints((prev) => ({
                      ...prev,
                      backendType: "cpu",
                      useGpu: false,
                    }));
                  }
                  const cpuConstraints = {
                    ...constraints,
                    backendType: "cpu",
                    useGpu: false,
                  };
                  await performLoadModel(targetModel, cpuConstraints);
                }}
              >
                Load on CPU
              </button>
              <button 
                className="m3-btn m3-btn-error" 
                onClick={async () => {
                  const targetModel = vramWarning.modelId;
                  setVramWarning(null);
                  await performLoadModel(targetModel);
                }}
              >
                Proceed anyway (GPU)
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default memo(ModelManager);
