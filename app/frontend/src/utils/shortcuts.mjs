/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * One list for the keyboard, used by the handlers and by the shortcut sheet.
 * The same code returns an action name, so a test can press each combination
 * and see the right action without a browser.
 */

export const SHORTCUTS = [
  {
    id: "send",
    keys: "Enter",
    macKeys: "Return",
    label: "Send the message",
    description: "Sends the draft when the text box has focus.",
  },
  {
    id: "newline",
    keys: "Shift+Enter",
    macKeys: "⇧Return",
    label: "New line",
    description: "Adds a line break without sending.",
  },
  {
    id: "stop",
    keys: "Escape",
    macKeys: "Escape",
    label: "Stop the generation or clear the field",
    description: "Stops the running answer and keeps the text already written. When nothing is running, clears the text box.",
  },
  {
    id: "search",
    keys: "Ctrl+K",
    macKeys: "⌘K",
    label: "Search every message",
    description: "Opens the conversations panel with the search field ready.",
  },
  {
    id: "palette",
    keys: "Ctrl+Shift+K",
    macKeys: "⌘⇧K",
    label: "Command palette",
    description: "Opens the command palette to jump to any tab or action.",
  },
  {
    id: "new",
    keys: "Ctrl+N",
    macKeys: "⌘N",
    label: "New conversation",
    description: "Starts a fresh conversation. Alt+N also works when the browser keeps Ctrl+N.",
  },
  {
    id: "export",
    keys: "Ctrl+E",
    macKeys: "⌘E",
    label: "Export this conversation",
    description: "Downloads the whole conversation as a Markdown file.",
  },
  {
    id: "sidebar",
    keys: "Ctrl+B",
    macKeys: "⌘B",
    label: "Show or hide the sidebar",
    description: "Toggles the menu on a computer or on a phone.",
  },
  {
    id: "theme",
    keys: "Ctrl+Shift+L",
    macKeys: "⌘⇧L",
    label: "Switch light or dark theme",
    description: "Switches between light and dark, keeping the same family (Liquid Glass, OriginOS…).",
  },
  {
    id: "jarvis",
    keys: "Ctrl+J",
    macKeys: "⌘J",
    label: "Open Jarvis",
    description: "Opens or closes Jarvis for voice and text commands.",
  },
  {
    id: "help",
    keys: "Ctrl+/",
    macKeys: "⌘/",
    label: "Keyboard shortcuts",
    description: "Opens or closes this shortcut list from any tab.",
  },
];

const LIGHT_DARK_FAMILIES = {
  light: "dark",
  "light-liquid-glass": "dark-liquid-glass",
  "light-originos": "dark-originos",
};

/** Ctrl+Shift+L keeps the chosen family (Liquid Glass, OriginOS) when possible. */
export function themeShortcutTarget(theme) {
  const value = String(theme || "");
  if (value.startsWith("dark")) {
    const light = Object.keys(LIGHT_DARK_FAMILIES).find((key) => LIGHT_DARK_FAMILIES[key] === value);
    return light || "light";
  }
  return LIGHT_DARK_FAMILIES[value] || "dark";
}

/** @returns {"search"|"palette"|"send"|"stop"|"new"|"export"|"sidebar"|"theme"|"jarvis"|"help"|"newline"|null} */
export function shortcutFor(event) {
  if (!event) return null;
  const key = String(event.key || "").toLowerCase();
  const mod = Boolean(event.ctrlKey || event.metaKey);
  if (key === "escape") return "stop";
  if (!mod) {
    // A plain Enter sends. Shift+Enter must stay free so the browser adds a line.
    if (key === "enter" && !event.shiftKey) return "send";
    if (key === "n" && event.altKey && !event.shiftKey) return "new";
    return null;
  }
  if (event.altKey) return null;
  if (key === "k") return event.shiftKey ? "palette" : "search";
  if (key === "n" && !event.shiftKey) return "new";
  if (key === "e" && !event.shiftKey) return "export";
  if (key === "b" && !event.shiftKey) return "sidebar";
  if (key === "l" && event.shiftKey) return "theme";
  if (key === "j" && !event.shiftKey) return "jarvis";
  if ((key === "/" || String(event.code || "") === "Slash") && !event.shiftKey) return "help";
  if (key === "enter" && !event.shiftKey) return "send";
  return null;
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
