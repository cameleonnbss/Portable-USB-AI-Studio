/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * KV-cache safety. q4_0 cache quantization made Qwen2.5 1.5B return
 * unreadable text on CPU. The file itself was valid: q8_0 and f16 gave normal
 * answers. q4_0 is now refused at the server boundary, including for saved
 * settings and internal fallback profiles.
 */

"use strict";

const ALLOWED_CACHE_TYPES = new Set(["q8_0", "f16"]);
const DISABLED_CACHE_TYPES = new Set(["q4_0"]);

function normalizeKvCacheType(value, fallback = "q8_0") {
  const requested = String(value || "").trim().toLowerCase();
  if (DISABLED_CACHE_TYPES.has(requested)) {
    return {
      value: "q8_0",
      refused: true,
      requested,
      reason: "q4_0 can produce unreadable answers. q8_0 is used instead.",
    };
  }
  if (ALLOWED_CACHE_TYPES.has(requested)) {
    return { value: requested, refused: false, requested, reason: "" };
  }
  return { value: fallback, refused: false, requested, reason: "" };
}

function applySafeKvCache(settings = {}) {
  const k = normalizeKvCacheType(settings.cacheTypeK, "q8_0");
  const v = normalizeKvCacheType(settings.cacheTypeV, "q8_0");
  const refused = k.refused || v.refused;
  return {
    cacheTypeK: k.value,
    cacheTypeV: v.value,
    kvCacheNotice: refused
      ? "The q4_0 KV cache is disabled because it can produce unreadable text. The model uses q8_0 instead."
      : "",
  };
}

module.exports = { ALLOWED_CACHE_TYPES, normalizeKvCacheType, applySafeKvCache };
