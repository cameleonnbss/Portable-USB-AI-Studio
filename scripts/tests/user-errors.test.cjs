/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { missingModelError, missingTextBackendError, isDiskFullError, diskFullMessage } = require("../server/user-errors.cjs");
const { diskSpaceError } = require("../server/disk-space.cjs");

test("a missing model says where to download it or how to choose another", () => {
  const error = missingModelError("gone.gguf");
  assert.equal(error.code, "MODEL_NOT_FOUND");
  assert.equal(error.statusCode, 404);
  assert.match(error.message, /gone\.gguf/);
  assert.match(error.message, /Model Manager/);
  assert.match(error.message, /download it again/);
  assert.match(error.message, /choose another model/);
});

test("a missing text backend says exactly where to install it", () => {
  const error = missingTextBackendError();
  assert.equal(error.code, "TEXT_BACKEND_MISSING");
  assert.equal(error.statusCode, 503);
  assert.match(error.message, /Install & History/);
  assert.match(error.message, /Local engines/);
  assert.match(error.message, /Text backend/);
  assert.match(error.message, /then load the model again/i);
});

test("a full disk says to delete a model, choose a smaller one, or free space", () => {
  const error = diskSpaceError("large.gguf", {
    remainingBytes: 3 * 1024 ** 3,
    neededBytes: 3 * 1024 ** 3 + 64 * 1024 ** 2,
    freeBytes: 300 * 1024 ** 2,
    headroomBytes: 64 * 1024 ** 2,
  });
  assert.equal(error.code, "INSUFFICIENT_DISK_SPACE");
  assert.match(error.message, /3\.0 GB needed/);
  assert.match(error.message, /300\.0 MB is free/);
  assert.match(error.message, /Delete unused models in Model Manager/i);
  assert.match(error.message, /smaller model/i);
});

test("a raw ENOSPC write failure gets the same clear next step", () => {
  const raw = Object.assign(new Error("ENOSPC: no space left on device, write"), { code: "ENOSPC" });
  assert.equal(isDiskFullError(raw), true);
  const message = diskFullMessage("large.gguf", raw);
  assert.match(message, /disk is full/i);
  assert.match(message, /Model Manager/);
  assert.match(message, /smaller model|free space/i);
  assert.equal(isDiskFullError(new Error("connection reset")), false);
});
