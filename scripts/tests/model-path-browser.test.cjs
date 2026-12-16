/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const { browseModelFolders } = require("../server/model-path-browser.cjs");

function workspace() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "studio-browse-"));
  const models = path.join(root, "models");
  fs.mkdirSync(models);
  fs.mkdirSync(path.join(models, "nested"));
  fs.writeFileSync(path.join(models, "good.gguf"), Buffer.from("GGUF-test"));
  fs.writeFileSync(path.join(models, "broken.gguf"), "not a model");
  fs.writeFileSync(path.join(models, "notes.txt"), "private notes");
  return { root, models };
}

test("the browser starts on the key and lists folders and GGUF files only", () => {
  const { root, models } = workspace();
  try {
    const initial = browseModelFolders("", { studioRoot: root, platform: "linux", exists: () => false });
    assert.equal(initial.path, "");
    assert.ok(initial.entries.some((entry) => entry.path === root && entry.type === "root"));

    const listed = browseModelFolders(models, { studioRoot: root, platform: "linux", exists: () => false });
    assert.equal(listed.path, models);
    assert.equal(listed.parent, root);
    assert.deepEqual(listed.entries.map((entry) => entry.type), ["dir", "file", "file"]);
    assert.deepEqual(listed.entries.map((entry) => entry.name), ["nested", "broken.gguf", "good.gguf"]);
    assert.ok(!listed.entries.some((entry) => entry.name === "notes.txt"), "other files are not listed");
    assert.equal(listed.entries.find((entry) => entry.name === "good.gguf").sizeBytes, 9);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("the model manager has a button and a modal that call the browser", () => {
  const manager = fs.readFileSync(path.resolve(__dirname, "..", "..", "app", "frontend", "src", "components", "ModelManager.jsx"), "utf8");
  const api = fs.readFileSync(path.resolve(__dirname, "..", "..", "app", "frontend", "src", "services", "api.js"), "utf8");
  assert.match(api, /export async function browseLlmModelPath/);
  assert.match(manager, /browseLlmModelPath/);
  assert.match(manager, /Browse this key/);
  assert.match(manager, /path-browser-dialog/);
  assert.match(manager, /pickBrowsedModel\(entry\)/);
  assert.match(manager, /tr\(pathImport\.error\)/, "file errors are translated before they are shown");
});

test("the browser refuses a folder outside the key and a path that is not a folder", () => {
  const { root, models } = workspace();
  try {
    assert.throws(
      () => browseModelFolders(path.dirname(root), { studioRoot: root, platform: "linux", exists: () => false }),
      /outside the key/
    );
    assert.throws(
      () => browseModelFolders(path.join(models, "good.gguf"), { studioRoot: root, platform: "linux", exists: () => false }),
      /not a folder/
    );
    assert.throws(
      () => browseModelFolders(path.join(root, "missing"), { studioRoot: root, platform: "linux", exists: () => false }),
      /does not exist/
    );
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("the browser translates the root names and keeps the file picker on the key", () => {
  const manager = fs.readFileSync(path.resolve(__dirname, "..", "..", "app", "frontend", "src", "components", "ModelManager.jsx"), "utf8");
  assert.match(manager, /entry\.type === "root" \? tr\(entry\.name\) : entry\.name/);
  assert.match(manager, /tr\("was copied into the models folder\."\)/);
  assert.match(manager, /tr\("was linked into the models folder\."\)/);
});
