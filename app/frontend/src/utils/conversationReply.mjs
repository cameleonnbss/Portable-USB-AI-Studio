/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * Reply from a search result inside the same conversation. The found message
 * stays the visible context of the answer, and its text is sent to the model
 * even when it sits far back in a long conversation.
 */

import { messageText } from "./conversationSearch.mjs";

export const REPLY_CONTEXT_MAX_CHARS = 1600;

/** One short line for the composer and the saved quote. */
export function replyExcerpt(value, max = 160) {
  const clean = String(value ?? "").replace(/\s+/g, " ").trim();
  const limit = Math.max(8, Math.floor(Number(max) || 160));
  if (clean.length <= limit) return clean;
  return `${clean.slice(0, limit - 1).trimEnd()}…`;
}

/** The message found by the search, or null when it has no text. */
export function buildReplyContext(conversation, messageIndex) {
  const messages = Array.isArray(conversation?.messages) ? conversation.messages : [];
  const index = Math.max(0, Math.floor(Number(messageIndex) || 0));
  const message = messages[index];
  if (!message) return null;
  const text = messageText(message).trim();
  if (!text) return null;
  return {
    conversationId: String(conversation.id || ""),
    messageIndex: index,
    role: String(message.role || "message"),
    excerpt: replyExcerpt(text),
    text: text.slice(0, REPLY_CONTEXT_MAX_CHARS),
  };
}

/** The instruction added to the system prompt for this one reply. */
export function buildReplyPromptContext(replyContext) {
  if (!replyContext || !String(replyContext.text || "").trim()) return "";
  const role = replyContext.role === "assistant"
    ? "assistant"
    : replyContext.role === "system"
      ? "system"
      : "user";
  const position = Math.max(0, Math.floor(Number(replyContext.messageIndex) || 0)) + 1;
  return [
    "Reply inside the existing conversation.",
    `The user is answering this earlier ${role} message (message ${position}):`,
    '"""',
    String(replyContext.text).slice(0, REPLY_CONTEXT_MAX_CHARS),
    '"""',
    "Use that message as the context of the answer. Do not restart the conversation from zero.",
  ].join("\n");
}
