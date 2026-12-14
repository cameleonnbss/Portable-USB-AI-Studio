/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

"use strict";

const assert = require("node:assert/strict");
const path = require("node:path");
const test = require("node:test");

const { cleanFolder, folderSettings } = require("../server/studio-folders.cjs");

const ROOT = path.resolve("/studio");

test("blank folders use the portable defaults", () => {
  const folders = folderSettings({ root: ROOT });
  assert.equal(folders.modelsFolder, "app/llm-models");
  assert.equal(folders.exportFolder, "app/exports");
  assert.equal(folders.modelsFolderResolved, path.join(ROOT, "app", "llm-models"));
  assert.equal(folders.exportFolderResolved, path.join(ROOT, "app", "exports"));
  assert.equal(folders.customModels, false);
  assert.equal(folders.customExports, false);
});

test("relative folders stay inside the moved studio folder", () => {
  const folders = folderSettings({
    root: ROOT,
    modelsFolder: " data/my models ",
    exportFolder: "backups/exports",
  });
  assert.equal(folders.modelsFolder, "data/my models");
  assert.equal(folders.exportFolder, "backups/exports");
  assert.equal(folders.modelsFolderResolved, path.join(ROOT, "data", "my models"));
  assert.equal(folders.exportFolderResolved, path.join(ROOT, "backups", "exports"));
  assert.equal(folders.customModels, true);
});

test("an absolute folder is kept and shown as an absolute path", () => {
  const absolute = path.resolve("/mnt/usb/models");
  const folders = folderSettings({ root: ROOT, modelsFolder: absolute });
  assert.equal(folders.modelsFolderResolved, absolute);
  assert.equal(folders.modelsFolder, absolute);
});

test("a path with a null byte is made safe and length is capped", () => {
  assert.equal(cleanFolder("data/\0models"), "data/models");
  assert.equal(cleanFolder("x".repeat(2000)).length, 1000);
  assert.equal(cleanFolder("   "), "");
});
