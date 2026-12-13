/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * The three-model shelf shown when someone tries to chat before loading a
 * model. Disk size is read from the real file when it exists. Speed is copied
 * from a benchmark recorded on this machine; it is never estimated from the
 * model size. A model that was never measured says so.
 */

"use strict";

const fs = require("fs");
const path = require("path");

const GIB = 1024 ** 3;
const MIB = 1024 ** 2;

const GUIDED_MODELS = [
  {
    id: "qwen25-05b",
    label: "Qwen2.5 0.5B Instruct",
    filename: "qwen2.5-0.5b-instruct-q4_k_m.gguf",
    expectedBytes: 491400032,
    minRamGb: 2,
    repo: "Qwen/Qwen2.5-0.5B-Instruct-GGUF",
    why: "The fastest first model. It fits almost any PC.",
  },
  {
    id: "qwen25-15b",
    label: "Qwen2.5 1.5B Instruct",
    filename: "qwen2.5-1.5b-instruct-q4_k_m.gguf",
    expectedBytes: 1117320736,
    minRamGb: 4,
    repo: "Qwen/Qwen2.5-1.5B-Instruct-GGUF",
    why: "A clear step up, with better French and longer answers.",
  },
  {
    id: "smollm2-17b",
    label: "SmolLM2 1.7B Instruct",
    filename: "smollm2-1.7b-instruct-q4_k_m.gguf",
    expectedBytes: 1055609536,
    minRamGb: 4,
    repo: "HuggingFaceTB/SmolLM2-1.7B-Instruct-GGUF",
    why: "Compact reasoning and short instructions on low-RAM machines.",
  },
];

function formatBytes(bytes) {
  const value = Math.max(0, Number(bytes) || 0);
  if (value <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const index = Math.min(units.length - 1, Math.floor(Math.log(value) / Math.log(1024)));
  return `${(value / (1024 ** index)).toFixed(index === 0 ? 0 : 1)} ${units[index]}`;
}

/**
 * Model weights plus a KV cache/graph allowance. `minRamGb` is the published
 * floor from the catalog and wins when it is higher than the computed value.
 * This is an estimate, not a measurement, and the interface labels it as one.
 */
function estimateRequiredMemoryBytes(modelBytes, minRamGb = 0) {
  const weights = Math.max(0, Number(modelBytes) || 0);
  const computed = weights + Math.max(128 * MIB, weights * 0.25);
  const floor = Math.max(0, Number(minRamGb) || 0) * GIB;
  return Math.ceil(Math.max(computed, floor) / MIB) * MIB;
}

function downloadUrlFor(entry) {
  return `https://huggingface.co/${entry.repo}/resolve/main/${encodeURIComponent(entry.filename)}`;
}

function buildGuidedModels({ modelsFolder, installedModels = [], now = Date.now() } = {}) {
  const installedByFilename = new Map(
    (Array.isArray(installedModels) ? installedModels : [])
      .filter((model) => model && model.filename)
      .map((model) => [model.filename, model])
  );

  return GUIDED_MODELS.slice(0, 3).map((entry) => {
    let fileBytes = 0;
    let installed = false;
    if (modelsFolder) {
      const filePath = path.join(modelsFolder, entry.filename);
      try {
        const stat = fs.statSync(filePath);
        if (stat.isFile()) {
          installed = true;
          fileBytes = stat.size;
        }
      } catch (_) {
        installed = false;
      }
    }
    const expectedBytes = installed ? fileBytes : entry.expectedBytes;
    const installedModel = installedByFilename.get(entry.filename);
    const measured = installedModel?.measured && Number(installedModel.measured.tokensPerSecond) > 0
      ? installedModel.measured
      : null;
    const requiredBytes = estimateRequiredMemoryBytes(expectedBytes, entry.minRamGb);
    return {
      id: entry.id,
      label: entry.label,
      filename: entry.filename,
      why: entry.why,
      installed,
      diskBytes: expectedBytes,
      diskLabel: installed ? `${formatBytes(expectedBytes)} on disk` : `${formatBytes(expectedBytes)} to download`,
      requiredRamBytes: requiredBytes,
      requiredRamLabel: `about ${formatBytes(requiredBytes)} of memory`,
      downloadUrl: downloadUrlFor(entry),
      speed: measured
        ? {
          tokensPerSecond: Number(measured.tokensPerSecond),
          backendMode: measured.backendMode || "",
          measuredAt: measured.createdAt || null,
          memoryBytes: Number(measured.memoryBytes) || null,
          source: "measured",
        }
        : null,
      speedLabel: measured
        ? `${Number(measured.tokensPerSecond).toFixed(1)} tokens/s measured on this machine`
        : installed
          ? "Speed not measured yet. Run the test to measure it."
          : "Speed appears after the download and one measurement.",
      value: installed ? "load" : "download",
      checkedAt: new Date(now).toISOString(),
    };
  });
}

module.exports = {
  GUIDED_MODELS,
  buildGuidedModels,
  estimateRequiredMemoryBytes,
  downloadUrlFor,
  formatBytes,
};
