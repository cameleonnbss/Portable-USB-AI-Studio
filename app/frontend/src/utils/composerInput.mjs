/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * Small decisions for the chat composer: what Escape does right now, and when
 * the clear button is shown.
 */

/** @returns {"stop"|"edit-cancel"|"clear"|null} */
export function composerEscapeAction({ draft = "", busy = false, editing = false } = {}) {
  if (busy) return "stop";
  if (editing) return "edit-cancel";
  if (String(draft ?? "").length > 0) return "clear";
  return null;
}

export function composerClearVisible({ draft = "", busy = false } = {}) {
  return !busy && String(draft ?? "").length > 0;
}
