/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * Versioned local chat store. It keeps the browser copy of every conversation
 * so a reload, a closed tab or a server that is not running does not lose the
 * chat. The app folder copy is still written by the server; this module is the
 * fast local mirror and the migration path from the old unversioned key.
 */

import { sanitizeChatSettings } from "./chatSettings.mjs";
import { sanitizeConversationTags } from "./conversationTags.mjs";

export const CHAT_STORE_VERSION = 2;
export const CHAT_STORE_KEY = "studio.chat.store";
export const LEGACY_CHAT_KEY = "chat_conversations";
export const ACTIVE_CHAT_KEY = "studio.chat.active";
export const NO_ACTIVE_CHAT = "__none__";
export const MAX_CONVERSATIONS = 100;

function getStorage(storage) {
  if (storage) return storage;
  try {
    return globalThis.localStorage || null;
  } catch (_) {
    return null;
  }
}

function readRaw(key, storage) {
  try {
    return storage?.getItem(key) ?? null;
  } catch (_) {
    return null;
  }
}

function writeRaw(key, value, storage) {
  storage?.setItem(key, value);
}

function removeRaw(key, storage) {
  try {
    storage?.removeItem(key);
  } catch (_) {}
}

function parseJson(raw) {
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch (_) {
    return null;
  }
}

export function sanitizeMessage(message) {
  if (!message || typeof message !== "object") return null;
  const role = String(message.role || "").trim();
  if (!["system", "user", "assistant"].includes(role)) return null;

  let content = message.content;
  if (Array.isArray(content)) {
    content = content.map((item) => {
      if (!item || typeof item !== "object") return null;
      if (item.type === "image_url") {
        return { type: "text", text: "[Attached image omitted from saved chat history]" };
      }
      if (item.type === "text") return { ...item, text: String(item.text || "") };
      return { ...item };
    }).filter(Boolean);
  } else if (content === undefined || content === null) {
    content = "";
  } else if (typeof content !== "string") {
    content = String(content);
  }

  const saved = { ...message, role, content };
  // Base64 image payloads must never reach localStorage.
  if (saved.imageData) delete saved.imageData;
  if (saved.dataUrl) delete saved.dataUrl;
  return saved;
}

export function sanitizeConversation(conversation, now = Date.now()) {
  if (!conversation || typeof conversation !== "object") return null;
  const id = String(conversation.id || "").trim().slice(0, 160) || `chat_${now}`;
  const timestamp = Number(conversation.timestamp) || now;
  const messages = Array.isArray(conversation.messages)
    ? conversation.messages.map(sanitizeMessage).filter(Boolean)
    : [];
  const pinned = conversation.pinned === true;
  const archived = conversation.archived === true;
  return {
    id,
    title: String(conversation.title || "Chat Session").trim().slice(0, 160) || "Chat Session",
    model: String(conversation.model || ""),
    chatSettings: sanitizeChatSettings(conversation.chatSettings),
    tags: sanitizeConversationTags(conversation.tags),
    tagsUpdatedAt: Math.max(0, Number(conversation.tagsUpdatedAt) || 0),
    messages,
    timestamp,
    pinned,
    pinnedAt: pinned ? (Number(conversation.pinnedAt) || timestamp) : null,
    archived,
    archivedAt: archived ? (Number(conversation.archivedAt) || timestamp) : null,
    createdAt: typeof conversation.createdAt === "string"
      ? conversation.createdAt
      : new Date(timestamp).toISOString(),
  };
}

/** Pinned conversations first, then the newest conversation. */
export function sortConversations(conversations) {
  return (Array.isArray(conversations) ? conversations : [])
    .slice()
    .sort((a, b) => {
      const pinnedA = a?.pinned ? 1 : 0;
      const pinnedB = b?.pinned ? 1 : 0;
      if (pinnedA !== pinnedB) return pinnedB - pinnedA;
      return Number(b?.timestamp || 0) - Number(a?.timestamp || 0);
    });
}

export function limitConversations(conversations, max = MAX_CONVERSATIONS) {
  const groups = new Map();
  for (const item of Array.isArray(conversations) ? conversations : []) {
    const saved = sanitizeConversation(item);
    if (!saved) continue;
    if (!groups.has(saved.id)) groups.set(saved.id, []);
    groups.get(saved.id).push(saved);
  }
  const freshness = (item) => Math.max(
    Number(item.timestamp) || 0,
    Number(item.tagsUpdatedAt) || 0,
    Number(item.pinnedAt) || 0,
    Number(item.archivedAt) || 0
  );
  const map = new Map();
  for (const [id, copies] of groups) {
    let base = copies[0];
    let tagged = copies[0];
    for (const item of copies.slice(1)) {
      if (freshness(item) >= freshness(base)) base = item;
      if ((Number(item.tagsUpdatedAt) || 0) > (Number(tagged.tagsUpdatedAt) || 0)) tagged = item;
    }
    // Tags have their own clock: an older copy that carries the latest tag
    // edit must not lose them to a newer copy saved before that edit.
    if ((Number(tagged.tagsUpdatedAt) || 0) > 0) {
      base = { ...base, tags: tagged.tags, tagsUpdatedAt: tagged.tagsUpdatedAt };
    }
    map.set(id, base);
  }
  return sortConversations([...map.values()])
    .slice(0, Math.max(1, Number(max) || MAX_CONVERSATIONS));
}

export function mergeConversations(...lists) {
  return limitConversations(lists.flat());
}

export function upsertConversation(conversations, conversation) {
  const saved = sanitizeConversation(conversation);
  if (!saved) return limitConversations(conversations);
  const list = (Array.isArray(conversations) ? conversations : []).filter((item) => item.id !== saved.id);
  return limitConversations([saved, ...list]);
}

export function renameConversation(conversations, id, title) {
  const clean = String(title || "").trim().slice(0, 160);
  if (!clean) return Array.isArray(conversations) ? conversations : [];
  return (Array.isArray(conversations) ? conversations : []).map((item) => (
    item.id === id ? { ...item, title: clean } : item
  ));
}

export function removeConversation(conversations, id) {
  return (Array.isArray(conversations) ? conversations : []).filter((item) => item.id !== id);
}

export function pinConversation(conversations, id, pinned, now = Date.now()) {
  return sortConversations((Array.isArray(conversations) ? conversations : []).map((item) => (
    item.id === id ? { ...item, pinned: pinned === true, pinnedAt: pinned === true ? now : null } : item
  )));
}

export function setConversationTags(conversations, id, tags, now = Date.now()) {
  const clean = sanitizeConversationTags(tags);
  return (Array.isArray(conversations) ? conversations : []).map((item) => (
    item.id === id ? { ...item, tags: clean, tagsUpdatedAt: now } : item
  ));
}

export function archiveConversation(conversations, id, archived, now = Date.now()) {
  return sortConversations((Array.isArray(conversations) ? conversations : []).map((item) => (
    item.id === id ? { ...item, archived: archived === true, archivedAt: archived === true ? now : null } : item
  )));
}

/**
 * Read the current store, or migrate the old formats:
 *  - an array under `chat_conversations` (the pre-1.49 key)
 *  - `{ version: 1, chats: [...] }` under the store key
 * The migrated copy is written back with version 2 and the old key is removed.
 */
export function loadChatStore(storage = getStorage()) {
  if (!storage) return { conversations: [], migrated: false };

  const raw = readRaw(CHAT_STORE_KEY, storage);
  if (raw) {
    const parsed = parseJson(raw);
    if (parsed) {
      if (Array.isArray(parsed)) {
        const conversations = limitConversations(parsed);
        saveChatStore(conversations, storage);
        return { conversations, migrated: true };
      }
      if (parsed && typeof parsed === "object") {
        const list = Array.isArray(parsed.conversations)
          ? parsed.conversations
          : Array.isArray(parsed.chats)
            ? parsed.chats
            : [];
        const migrated = Number(parsed.version) !== CHAT_STORE_VERSION;
        const conversations = limitConversations(list);
        if (migrated) saveChatStore(conversations, storage);
        return { conversations, migrated };
      }
    }
  }

  const legacy = parseJson(readRaw(LEGACY_CHAT_KEY, storage));
  if (Array.isArray(legacy) && legacy.length > 0) {
    const conversations = limitConversations(legacy);
    saveChatStore(conversations, storage);
    removeRaw(LEGACY_CHAT_KEY, storage);
    return { conversations, migrated: true };
  }

  return { conversations: [], migrated: false };
}

/**
 * Save every conversation as one versioned object. If the browser quota is
 * full, keep the newest conversations first instead of losing the whole store.
 */
export function saveChatStore(conversations, storage = getStorage()) {
  if (!storage) return { conversations: [], saved: false, dropped: [] };
  const all = limitConversations(conversations);
  const keptFromLimit = new Set(all.map((item) => item.id));
  const droppedByLimit = [...new Set((Array.isArray(conversations) ? conversations : [])
    .map((item) => item?.id)
    .filter(Boolean))]
    .filter((id) => !keptFromLimit.has(id));
  const attempts = [all];
  for (const keep of [50, 10, 1]) {
    if (all.length > keep) attempts.push(all.slice(0, keep));
  }

  let lastError = null;
  for (const list of attempts) {
    try {
      writeRaw(CHAT_STORE_KEY, JSON.stringify({
        version: CHAT_STORE_VERSION,
        savedAt: new Date().toISOString(),
        conversations: list,
      }), storage);
      const kept = new Set(list.map((item) => item.id));
      return {
        conversations: list,
        saved: true,
        dropped: [...droppedByLimit, ...all.filter((item) => !kept.has(item.id)).map((item) => item.id)],
      };
    } catch (error) {
      lastError = error;
    }
  }
  return {
    conversations: all,
    saved: false,
    dropped: [],
    error: lastError,
  };
}

export function clearChatStore(storage = getStorage()) {
  removeRaw(CHAT_STORE_KEY, storage);
  removeRaw(LEGACY_CHAT_KEY, storage);
}

export function readActiveConversationId(conversations = [], storage = getStorage()) {
  const raw = readRaw(ACTIVE_CHAT_KEY, storage);
  const list = Array.isArray(conversations) ? conversations : [];
  if (raw === NO_ACTIVE_CHAT) return null;
  if (raw && list.some((item) => item.id === raw)) return raw;
  if (!raw) return list[0]?.id || null;
  return null;
}

export function rememberActiveConversationId(id, storage = getStorage()) {
  if (!storage) return;
  writeRaw(ACTIVE_CHAT_KEY, id || NO_ACTIVE_CHAT, storage);
}

export function forgetActiveConversationId(storage = getStorage()) {
  writeRaw(ACTIVE_CHAT_KEY, NO_ACTIVE_CHAT, storage);
}

export function buildConversationJsonExport(conversation, { exportedAt = new Date() } = {}) {
  const saved = sanitizeConversation(conversation);
  return `${JSON.stringify({
    format: "uncensored-ai-studio.chat",
    version: CHAT_STORE_VERSION,
    exportedAt: exportedAt.toISOString(),
    conversation: saved,
  }, null, 2)}\n`;
}
