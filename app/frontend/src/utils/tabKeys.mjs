/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * Keyboard navigation for tab lists (1.95.0). Left/Right (and Up/Down) move
 * with wrap-around, Home/End jump to the ends. Other keys stay with the
 * browser or the page.
 */

export function nextTabIndex(key, current, count) {
  if (!Number.isInteger(count) || count < 1) return null;
  const index = Number.isInteger(current) && current >= 0 && current < count ? current : -1;
  if (key === "ArrowRight" || key === "ArrowDown") return index < 0 ? 0 : (index + 1) % count;
  if (key === "ArrowLeft" || key === "ArrowUp") return index < 0 ? count - 1 : (index - 1 + count) % count;
  if (key === "Home") return 0;
  if (key === "End") return count - 1;
  return null;
}
