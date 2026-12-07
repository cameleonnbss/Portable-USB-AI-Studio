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
  {
    id: "qwen2.5-coder-abliterated",
    label: "Qwen 2.5 Coder — Abliterated",
    shortLabel: "Qwen Coder",
    vendor: "mradermacher",
    description:
      "The coding-specialised Qwen 2.5 Coder with the refusal direction removed. Same Q4/Q5/Q6/Q8 quants, tuned for long source files and agent-style work.",
    sizes: [
      size({
        id: "qwen2.5-coder-7b",
        label: "7B — coding on modest hardware",
        params: "7B",
        repo: "mradermacher/Qwen2.5-Coder-7B-Instruct-abliterated-GGUF",
        context: 32768,
        notes: "Completes and refactors code quickly; a good default for a laptop with 8 GB of VRAM.",
        variants: [
          variant("Q4_K_M", "Qwen2.5-Coder-7B-Instruct-abliterated.Q4_K_M.gguf", 4.68),
          variant("Q5_K_M", "Qwen2.5-Coder-7B-Instruct-abliterated.Q5_K_M.gguf", 5.44),
          variant("Q6_K", "Qwen2.5-Coder-7B-Instruct-abliterated.Q6_K.gguf", 6.25),
          variant("Q8_0", "Qwen2.5-Coder-7B-Instruct-abliterated.Q8_0.gguf", 8.1),
        ],
      }),
      size({
        id: "qwen2.5-coder-14b",
        label: "14B — stronger refactors",
        params: "14B",
        repo: "mradermacher/Qwen2.5-Coder-14B-Instruct-abliterated-GGUF",
        context: 32768,
        notes: "Better at multi-file changes and long functions; wants 12–16 GB of VRAM at Q4.",
        variants: [
          variant("Q4_K_M", "Qwen2.5-Coder-14B-Instruct-abliterated.Q4_K_M.gguf", 8.99),
          variant("Q5_K_M", "Qwen2.5-Coder-14B-Instruct-abliterated.Q5_K_M.gguf", 10.51),
          variant("Q6_K", "Qwen2.5-Coder-14B-Instruct-abliterated.Q6_K.gguf", 12.12),
          variant("Q8_0", "Qwen2.5-Coder-14B-Instruct-abliterated.Q8_0.gguf", 15.7),
        ],
      }),
      size({
        id: "qwen2.5-coder-32b",
        label: "32B — maximum coding quality",
        params: "32B",
        repo: "mradermacher/Qwen2.5-Coder-32B-Instruct-abliterated-GGUF",
        context: 32768,
        notes: "Flagship coder for workstations: strongest at large codebases, slow on CPU only.",
        variants: [
          variant("Q4_K_M", "Qwen2.5-Coder-32B-Instruct-abliterated.Q4_K_M.gguf", 19.85),
          variant("Q5_K_M", "Qwen2.5-Coder-32B-Instruct-abliterated.Q5_K_M.gguf", 23.26),
          variant("Q6_K", "Qwen2.5-Coder-32B-Instruct-abliterated.Q6_K.gguf", 26.89),
          variant("Q8_0", "Qwen2.5-Coder-32B-Instruct-abliterated.Q8_0.gguf", 34.82),
        ],
      }),
    ],
  },
  {
    id: "llama-abliterated",
    label: "Llama 3 — Abliterated",
    shortLabel: "Llama 3",
    vendor: "mradermacher / huihui-ai",
    description:
      "Meta's Llama 3.1 and 3.2 instruct models with the refusal direction removed. Long 128k context, natural prose and a very light 3B option.",
    sizes: [
      size({
        id: "llama-3.2-3b",
        label: "3.2 3B — ultra light",
        params: "3B",
        repo: "mradermacher/Llama-3.2-3B-Instruct-abliterated-GGUF",
        context: 131072,
        notes: "Runs on a small laptop or a 4 GB GPU; great for quick drafts and summaries.",
        variants: [
          variant("Q4_K_M", "Llama-3.2-3B-Instruct-abliterated.Q4_K_M.gguf", 2.24),
          variant("Q5_K_M", "Llama-3.2-3B-Instruct-abliterated.Q5_K_M.gguf", 2.59),
          variant("Q6_K", "Llama-3.2-3B-Instruct-abliterated.Q6_K.gguf", 2.97),
          variant("Q8_0", "Llama-3.2-3B-Instruct-abliterated.Q8_0.gguf", 3.84),
        ],
      }),
      size({
        id: "llama-3.1-8b",
        label: "3.1 8B — balanced",
        params: "8B",
        repo: "mradermacher/Llama-3.1-8B-Instruct-abliterated-GGUF",
        context: 131072,
        notes: "The classic 8B workhorse with a 128k context; comfortable on an 8 GB GPU at Q4.",
        variants: [
          variant("Q4_K_M", "Llama-3.1-8B-Instruct-abliterated.Q4_K_M.gguf", 4.92),
          variant("Q5_K_M", "Llama-3.1-8B-Instruct-abliterated.Q5_K_M.gguf", 5.73),
          variant("Q6_K", "Llama-3.1-8B-Instruct-abliterated.Q6_K.gguf", 6.6),
          variant("Q8_0", "Llama-3.1-8B-Instruct-abliterated.Q8_0.gguf", 8.54),
        ],
      }),
    ],
  },
  {
    id: "gemma3-abliterated",
    label: "Gemma 3 — Abliterated",
    shortLabel: "Gemma 3",
    vendor: "mradermacher / huihui-ai",
    description:
      "Gemma 3 instruction models with the refusal direction removed, in 4B, 12B and 27B. Strong multilingual writing and a 128k context window.",
    sizes: [
      size({
        id: "gemma3-4b",
        label: "4B — smallest",
        params: "4B",
        repo: "mradermacher/gemma-3-4b-it-abliterated-GGUF",
        context: 131072,
        notes: "Fast and surprisingly capable; the lightest Gemma 3 size.",
        variants: [
          variant("Q4_K_M", "gemma-3-4b-it-abliterated.Q4_K_M.gguf", 2.49),
          variant("Q5_K_M", "gemma-3-4b-it-abliterated.Q5_K_M.gguf", 2.83),
          variant("Q6_K", "gemma-3-4b-it-abliterated.Q6_K.gguf", 3.19),
          variant("Q8_0", "gemma-3-4b-it-abliterated.Q8_0.gguf", 4.13),
        ],
      }),
      size({
        id: "gemma3-12b",
        label: "12B — balanced",
        params: "12B",
        repo: "mradermacher/gemma-3-12b-it-abliterated-GGUF",
        context: 131072,
        notes: "The usual Gemma sweet spot: noticeably better prose than 4B at 12–16 GB of VRAM.",
        variants: [
          variant("Q4_K_M", "gemma-3-12b-it-abliterated.Q4_K_M.gguf", 7.3),
          variant("Q5_K_M", "gemma-3-12b-it-abliterated.Q5_K_M.gguf", 8.45),
          variant("Q6_K", "gemma-3-12b-it-abliterated.Q6_K.gguf", 9.66),
          variant("Q8_0", "gemma-3-12b-it-abliterated.Q8_0.gguf", 12.51),
        ],
      }),
      size({
        id: "gemma3-27b",
        label: "27B — highest quality",
        params: "27B",
        repo: "mradermacher/gemma-3-27b-it-abliterated-GGUF",
        context: 131072,
        notes: "Large model for 24 GB cards or a lot of RAM; strongest Gemma 3 writing quality.",
        variants: [
          variant("Q4_K_M", "gemma-3-27b-it-abliterated.Q4_K_M.gguf", 16.55),
          variant("Q5_K_M", "gemma-3-27b-it-abliterated.Q5_K_M.gguf", 19.27),
          variant("Q6_K", "gemma-3-27b-it-abliterated.Q6_K.gguf", 22.17),
          variant("Q8_0", "gemma-3-27b-it-abliterated.Q8_0.gguf", 28.71),
        ],
      }),
    ],
  },
  {
    id: "deepseek-r1-abliterated",
    label: "DeepSeek R1 Distill — Abliterated",
    shortLabel: "DeepSeek R1",
    vendor: "mradermacher",
    description:
      "DeepSeek R1's reasoning distillation on a Qwen 2.5 base, abliterated. It thinks before answering, which suits math and multi-step problems.",
    sizes: [
      size({
        id: "deepseek-r1-qwen-7b",
        label: "7B distill — reasoning",
        params: "7B",
        repo: "mradermacher/DeepSeek-R1-Distill-Qwen-7B-abliterated-GGUF",
        context: 32768,
        notes: "Shows its reasoning steps; expect longer answers than a plain 7B chat model.",
        variants: [
          variant("Q4_K_M", "DeepSeek-R1-Distill-Qwen-7B-abliterated.Q4_K_M.gguf", 4.68),
          variant("Q5_K_M", "DeepSeek-R1-Distill-Qwen-7B-abliterated.Q5_K_M.gguf", 5.44),
          variant("Q6_K", "DeepSeek-R1-Distill-Qwen-7B-abliterated.Q6_K.gguf", 6.25),
          variant("Q8_0", "DeepSeek-R1-Distill-Qwen-7B-abliterated.Q8_0.gguf", 8.1),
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
