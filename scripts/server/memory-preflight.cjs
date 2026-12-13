/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * Before a generation starts, compare the model footprint with the memory the
 * operating system says is available now. When it does not fit, the caller
 * shows a two-line action plan instead of letting llama.cpp die with an
 * out-of-memory error.
 */

"use strict";

const fs = require("fs");
const os = require("os");

const MIB = 1024 ** 2;

function formatMemory(bytes) {
  const value = Math.max(0, Number(bytes) || 0);
  if (value <= 0) return "0 MB";
  const units = ["MB", "GB", "TB"];
  let index = 0;
  let amount = value / MIB;
  while (amount >= 1024 && index < units.length - 1) {
    amount /= 1024;
    index += 1;
  }
  return `${amount.toFixed(amount >= 10 ? 0 : 1)} ${units[index]}`;
}

/** Real available memory: MemAvailable on Linux, free memory elsewhere. */
function readAvailableMemoryBytes() {
  if (process.platform === "linux") {
    try {
      const info = fs.readFileSync("/proc/meminfo", "utf8");
      const match = info.match(/^MemAvailable:\s+(\d+)\s+kB/m);
      if (match) return Number(match[1]) * 1024;
    } catch (_) {}
  }
  return Number(os.freemem()) || 0;
}

function estimateRequiredMemoryBytes(modelBytes, contextSize = 4096) {
  const weights = Math.max(0, Number(modelBytes) || 0);
  // q8 KV cache plus the compute graph. A 4096-token context is the default.
  const contextFactor = Math.max(0.18, Math.min(0.45, (Number(contextSize) || 4096) / 16384));
  return Math.ceil((weights * (1 + contextFactor)) / MIB) * MIB;
}

function checkGenerationMemory({ modelBytes, availableBytes, contextSize = 4096 } = {}) {
  const requiredBytes = estimateRequiredMemoryBytes(modelBytes, contextSize);
  const available = Math.max(0, Number(availableBytes) || 0);
  const warning = available > 0 && available < requiredBytes;
  const missingBytes = Math.max(0, requiredBytes - available);
  return {
    ok: !warning,
    warning,
    requiredBytes,
    requiredLabel: formatMemory(requiredBytes),
    availableBytes: available,
    availableLabel: formatMemory(available),
    missingBytes,
    missingLabel: formatMemory(missingBytes),
    contextSize: Number(contextSize) || 4096,
    message: warning
      ? `This model needs about ${formatMemory(requiredBytes)} of memory, but only ${formatMemory(available)} is free.`
      : `Enough memory: about ${formatMemory(requiredBytes)} needed, ${formatMemory(available)} free.`,
    // Exactly two lines, in the order a person should try them.
    steps: warning
      ? [
        "Close other apps that use memory, or choose the smaller Qwen2.5 0.5B model.",
        "Or lower the chat context to 2048 tokens in Chat settings, then try again.",
      ]
      : [],
  };
}

module.exports = {
  checkGenerationMemory,
  estimateRequiredMemoryBytes,
  readAvailableMemoryBytes,
  formatMemory,
};
