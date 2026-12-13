/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * Errors that tell a beginner what to do next. Keep the raw cause in `cause`
 * for logs, and put the next action in the message the UI shows.
 */

"use strict";

const path = require("path");

function actionError(message, { code, statusCode, action, cause } = {}) {
  const error = new Error(message, cause ? { cause } : undefined);
  error.code = code || "STUDIO_ACTION_REQUIRED";
  error.statusCode = statusCode || 500;
  if (action) error.action = action;
  return error;
}

function missingModelError(filename) {
  const name = path.basename(String(filename || "")) || "the selected model";
  return actionError(
    `The model "${name}" is not in app/llm-models. Open Model Manager, download it again, or choose another model from the list.`,
    { code: "MODEL_NOT_FOUND", statusCode: 404, action: "open-models" },
  );
}

function missingTextBackendError() {
  return actionError(
    "The llama.cpp text backend is not installed. Open Install & History > Local engines and install the Text backend, then load the model again.",
    { code: "TEXT_BACKEND_MISSING", statusCode: 503, action: "open-install" },
  );
}

function isDiskFullError(error) {
  const code = String(error?.code || "").toUpperCase();
  const message = String(error?.message || error || "");
  return code === "ENOSPC"
    || code === "INSUFFICIENT_DISK_SPACE"
    || /no space left on device|not enough disk space|disk is full/i.test(message);
}

function diskFullMessage(filename, error) {
  const name = path.basename(String(filename || "")) || "this model";
  const raw = String(error?.message || error || "").trim();
  const numbers = raw ? ` ${raw}` : "";
  return `The disk is full while saving ${name}.${numbers} Open Model Manager and delete a model you no longer need, choose a smaller model, or free space on the USB key, then try again.`;
}

module.exports = {
  actionError,
  missingModelError,
  missingTextBackendError,
  isDiskFullError,
  diskFullMessage,
};
