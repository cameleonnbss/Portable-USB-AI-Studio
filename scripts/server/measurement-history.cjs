/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * One flat list of the last real text-speed measurements. A chat answer and a
 * backend benchmark both write the same kind of record; this module keeps the
 * model, the backend and the measured tokens/s for the Settings table.
 */

"use strict";

const { normalizeMeasurement } = require("./model-metrics.cjs");

const DEFAULT_LIMIT = 12;
const MAX_LIMIT = 100;

function timestampOf(value) {
  const time = Date.parse(value || "");
  return Number.isFinite(time) ? time : 0;
}

function buildMeasurementHistory(results, { limit = DEFAULT_LIMIT } = {}) {
  if (!Array.isArray(results)) return [];
  const wanted = Math.max(1, Math.min(MAX_LIMIT, Number(limit) || DEFAULT_LIMIT));
  const rows = [];
  for (const item of results) {
    if (!item || item.ok === false) continue;
    const model = String(item.model || "").trim();
    if (!model) continue;
    const measured = normalizeMeasurement(item);
    if (!measured) continue;
    rows.push({
      model,
      backend: String(item.backendMode || item.backendKey || "unknown"),
      tokensPerSecond: measured.tokensPerSecond,
      firstTokenMs: measured.firstTokenMs,
      source: measured.source,
      createdAt: measured.createdAt || null,
      at: timestampOf(measured.createdAt),
    });
  }
  rows.sort((a, b) => b.at - a.at);
  return rows.slice(0, wanted).map(({ at, ...row }) => row);
}

module.exports = { DEFAULT_LIMIT, MAX_LIMIT, buildMeasurementHistory };
