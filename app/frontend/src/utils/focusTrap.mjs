/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * Keyboard focus stays inside an open modal dialog. Tab and Shift+Tab wrap
 * from the last control to the first and back, and a focus that escaped the
 * dialog is brought back on the next Tab.
 */

export const FOCUSABLE_SELECTOR = [
  "a[href]",
  "area[href]",
  "button:not([disabled])",
  "input:not([disabled]):not([type='hidden'])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  "iframe",
  "object",
  "embed",
  "[contenteditable='true']",
  "[tabindex]:not([tabindex='-1'])",
].join(",");

export function focusableElements(root) {
  if (!root || typeof root.querySelectorAll !== "function") return [];
  return Array.from(root.querySelectorAll(FOCUSABLE_SELECTOR)).filter((element) => {
    if (!element || typeof element.getBoundingClientRect !== "function") return false;
    if (element.disabled) return false;
    if (typeof element.tabIndex === "number" && element.tabIndex < 0) return false;
    if (element.getAttribute?.("aria-hidden") === "true") return false;
    if (element.closest?.("[hidden]")) return false;
    const rect = element.getBoundingClientRect();
    return rect.width > 0 || rect.height > 0;
  });
}

export function trapFocus(event, root, activeElement = typeof document !== "undefined" ? document.activeElement : null) {
  if (!event || event.key !== "Tab" || !root) return false;
  const items = focusableElements(root);
  if (items.length === 0) {
    event.preventDefault();
    if (typeof root.focus === "function") root.focus();
    return true;
  }
  const first = items[0];
  const last = items[items.length - 1];
  // A dialog that just opened on itself (tabIndex -1): Tab enters the first
  // control and Shift+Tab enters the last one instead of leaving the dialog.
  if (activeElement === root) {
    event.preventDefault();
    (event.shiftKey ? last : first).focus();
    return true;
  }
  const inside = Boolean(activeElement && typeof root.contains === "function" && root.contains(activeElement));
  if (!inside) {
    event.preventDefault();
    (event.shiftKey ? last : first).focus();
    return true;
  }
  // A dialog can start on its heading (tabIndex -1): Tab enters the first
  // control and Shift+Tab enters the last one instead of leaving the dialog.
  if (items.indexOf(activeElement) === -1) {
    event.preventDefault();
    (event.shiftKey ? last : first).focus();
    return true;
  }
  if (event.shiftKey && activeElement === first) {
    event.preventDefault();
    last.focus();
    return true;
  }
  if (!event.shiftKey && activeElement === last) {
    event.preventDefault();
    first.focus();
    return true;
  }
  return false;
}
