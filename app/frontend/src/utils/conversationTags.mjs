/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * Conversation tags: plain labels owned by the user. A conversation can have
 * several. Matching ignores case, order does not matter, and the list survives
 * a restart because the tags travel with the saved conversation.
 */

export const MAX_CONVERSATION_TAGS = 8;
export const MAX_TAG_CHARS = 32;

function cleanTag(value) {
  return String(value ?? "")
    .replace(/[,;]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_TAG_CHARS);
}

/** One tag, or "" when the value has no usable letters. */
export function sanitizeConversationTag(value) {
  return cleanTag(value);
}

export function sanitizeConversationTags(value) {
  const list = Array.isArray(value) ? value : String(value ?? "").split(/[,;]+/);
  const seen = new Set();
  const tags = [];
  for (const item of list) {
    const tag = cleanTag(item);
    const key = tag.toLocaleLowerCase();
    if (!tag || seen.has(key)) continue;
    seen.add(key);
    tags.push(tag);
    if (tags.length >= MAX_CONVERSATION_TAGS) break;
  }
  return tags;
}

/** Add a tag. Full lists and duplicates keep the current tags unchanged. */
export function addConversationTag(tags, value) {
  const current = sanitizeConversationTags(tags);
  const tag = cleanTag(value);
  if (!tag) return current;
  if (current.some((item) => item.toLocaleLowerCase() === tag.toLocaleLowerCase())) return current;
  if (current.length >= MAX_CONVERSATION_TAGS) return current;
  return [...current, tag];
}

export function removeConversationTag(tags, value) {
  const key = String(value ?? "").trim().toLocaleLowerCase();
  return sanitizeConversationTags(tags).filter((item) => item.toLocaleLowerCase() !== key);
}

/** Every tag in use once, with its conversation count, A→Z. */
export function collectConversationTags(conversations = []) {
  const counts = new Map();
  const labels = new Map();
  for (const conversation of Array.isArray(conversations) ? conversations : []) {
    for (const tag of sanitizeConversationTags(conversation?.tags)) {
      const key = tag.toLocaleLowerCase();
      counts.set(key, (counts.get(key) || 0) + 1);
      if (!labels.has(key)) labels.set(key, tag);
    }
  }
  return [...counts.entries()]
    .map(([key, count]) => ({ tag: labels.get(key), count }))
    .sort((a, b) => a.tag.localeCompare(b.tag, undefined, { sensitivity: "base" }));
}

/** Only conversations that carry the tag. "All" (empty) returns the list. */
export function filterConversationsByTag(conversations = [], tag = "") {
  const list = Array.isArray(conversations) ? conversations : [];
  const key = String(tag ?? "").trim().toLocaleLowerCase();
  if (!key) return list;
  return list.filter((conversation) => sanitizeConversationTags(conversation?.tags)
    .some((item) => item.toLocaleLowerCase() === key));
}
