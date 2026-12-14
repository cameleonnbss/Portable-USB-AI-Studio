/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * The two data folders can be absolute paths or paths relative to the studio
 * folder. A blank value means the default. The resolved path is what the
 * server uses; the display path is what the settings screen shows.
 */

"use strict";

const path = require("path");

const MAX_FOLDER_CHARS = 1000;

function cleanFolder(value) {
  if (value === undefined || value === null) return "";
  const text = String(value).replace(/\0/g, "").trim();
  return text.slice(0, MAX_FOLDER_CHARS);
}

function resolveFolder(value, root, fallback) {
  const clean = cleanFolder(value);
  if (!clean) return fallback;
  return path.isAbsolute(clean) ? path.resolve(clean) : path.resolve(root, clean);
}

function displayFolder(folder, root) {
  const relative = path.relative(root, folder);
  if (relative && !relative.startsWith("..") && !path.isAbsolute(relative)) {
    return relative.split(path.sep).join("/");
  }
  return folder;
}

function folderSettings({ root, modelsFolder, exportFolder, defaults } = {}) {
  const base = path.resolve(String(root || "."));
  const defaultModels = path.resolve(defaults?.modelsFolder || path.join(base, "app", "llm-models"));
  const defaultExports = path.resolve(defaults?.exportFolder || path.join(base, "app", "exports"));
  const models = resolveFolder(modelsFolder, base, defaultModels);
  const exports = resolveFolder(exportFolder, base, defaultExports);
  return {
    modelsFolder: displayFolder(models, base),
    modelsFolderResolved: models,
    exportFolder: displayFolder(exports, base),
    exportFolderResolved: exports,
    defaults: {
      modelsFolder: displayFolder(defaultModels, base),
      exportFolder: displayFolder(defaultExports, base),
    },
    customModels: models !== defaultModels,
    customExports: exports !== defaultExports,
  };
}

module.exports = { cleanFolder, displayFolder, folderSettings, resolveFolder, MAX_FOLDER_CHARS };
