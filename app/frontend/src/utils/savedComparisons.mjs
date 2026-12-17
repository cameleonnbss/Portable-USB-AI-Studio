/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * Saved comparisons live in this browser. A record keeps either two model
 * answers from the compare dialog or two versions of one answer. Loading a
 * record shows the same columns again without calling a model.
 */

export const SAVED_COMPARISONS_KEY = "studio.savedComparisons";
export const SAVED_COMPARISONS_MAX = 20;
const MAX_CONTENT = 200000;

function storageOf(storage) {
  if (storage) return storage;
  try {
    return globalThis.localStorage || null;
  } catch (_) {
    return null;
  }
}

function safeText(value, max = 2000) {
  return String(value ?? "").slice(0, max);
}

function safeNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
}

function optionalNumber(value) {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function safeDate(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? new Date().toISOString() : date.toISOString();
}

function sanitizeSettings(value) {
  const source = value && typeof value === "object" ? value : {};
  const result = {};
  for (const key of ["temperature", "topP", "maxTokens"]) {
    if (source[key] !== undefined && source[key] !== null && Number.isFinite(Number(source[key]))) {
      result[key] = Number(source[key]);
    }
  }
  return result;
}

function sanitizeStats(value) {
  const source = value && typeof value === "object" ? value : {};
  const result = {};
  if (source.tokens !== undefined && source.tokens !== null && Number.isFinite(Number(source.tokens))) {
    result.tokens = Number(source.tokens);
  }
  if (source.status) result.status = safeText(source.status, 30);
  return result;
}

function sanitizeModels(entry) {
  const results = (Array.isArray(entry.results) ? entry.results : [])
    .slice(0, 4)
    .map((item) => ({
      model: safeText(item?.model, 260),
      content: safeText(item?.content, MAX_CONTENT),
      status: safeText(item?.status || "done", 30) || "done",
      error: safeText(item?.error, 4000),
      tokens: safeNumber(item?.tokens),
      tokensPerSecond: safeNumber(item?.tokensPerSecond),
      ttftMs: optionalNumber(item?.ttftMs),
      totalMs: safeNumber(item?.totalMs),
    }))
    .filter((item) => item.model || item.content || item.error);
  if (results.length === 0) return null;
  return {
    id: safeText(entry.id, 80),
    kind: "models",
    savedAt: safeDate(entry.savedAt),
    question: safeText(entry.question, 4000),
    modelA: safeText(entry.modelA, 260),
    modelB: safeText(entry.modelB, 260),
    status: ["done", "cancelled", "error"].includes(entry.status) ? entry.status : "done",
    results,
  };
}

function sanitizeAnswers(entry) {
  const columns = (Array.isArray(entry.columns) ? entry.columns : [])
    .slice(0, 4)
    .map((column, index) => ({
      key: column?.key === "previous" ? "previous" : column?.key === "current" ? "current" : (index === 0 ? "previous" : "current"),
      model: safeText(column?.model, 260),
      content: safeText(column?.content, MAX_CONTENT),
      chatSettings: sanitizeSettings(column?.chatSettings),
      generationStats: sanitizeStats(column?.generationStats),
    }))
    .filter((column) => column.content || column.model);
  if (columns.length === 0) return null;
  return {
    id: safeText(entry.id, 80),
    kind: "answers",
    savedAt: safeDate(entry.savedAt),
    columns,
  };
}

export function sanitizeSavedComparison(entry) {
  if (!entry || typeof entry !== "object") return null;
  if (entry.kind === "models") return sanitizeModels(entry);
  if (entry.kind === "answers") return sanitizeAnswers(entry);
  return null;
}

function readStored(storage) {
  const store = storageOf(storage);
  if (!store) return [];
  try {
    const raw = JSON.parse(store.getItem(SAVED_COMPARISONS_KEY) || "[]");
    if (!Array.isArray(raw)) return [];
    return raw.map(sanitizeSavedComparison).filter(Boolean).slice(0, SAVED_COMPARISONS_MAX);
  } catch (_) {
    return [];
  }
}

function writeStored(list, storage) {
  const store = storageOf(storage);
  if (!store) return;
  try {
    if (list.length === 0) store.removeItem(SAVED_COMPARISONS_KEY);
    else store.setItem(SAVED_COMPARISONS_KEY, JSON.stringify(list.slice(0, SAVED_COMPARISONS_MAX)));
  } catch (_) {}
}

/** Saved records, newest first; `kind` filters to "models" or "answers". */
export function listSavedComparisons(storage = null, kind = "") {
  const list = readStored(storage);
  if (kind === "models" || kind === "answers") return list.filter((entry) => entry.kind === kind);
  return list;
}

/** Store a new comparison, or replace the record with the same id. */
export function saveSavedComparison(entry, storage = null) {
  const clean = sanitizeSavedComparison(entry);
  if (!clean) return { item: null, list: listSavedComparisons(storage) };
  if (!clean.id) clean.id = `saved_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  const existing = readStored(storage);
  const next = [clean, ...existing.filter((item) => item.id !== clean.id)];
  writeStored(next, storage);
  return { item: clean, list: next };
}

export function removeSavedComparison(id, storage = null) {
  const key = String(id || "");
  const existing = readStored(storage);
  const next = existing.filter((item) => item.id !== key);
  writeStored(next, storage);
  return next;
}
