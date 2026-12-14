/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * Small, testable rules for the Model Manager: when a file joined the key, and
 * how much disk a confirmed delete gives back.
 */

"use strict";

function addedAtFromStats(stats, verifiedAt = "") {
  if (verifiedAt) return String(verifiedAt);
  const birth = stats?.birthtime instanceof Date ? stats.birthtime.getTime() : 0;
  if (birth > 0) return new Date(birth).toISOString();
  const modified = stats?.mtime instanceof Date ? stats.mtime.getTime() : 0;
  return modified > 0 ? new Date(modified).toISOString() : "";
}

function deletionRecovery(result, fallbackBytes = 0) {
  const real = Number(result?.sizeBytes);
  if (Number.isFinite(real) && real >= 0) return Math.round(real);
  const fallback = Number(fallbackBytes);
  return Number.isFinite(fallback) && fallback > 0 ? Math.round(fallback) : 0;
}

module.exports = { addedAtFromStats, deletionRecovery };
