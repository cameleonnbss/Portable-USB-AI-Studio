/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * Find a conversation by its title or by the text of a message. The result
 * keeps the exact words around the first content match so the UI can show
 * and highlight the passage instead of only the conversation title.
 */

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
    const at = raw.toLowerCase().indexOf(needle);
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
    const local = window.toLowerCase().indexOf(needle);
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
  const needle = String(query || "").trim().toLowerCase();
  const list = Array.isArray(conversations) ? conversations : [];
  if (!needle) return list.map((conversation) => ({ conversation, titleMatch: false, passage: null }));

  const results = [];
  for (const conversation of list) {
    const titleMatch = String(conversation?.title || "").toLowerCase().includes(needle);
    const passage = contentMatch(conversation, needle);
    if (titleMatch || passage) results.push({ conversation, titleMatch, passage });
  }
  return results;
}
