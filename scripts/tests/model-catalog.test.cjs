/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

const assert = require("node:assert/strict");
const path = require("node:path");
const test = require("node:test");
const { pathToFileURL } = require("node:url");

const root = path.resolve(__dirname, "..", "..");
const catalogUrl = pathToFileURL(path.join(root, "app/frontend/src/data/abliteratedModels.js")).href;

const QUANT_ORDER = ["Q4_K_M", "Q5_K_M", "Q6_K", "Q8_0"];

// Every size must point at its own verified repository — a copy/paste mistake
// that sends a download to the wrong repo is exactly what this catches.
const EXPECTED_REPOS = {
  "qwen2.5-3b": "mradermacher/Qwen2.5-3B-Instruct-abliterated-GGUF",
  "qwen2.5-7b": "mradermacher/Qwen2.5-7B-Instruct-abliterated-GGUF",
  "qwen2.5-14b": "mradermacher/Qwen2.5-14B-Instruct-abliterated-GGUF",
  "qwen2.5-32b": "zetasepic/Qwen2.5-32B-Instruct-abliterated-v2-GGUF",
  "qwen3-4b": "bartowski/mlabonne_Qwen3-4B-abliterated-GGUF",
  "qwen3-8b": "bartowski/Goekdeniz-Guelmez_Josiefied-Qwen3-8B-abliterated-v1-GGUF",
  "qwen3-14b": "mradermacher/Qwen3-14B-abliterated-GGUF",
  "qwen3-30b-a3b": "mradermacher/Huihui-Qwen3-30B-A3B-Instruct-2507-abliterated-GGUF",
  "qwen3-32b": "mradermacher/Qwen3-32B-abliterated-GGUF",
  "qwen2.5-coder-7b": "mradermacher/Qwen2.5-Coder-7B-Instruct-abliterated-GGUF",
  "qwen2.5-coder-14b": "mradermacher/Qwen2.5-Coder-14B-Instruct-abliterated-GGUF",
  "qwen2.5-coder-32b": "mradermacher/Qwen2.5-Coder-32B-Instruct-abliterated-GGUF",
  "llama-3.2-3b": "mradermacher/Llama-3.2-3B-Instruct-abliterated-GGUF",
  "llama-3.1-8b": "mradermacher/Llama-3.1-8B-Instruct-abliterated-GGUF",
  "gemma3-4b": "mradermacher/gemma-3-4b-it-abliterated-GGUF",
  "gemma3-12b": "mradermacher/gemma-3-12b-it-abliterated-GGUF",
  "gemma3-27b": "mradermacher/gemma-3-27b-it-abliterated-GGUF",
  "deepseek-r1-qwen-7b": "mradermacher/DeepSeek-R1-Distill-Qwen-7B-abliterated-GGUF",
};

async function loadCatalog() {
  return import(`${catalogUrl}?test=${Date.now()}`);
}

test("every abliterated family ships sizes with selectable quants", async () => {
  const { ABLITERATED_MODEL_FAMILIES } = await loadCatalog();

  assert.ok(Array.isArray(ABLITERATED_MODEL_FAMILIES));
  assert.ok(ABLITERATED_MODEL_FAMILIES.length >= 6, "expected the Qwen, Coder, Llama, Gemma and DeepSeek families");

  const familyIds = ABLITERATED_MODEL_FAMILIES.map((family) => family.id);
  assert.deepEqual(familyIds, [
    "qwen2.5-abliterated",
    "qwen3-abliterated",
    "qwen2.5-coder-abliterated",
    "llama-abliterated",
    "gemma3-abliterated",
    "deepseek-r1-abliterated",
  ]);

  for (const family of ABLITERATED_MODEL_FAMILIES) {
    assert.ok(family.label && family.description, `${family.id} needs a label and description`);
    const minimumSizes = family.id.startsWith("qwen") ? 3 : 1;
    assert.ok(family.sizes.length >= minimumSizes, `${family.id} should offer at least ${minimumSizes} size(s)`);

    for (const modelSize of family.sizes) {
      assert.match(modelSize.id, new RegExp(`^${family.id.split("-abliterated")[0]}-`), `${modelSize.id} must belong to ${family.id}`);
      assert.match(modelSize.repo, /^[\w.-]+\/[\w.-]+$/, `${modelSize.id} needs an owner/name repo`);
      assert.ok(modelSize.variants.length >= 3, `${modelSize.id} should offer at least three quantizations`);
      assert.ok(modelSize.notes, `${modelSize.id} needs a note`);
    }
  }
});

test("each variant carries usable size and RAM metadata", async () => {
  const { ABLITERATED_MODEL_FAMILIES } = await loadCatalog();

  for (const family of ABLITERATED_MODEL_FAMILIES) {
    for (const modelSize of family.sizes) {
      for (const variant of modelSize.variants) {
        assert.ok(QUANT_ORDER.includes(variant.quant), `${modelSize.id} has an unknown quant ${variant.quant}`);
        assert.match(variant.filename, /\.gguf$/i, `${modelSize.id}/${variant.quant} must be a .gguf file`);
        assert.ok(variant.sizeGb > 0, `${modelSize.id}/${variant.quant} needs a size`);
        assert.equal(variant.sizeLabel, `${Number(variant.sizeGb).toFixed(variant.sizeGb >= 100 ? 0 : variant.sizeGb >= 10 ? 1 : 2)} GB`);
        assert.ok(variant.minRamGb > variant.sizeGb, `${modelSize.id}/${variant.quant}: minRamGb must exceed the file size`);
        assert.ok(variant.recommendedRamGb >= variant.minRamGb, `${modelSize.id}/${variant.quant}: recommended RAM must be >= minimum`);
        assert.ok(variant.note, `${modelSize.id}/${variant.quant} should explain the trade-off`);
      }
    }
  }
});

test("filenames are globally unique and match their repository", async () => {
  const { ABLITERATED_MODEL_FAMILIES } = await loadCatalog();

  const seen = new Map();
  for (const family of ABLITERATED_MODEL_FAMILIES) {
    for (const modelSize of family.sizes) {
      assert.equal(modelSize.repo, EXPECTED_REPOS[modelSize.id], `${modelSize.id} points at the wrong repository`);
      for (const variant of modelSize.variants) {
        assert.equal(seen.has(variant.filename), false, `duplicate filename ${variant.filename}`);
        seen.set(variant.filename, `${modelSize.id}/${variant.quant}`);
      }
    }
  }

  const qwen3Moe = ABLITERATED_MODEL_FAMILIES
    .find((family) => family.id === "qwen3-abliterated")
    .sizes.find((modelSize) => modelSize.id === "qwen3-30b-a3b");
  assert.ok(qwen3Moe.variants.every((variant) => variant.filename.startsWith("Huihui-Qwen3-30B-A3B-Instruct-2507-abliterated")));
});

test("variants stay ordered from smallest to largest quant", async () => {
  const { ABLITERATED_MODEL_FAMILIES } = await loadCatalog();

  for (const family of ABLITERATED_MODEL_FAMILIES) {
    for (const modelSize of family.sizes) {
      const indexes = modelSize.variants.map((variant) => QUANT_ORDER.indexOf(variant.quant));
      const sorted = [...indexes].sort((a, b) => a - b);
      assert.deepEqual(indexes, sorted, `${modelSize.id} variants are out of order`);
    }
  }
});

test("download links resolve to the right Hugging Face file", async () => {
  const { ABLITERATED_MODEL_FAMILIES, downloadForVariant } = await loadCatalog();

  for (const family of ABLITERATED_MODEL_FAMILIES) {
    for (const modelSize of family.sizes) {
      for (const variant of modelSize.variants) {
        const download = downloadForVariant(modelSize, variant);
        assert.ok(download, `${modelSize.id}/${variant.quant} must produce a download`);
        assert.match(download.url, /^https:\/\/huggingface\.co\/[\w.-]+\/[\w.-]+\/resolve\/main\/.+\.gguf$/);
        assert.ok(download.url.includes(modelSize.repo), `URL should use the ${modelSize.repo} repository`);
        assert.ok(download.url.endsWith(encodeURIComponent(variant.filename)));
        assert.equal(download.filename, variant.filename);
      }
    }
  }

  assert.equal(downloadForVariant(null, null), null);
  assert.equal(downloadForVariant({}, {}), null);
});

test("the default quantization is Q4_K_M with a safe fallback", async () => {
  const { ABLITERATED_MODEL_FAMILIES, defaultVariantForSize, DEFAULT_QUANT } = await loadCatalog();

  assert.equal(DEFAULT_QUANT, "Q4_K_M");

  for (const family of ABLITERATED_MODEL_FAMILIES) {
    for (const modelSize of family.sizes) {
      const preferred = defaultVariantForSize(modelSize);
      const hasQ4 = modelSize.variants.some((variant) => variant.quant === "Q4_K_M");
      assert.ok(preferred, `${modelSize.id} needs a default variant`);
      if (hasQ4) {
        assert.equal(preferred.quant, "Q4_K_M", `${modelSize.id} should default to Q4_K_M`);
      } else {
        assert.equal(preferred.quant, modelSize.variants[0].quant);
      }
    }
  }

  assert.equal(defaultVariantForSize(null), null);
});

test("the catalog exposes a quantization order and short family labels", async () => {
  const { ABLITERATED_MODEL_FAMILIES, ABLITERATED_QUANT_ORDER } = await loadCatalog();

  assert.deepEqual(ABLITERATED_QUANT_ORDER, QUANT_ORDER);
  for (const family of ABLITERATED_MODEL_FAMILIES) {
    assert.ok(family.shortLabel, `${family.id} needs a short label for queue entries`);
    assert.ok(family.shortLabel.length < family.label.length, `${family.id}: short label should be shorter than the full label`);
  }
});

test("sizes are human readable", async () => {
  const { formatGb } = await loadCatalog();

  assert.equal(formatGb(4.68), "4.68 GB");
  assert.equal(formatGb(19.76), "19.8 GB");
  assert.equal(formatGb(0), "0.00 GB");
  assert.equal(formatGb(undefined), "0.00 GB");
});
