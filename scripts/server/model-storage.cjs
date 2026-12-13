/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * Detect a models folder that disappeared while the studio was running, for
 * example when a USB key is unplugged. Reads become a clear 503 response, not
 * an empty list, and never create the folder again at the mount point.
 */

"use strict";

const fs = require("fs");

function modelsFolderState(folderPath, displayPath = "app/llm-models") {
  const path = String(folderPath || "");
  try {
    const stat = fs.statSync(path);
    if (stat.isDirectory()) {
      return { available: true, path, displayPath, code: "", error: "" };
    }
  } catch (_) {}
  return {
    available: false,
    path,
    displayPath,
    code: "MODELS_FOLDER_MISSING",
    error:
      `The ${displayPath} folder is not available. The USB key may be unplugged. ` +
      "Reconnect it and try again. Your conversations are stored separately and are safe.",
  };
}

function modelsFolderError(folderPath, displayPath = "app/llm-models") {
  const state = modelsFolderState(folderPath, displayPath);
  if (state.available) return null;
  const err = new Error(state.error);
  err.code = state.code;
  err.statusCode = 503;
  err.details = { folder: displayPath, modelsAvailable: false };
  return err;
}

function assertModelsFolder(folderPath, displayPath = "app/llm-models") {
  const err = modelsFolderError(folderPath, displayPath);
  if (err) throw err;
}

module.exports = {
  modelsFolderState,
  modelsFolderError,
  assertModelsFolder,
};
