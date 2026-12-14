/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * Context-window planning. The model cannot hold an unlimited conversation.
 * This module estimates the prompt, decides when the old part should become a
 * visible summary, and keeps the newest messages. It never drops text without
 * returning the count that the interface can show.
 */

"use strict";

const DEFAULT_CONTEXT = 4096;
const DEFAULT_RESERVE = 256;
const DEFAULT_THRESHOLD = 0.8;
const SUMMARY_MAX_TOKENS = 384;

function estimateTextTokens(text) {
  const value = String(text || "").trim();
  if (!value) return 0;
  const words = value.split(/\s+/).filter(Boolean).length;
  return Math.max(words, Math.ceil(value.length / 4));
}

function messageText(message) {
  if (Array.isArray(message?.content)) {
    return message.content.map((part) => part?.text || "").join(" ");
  }
  return String(message?.content || "");
}

function estimateConversationTokens({ messages = [], systemPrompt = "", draft = "" } = {}) {
  return (Array.isArray(messages) ? messages : []).reduce(
    (sum, message) => sum + estimateTextTokens(messageText(message)) + estimateTextTokens(message?.reasoning),
    estimateTextTokens(systemPrompt) + estimateTextTokens(draft),
  );
}

function normalizeContextSize(value) {
  const number = Number(value);
  if (!Number.isFinite(number) || number < 512) return DEFAULT_CONTEXT;
  return Math.min(262144, Math.round(number));
}

/**
 * Decide what to summarize.
 *
 * The newest messages are kept inside roughly half of the remaining budget.
 * The other half is reserved for the summary and for the answer. `oldMessages`
 * is the exact input the summarizer should receive.
 */
function buildContextPlan({
  messages = [],
  systemPrompt = "",
  draft = "",
  contextSize = DEFAULT_CONTEXT,
  threshold = DEFAULT_THRESHOLD,
  reserve = DEFAULT_RESERVE,
} = {}) {
  const list = (Array.isArray(messages) ? messages : [])
    .filter((message) => message && ["system", "user", "assistant"].includes(message.role));
  const limit = normalizeContextSize(contextSize);
  const systemTokens = estimateTextTokens(systemPrompt);
  const draftTokens = estimateTextTokens(draft);
  const fullTokens = estimateConversationTokens({ messages: list, systemPrompt, draft });
  const triggerTokens = Math.max(1, Math.round(limit * Math.min(0.95, Math.max(0.1, Number(threshold) || DEFAULT_THRESHOLD))));
  const needsSummary = fullTokens > triggerTokens && list.length > 1;

  if (!needsSummary) {
    return {
      needsSummary: false,
      contextSize: limit,
      estimatedTokens: fullTokens,
      triggerTokens,
      oldMessages: [],
      recentMessages: list,
      oldCount: 0,
      recentCount: list.length,
      oldTokens: 0,
      recentTokens: fullTokens,
      estimatedAfterSummary: fullTokens,
      summaryMaxTokens: 0,
      notice: "",
    };
  }

  const available = Math.max(128, limit - systemTokens - draftTokens - Math.max(64, Number(reserve) || DEFAULT_RESERVE));
  const recentBudget = Math.max(64, Math.floor(available * 0.55));
  const recentMessages = [];
  let recentTokens = 0;
  for (let index = list.length - 1; index >= 0; index -= 1) {
    const message = list[index];
    const tokens = estimateTextTokens(messageText(message)) + estimateTextTokens(message.reasoning);
    if (recentMessages.length > 0 && recentTokens + tokens > recentBudget) break;
    if (recentMessages.length === 0 && tokens > available) {
      // A single newest message is already too large. Keep it visible, but do
      // not pretend that a summary can make it fit.
      recentMessages.unshift(message);
      recentTokens = tokens;
      break;
    }
    recentMessages.unshift(message);
    recentTokens += tokens;
  }
  const keepCount = recentMessages.length;
  const oldMessages = list.slice(0, Math.max(0, list.length - keepCount));
  const oldTokens = oldMessages.reduce(
    (sum, message) => sum + estimateTextTokens(messageText(message)) + estimateTextTokens(message?.reasoning),
    0,
  );
  const summaryMaxTokens = Math.min(SUMMARY_MAX_TOKENS, Math.max(96, Math.floor(available * 0.4)));
  const estimatedAfterSummary = systemTokens + draftTokens + recentTokens + summaryMaxTokens;
  const fitsAfterSummary = estimatedAfterSummary <= limit;

  return {
    needsSummary: oldMessages.length > 0,
    contextSize: limit,
    estimatedTokens: fullTokens,
    triggerTokens,
    oldMessages,
    recentMessages,
    oldCount: oldMessages.length,
    recentCount: recentMessages.length,
    oldTokens,
    recentTokens,
    estimatedAfterSummary,
    summaryMaxTokens,
    fitsAfterSummary,
    notice: `${oldMessages.length} older message${oldMessages.length === 1 ? "" : "s"} can be summarized; the newest ${recentMessages.length} stay.`,
  };
}

function applyContextSummary({ summary, recentMessages = [], oldCount = 0 } = {}) {
  const text = String(summary || "").trim();
  if (!text) throw new Error("The summary is empty.");
  const summaryMessage = {
    role: "assistant",
    content: text,
    summary: true,
    summarizedCount: Math.max(0, Number(oldCount) || 0),
    summarizedAt: Date.now(),
  };
  return {
    messages: [summaryMessage, ...(Array.isArray(recentMessages) ? recentMessages : [])],
    notice: `${summaryMessage.summarizedCount} older message${summaryMessage.summarizedCount === 1 ? "" : "s"} summarized. The newest messages and this summary are kept.`,
  };
}

function summaryPrompt(oldMessages) {
  const transcript = (Array.isArray(oldMessages) ? oldMessages : [])
    .map((message) => `${message.role === "user" ? "User" : "Assistant"}: ${messageText(message)}`)
    .join("\n\n");
  return [
    "Summarize the earlier part of this conversation for future context.",
    "Keep names, decisions, numbers, constraints, open tasks and any code the user may need.",
    "Do not add facts. Do not repeat the messages one by one. Write in the language of the conversation.",
    "",
    transcript,
  ].join("\n");
}

/**
 * Cut the old messages into pieces that the loaded model can read. Long
 * messages are split too, so no text is silently left out of the summary.
 */
function splitMessagesForSummary(messages, maxInputTokens) {
  const budget = Math.max(64, Math.round(Number(maxInputTokens) || 0));
  const chunks = [];
  let current = [];
  let currentTokens = 0;
  const push = () => {
    if (current.length > 0) chunks.push(current);
    current = [];
    currentTokens = 0;
  };
  for (const message of Array.isArray(messages) ? messages : []) {
    const text = messageText(message);
    const role = message.role === "assistant" ? "assistant" : "user";
    let offset = 0;
    while (offset < text.length) {
      const remainingBudget = Math.max(64, budget - currentTokens);
      const piece = text.slice(offset, offset + remainingBudget * 4);
      const pieceTokens = estimateTextTokens(piece);
      if (currentTokens > 0 && currentTokens + pieceTokens > budget) {
        push();
        continue;
      }
      current.push({ role, content: piece });
      currentTokens += pieceTokens;
      offset += piece.length;
      if (currentTokens >= budget) push();
    }
  }
  push();
  return chunks;
}

module.exports = {
  DEFAULT_CONTEXT,
  DEFAULT_RESERVE,
  DEFAULT_THRESHOLD,
  SUMMARY_MAX_TOKENS,
  estimateTextTokens,
  messageText,
  estimateConversationTokens,
  normalizeContextSize,
  buildContextPlan,
  applyContextSummary,
  summaryPrompt,
  splitMessagesForSummary,
};
