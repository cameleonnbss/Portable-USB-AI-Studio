/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * Sort and filter the conversation drawer: newest date, title A to Z, or
 * largest size first; then keep only the conversations that used one model.
 */

export const CONVERSATION_SORTS = Object.freeze(["date", "title", "size"]);

export function normalizeConversationSort(value) {
  const key = String(value || "").toLowerCase();
  return CONVERSATION_SORTS.includes(key) ? key : "date";
}

/** Stored byte count when available, otherwise the JSON size as a fallback. */
export function conversationSizeBytes(conversation) {
  const stored = Number(conversation?.sizeBytes);
  if (Number.isFinite(stored) && stored > 0) return stored;
  try {
    const text = JSON.stringify(conversation ?? {});
    if (typeof TextEncoder !== "undefined") return new TextEncoder().encode(text).length;
    return text.length;
  } catch (_) {
    return 0;
  }
}

export function formatConversationSize(bytes) {
  const value = Math.max(0, Number(bytes) || 0);
  if (value < 1024) return `${Math.round(value)} B`;
  const units = ["KB", "MB", "GB"];
  let number = value;
  let unit = -1;
  do {
    number /= 1024;
    unit += 1;
  } while (number >= 1024 && unit < units.length - 1);
  const digits = number >= 10 ? 0 : 1;
  return `${number.toFixed(digits)} ${units[unit]}`;
}

/** Model names present in the list, sorted for the model filter. */
export function conversationModels(conversations) {
  const set = new Set();
  for (const conversation of Array.isArray(conversations) ? conversations : []) {
    const model = String(conversation?.model || "").trim();
    if (model) set.add(model);
  }
  return [...set].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base", numeric: true }));
}

export function filterConversationRows(rows, model = "") {
  const list = Array.isArray(rows) ? rows : [];
  const target = String(model || "").trim();
  if (!target) return list.slice();
  return list.filter((row) => String(row?.model || "").trim() === target);
}

function titleCompare(a, b) {
  return String(a?.title || "").localeCompare(String(b?.title || ""), undefined, { sensitivity: "base", numeric: true });
}

function sizeOf(row) {
  const stored = Number(row?.sizeBytes);
  return Number.isFinite(stored) && stored >= 0 ? stored : conversationSizeBytes(row);
}

/** Pinned conversations stay first, then the selected order applies. */
export function sortConversationRows(rows, sortBy = "date") {
  const list = Array.isArray(rows) ? rows.slice() : [];
  const mode = normalizeConversationSort(sortBy);
  const compare = mode === "title"
    ? titleCompare
    : mode === "size"
      ? (a, b) => sizeOf(b) - sizeOf(a)
      : (a, b) => (Number(b?.timestamp) || 0) - (Number(a?.timestamp) || 0);
  return list.sort((a, b) => {
    const pinned = (b?.pinned === true ? 1 : 0) - (a?.pinned === true ? 1 : 0);
    if (pinned) return pinned;
    return compare(a, b) || titleCompare(a, b) || String(a?.id || "").localeCompare(String(b?.id || ""));
  });
}
