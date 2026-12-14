/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * Per-model speed history. Every completed local answer keeps one small
 * measurement: generation speed and time to the first token. The Model Manager
 * shows the average, never one isolated run.
 */

"use strict";

const MAX_HISTORY = 8;

function positiveNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : null;
}

function normalizeMeasurement(item) {
  if (!item || typeof item !== "object") return null;
  const tokensPerSecond = positiveNumber(item.predicted_per_second ?? item.tokensPerSecond);
  if (!tokensPerSecond) return null;
  const firstTokenValue = item.firstTokenMs ?? item.ttftMs;
  const firstTokenMs = Number.isFinite(Number(firstTokenValue)) && Number(firstTokenValue) >= 0
    ? Math.round(Number(firstTokenValue))
    : null;
  const createdAt = item.createdAt || item.at || null;
  return {
    tokensPerSecond: Math.round(tokensPerSecond * 100) / 100,
    firstTokenMs,
    tokens: positiveNumber(item.predicted_n ?? item.tokens),
    seconds: positiveNumber(item.predicted_ms)
      ? Math.round(positiveNumber(item.predicted_ms)) / 1000
      : positiveNumber(item.seconds),
    memoryBytes: positiveNumber(item.memoryBytes),
    backendMode: String(item.backendMode || ""),
    source: String(item.source || "benchmark"),
    createdAt,
  };
}

function summarizeModelMeasurements(results, { model, hardwareHash = "", limit = MAX_HISTORY } = {}) {
  const wanted = String(model || "");
  if (!wanted || !Array.isArray(results)) return null;
  const history = [];
  for (const item of results) {
    if (!item || item.ok === false) continue;
    if (String(item.model || "") !== wanted) continue;
    if (hardwareHash && item.hardwareHash && item.hardwareHash !== hardwareHash) continue;
    const normalized = normalizeMeasurement(item);
    if (normalized) history.push(normalized);
    if (history.length >= Math.max(1, Number(limit) || MAX_HISTORY)) break;
  }
  if (history.length === 0) return null;

  const speedTotal = history.reduce((sum, item) => sum + item.tokensPerSecond, 0);
  const withFirstToken = history.filter((item) => item.firstTokenMs !== null);
  const firstTokenTotal = withFirstToken.reduce((sum, item) => sum + item.firstTokenMs, 0);
  const latest = history[0];
  return {
    samples: history.length,
    tokensPerSecond: Math.round((speedTotal / history.length) * 100) / 100,
    latestTokensPerSecond: latest.tokensPerSecond,
    firstTokenMs: withFirstToken.length
      ? Math.round(firstTokenTotal / withFirstToken.length)
      : null,
    latestFirstTokenMs: latest.firstTokenMs,
    latest: {
      ...latest,
      memoryBytes: latest.memoryBytes,
      backendMode: latest.backendMode,
      createdAt: latest.createdAt,
    },
    history,
  };
}

module.exports = { MAX_HISTORY, normalizeMeasurement, summarizeModelMeasurements };
