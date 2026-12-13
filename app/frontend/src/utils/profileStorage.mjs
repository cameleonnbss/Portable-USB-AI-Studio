/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * Browser data follows the active profile. A switch marks the tab, clears the
 * old profile's local mirror before the new page hydrates, and blocks the
 * pagehide handler from writing the old chat back. The server folder stays the
 * source of truth, so nothing is lost.
 */

const RESET_KEY = "studio.profile.pending-reset";

// Keys that belong to one user: conversations, model choice and interface
// settings. The server keeps the durable copy for the active profile.
const PROFILE_KEYS = [
  "studio.chat.store",
  "chat_conversations",
  "studio.chat.active",
  "theme",
  "fontSize",
  "sidebarVisible",
  "textSettings",
  "speechSettings",
  "ttsSettings",
  "selectedLlmModel",
  "active-model",
  "imported-models",
  "ui_language",
  "ui_language_explicit",
  "voiceReply",
  "studio.jarvis.speak",
];

export function prepareProfileReset() {
  try {
    localStorage.setItem(RESET_KEY, "1");
  } catch (_) {}
}

export function cancelProfileReset() {
  try { localStorage.removeItem(RESET_KEY); } catch (_) {}
}

export function isProfileSwitchPending() {
  try {
    return localStorage.getItem(RESET_KEY) === "1";
  } catch (_) {
    return false;
  }
}

/** Called once when the app boots, before the first state initializer runs. */
export function consumeProfileReset() {
  if (!isProfileSwitchPending()) return false;
  for (const key of PROFILE_KEYS) {
    try { localStorage.removeItem(key); } catch (_) {}
  }
  try { localStorage.removeItem(RESET_KEY); } catch (_) {}
  return true;
}
