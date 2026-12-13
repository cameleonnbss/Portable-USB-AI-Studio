/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * Copy one piece of text exactly. The async clipboard is used when the browser
 * allows it; a hidden textarea and execCommand cover older browsers and pages
 * that are not in a secure context.
 */

export async function copyText(text, { clipboard = globalThis.navigator?.clipboard, doc = globalThis.document } = {}) {
  const value = String(text ?? "");
  if (clipboard && typeof clipboard.writeText === "function") {
    try {
      await clipboard.writeText(value);
      return true;
    } catch (_) {
      // Permission denied or no user gesture: try the old path below.
    }
  }
  if (!doc) return false;
  try {
    const area = doc.createElement("textarea");
    area.value = value;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.top = "-1000px";
    area.style.opacity = "0";
    doc.body.appendChild(area);
    if (typeof area.select === "function") area.select();
    if (typeof area.setSelectionRange === "function") area.setSelectionRange(0, value.length);
    const ok = doc.execCommand ? doc.execCommand("copy") : false;
    if (typeof area.remove === "function") area.remove();
    return Boolean(ok);
  } catch (_) {
    return false;
  }
}
