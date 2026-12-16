/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * Two answers to one question. Measurements come from the real stream: the
 * first content token marks time-to-first-token, the last token marks total
 * time, and llama.cpp timings give the token rate. Pure helpers so a test can
 * use simulated answers without a model.
 */

"use strict";

function positive(value) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : 0;
}

function measureRun({ model = "", content = "", startedAt, firstTokenAt, finishedAt, timings: rawTimings, usage: rawUsage } = {}) {
  const timings = rawTimings && typeof rawTimings === "object" ? rawTimings : {};
  const usage = rawUsage && typeof rawUsage === "object" ? rawUsage : {};
  const start = Number.isFinite(Number(startedAt)) ? Math.max(0, Number(startedAt)) : 0;
  const end = Number.isFinite(Number(finishedAt)) ? Math.max(start, Number(finishedAt)) : start;
  const first = Number.isFinite(Number(firstTokenAt)) ? Math.max(start, Number(firstTokenAt)) : null;
  const totalMs = Math.max(0, Math.round(end - start));
  const ttftMs = first !== null ? Math.max(0, Math.round(first - start)) : null;
  const tokens = Math.round(positive(timings.predicted_n) || positive(usage.completion_tokens));
  const generationMs = positive(timings.predicted_ms) || (first !== null && end > first ? end - first : totalMs);
  const tokensPerSecond = positive(timings.predicted_per_second)
    || (tokens > 0 && generationMs > 0 ? Math.round((tokens / (generationMs / 1000)) * 100) / 100 : 0);
  return {
    model,
    content: String(content || "").trim(),
    tokens,
    ttftMs,
    totalMs,
    tokensPerSecond,
    error: "",
  };
}

function failedRun(model, error) {
  return {
    model,
    content: "",
    tokens: 0,
    ttftMs: null,
    totalMs: 0,
    tokensPerSecond: 0,
    error: String(error?.message || error || "The model did not answer."),
  };
}

/** The answer the user keeps becomes the next assistant message. */
function recordComparisonChoice(messages, { question = "", chosen = null, other = null, at = Date.now() } = {}) {
  if (!chosen?.content) return null;
  const list = Array.isArray(messages) ? messages : [];
  const prompt = String(question || "").trim();
  const time = new Date(at).toISOString();
  const next = [...list];
  if (prompt) next.push({ role: "user", content: prompt, timestamp: time });
  next.push({
    role: "assistant",
    content: chosen.content,
    model: chosen.model || "",
    timestamp: time,
    comparison: {
      question: prompt,
      kept: chosen.model || "",
      other: other?.model || "",
      keptTokensPerSecond: chosen.tokensPerSecond,
      keptTtftMs: chosen.ttftMs,
      keptTotalMs: chosen.totalMs,
      keptTokens: chosen.tokens || 0,
      otherTokensPerSecond: other?.tokensPerSecond || 0,
      otherTtftMs: other?.ttftMs ?? null,
      otherTotalMs: other?.totalMs || 0,
      otherTokens: other?.tokens || 0,
    },
    generationStats: {
      status: "complete",
      tokens: chosen.tokens,
      tokensPerSecond: chosen.tokensPerSecond,
      seconds: chosen.totalMs / 1000,
      firstTokenMs: chosen.ttftMs,
      compared: true,
    },
  });
  return next;
}

module.exports = { measureRun, failedRun, recordComparisonChoice };
