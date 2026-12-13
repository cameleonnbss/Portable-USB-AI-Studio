/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * Full-text search across every saved message of one profile.
 *
 * A search ignores case and accents ("resume" finds "Résumé"), and returns
 * the words around the first match together with the position of the message,
 * so the interface can open the conversation at the right place.
 */

"use strict";

function normalizeText(value) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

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

function clipSnippet(raw, at, length, context) {
  let start = Math.max(0, at - context);
  let end = Math.min(raw.length, at + length + context);
  if (start > 0) {
    const space = raw.indexOf(" ", start);
    if (space >= 0 && space < at) start = space + 1;
  }
  if (end < raw.length) {
    const space = raw.lastIndexOf(" ", end);
    if (space > at + length) end = space;
  }
  const window = raw.slice(start, end);
  const local = window.toLowerCase().indexOf(raw.slice(at, at + length).toLowerCase());
  const cut = local >= 0 ? local : 0;
  return {
    before: window.slice(0, cut) + (start > 0 ? "…" : ""),
    match: window.slice(cut, cut + length),
    after: window.slice(cut + length) + (end < raw.length ? "…" : ""),
  };
}

/**
 * @param {Array} conversations  Saved conversations, newest first.
 * @param {string} query
 * @param {{context?: number, limit?: number}} options
 * @returns {Array<{id, title, timestamp, pinned, archived, messageIndex, role, before, match, after}>}
 */
function searchConversations(conversations, query, { context = 64, limit = 60 } = {}) {
  const needle = normalizeText(query).trim();
  const list = Array.isArray(conversations) ? conversations : [];
  if (!needle) return [];

  const results = [];
  for (const conversation of list) {
    if (!conversation || typeof conversation !== "object") continue;
    const messages = Array.isArray(conversation.messages) ? conversation.messages : [];
    for (let index = 0; index < messages.length; index += 1) {
      const raw = messageText(messages[index]).replace(/\s+/g, " ").trim();
      if (!raw) continue;
      const at = normalizeText(raw).indexOf(needle);
      if (at < 0) continue;
      const snippet = clipSnippet(raw, at, needle.length, Math.max(12, Number(context) || 64));
      results.push({
        id: String(conversation.id || ""),
        title: String(conversation.title || "Chat Session"),
        timestamp: Number(conversation.timestamp) || 0,
        pinned: conversation.pinned === true,
        archived: conversation.archived === true,
        messageIndex: index,
        role: String(messages[index]?.role || "message"),
        ...snippet,
      });
      break;
    }
    if (results.length >= limit) break;
  }
  return results;
}

module.exports = {
  messageText,
  normalizeText,
  searchConversations,
};
