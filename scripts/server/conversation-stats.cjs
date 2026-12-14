/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * Small, honest statistics for one conversation. "Tokens" is an estimate:
 * four characters of text count as one token, which is close enough for a
 * local model and does not need the tokenizer.
 */

"use strict";

function messageText(message) {
  if (Array.isArray(message?.content)) {
    return message.content
      .map((item) => (item?.type === "text" ? String(item.text || "") : ""))
      .filter(Boolean)
      .join(" ");
  }
  if (message?.content == null) return "";
  return String(message.content);
}

function conversationStats(conversation = {}) {
  const messages = Array.isArray(conversation.messages) ? conversation.messages : [];
  let chars = 0;
  let seconds = 0;
  for (const message of messages) {
    chars += messageText(message).length;
    seconds += Number(message?.generationStats?.seconds) || 0;
  }
  return {
    messages: messages.length,
    tokens: Math.ceil(chars / 4),
    durationSeconds: Math.round(seconds * 10) / 10,
    model: String(conversation.model || ""),
  };
}

module.exports = { conversationStats, messageText };
