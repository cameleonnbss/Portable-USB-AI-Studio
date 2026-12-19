/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * One place that reads the interface settings out of localStorage and writes
 * them back. A backup carries this snapshot, so a restored copy opens with the
 * same language, theme and chat parameters.
 */

export const THEME_KEY = "theme";
export const LANGUAGE_KEY = "ui_language";
export const FONT_SIZE_KEY = "fontSize";
export const REDUCE_MOTION_KEY = "studio.reduceMotion";
export const SIDEBAR_KEY = "sidebarVisible";
export const TEXT_SETTINGS_KEY = "textSettings";
export const SPEECH_SETTINGS_KEY = "speechSettings";
export const TTS_SETTINGS_KEY = "ttsSettings";
export const FIRST_STEPS_KEY = "studio.firstSteps.dismissed";
export const PREFERRED_MODEL_KEY = "selectedLlmModel";
export const WORK_FOLDER_KEY = "codeAgentWorkspace";

function storageOf(storage) {
  if (storage) return storage;
  try {
    return globalThis.localStorage || null;
  } catch (_) {
    return null;
  }
}

function readJson(storage, key) {
  try {
    const raw = storage?.getItem(key);
    if (!raw) return undefined;
    return JSON.parse(raw);
  } catch (_) {
    return undefined;
  }
}

function readText(storage, key) {
  try {
    return storage?.getItem(key);
  } catch (_) {
    return null;
  }
}

/** Snapshot of the settings the interface can restore on another copy. */
export function collectUiSettings(storage = null) {
  const store = storageOf(storage);
  if (!store) return {};
  const snapshot = {};
  const theme = readText(store, THEME_KEY);
  if (theme) snapshot.theme = theme;
  const language = readText(store, LANGUAGE_KEY);
  if (language) snapshot.language = language;
  const fontSize = Number(readText(store, FONT_SIZE_KEY));
  if (Number.isFinite(fontSize) && fontSize > 0) snapshot.fontSize = fontSize;
  const reduceMotion = readText(store, REDUCE_MOTION_KEY);
  if (reduceMotion === "true" || reduceMotion === "false") snapshot.reduceMotion = reduceMotion === "true";
  const sidebarVisible = readText(store, SIDEBAR_KEY);
  if (sidebarVisible === "true" || sidebarVisible === "false") snapshot.sidebarVisible = sidebarVisible === "true";
  const preferredModel = readText(store, PREFERRED_MODEL_KEY);
  if (preferredModel) snapshot.preferredModel = preferredModel;
  const workFolder = readText(store, WORK_FOLDER_KEY);
  if (workFolder) snapshot.workFolder = workFolder;
  const textSettings = readJson(store, TEXT_SETTINGS_KEY);
  if (textSettings && typeof textSettings === "object") snapshot.textSettings = textSettings;
  const speechSettings = readJson(store, SPEECH_SETTINGS_KEY);
  if (speechSettings && typeof speechSettings === "object") snapshot.speechSettings = speechSettings;
  const ttsSettings = readJson(store, TTS_SETTINGS_KEY);
  if (ttsSettings && typeof ttsSettings === "object") snapshot.ttsSettings = ttsSettings;
  if (readText(store, FIRST_STEPS_KEY) === "1") snapshot.firstStepsDismissed = true;
  return snapshot;
}

/**
 * Write a restored snapshot into localStorage. Returns the keys that changed,
 * so App can update its React state for those.
 */
export function applyUiSettings(settings = {}, storage = null) {
  const store = storageOf(storage);
  const changed = [];
  if (!store || !settings || typeof settings !== "object") return changed;
  const writeText = (key, value) => {
    try {
      if (store.getItem(key) !== String(value)) {
        store.setItem(key, String(value));
        changed.push(key);
      }
    } catch (_) {}
  };
  const writeJson = (key, value) => {
    if (!value || typeof value !== "object") return;
    try {
      const text = JSON.stringify(value);
      if (store.getItem(key) !== text) {
        store.setItem(key, text);
        changed.push(key);
      }
    } catch (_) {}
  };

  if (typeof settings.theme === "string") writeText(THEME_KEY, settings.theme);
  if (typeof settings.language === "string") writeText(LANGUAGE_KEY, settings.language);
  if (settings.fontSize !== undefined) writeText(FONT_SIZE_KEY, settings.fontSize);
  if (typeof settings.reduceMotion === "boolean") writeText(REDUCE_MOTION_KEY, settings.reduceMotion);
  if (typeof settings.sidebarVisible === "boolean") writeText(SIDEBAR_KEY, settings.sidebarVisible);
  if (typeof settings.preferredModel === "string") writeText(PREFERRED_MODEL_KEY, settings.preferredModel);
  if (typeof settings.workFolder === "string") writeText(WORK_FOLDER_KEY, settings.workFolder);
  writeJson(TEXT_SETTINGS_KEY, settings.textSettings);
  writeJson(SPEECH_SETTINGS_KEY, settings.speechSettings);
  writeJson(TTS_SETTINGS_KEY, settings.ttsSettings);
  if (settings.firstStepsDismissed === true) writeText(FIRST_STEPS_KEY, "1");
  return changed;
}

export function rememberFirstSteps(language = "en") {
  try {
    localStorage.setItem(`studio.firstSteps.${language}`, "1");
  } catch (_) {}
}

export function firstStepsSeen(language = "en") {
  try {
    return localStorage.getItem(`studio.firstSteps.${language}`) === "1";
  } catch (_) {
    return false;
  }
}
