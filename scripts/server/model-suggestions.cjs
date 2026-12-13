/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * model-suggestions.cjs — the curated shelf the setup wizard offers.
 *
 * The old first-run only suggested chat models. A full studio needs code, vision,
 * uncensored and MoE text models, image checkpoints, speech recognition and the
 * video families — sized for the machine in front of you and filtered by the
 * language chosen at setup.
 *
 * Sizes are approximate published figures (marked ≈ in the UI); every entry has
 * a real Hugging Face repo and a direct file, so Download can actually work.
 */

"use strict";

const CATEGORIES = [
  { id: "text", label: "Chat & reasoning", kind: "text" },
  { id: "code", label: "Code", kind: "text" },
  { id: "agentic", label: "Agentic (tools, computer use)", kind: "text" },
  { id: "uncensored", label: "Uncensored", kind: "text" },
  { id: "moe", label: "MoE & big models", kind: "text" },
  { id: "vision", label: "Vision", kind: "text" },
  { id: "image", label: "Image", kind: "image" },
  { id: "speech", label: "Speech recognition", kind: "speech" },
  { id: "music", label: "Music generation", kind: "music" },
  { id: "audio", label: "Audio & voices", kind: "audio" },
  { id: "video", label: "Video", kind: "video" },
];

// `languages` are ISO codes the model handles well; "multi" means broadly
// multilingual, which matters when the studio is used in French or Spanish.
const MODELS = [
  { id: "qwen25-05b", name: "Qwen 2.5 0.5B Instruct", category: "text", kind: "text", repo: "Qwen/Qwen2.5-0.5B-Instruct-GGUF", filename: "qwen2.5-0.5b-instruct-q4_k_m.gguf", sizeGb: 0.5, minRamGb: 2, why: "The smallest real chat model: fast, light, and a good very first download.", languages: ["multi"] },
  { id: "qwen25-3b", name: "Qwen 2.5 3B Instruct", category: "text", kind: "text", repo: "bartowski/Qwen2.5-3B-Instruct-GGUF", filename: "Qwen2.5-3B-Instruct-Q4_K_M.gguf", sizeGb: 2.0, minRamGb: 6, why: "The smallest assistant that still holds a conversation in French.", languages: ["multi"] },
  { id: "qwen25-7b", name: "Qwen 2.5 7B Instruct", category: "text", kind: "text", repo: "bartowski/Qwen2.5-7B-Instruct-GGUF", filename: "Qwen2.5-7B-Instruct-Q4_K_M.gguf", sizeGb: 4.7, minRamGb: 10, why: "Best general chat for 8–12 GB machines, strong in French and English.", languages: ["multi"] },
  { id: "qwen25-14b", name: "Qwen 2.5 14B Instruct", category: "text", kind: "text", repo: "bartowski/Qwen2.5-14B-Instruct-GGUF", filename: "Qwen2.5-14B-Instruct-Q4_K_M.gguf", sizeGb: 9.0, minRamGb: 20, why: "Noticeably better reasoning when you have 20 GB of RAM.", languages: ["multi"] },
  { id: "qwen25-32b", name: "Qwen 2.5 32B Instruct", category: "text", kind: "text", repo: "bartowski/Qwen2.5-32B-Instruct-GGUF", filename: "Qwen2.5-32B-Instruct-Q4_K_M.gguf", sizeGb: 20, minRamGb: 40, why: "Close to cloud quality for long reasoning, needs a big machine.", languages: ["multi"] },
  { id: "gemma3-27b", name: "Gemma 3 27B IT (Q4)", category: "text", kind: "text", repo: "bartowski/gemma-3-27b-it-GGUF", filename: "gemma-3-27b-it-Q4_K_M.gguf", sizeGb: 17, minRamGb: 32, why: "The 27B sweet spot: excellent multilingual writing and vision-free chat.", languages: ["multi"] },
  { id: "llama32-3b", name: "Llama 3.2 3B Instruct", category: "text", kind: "text", repo: "bartowski/Llama-3.2-3B-Instruct-GGUF", filename: "Llama-3.2-3B-Instruct-Q4_K_M.gguf", sizeGb: 2.0, minRamGb: 6, why: "Tiny and fast; good fallback on very small laptops.", languages: ["en", "fr"] },

  { id: "qwen3-8b", name: "Qwen 3 8B", category: "text", kind: "text", repo: "unsloth/Qwen3-8B-GGUF", filename: "Qwen3-8B-Q4_K_M.gguf", sizeGb: 5.0, minRamGb: 12, why: "2025 generation: better reasoning than Qwen 2.5 7B at a similar size.", languages: ["multi"] },
  { id: "gemma3-12b", name: "Gemma 3 12B IT (Q4)", category: "text", kind: "text", repo: "bartowski/gemma-3-12b-it-GGUF", filename: "gemma-3-12b-it-Q4_K_M.gguf", sizeGb: 7.3, minRamGb: 16, why: "Strong multilingual writing and long context for 16 GB machines.", languages: ["multi"] },
  { id: "mistral-small-31-24b", name: "Mistral Small 3.1 24B", category: "text", kind: "text", repo: "bartowski/Mistral-Small-3.1-24B-Instruct-2503-GGUF", filename: "Mistral-Small-3.1-24B-Instruct-2503-Q4_K_M.gguf", sizeGb: 14, minRamGb: 28, why: "Excellent French, function calling and vision-free chat; 32 GB class.", languages: ["multi"] },
  { id: "deepseek-r1-8b", name: "DeepSeek R1 Distill 8B", category: "text", kind: "text", repo: "unsloth/DeepSeek-R1-0528-Qwen3-8B-GGUF", filename: "DeepSeek-R1-0528-Qwen3-8B-Q4_K_M.gguf", sizeGb: 5.0, minRamGb: 12, why: "Shows its reasoning before answering; good for hard questions.", languages: ["multi"] },

  { id: "qwen3-coder-30b-a3b", name: "Qwen3 Coder 30B A3B", category: "agentic", kind: "text", repo: "unsloth/Qwen3-Coder-30B-A3B-Instruct-GGUF", filename: "Qwen3-Coder-30B-A3B-Instruct-Q4_K_M.gguf", sizeGb: 18, minRamGb: 24, why: "Built for tool calling and long agent sessions; MoE so it answers fast on 24 GB.", languages: ["multi"] },
  { id: "devstral-small-2507", name: "Devstral Small 2507", category: "agentic", kind: "text", repo: "unsloth/Devstral-Small-2507-GGUF", filename: "Devstral-Small-2507-Q4_K_M.gguf", sizeGb: 14, minRamGb: 24, why: "Mistral's agentic model: plans, edits files and drives tools without hand-holding.", languages: ["multi"] },
  { id: "glm-45-air", name: "GLM-4.5 Air (MoE, Q4)", category: "agentic", kind: "text", repo: "unsloth/GLM-4.5-Air-GGUF", filename: "GLM-4.5-Air-Q4_K_M.gguf", sizeGb: 65, minRamGb: 96, why: "Strong agentic reasoning and tool use, for workstations with 96 GB of RAM.", languages: ["multi"] },
  { id: "qwen3-30b-a3b-agentic", name: "Qwen3 30B A3B (tools)", category: "agentic", kind: "text", repo: "unsloth/Qwen3-30B-A3B-GGUF", filename: "Qwen3-30B-A3B-Q4_K_M.gguf", sizeGb: 18, minRamGb: 24, why: "General Qwen 3 MoE with reliable function calling for the studio agent.", languages: ["multi"] },

  { id: "qwen25-coder-7b", name: "Qwen 2.5 Coder 7B", category: "code", kind: "text", repo: "bartowski/Qwen2.5-Coder-7B-Instruct-GGUF", filename: "Qwen2.5-Coder-7B-Instruct-Q4_K_M.gguf", sizeGb: 4.7, minRamGb: 10, why: "The default for the Studio Code Agent: fast edits on 8 GB GPUs.", languages: ["multi"] },
  { id: "qwen25-coder-14b", name: "Qwen 2.5 Coder 14B", category: "code", kind: "text", repo: "bartowski/Qwen2.5-Coder-14B-Instruct-GGUF", filename: "Qwen2.5-Coder-14B-Instruct-Q4_K_M.gguf", sizeGb: 9.0, minRamGb: 20, why: "Better multi-file refactors while still fitting a 12 GB card.", languages: ["multi"] },
  { id: "qwen25-coder-32b", name: "Qwen 2.5 Coder 32B", category: "code", kind: "text", repo: "bartowski/Qwen2.5-Coder-32B-Instruct-GGUF", filename: "Qwen2.5-Coder-32B-Instruct-Q4_K_M.gguf", sizeGb: 20, minRamGb: 40, why: "The strongest local coding model of the family; 24 GB VRAM or CPU offload.", languages: ["multi"] },

  { id: "llama32-3b-abliterated", name: "Llama 3.2 3B Abliterated", category: "uncensored", kind: "text", repo: "bartowski/Llama-3.2-3B-Instruct-abliterated-GGUF", filename: "Llama-3.2-3B-Instruct-abliterated-Q4_K_M.gguf", sizeGb: 2.0, minRamGb: 6, why: "Uncensored 3B: refuses far less while staying small.", languages: ["en", "fr"] },
  { id: "llama31-8b-abliterated", name: "Llama 3.1 8B Abliterated", category: "uncensored", kind: "text", repo: "mradermacher/Llama-3.1-8B-Instruct-abliterated-GGUF", filename: "Llama-3.1-8B-Instruct-abliterated.Q4_K_M.gguf", sizeGb: 4.9, minRamGb: 10, why: "A solid uncensored general model with good instruction following.", languages: ["en", "fr"] },
  { id: "dolphin-8b", name: "Dolphin 2.9 Llama 3 8B", category: "uncensored", kind: "text", repo: "bartowski/dolphin-2.9-llama3-8b-GGUF", filename: "dolphin-2.9-llama3-8b-Q4_K_M.gguf", sizeGb: 4.9, minRamGb: 10, why: "Classic uncensored assistant, strong at role-play and direct answers.", languages: ["en"] },
  { id: "nemomix-12b", name: "NemoMix Unleashed 12B", category: "uncensored", kind: "text", repo: "mradermacher/NemoMix-Unleashed-12B-GGUF", filename: "NemoMix-Unleashed-12B.Q4_K_M.gguf", sizeGb: 7.5, minRamGb: 16, why: "Uncensored 12B with Mistral-Nemo quality and long context.", languages: ["en", "fr"] },
  { id: "cydonia-24b", name: "Cydonia 24B v4", category: "uncensored", kind: "text", repo: "bartowski/TheDrummer_Cydonia-24B-v4.1-GGUF", filename: "TheDrummer_Cydonia-24B-v4.1-Q4_K_M.gguf", sizeGb: 14, minRamGb: 28, why: "Big uncensored role-play / writing model for 24 GB machines.", languages: ["en"] },

  { id: "qwen3-30b-a3b", name: "Qwen 3 30B A3B (MoE, Q4)", category: "moe", kind: "text", repo: "unsloth/Qwen3-30B-A3B-GGUF", filename: "Qwen3-30B-A3B-Q4_K_M.gguf", sizeGb: 18, minRamGb: 24, why: "Mixture-of-Experts: 30B quality at 3B speed when it fits in RAM.", languages: ["multi"] },
  { id: "qwen3-30b-a3b-q2", name: "Qwen 3 30B A3B (MoE, Q2)", category: "moe", kind: "text", repo: "unsloth/Qwen3-30B-A3B-GGUF", filename: "Qwen3-30B-A3B-Q2_K.gguf", sizeGb: 11.5, minRamGb: 16, why: "The MoE squeezed into 16 GB: some quality loss, still 30B knowledge.", languages: ["multi"] },
  { id: "mixtral-8x7b", name: "Mixtral 8x7B Instruct", category: "moe", kind: "text", repo: "TheBloke/Mixtral-8x7B-Instruct-v0.1-GGUF", filename: "mixtral-8x7b-instruct-v0.1.Q4_K_M.gguf", sizeGb: 26, minRamGb: 32, why: "The original open MoE; excellent French, needs 32 GB of RAM.", languages: ["multi"] },
  { id: "deepseek-coder-v2-lite", name: "DeepSeek Coder V2 Lite", category: "moe", kind: "text", repo: "bartowski/DeepSeek-Coder-V2-Lite-Instruct-GGUF", filename: "DeepSeek-Coder-V2-Lite-Instruct-Q4_K_M.gguf", sizeGb: 10.4, minRamGb: 20, why: "16B MoE specialised in code, fast because only 2.4B run per token.", languages: ["en"] },

  { id: "qwen25-vl-7b", name: "Qwen 2.5 VL 7B", category: "vision", kind: "text", repo: "bartowski/Qwen2.5-VL-7B-Instruct-GGUF", filename: "Qwen2.5-VL-7B-Instruct-Q4_K_M.gguf", sizeGb: 4.7, minRamGb: 12, projector: "mmproj-Qwen2.5-VL-7B-Instruct-f16.gguf", why: "Read screenshots, diagrams and photos; also a good chat model.", languages: ["multi"] },
  { id: "llama32-11b-vision", name: "Llama 3.2 11B Vision", category: "vision", kind: "text", repo: "bartowski/Llama-3.2-11B-Vision-Instruct-GGUF", filename: "Llama-3.2-11B-Vision-Instruct-Q4_K_M.gguf", sizeGb: 7.5, minRamGb: 16, projector: "mmproj-Llama-3.2-11B-Vision-Instruct-f16.gguf", why: "Strong English vision model with a small footprint.", languages: ["en"] },

  { id: "sdxl-base", name: "SDXL Base 1.0", category: "image", kind: "image", repo: "stabilityai/stable-diffusion-xl-base-1.0", filename: "sd_xl_base_1.0.safetensors", sizeGb: 6.9, minRamGb: 12, why: "The reference image checkpoint: reliable, well supported by every backend.", languages: ["multi"] },
  { id: "dreamshaper-xl-lightning", name: "DreamShaper XL Lightning", category: "image", kind: "image", repo: "Lykon/dreamshaper-xl-lightning", filename: "DreamShaperXL_Lightning.safetensors", sizeGb: 6.5, minRamGb: 10, why: "4-step generation: the fastest good-looking SDXL on modest GPUs.", languages: ["multi"] },
  { id: "flux-schnell", name: "FLUX.1 schnell", category: "image", kind: "image", repo: "black-forest-labs/FLUX.1-schnell", filename: "flux1-schnell.safetensors", sizeGb: 23.8, minRamGb: 32, why: "The best open image quality right now, needs 24 GB VRAM or offload.", languages: ["multi"] },

  { id: "whisper-small", name: "Whisper Small", category: "speech", kind: "speech", repo: "ggerganov/whisper.cpp", filename: "ggml-small.bin", sizeGb: 0.47, minRamGb: 8, why: "Good dictation in 99 languages, including French, at real-time speed.", languages: ["multi"] },
  { id: "whisper-medium", name: "Whisper Medium", category: "speech", kind: "speech", repo: "ggerganov/whisper.cpp", filename: "ggml-medium.bin", sizeGb: 1.5, minRamGb: 12, why: "More accurate transcription when you can spare the RAM.", languages: ["multi"] },

  { id: "stable-audio-open", name: "Stable Audio Open 1.0", category: "music", kind: "music", repo: "stabilityai/stable-audio-open-1.0", filename: "model.safetensors", sizeGb: 4.9, minRamGb: 16, minVramGb: 8, why: "Real local music and sound-effect generation, up to 47 s per clip.", languages: ["en"] },
  { id: "musicgen-medium", name: "MusicGen Medium", category: "music", kind: "music", repo: "facebook/musicgen-medium", filename: "state_dict.bin", sizeGb: 6.5, minRamGb: 16, minVramGb: 8, why: "Meta's text-to-music model: melodies from a prompt, 30 s at a time.", languages: ["en"] },
  { id: "ace-step", name: "ACE-Step v1 3.5B", category: "music", kind: "music", repo: "ACE-Step/ACE-Step-v1-3.5B", filename: "ace_step_v1_3.5b.safetensors", sizeGb: 7.0, minRamGb: 20, minVramGb: 12, why: "Songs with vocals structure, fast on a 12 GB GPU.", languages: ["multi"] },

  { id: "kokoro-82m", name: "Kokoro 82M voices", category: "audio", kind: "audio", repo: "hexgrad/Kokoro-82M", filename: "kokoro-v1_0.pth", sizeGb: 0.33, minRamGb: 4, why: "Tiny, natural text-to-speech already used by the Text to Speech tab.", languages: ["en", "fr"] },

  { id: "wan21-1.3b", name: "Wan 2.1 T2V 1.3B", category: "video", kind: "video", videoModelId: "wan21-t2v-1.3b", sizeGb: 14, minRamGb: 16, minVramGb: 8, why: "Real local text-to-video at 832×480 on an 8 GB GPU.", languages: ["multi"] },
  { id: "wan22-5b", name: "Wan 2.2 TI2V 5B", category: "video", kind: "video", videoModelId: "wan22-ti2v-5b", sizeGb: 22, minRamGb: 24, minVramGb: 12, why: "720p/24 fps local video, the best quality/VRAM balance.", languages: ["multi"] },
  { id: "ltx-video", name: "LTX-Video 0.9.5", category: "video", kind: "video", videoModelId: "ltx-video", sizeGb: 9, minRamGb: 24, minVramGb: 12, why: "Much faster than Wan with the same class of output.", languages: ["multi"] },
  { id: "animatediff-lightning", name: "AnimateDiff Lightning", category: "video", kind: "video", videoModelId: "animatediff-lightning", sizeGb: 4.2, minRamGb: 12, minVramGb: 6, why: "The only video model that is comfortable on a 6 GB card.", languages: ["multi"] },
];

const LAUNCH_LANGUAGES = [
  { id: "fr", label: "Français" },
  { id: "en", label: "English" },
  { id: "es", label: "Español" },
  { id: "de", label: "Deutsch" },
  { id: "it", label: "Italiano" },
  { id: "pt", label: "Português" },
  { id: "ar", label: "العربية" },
  { id: "zh", label: "中文" },
  { id: "ja", label: "日本語" },
  { id: "ru", label: "Русский" },
];

function downloadUrlFor(entry) {
  if (!entry || !entry.repo || !entry.filename) return "";
  return `https://huggingface.co/${entry.repo}/resolve/main/${encodeURIComponent(entry.filename)}`;
}

function projectorUrlFor(entry) {
  if (!entry?.projector) return "";
  return `https://huggingface.co/${entry.repo}/resolve/main/${encodeURIComponent(entry.projector)}`;
}

function findSuggestion(id) {
  return MODELS.find((entry) => entry.id === String(id || "").toLowerCase()) || null;
}

function fitsHardware(entry, hardware = {}) {
  const ram = Number(hardware.ramGb) || 0;
  const vram = Number(hardware.vramGb) || 0;
  if (entry.kind === "video") {
    // Video is GPU-bound; without a GPU the catalog itself says cpu-only.
    return vram >= (entry.minVramGb || 8) || (vram === 0 && ram >= entry.minRamGb);
  }
  return !ram || ram >= (entry.minRamGb || 0);
}

/** Bonus for speaking the language chosen at setup. */
function languageScore(entry, language) {
  const lang = String(language || "en").toLowerCase();
  if (lang === "en") return 0;
  const languages = entry.languages || [];
  if (languages.includes("multi")) return 3;
  if (languages.includes(lang)) return 2;
  return 0;
}

/**
 * The catalog for this machine, grouped, with one recommendation per category.
 * @param {{ramGb?:number, vramGb?:number}} hardware
 */
function catalogForHardware(hardware = {}, options = {}) {
  const language = String(options.language || "en");
  const maxPerCategory = Math.max(1, Math.min(12, Number(options.maxPerCategory) || 6));
  const groups = [];
  const recommended = [];

  for (const category of CATEGORIES) {
    const entries = MODELS
      .filter((entry) => entry.category === category.id)
      .map((entry) => ({
        ...entry,
        url: downloadUrlFor(entry),
        projectorUrl: projectorUrlFor(entry),
        fits: fitsHardware(entry, hardware),
        score: languageScore(entry, language) + (fitsHardware(entry, hardware) ? 10 : 0) - (entry.minRamGb || 0) / 100,
      }))
      .sort((a, b) => b.score - a.score || a.sizeGb - b.sizeGb);
    const usable = entries.filter((entry) => entry.fits);
    if (usable.length === 0) {
      // Never hide a whole category on a small machine: show the lightest entry
      // with fits=false so the person can still download it knowingly.
      const lightest = { ...[...entries].sort((a, b) => a.sizeGb - b.sizeGb)[0], fits: false };
      groups.push({ id: category.id, label: category.label, models: [lightest] });
      continue;
    }
    groups.push({ id: category.id, label: category.label, models: usable.slice(0, maxPerCategory) });
    recommended.push({ ...usable[0], categoryLabel: category.label });
  }

  return {
    language,
    hardware,
    groups,
    recommended,
    totalGb: Math.round(recommended.reduce((total, entry) => total + (Number(entry.sizeGb) || 0), 0) * 10) / 10,
  };
}

/** Download plans for "install everything recommended". */
function downloadPlan(ids) {
  const wanted = Array.isArray(ids) ? ids : [];
  return wanted
    .map((id) => findSuggestion(id))
    .filter(Boolean)
    .map((entry) => ({
      id: entry.id,
      kind: entry.kind,
      filename: entry.filename,
      repo: entry.repo,
      videoModelId: entry.videoModelId || "",
      url: downloadUrlFor(entry),
      projectorUrl: projectorUrlFor(entry),
      sizeGb: entry.sizeGb,
    }));
}

module.exports = {
  CATEGORIES,
  MODELS,
  LAUNCH_LANGUAGES,
  findSuggestion,
  downloadUrlFor,
  projectorUrlFor,
  fitsHardware,
  languageScore,
  catalogForHardware,
  downloadPlan,
};
