/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * The same prompt is sent to every text model, one after another. The winner
 * of each model's backend test becomes one row, sorted by measured speed.
 */

"use strict";

function positive(value) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : null;
}

function buildBenchmarkTable(results) {
  const rows = (Array.isArray(results) ? results : []).map((entry) => {
    const winner = entry?.winner && typeof entry.winner === "object" ? entry.winner : null;
    const backend = winner
      ? String(winner.backendMode || winner.backendKey || "unknown")
      : "";
    const tokensPerSecond = winner ? positive(winner.predicted_per_second) : null;
    const firstTokenMs = winner ? positive(winner.firstTokenMs ?? winner.prompt_ms) : null;
    return {
      model: String(entry?.model || winner?.model || ""),
      ok: Boolean(winner && tokensPerSecond),
      backend,
      tokensPerSecond: tokensPerSecond ? Math.round(tokensPerSecond * 100) / 100 : 0,
      firstTokenMs: firstTokenMs ? Math.round(firstTokenMs) : null,
      totalMs: positive(winner?.total_ms) ? Math.round(positive(winner.total_ms)) : null,
      error: winner ? "" : String(entry?.error || "No backend returned timing data.").slice(0, 800),
    };
  }).filter((row) => row.model);
  rows.sort((a, b) => {
    if (a.ok !== b.ok) return a.ok ? -1 : 1;
    return b.tokensPerSecond - a.tokensPerSecond;
  });
  return rows;
}

module.exports = { buildBenchmarkTable };
