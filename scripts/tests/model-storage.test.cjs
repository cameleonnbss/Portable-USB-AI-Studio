/*
 * The models folder can disappear while the studio runs (USB key unplugged).
 * The state must become unavailable with a clear message, and must recover by
 * itself when the folder comes back. This test uses a real temporary folder.
 */

"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");

const {
  modelsFolderState,
  modelsFolderError,
  assertModelsFolder,
} = require("../server/model-storage.cjs");

test("a real folder is available and a removed folder is reported", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "studio-models-"));
  const folder = path.join(root, "llm-models");
  fs.mkdirSync(folder);
  try {
    const before = modelsFolderState(folder, "app/llm-models");
    assert.equal(before.available, true);
    assert.equal(before.error, "");

    fs.rmSync(folder, { recursive: true, force: true });
    const missing = modelsFolderState(folder, "app/llm-models");
    assert.equal(missing.available, false);
    assert.equal(missing.code, "MODELS_FOLDER_MISSING");
    assert.match(missing.error, /USB key may be unplugged/);
    assert.match(missing.error, /conversations are stored separately and are safe/);

    const err = modelsFolderError(folder, "app/llm-models");
    assert.equal(err.statusCode, 503);
    assert.equal(err.code, "MODELS_FOLDER_MISSING");
    assert.throws(() => assertModelsFolder(folder, "app/llm-models"), /not available/);
    assert.equal(fs.existsSync(folder), false, "a read must not recreate the folder");

    fs.mkdirSync(folder);
    const restored = modelsFolderState(folder, "app/llm-models");
    assert.equal(restored.available, true);
    assert.equal(modelsFolderError(folder, "app/llm-models"), null);
    assert.doesNotThrow(() => assertModelsFolder(folder, "app/llm-models"));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("a file with the folder name is not a usable models folder", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "studio-models-file-"));
  const folder = path.join(root, "llm-models");
  fs.writeFileSync(folder, "not a folder");
  try {
    const state = modelsFolderState(folder);
    assert.equal(state.available, false);
    assert.equal(state.code, "MODELS_FOLDER_MISSING");
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
