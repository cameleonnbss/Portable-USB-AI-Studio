/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * Reusable system instructions. The four examples are available on a fresh
 * install; the user can add, rename, apply and delete entries. The library is
 * stored in localStorage and is separate from the conversations it helps.
 */

export const PROMPT_LIBRARY_KEY = "studio.prompt.library";
const MAX_PROMPTS = 100;
const MAX_NAME = 80;
const MAX_PROMPT = 8000;

export const DEFAULT_PROMPT_LIBRARY = Object.freeze([
  {
    id: "builtin-french",
    name: "Répondre en français",
    prompt: "Réponds toujours en français, de façon claire et naturelle. Garde le code, les noms et les commandes tels quels.",
  },
  {
    id: "builtin-simple",
    name: "Expliquer simplement",
    prompt: "Explique avec des mots simples et des phrases courtes. Donne un exemple concret avant les détails.",
  },
  {
    id: "builtin-code-review",
    name: "Relire du code",
    prompt: "Relis le code fourni. Signale les bugs, les cas limites et les risques de sécurité. Propose des corrections précises.",
  },
  {
    id: "builtin-summary",
    name: "Résumer un document",
    prompt: "Résume le document en points clés. Termine par les décisions et les actions importantes.",
  },
]);

function getStorage(storage) {
  if (storage) return storage;
  try {
    return globalThis.localStorage || null;
  } catch (_) {
    return null;
  }
}

function cleanName(value) {
  return String(value ?? "").trim().replace(/\s+/g, " ").slice(0, MAX_NAME);
}

function cleanPrompt(value) {
  return String(value ?? "").trim().slice(0, MAX_PROMPT);
}

export function sanitizePrompt(item, index = 0) {
  if (!item || typeof item !== "object") return null;
  const name = cleanName(item.name);
  const prompt = cleanPrompt(item.prompt);
  if (!name || !prompt) return null;
  return {
    id: String(item.id || `prompt_${index}`).slice(0, 160),
    name,
    prompt,
  };
}

export function sanitizePromptLibrary(items) {
  const seen = new Set();
  const saved = [];
  for (const [index, item] of (Array.isArray(items) ? items : []).entries()) {
    const clean = sanitizePrompt(item, index);
    if (!clean || seen.has(clean.id)) continue;
    seen.add(clean.id);
    saved.push(clean);
    if (saved.length >= MAX_PROMPTS) break;
  }
  return saved;
}

export function getDefaultPromptLibrary() {
  return DEFAULT_PROMPT_LIBRARY.map((item) => ({ ...item }));
}

export function makePromptId(now = Date.now(), random = Math.random()) {
  return `prompt_${now.toString(36)}_${Math.floor(random * 0xffffff).toString(36)}`;
}

/**
 * Add an instruction. A name that already exists updates that entry instead
 * of creating a duplicate. Returns the saved item so the UI can select it.
 */
export function addPrompt(library, { name, prompt } = {}) {
  const cleanNameValue = cleanName(name);
  const cleanPromptValue = cleanPrompt(prompt);
  if (!cleanNameValue) throw new Error("Give this instruction a name.");
  if (!cleanPromptValue) throw new Error("Write the instruction before saving it.");

  const current = sanitizePromptLibrary(library);
  const existing = current.find((item) => item.name.toLocaleLowerCase() === cleanNameValue.toLocaleLowerCase());
  if (existing) {
    const item = { ...existing, name: cleanNameValue, prompt: cleanPromptValue };
    return {
      library: current.map((entry) => (entry.id === existing.id ? item : entry)),
      item,
      updated: true,
    };
  }
  const item = { id: makePromptId(), name: cleanNameValue, prompt: cleanPromptValue };
  return { library: [...current, item], item, updated: false };
}

export function removePrompt(library, id) {
  return sanitizePromptLibrary(library).filter((item) => item.id !== id);
}

export function findPrompt(library, id) {
  return sanitizePromptLibrary(library).find((item) => item.id === id) || null;
}

export function loadPromptLibrary(storage = getStorage()) {
  const target = getStorage(storage);
  let raw = null;
  try {
    raw = target?.getItem(PROMPT_LIBRARY_KEY) ?? null;
  } catch (_) {
    raw = null;
  }
  if (raw == null) return getDefaultPromptLibrary();
  try {
    const parsed = JSON.parse(raw);
    const list = Array.isArray(parsed) ? parsed : parsed?.prompts;
    if (!Array.isArray(list)) return getDefaultPromptLibrary();
    // An explicitly saved empty list stays empty: a deletion must survive.
    return sanitizePromptLibrary(list);
  } catch (_) {
    return getDefaultPromptLibrary();
  }
}

export function savePromptLibrary(library, storage = getStorage()) {
  const clean = sanitizePromptLibrary(library);
  try {
    getStorage(storage)?.setItem(PROMPT_LIBRARY_KEY, JSON.stringify({
      version: 1,
      savedAt: new Date().toISOString(),
      prompts: clean,
    }));
  } catch (_) {}
  return clean;
}
