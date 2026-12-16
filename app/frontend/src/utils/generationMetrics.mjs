/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * Pure helpers for the speed line under an answer: first-token time, decode
 * rate and total duration. Kept outside React so plain Node tests can check
 * both the live numbers and the numbers saved with a finished answer.
 */

export function roundRate(value) {
  const number = Number(value);
  if (!Number.isFinite(number) || number <= 0) return 0;
  return Math.round(number * 100) / 100;
}

export function formatGenerationTime(seconds) {
  const value = Number(seconds) || 0;
  if (value < 1) return `${Math.round(value * 1000)} ms`;
  return `${value.toFixed(value < 10 ? 2 : 1)} s`;
}

export function formatDurationMs(ms) {
  const value = Number(ms);
  if (!Number.isFinite(value) || value < 0) return "—";
  if (value < 1000) return `${Math.round(value)} ms`;
  return `${(value / 1000).toFixed(2)} s`;
}

export function validFirstTokenMs(value) {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0) return null;
  return Math.round(number);
}

/** Stats shown while text is still arriving. */
export function buildStreamingStats({
  tokens = 0,
  firstTokenMs = null,
  elapsedSeconds = 0,
  decodeSeconds = 0,
  web = false,
  vision = false,
  resumed = false,
} = {}) {
  const count = Math.max(0, Math.round(Number(tokens) || 0));
  const first = validFirstTokenMs(firstTokenMs);
  const elapsed = Math.max(0, Number(elapsedSeconds) || 0);
  const decode = Math.max(0.05, Number(decodeSeconds) || elapsed || 0.05);
  return {
    status: "streaming",
    tokens: count,
    tokensPerSecond: roundRate(count / decode),
    seconds: elapsed,
    ...(first !== null ? { firstTokenMs: first } : {}),
    ...(web ? { web: true } : {}),
    ...(vision ? { vision: true } : {}),
    ...(resumed ? { resumed: true } : {}),
  };
}

/** Stats saved with a finished, stopped or failed answer. */
export function finalizeGenerationStats({
  serverStats = null,
  fallbackTokens = 0,
  fallbackFirstTokenMs = null,
  elapsedSeconds = 0,
  finishReason = null,
} = {}) {
  const server = serverStats && typeof serverStats === "object" ? serverStats : {};
  const tokens = Math.max(0, Math.round(Number(server.tokens) || Number(fallbackTokens) || 0));
  const firstTokenMs = validFirstTokenMs(server.firstTokenMs) ?? validFirstTokenMs(fallbackFirstTokenMs);
  const elapsed = Math.max(0, Number(elapsedSeconds) || 0);
  const seconds = Number(server.seconds) > 0 ? Number(server.seconds) : Math.max(0.05, elapsed);
  const rate = roundRate(server.tokensPerSecond);
  const tokensPerSecond = rate > 0
    ? rate
    : (tokens > 0 && seconds > 0 ? roundRate(tokens / Math.max(0.05, seconds)) : 0);
  const reason = finishReason || server.finishReason || null;
  const status = server.status && ["complete", "stopped", "error", "interrupted"].includes(server.status)
    ? server.status
    : "complete";
  return {
    ...server,
    status,
    tokens,
    tokensPerSecond,
    seconds,
    ...(firstTokenMs !== null ? { firstTokenMs } : {}),
    finishReason: reason,
    truncated: reason === "length",
  };
}
