/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * Settings that must survive a closed browser, another browser or a copied
 * studio folder: the interface language, theme, text size, chat parameters and
 * the "first steps" choice. They live in app/config/ui-settings.json, so a
 * backup and the "everything" export carry them to the new copy.
 */

const fs = require("fs");
const path = require("path");
const { cleanFolder } = require("./studio-folders.cjs");

const UI_SETTINGS_FILE = "ui-settings.json";
const MAX_SETTINGS_BYTES = 512 * 1024;

const THEMES = [
  "light", "light-nord", "light-sakura",
  "dark", "dark-dracula", "dark-cyberpunk", "dark-forest", "dark-oled",
  "dark-liquid-glass", "light-liquid-glass",
  "light-originos", "dark-originos", "material-expressive",
];
const LANGUAGES = ["en", "fr", "es", "de", "it", "pt", "ar", "zh", "ja"];

function settingsPath(projectRoot) {
  return path.join(projectRoot, "app", "config", UI_SETTINGS_FILE);
}

function settingsPathInConfigDir(configDir) {
  return path.join(configDir, UI_SETTINGS_FILE);
}

function clampNumber(value, min, max, fallback) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, number));
}

function cleanObject(value) {
  return value && typeof value === "object" && !Array.isArray(value) ? value : null;
}

function sanitizeTextSettings(value) {
  const source = cleanObject(value);
  if (!source) return undefined;
  const saved = {};
  const strings = ["systemPrompt", "performanceProfile", "cacheTypeK", "cacheTypeV", "preferredBackend", "responseTokenMode"];
  for (const key of strings) {
    if (typeof source[key] === "string") saved[key] = source[key].slice(0, key === "systemPrompt" ? 8000 : 260);
  }
  const numbers = {
    contextSize: [0, 262144], temperature: [0, 2], threads: [1, 256],
    gpuLayers: [-1, 512], maxTokens: [16, 32768], topP: [0, 1], topK: [0, 200],
    minP: [0, 1], repeatPenalty: [0.1, 4], batchSize: [16, 4096],
  };
  for (const [key, [min, max]] of Object.entries(numbers)) {
    if (source[key] === null) continue;
    if (source[key] !== undefined && Number.isFinite(Number(source[key]))) {
      saved[key] = clampNumber(source[key], min, max, min);
    }
  }
  if (typeof source.enableThinking === "boolean") saved.enableThinking = source.enableThinking;
  if (typeof source.flashAttn === "boolean") saved.flashAttn = source.flashAttn;
  if (typeof source.mlock === "boolean") saved.mlock = source.mlock;
  if (typeof source.mmap === "boolean") saved.mmap = source.mmap;
  if (source.seed === null) saved.seed = null;
  else if (Number.isInteger(Number(source.seed))) saved.seed = Number(source.seed);
  return saved;
}

function sanitizeSpeechSettings(value) {
  const source = cleanObject(value);
  if (!source) return undefined;
  return {
    language: typeof source.language === "string" ? source.language.slice(0, 20) : "auto",
    threads: clampNumber(source.threads, 1, 64, 4),
    backendPreference: ["auto", "vulkan", "metal", "cpu"].includes(source.backendPreference) ? source.backendPreference : "auto",
    translate: source.translate === true,
  };
}

function sanitizeTtsSettings(value) {
  const source = cleanObject(value);
  if (!source) return undefined;
  return {
    model: typeof source.model === "string" ? source.model.slice(0, 260) : "",
    voice: typeof source.voice === "string" ? source.voice.slice(0, 80) : "ff_siwis",
    speed: clampNumber(source.speed, 0.5, 2, 1),
  };
}

/**
 * Keep only the known keys, with the same ranges the settings screen uses.
 * Unknown keys are dropped so a restored file cannot inject arbitrary data.
 */
function sanitizeUiSettings(value = {}) {
  const source = cleanObject(value) || {};
  const saved = {};
  if (THEMES.includes(source.theme)) saved.theme = source.theme;
  if (LANGUAGES.includes(source.language)) saved.language = source.language;
  if (source.fontSize !== undefined) saved.fontSize = clampNumber(source.fontSize, 12, 24, 16);
  if (typeof source.reduceMotion === "boolean") saved.reduceMotion = source.reduceMotion;
  if (typeof source.modelsFolder === "string") saved.modelsFolder = cleanFolder(source.modelsFolder);
  if (typeof source.exportFolder === "string") saved.exportFolder = cleanFolder(source.exportFolder);
  if (typeof source.preferredModel === "string") saved.preferredModel = source.preferredModel.replace(/\0/g, "").trim().slice(0, 260);
  if (typeof source.workFolder === "string") saved.workFolder = cleanFolder(source.workFolder);
  if (typeof source.sidebarVisible === "boolean") saved.sidebarVisible = source.sidebarVisible;
  if (source.firstStepsDismissed !== undefined) saved.firstStepsDismissed = source.firstStepsDismissed === true;
  const textSettings = sanitizeTextSettings(source.textSettings);
  if (textSettings) saved.textSettings = textSettings;
  const speechSettings = sanitizeSpeechSettings(source.speechSettings);
  if (speechSettings) saved.speechSettings = speechSettings;
  const ttsSettings = sanitizeTtsSettings(source.ttsSettings);
  if (ttsSettings) saved.ttsSettings = ttsSettings;
  return saved;
}

function readUiSettingsAt(configDir) {
  const filePath = settingsPathInConfigDir(configDir);
  try {
    const raw = fs.readFileSync(filePath, "utf8");
    const parsed = JSON.parse(raw);
    const sanitized = sanitizeUiSettings(parsed);
    if (parsed && typeof parsed.savedAt === "string") sanitized.savedAt = parsed.savedAt;
    return sanitized;
  } catch (_) {
    return {};
  }
}

function readUiSettings(projectRoot) {
  return readUiSettingsAt(path.join(projectRoot, "app", "config"));
}

/**
 * Merge a patch into the stored settings. Returns the saved object. A write
 * error is thrown so the caller can tell the user instead of pretending the
 * choice is saved.
 */
function writeUiSettingsAt(configDir, patch = {}) {
  const current = readUiSettingsAt(configDir);
  const cleanPatch = sanitizeUiSettings(patch);
  const merged = sanitizeUiSettings({ ...current, ...cleanPatch });
  // An unchanged save (for example the interface echo after a restore) must
  // not rewrite the file: a restored copy then keeps the exact same bytes.
  const { savedAt: previousSavedAt, ...currentValues } = current;
  if (JSON.stringify(currentValues) === JSON.stringify(merged)) return current;
  // Two changes in the same millisecond must still get different stamps.
  const previousStamp = Date.parse(current.savedAt || "") || 0;
  merged.savedAt = new Date(Math.max(Date.now(), previousStamp + 1)).toISOString();
  const serialized = JSON.stringify(merged, null, 2);
  if (Buffer.byteLength(serialized, "utf8") > MAX_SETTINGS_BYTES) {
    throw new Error("UI settings are too large to save.");
  }
  const filePath = settingsPathInConfigDir(configDir);
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const temp = `${filePath}.save-tmp`;
  fs.writeFileSync(temp, serialized, "utf8");
  fs.renameSync(temp, filePath);
  return merged;
}

function writeUiSettings(projectRoot, patch = {}) {
  return writeUiSettingsAt(path.join(projectRoot, "app", "config"), patch);
}

/**
 * Put the four saved choices back to their defaults: theme, preferred model,
 * context size and work folder. Other settings stay as they are.
 */
function resetUiSettingsAt(configDir) {
  const current = readUiSettingsAt(configDir);
  const next = { ...current };
  delete next.savedAt;
  delete next.theme;
  delete next.preferredModel;
  delete next.workFolder;
  if (next.textSettings) {
    const textSettings = { ...next.textSettings };
    delete textSettings.contextSize;
    if (Object.keys(textSettings).length > 0) next.textSettings = textSettings;
    else delete next.textSettings;
  }
  const previousStamp = Date.parse(current.savedAt || "") || 0;
  next.savedAt = new Date(Math.max(Date.now(), previousStamp + 1)).toISOString();
  const serialized = JSON.stringify(next, null, 2);
  const filePath = settingsPathInConfigDir(configDir);
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const temp = `${filePath}.save-tmp`;
  fs.writeFileSync(temp, serialized, "utf8");
  fs.renameSync(temp, filePath);
  return readUiSettingsAt(configDir);
}

function applyUiSettingsFile(projectRoot, input, options = {}) {
  let parsed;
  try {
    parsed = typeof input === "string" ? JSON.parse(input) : input;
  } catch (_) {
    return { ok: false, error: "The settings file is not valid JSON." };
  }
  const configDir = options.configDir || path.join(projectRoot, "app", "config");
  const settings = { ...readUiSettingsAt(configDir), ...sanitizeUiSettings(parsed) };
  if (!options.dryRun) writeUiSettingsAt(configDir, settings);
  return { ok: true, settings: { ...settings, savedAt: options.dryRun ? settings.savedAt : undefined } };
}

module.exports = {
  UI_SETTINGS_FILE,
  UI_SETTINGS_PATH: UI_SETTINGS_FILE,
  THEMES,
  LANGUAGES,
  sanitizeUiSettings,
  readUiSettings,
  readUiSettingsAt,
  writeUiSettings,
  writeUiSettingsAt,
  resetUiSettingsAt,
  applyUiSettingsFile,
  settingsPath,
};
