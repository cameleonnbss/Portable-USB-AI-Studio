/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

// Curated catalog: Qwen "abliterated" models (safety-refusal direction removed
// from the weights) in several sizes, each with selectable GGUF quantizations.
//
// Every repository, filename and size below was verified against the Hugging
// Face API, so a download starts on a file that really exists. Sizes are the
// GGUF file size; RAM guidance adds room for the KV cache and llama.cpp itself.

const QUANT_NOTES = {
  Q4_K_M: "Best size/quality balance — recommended default.",
  Q5_K_M: "A little sharper than Q4, roughly 15% larger.",
  Q6_K: "Near-lossless for most prompts, noticeably larger.",
  Q8_0: "Reference quality, largest and slowest to run.",
};

const QUANT_ORDER = ["Q4_K_M", "Q5_K_M", "Q6_K", "Q8_0"];

const variant = (quant, filename, sizeGb) => ({
  quant,
  filename,
  sizeGb,
  sizeLabel: `${sizeGb.toFixed(sizeGb >= 100 ? 0 : sizeGb >= 10 ? 1 : 2)} GB`,
  note: QUANT_NOTES[quant] || "",
  minRamGb: Math.ceil(sizeGb + 2.5),
  recommendedRamGb: Math.ceil(sizeGb + 5),
});

const size = ({ id, label, repo, params, context, notes, variants }) => ({
  id,
  label,
  params,
  repo,
  context,
  notes,
  variants: [...variants].sort((a, b) => QUANT_ORDER.indexOf(a.quant) - QUANT_ORDER.indexOf(b.quant)),
});

export const ABLITERATED_MODEL_FAMILIES = [
  {
    id: "qwen2.5-abliterated",
    label: "Qwen 2.5 Instruct — Abliterated",
    shortLabel: "Qwen 2.5",
    vendor: "huihui-ai / mradermacher / zetasepic",
    description:
      "Qwen 2.5 with the refusal direction removed, quantized to GGUF for llama.cpp. Strong multilingual writing and coding, no sermonising.",
    sizes: [
      size({
        id: "qwen2.5-3b",
        label: "3B — smallest",
        params: "3B",
        repo: "mradermacher/Qwen2.5-3B-Instruct-abliterated-GGUF",
        context: 32768,
        notes: "Runs on almost anything, including low-power laptops and 4 GB GPUs.",
        variants: [
          variant("Q4_K_M", "Qwen2.5-3B-Instruct-abliterated.Q4_K_M.gguf", 1.93),
          variant("Q5_K_M", "Qwen2.5-3B-Instruct-abliterated.Q5_K_M.gguf", 2.22),
          variant("Q6_K", "Qwen2.5-3B-Instruct-abliterated.Q6_K.gguf", 2.54),
          variant("Q8_0", "Qwen2.5-3B-Instruct-abliterated.Q8_0.gguf", 3.29),
        ],
      }),
      size({
        id: "qwen2.5-7b",
        label: "7B — balanced",
        params: "7B",
        repo: "mradermacher/Qwen2.5-7B-Instruct-abliterated-GGUF",
        context: 32768,
        notes: "The usual sweet spot: good general knowledge, fits an 8 GB GPU at Q4.",
        variants: [
          variant("Q4_K_M", "Qwen2.5-7B-Instruct-abliterated.Q4_K_M.gguf", 4.68),
          variant("Q5_K_M", "Qwen2.5-7B-Instruct-abliterated.Q5_K_M.gguf", 5.44),
          variant("Q6_K", "Qwen2.5-7B-Instruct-abliterated.Q6_K.gguf", 6.25),
          variant("Q8_0", "Qwen2.5-7B-Instruct-abliterated.Q8_0.gguf", 8.1),
        ],
      }),
      size({
        id: "qwen2.5-14b",
        label: "14B — higher quality",
        params: "14B",
        repo: "mradermacher/Qwen2.5-14B-Instruct-abliterated-GGUF",
        context: 32768,
        notes: "Clearly better reasoning than 7B; wants 12–16 GB of VRAM or a lot of RAM.",
        variants: [
          variant("Q4_K_M", "Qwen2.5-14B-Instruct-abliterated.Q4_K_M.gguf", 8.99),
          variant("Q5_K_M", "Qwen2.5-14B-Instruct-abliterated.Q5_K_M.gguf", 10.51),
          variant("Q6_K", "Qwen2.5-14B-Instruct-abliterated.Q6_K.gguf", 12.12),
          variant("Q8_0", "Qwen2.5-14B-Instruct-abliterated.Q8_0.gguf", 15.7),
        ],
      }),
      size({
        id: "qwen2.5-32b",
        label: "32B — maximum quality",
        params: "32B",
        repo: "zetasepic/Qwen2.5-32B-Instruct-abliterated-v2-GGUF",
        context: 32768,
        notes: "Heavy model for high-end machines. No Q5 quant is published for this conversion.",
        variants: [
          variant("Q4_K_M", "Qwen2.5-32B-Instruct-abliterated-v2-Q4_K_M.gguf", 19.85),
          variant("Q6_K", "Qwen2.5-32B-Instruct-abliterated-v2-Q6_K.gguf", 26.89),
          variant("Q8_0", "Qwen2.5-32B-Instruct-abliterated-v2-Q8_0.gguf", 34.82),
        ],
      }),
    ],
  },
  {
    id: "qwen3-abliterated",
    label: "Qwen 3 — Abliterated",
    shortLabel: "Qwen 3",
    vendor: "mlabonne / Josiefied / mradermacher",
    description:
      "The newer Qwen 3 generation with the refusal direction removed. Better reasoning and instruction following than 2.5, including a 30B-A3B mixture-of-experts that stays fast.",
    sizes: [
      size({
        id: "qwen3-4b",
        label: "4B — smallest",
        params: "4B",
        repo: "bartowski/mlabonne_Qwen3-4B-abliterated-GGUF",
        context: 40960,
        notes: "Great first download: fast, good writing, runs on modest hardware.",
        variants: [
          variant("Q4_K_M", "mlabonne_Qwen3-4B-abliterated-Q4_K_M.gguf", 2.5),
          variant("Q5_K_M", "mlabonne_Qwen3-4B-abliterated-Q5_K_M.gguf", 2.89),
          variant("Q6_K", "mlabonne_Qwen3-4B-abliterated-Q6_K.gguf", 3.31),
          variant("Q8_0", "mlabonne_Qwen3-4B-abliterated-Q8_0.gguf", 4.28),
        ],
      }),
      size({
        id: "qwen3-8b",
        label: "8B — balanced",
        params: "8B",
        repo: "bartowski/Goekdeniz-Guelmez_Josiefied-Qwen3-8B-abliterated-v1-GGUF",
        context: 40960,
        notes: "Balanced everyday model with noticeably better reasoning than 4B.",
        variants: [
          variant("Q4_K_M", "Goekdeniz-Guelmez_Josiefied-Qwen3-8B-abliterated-v1-Q4_K_M.gguf", 5.03),
          variant("Q5_K_M", "Goekdeniz-Guelmez_Josiefied-Qwen3-8B-abliterated-v1-Q5_K_M.gguf", 5.85),
          variant("Q6_K", "Goekdeniz-Guelmez_Josiefied-Qwen3-8B-abliterated-v1-Q6_K.gguf", 6.73),
          variant("Q8_0", "Goekdeniz-Guelmez_Josiefied-Qwen3-8B-abliterated-v1-Q8_0.gguf", 8.71),
        ],
      }),
      size({
        id: "qwen3-14b",
        label: "14B — higher quality",
        params: "14B",
        repo: "mradermacher/Qwen3-14B-abliterated-GGUF",
        context: 40960,
        notes: "Strong long-form writer; comfortable on 12–16 GB of VRAM at Q4.",
        variants: [
          variant("Q4_K_M", "Qwen3-14B-abliterated.Q4_K_M.gguf", 9.0),
          variant("Q5_K_M", "Qwen3-14B-abliterated.Q5_K_M.gguf", 10.51),
          variant("Q6_K", "Qwen3-14B-abliterated.Q6_K.gguf", 12.12),
          variant("Q8_0", "Qwen3-14B-abliterated.Q8_0.gguf", 15.7),
        ],
      }),
      size({
        id: "qwen3-30b-a3b",
        label: "30B-A3B (MoE) — fast large model",
        params: "30B total / 3B active",
        repo: "mradermacher/Huihui-Qwen3-30B-A3B-Instruct-2507-abliterated-GGUF",
        context: 262144,
        notes: "Mixture-of-experts: 30B of knowledge but only ~3B active per token, so it answers much faster than a dense 30B.",
        variants: [
          variant("Q4_K_M", "Huihui-Qwen3-30B-A3B-Instruct-2507-abliterated.Q4_K_M.gguf", 18.56),
          variant("Q5_K_M", "Huihui-Qwen3-30B-A3B-Instruct-2507-abliterated.Q5_K_M.gguf", 21.73),
          variant("Q6_K", "Huihui-Qwen3-30B-A3B-Instruct-2507-abliterated.Q6_K.gguf", 25.09),
          variant("Q8_0", "Huihui-Qwen3-30B-A3B-Instruct-2507-abliterated.Q8_0.gguf", 32.48),
        ],
      }),
      size({
        id: "qwen3-32b",
        label: "32B — maximum quality",
        params: "32B",
        repo: "mradermacher/Qwen3-32B-abliterated-GGUF",
        context: 40960,
        notes: "Dense flagship for high-end workstations; slow on CPU-only machines.",
        variants: [
          variant("Q4_K_M", "Qwen3-32B-abliterated.Q4_K_M.gguf", 19.76),
          variant("Q5_K_M", "Qwen3-32B-abliterated.Q5_K_M.gguf", 23.21),
          variant("Q6_K", "Qwen3-32B-abliterated.Q6_K.gguf", 26.88),
          variant("Q8_0", "Qwen3-32B-abliterated.Q8_0.gguf", 34.82),
        ],
      }),
    ],
  },
];

// Quantizations in the order they should be offered, smallest first.
export const ABLITERATED_QUANT_ORDER = [...QUANT_ORDER];

// Preferred default quantization when a size is first shown.
export const DEFAULT_QUANT = "Q4_K_M";

export function defaultVariantForSize(modelSize) {
  const variants = modelSize?.variants || [];
  return variants.find((item) => item.quant === DEFAULT_QUANT) || variants[0] || null;
}

export function downloadForVariant(modelSize, modelVariant) {
  if (!modelSize?.repo || !modelVariant?.filename) return null;
  return {
    url: `https://huggingface.co/${modelSize.repo}/resolve/main/${encodeURIComponent(modelVariant.filename)}`,
    filename: modelVariant.filename,
  };
}

export function formatGb(value) {
  const number = Number(value) || 0;
  return `${number >= 100 ? number.toFixed(0) : number >= 10 ? number.toFixed(1) : number.toFixed(2)} GB`;
}

export default ABLITERATED_MODEL_FAMILIES;
