/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * One permanent instruction for exports and imports, stored in this browser.
 * When it is set, exports show it instead of the conversation instruction and
 * imported conversations receive it. An empty value keeps the old behaviour.
 */

export const EXPORT_IMPORT_INSTRUCTION_KEY = "chat.exportImportInstruction";
export const EXPORT_IMPORT_INSTRUCTION_MAX = 8000;

export function sanitizeExportImportInstruction(value) {
  return String(value ?? "").replace(/\r\n?/g, "\n").slice(0, EXPORT_IMPORT_INSTRUCTION_MAX);
}

function storageOf(storage) {
  if (storage) return storage;
  try {
    return globalThis.localStorage || null;
  } catch (_) {
    return null;
  }
}

export function readExportImportInstruction(storage = null) {
  const store = storageOf(storage);
  if (!store) return "";
  try {
    return sanitizeExportImportInstruction(store.getItem(EXPORT_IMPORT_INSTRUCTION_KEY) || "");
  } catch (_) {
    return "";
  }
}

export function writeExportImportInstruction(value, storage = null) {
  const clean = sanitizeExportImportInstruction(value);
  const store = storageOf(storage);
  if (!store) return clean;
  try {
    if (clean.trim()) store.setItem(EXPORT_IMPORT_INSTRUCTION_KEY, clean);
    else store.removeItem(EXPORT_IMPORT_INSTRUCTION_KEY);
  } catch (_) {}
  return clean;
}

/** The export/import instruction wins when set; otherwise keep the conversation's own. */
export function effectiveExportInstruction(configured = "", conversationPrompt = "") {
  const chosen = sanitizeExportImportInstruction(configured).trim();
  if (chosen) return chosen;
  return String(conversationPrompt ?? "").replace(/\r\n?/g, "\n").trim();
}

/** A copy of the conversation that carries the instruction used for export. */
export function withExportInstruction(conversation, configured = "") {
  if (!conversation || typeof conversation !== "object") return conversation;
  const own = conversation.chatSettings && typeof conversation.chatSettings === "object"
    ? conversation.chatSettings.systemPrompt
    : "";
  const instruction = effectiveExportInstruction(configured, own);
  if (!instruction) return conversation;
  return {
    ...conversation,
    chatSettings: {
      ...(conversation.chatSettings && typeof conversation.chatSettings === "object" ? conversation.chatSettings : {}),
      systemPrompt: instruction,
    },
  };
}

/** Give an imported conversation the configured instruction when one is set. */
export function applyImportInstruction(conversation, configured = "") {
  if (!conversation || typeof conversation !== "object") return conversation;
  const clean = sanitizeExportImportInstruction(configured).trim();
  if (!clean) return conversation;
  return {
    ...conversation,
    chatSettings: {
      ...(conversation.chatSettings && typeof conversation.chatSettings === "object" ? conversation.chatSettings : {}),
      systemPrompt: clean,
    },
  };
}
