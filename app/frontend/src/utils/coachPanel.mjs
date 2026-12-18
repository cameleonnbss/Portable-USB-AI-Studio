/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * Remember the last Coach tab (1.96.0). Unknown or unreadable values fall back
 * to Plan, and a full or blocked localStorage never breaks the screen.
 */

export const COACH_PANEL_KEY = "studio.coach.panel";
export const COACH_PANELS = Object.freeze(["plan", "skills", "toolkit"]);

export function readCoachPanel(storage = globalThis.localStorage) {
  try {
    const saved = storage?.getItem?.(COACH_PANEL_KEY);
    return COACH_PANELS.includes(saved) ? saved : "plan";
  } catch (_) {
    return "plan";
  }
}

export function saveCoachPanel(panel, storage = globalThis.localStorage) {
  if (!COACH_PANELS.includes(panel)) return false;
  try {
    if (!storage || typeof storage.setItem !== "function") return false;
    storage.setItem(COACH_PANEL_KEY, panel);
    return true;
  } catch (_) {
    return false;
  }
}
