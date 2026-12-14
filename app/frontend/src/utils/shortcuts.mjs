/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * One list for the keyboard, used by the handlers and by the Help page. The
 * same code returns an action name, so a test can press each combination and
 * see the right action without a browser.
 */

export const SHORTCUTS = [
  {
    id: "search",
    keys: "Ctrl+K",
    macKeys: "⌘K",
    label: "Search every message",
    description: "Opens the conversations panel with the search field ready.",
  },
  {
    id: "send",
    keys: "Ctrl+Enter",
    macKeys: "⌘Enter",
    label: "Send the message",
    description: "Sends the draft from the text box.",
  },
  {
    id: "stop",
    keys: "Escape",
    macKeys: "Escape",
    label: "Stop the generation",
    description: "Stops the local model and keeps the text already written.",
  },
  {
    id: "new",
    keys: "Ctrl+N",
    macKeys: "⌘N",
    label: "New conversation",
    description: "Starts a fresh conversation. Alt+N also works when the browser keeps Ctrl+N.",
  },
];

const MOD_KEYS = new Set(["k", "enter", "n"]);

/** @returns {"search"|"send"|"stop"|"new"|null} */
export function shortcutFor(event) {
  if (!event) return null;
  const key = String(event.key || "").toLowerCase();
  const mod = Boolean(event.ctrlKey || event.metaKey);
  if (key === "escape") return "stop";
  if (!mod) {
    // Browsers reserve Ctrl+N; Alt+N is the fallback offered in Help.
    if (event.altKey && key === "n" && !event.shiftKey) return "new";
    return null;
  }
  if (event.altKey) return null;
  if (key === "k" && !event.shiftKey) return "search";
  if (key === "enter" && !event.shiftKey) return "send";
  if (key === "n" && !event.shiftKey) return "new";
  return MOD_KEYS.has(key) ? null : null;
}

/**
 * Run the action that matches the event. Returns the action name, or null.
 * Actions receive the original event, so a handler can call preventDefault.
 */
export function runShortcut(event, actions = {}) {
  const action = shortcutFor(event);
  if (!action) return null;
  const handler = actions[action];
  if (typeof handler === "function") handler(event);
  return action;
}
