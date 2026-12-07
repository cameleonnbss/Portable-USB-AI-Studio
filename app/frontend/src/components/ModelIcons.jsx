/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

// One icon language for every model type. Used in the Model Manager list, the
// Control Center, the setup wizard and Jarvis so a file looks the same
// everywhere. The family tint helps scan a long list at a glance.

import {
  Braces, Image as ImageIcon, Video, Mic, Volume2, Eye, Binary, Box,
  Sparkles, Music4, Layers,
} from "lucide-react";

const FAMILY_TONES = {
  qwen: "#7c5cff",
  llama: "#3b82f6",
  gemma: "#10b981",
  mistral: "#f59e0b",
  deepseek: "#0ea5e9",
  phi: "#ec4899",
  smol: "#14b8a6",
  glm: "#8b5cf6",
  command: "#ef4444",
  flux: "#f97316",
  sdxl: "#f472b6",
  "stable-diffusion": "#a855f7",
  pony: "#fb7185",
  whisper: "#22c55e",
  tts: "#06b6d4",
};

export function modelFamily(filename = "") {
  const name = String(filename).toLowerCase();
  if (/qwen|qwq/.test(name)) return "qwen";
  if (/llama|vicuna|hermes/.test(name)) return "llama";
  if (/gemma|paligemma/.test(name)) return "gemma";
  if (/mistral|mixtral|nemo/.test(name)) return "mistral";
  if (/deepseek|r1/.test(name)) return "deepseek";
  if (/phi-?\d|phi3|phi4/.test(name)) return "phi";
  if (/smol|mobilellm/.test(name)) return "smol";
  if (/glm/.test(name)) return "glm";
  if (/command-r/.test(name)) return "command";
  if (/flux/.test(name)) return "flux";
  if (/sdxl|juggernaut|realvis|animagine|dreamshaper/.test(name)) return "sdxl";
  if (/stable[-_ ]?diffusion|sd15|sd21/.test(name)) return "stable-diffusion";
  if (/pony/.test(name)) return "pony";
  if (/whisper|ggml-.*\.bin/.test(name)) return "whisper";
  if (/kokoro|tts/.test(name)) return "tts";
  return "other";
}

/**
 * @param {string} filename
 * @param {string} kind  text | image | speech | tts | video | embedding
 */
export function describeModel(filename, kind = "") {
  const name = String(filename || "").toLowerCase();
  const type = String(kind || "").toLowerCase();
  const family = modelFamily(name);
  const tone = FAMILY_TONES[family] || "var(--md-sys-color-primary)";

  if (type === "speech" || /whisper/.test(name)) {
    return { Icon: Mic, label: "Speech-to-text", tone: FAMILY_TONES.whisper };
  }
  if (type === "tts" || /kokoro|\.onnx$/.test(name)) {
    return { Icon: Volume2, label: "Text-to-speech", tone: FAMILY_TONES.tts };
  }
  if (type === "video" || /wan|animate/.test(name)) {
    return { Icon: Video, label: "Video", tone: "#ef4444" };
  }
  if (/mmproj|projector|vae|clip[_ ]?l|taesd/.test(name)) {
    return { Icon: Layers, label: "Auxiliary file", tone: "var(--md-sys-color-outline)" };
  }
  if (/bge|e5[-_]|gte[-_]|nomic|embed|rerank/.test(name)) {
    return { Icon: Binary, label: "Embeddings", tone: "#64748b" };
  }
  if (type === "image" || /\.(safetensors|ckpt)$/.test(name)) {
    if (/music|audio/.test(name)) return { Icon: Music4, label: "Audio model", tone: "#8b5cf6" };
    return { Icon: ImageIcon, label: "Image diffusion", tone };
  }
  if (/vision|vl[-_.]|llava|minicpm[-_]?v|internvl|moondream|smolvlm/.test(name)) {
    return { Icon: Eye, label: "Vision + text", tone };
  }
  if (/coder|code|starcoder|devstral/.test(name)) {
    return { Icon: Braces, label: "Code", tone };
  }
  if (name.endsWith(".gguf")) {
    return { Icon: Sparkles, label: "Text (GGUF)", tone };
  }
  return { Icon: Box, label: "Model", tone };
}

export function ModelBadge({ filename, kind = "", size = 16, withLabel = false, className = "" }) {
  const { Icon, label, tone } = describeModel(filename, kind);
  return (
    <span
      className={`model-badge ${className}`.trim()}
      title={`${label} — ${modelFamily(filename)}`}
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: "6px",
        color: tone,
        flexShrink: 0,
      }}
    >
      <span
        style={{
          width: size + 12,
          height: size + 12,
          borderRadius: "10px",
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          background: `color-mix(in srgb, ${tone} 14%, transparent)`,
          border: `1px solid color-mix(in srgb, ${tone} 28%, transparent)`,
        }}
      >
        <Icon size={size} strokeWidth={2} />
      </span>
      {withLabel && <span style={{ fontSize: "0.72rem", fontWeight: 600, opacity: 0.85 }}>{label}</span>}
    </span>
  );
}
