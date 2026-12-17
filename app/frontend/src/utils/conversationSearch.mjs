/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * Find a conversation by its title or by the text of a message. The result
 * keeps the exact words around the first content match so the UI can show
 * and highlight the passage instead of only the conversation title.
 */

export const SEARCH_RESULT_TYPES = Object.freeze(["all", "title", "message"]);
export const SEARCH_RESULT_ROLES = Object.freeze(["all", "user", "assistant"]);

export function normalizeSearchText(value) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u030f\u1ab0-\u1aff\u1dc0-\u1dff\u20d0-\u20ff\ufe20-\ufe2f]/g, "")
    .toLowerCase();
}

export function normalizeSearchResultType(value) {
  const key = String(value || "").toLowerCase();
  return SEARCH_RESULT_TYPES.includes(key) ? key : "all";
}

export function normalizeSearchResultRole(value) {
  const key = String(value || "").toLowerCase();
  return SEARCH_RESULT_ROLES.includes(key) ? key : "all";
}

/**
 * Keep search rows by match type (title or message) and by source (author of
 * the matched message). Rows without a passage only match the title filter.
 */
export function filterSearchResults(rows, { type = "all", role = "all" } = {}) {
  const list = Array.isArray(rows) ? rows : [];
  const kind = normalizeSearchResultType(type);
  const source = normalizeSearchResultRole(role);
  return list.filter((row) => {
    const passage = row?.passage || null;
    if (kind === "title" && row?.titleMatch !== true) return false;
    if (kind === "message" && !passage) return false;
    if (source !== "all") {
      if (!passage) return false;
      if (String(passage.role || "").toLowerCase() !== source) return false;
    }
    return true;
  });
}

/** The first message to render so a search hit is inside the window. */
export function messageWindowStart(messageIndex, visibleStart, context = 5) {
  const target = Math.max(0, Math.floor(Number(messageIndex) || 0));
  const start = Math.max(0, Math.floor(Number(visibleStart) || 0));
  if (target >= start) return start;
  return Math.max(0, target - Math.max(0, Math.floor(Number(context) || 0)));
}

export function messageText(message) {
  if (Array.isArray(message?.content)) {
    return message.content
      .map((item) => (item?.type === "text" ? String(item.text || "") : ""))
      .filter(Boolean)
      .join(" ");
  }
  if (message?.content == null) return "";
  return String(message.content);
}

function contentMatch(conversation, needle) {
  const messages = Array.isArray(conversation?.messages) ? conversation.messages : [];
  for (let index = 0; index < messages.length; index += 1) {
    const raw = messageText(messages[index]).replace(/\s+/g, " ").trim();
    if (!raw) continue;
    const at = normalizeSearchText(raw).indexOf(needle);
    if (at < 0) continue;

    // Keep about two short lines, and start on a word boundary when possible.
    let start = Math.max(0, at - 64);
    let end = Math.min(raw.length, at + needle.length + 96);
    if (start > 0) {
      const space = raw.indexOf(" ", start);
      if (space >= 0 && space < at) start = space + 1;
    }
    if (end < raw.length) {
      const space = raw.lastIndexOf(" ", end);
      if (space > at + needle.length) end = space;
    }
    const window = raw.slice(start, end);
          const local = normalizeSearchText(window).indexOf(needle);
    return {
      messageIndex: index,
      role: String(messages[index]?.role || "message"),
      prefix: window.slice(0, local),
      match: window.slice(local, local + needle.length),
      suffix: window.slice(local + needle.length),
      clippedStart: start > 0,
      clippedEnd: end < raw.length,
    };
  }
  return null;
}

/**
 * @returns {Array<{conversation: object, titleMatch: boolean, passage: object|null}>}
 */
export function searchConversations(conversations, query) {
  const needle = normalizeSearchText(String(query || "").trim());
  const list = Array.isArray(conversations) ? conversations : [];
  if (!needle) return list.map((conversation) => ({ conversation, titleMatch: false, passage: null }));

  const results = [];
  for (const conversation of list) {
    const titleMatch = normalizeSearchText(conversation?.title || "").includes(needle);
    const passage = contentMatch(conversation, needle);
    if (titleMatch || passage) results.push({ conversation, titleMatch, passage });
  }
  return results;
}
