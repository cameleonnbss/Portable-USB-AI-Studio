/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * The Chat composer keeps its unsent text in localStorage so a reload brings
 * the message back. Missing, empty or blocked storage simply gives no draft.
 */

export const CHAT_DRAFT_KEY = "studio.chat.draft";

export function readChatDraft() {
  try {
    if (typeof localStorage === "undefined") return "";
    const saved = localStorage.getItem(CHAT_DRAFT_KEY);
    return typeof saved === "string" ? saved : "";
  } catch (_) {
    return "";
  }
}

export function saveChatDraft(text) {
  if (typeof text !== "string" || text.length === 0) return clearChatDraft();
  try {
    if (typeof localStorage === "undefined") return false;
    localStorage.setItem(CHAT_DRAFT_KEY, text);
    return true;
  } catch (_) {
    return false;
  }
}

export function clearChatDraft() {
  try {
    if (typeof localStorage === "undefined") return false;
    localStorage.removeItem(CHAT_DRAFT_KEY);
    return true;
  } catch (_) {
    return false;
  }
}
