/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * Keyboard navigation for menu buttons (1.91.0). Arrow keys move between
 * items, Home/End jump to the ends, Escape closes the menu and gives focus
 * back to the trigger, and Tab closes the menu before moving on.
 */

export const MENU_ITEM_SELECTOR = "[role='menuitem'], [role='menuitemradio'], [role='menuitemcheckbox']";

function focusElement(element) {
  if (!element || typeof element.focus !== "function") return false;
  try {
    // preventScroll keeps a bar with overflow hidden (top bar, drawer) from
    // scrolling its content away when a menu item receives focus.
    element.focus({ preventScroll: true });
  } catch (_) {
    try { element.focus(); } catch (__) { return false; }
  }
  return true;
}

export function menuItems(root) {
  if (!root || typeof root.querySelectorAll !== "function") return [];
  return Array.from(root.querySelectorAll(MENU_ITEM_SELECTOR)).filter((element) => {
    if (!element || element.disabled) return false;
    return element.getAttribute?.("aria-disabled") !== "true";
  });
}

export function nextMenuIndex(key, current, count) {
  if (!Number.isInteger(count) || count < 1) return null;
  const index = Number.isInteger(current) && current >= 0 && current < count ? current : -1;
  if (key === "ArrowDown") return index < 0 ? 0 : (index + 1) % count;
  if (key === "ArrowUp") return index < 0 ? count - 1 : (index - 1 + count) % count;
  if (key === "Home") return 0;
  if (key === "End") return count - 1;
  return null;
}

export function menuOpenIndex(root, key = "ArrowDown") {
  const items = menuItems(root);
  if (items.length === 0) return -1;
  if (key === "ArrowUp" || key === "End") return items.length - 1;
  if (key === "Home") return 0;
  const checked = items.findIndex((element) => element.getAttribute?.("aria-checked") === "true");
  return checked >= 0 ? checked : 0;
}

export function focusMenuItem(root, index = 0) {
  const items = menuItems(root);
  if (items.length === 0) return false;
  const target = items[Math.max(0, Math.min(items.length - 1, index))];
  return focusElement(target);
}

export function handleMenuNavigation(event, root, { onClose, trigger } = {}) {
  if (!event || !root) return false;
  if (event.key === "Escape") {
    event.preventDefault?.();
    event.stopPropagation?.();
    onClose?.();
    if (trigger && typeof trigger.focus === "function") {
      setTimeout(() => {
        focusElement(trigger);
      }, 0);
    }
    return true;
  }
  if (event.key === "Tab") {
    onClose?.();
    // Move focus back to the trigger first so the browser's own Tab action
    // continues from the trigger and not from a removed menu item.
    focusElement(trigger);
    return false;
  }
  const items = menuItems(root);
  const doc = root.ownerDocument || (typeof document !== "undefined" ? document : null);
  const active = doc?.activeElement || event.target || null;
  const current = items.indexOf(active);
  const next = nextMenuIndex(event.key, current, items.length);
  if (next === null) return false;
  event.preventDefault?.();
  event.stopPropagation?.();
  focusElement(items[next]);
  return true;
}
