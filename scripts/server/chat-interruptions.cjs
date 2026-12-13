/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * A generation that was streaming when the server stopped leaves a saved
 * assistant message with status "streaming". On the next start these messages
 * are marked "interrupted", so the conversation can offer Continue instead of
 * looking like a finished answer.
 */

"use strict";

const fs = require("fs");
const path = require("path");
const { writeJsonAtomic } = require("./atomic-store.cjs");

/** Text up to the last sentence-ending punctuation (keeps the punctuation). */
function lastCompleteSentence(text) {
  const value = String(text || "");
  if (!value.trim()) return "";
  const pattern = /[.!?…](?:["'»”’)\]]*)?(?=\s|$)/g;
  let end = -1;
  let match;
  while ((match = pattern.exec(value)) !== null) {
    end = match.index + match[0].length;
  }
  return end > 0 ? value.slice(0, end).trim() : value.trim();
}

function messageIsStreaming(message) {
  if (!message || message.role !== "assistant") return false;
  const status = message.generationStats?.status;
  return status === "streaming" || status === "starting" || message.streaming === true;
}

/**
 * Mark every saved answer left mid-stream as interrupted. Returns how many
 * conversations were changed. A second start changes nothing.
 */
function markInterruptedConversations(dir, { now = Date.now() } = {}) {
  let files = [];
  try {
    files = fs.readdirSync(dir).filter((name) => name.toLowerCase().endsWith(".json"));
  } catch (_) {
    return { ok: true, count: 0, conversations: [] };
  }

  const changed = [];
  for (const filename of files) {
    const filePath = path.join(dir, filename);
    try {
      if (!path.resolve(filePath).startsWith(path.resolve(dir) + path.sep)) continue;
      // A damaged file is not a conversation to rewrite; the startup audit
      // repairs or moves it aside before this runs.
      const conversation = JSON.parse(fs.readFileSync(filePath, "utf8"));
      if (!Array.isArray(conversation.messages)) continue;
      let touched = false;
      conversation.messages = conversation.messages.map((message) => {
        if (!messageIsStreaming(message)) return message;
        touched = true;
        return {
          ...message,
          interrupted: true,
          interruptedAt: new Date(Number(now)).toISOString(),
          generationStats: {
            ...(message.generationStats || {}),
            status: "interrupted",
          },
        };
      });
      if (!touched) continue;
      writeJsonAtomic(filePath, conversation);
      changed.push(conversation.id || filename.replace(/\.json$/i, ""));
    } catch (_) {
      // A broken file is not a conversation to rewrite.
    }
  }
  return { ok: true, count: changed.length, conversations: changed };
}

module.exports = { lastCompleteSentence, markInterruptedConversations, messageIsStreaming };
