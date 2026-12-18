/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * The sidebar keeps the three history sections (Chat, Speech, TTS) open or
 * closed across reloads. Missing, invalid or blocked storage falls back to
 * closed, which is the first-run default.
 */

export const SIDEBAR_SECTION_KEYS = Object.freeze({
  chat: "studio.sidebar.chatHistory",
  speech: "studio.sidebar.speechHistory",
  tts: "studio.sidebar.ttsHistory",
});

export function readSidebarSectionOpen(section, fallback = false) {
  const key = SIDEBAR_SECTION_KEYS[section];
  if (!key) return fallback;
  try {
    const saved = localStorage.getItem(key);
    if (saved === "true") return true;
    if (saved === "false") return false;
    return fallback;
  } catch (_) {
    return fallback;
  }
}

export function saveSidebarSectionOpen(section, open) {
  const key = SIDEBAR_SECTION_KEYS[section];
  if (!key) return false;
  try {
    localStorage.setItem(key, open ? "true" : "false");
    return true;
  } catch (_) {
    return false;
  }
}
