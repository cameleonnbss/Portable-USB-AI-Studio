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

const ui = require("../server/ui-settings.cjs");

const cleanup = (dir) => fs.rmSync(dir, { recursive: true, force: true });

test("settings are written to app/config and read back with the same values", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "studio-ui-"));
  try {
    const saved = ui.writeUiSettings(root, {
      theme: "dark",
      language: "fr",
      fontSize: 18,
      sidebarVisible: false,
      textSettings: { temperature: 0.3, maxTokens: 2048, systemPrompt: "Be brief." },
      speechSettings: { language: "fr", threads: 4 },
      ttsSettings: { voice: "ff_siwis", speed: 1.2 },
      firstStepsDismissed: true,
    });
    assert.equal(saved.theme, "dark");
    assert.equal(saved.language, "fr");
    assert.equal(saved.firstStepsDismissed, true);

    const file = path.join(root, "app", "config", "ui-settings.json");
    assert.equal(fs.existsSync(file), true);
    const onDisk = JSON.parse(fs.readFileSync(file, "utf8"));
    assert.equal(onDisk.firstStepsDismissed, true);

    // A fresh read is the same state a restarted server finds.
    const readAgain = ui.readUiSettings(root);
    assert.equal(readAgain.language, "fr");
    assert.equal(readAgain.fontSize, 18);
    assert.equal(readAgain.firstStepsDismissed, true);
    assert.equal(readAgain.textSettings.maxTokens, 2048);
    assert.equal(readAgain.ttsSettings.speed, 1.2);
  } finally {
    cleanup(root);
  }
});

test("every theme offered by the interface survives a save", () => {
  const source = fs.readFileSync(path.resolve(__dirname, "..", "..", "app", "frontend", "src", "themes.js"), "utf8");
  const ids = [...source.matchAll(/id:\s*"([^"]+)"/g)].map((match) => match[1]);
  assert.ok(ids.length >= 11, `the interface offers ${ids.length} themes`);
  for (const id of ids) {
    assert.ok(ui.THEMES.includes(id), `the saved theme list accepts ${id}`);
    assert.equal(ui.sanitizeUiSettings({ theme: id }).theme, id, `${id} survives sanitizing`);
  }
});

test("the two data folders are saved in the same config file", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "studio-ui-"));
  try {
    ui.writeUiSettings(root, {
      language: "fr",
      modelsFolder: " data/models ",
      exportFolder: "/mnt/usb/exports",
    });
    const file = path.join(root, "app", "config", "ui-settings.json");
    const onDisk = JSON.parse(fs.readFileSync(file, "utf8"));
    assert.equal(onDisk.modelsFolder, "data/models");
    assert.equal(onDisk.exportFolder, "/mnt/usb/exports");
    assert.equal(onDisk.language, "fr");
    assert.equal(ui.readUiSettings(root).modelsFolder, "data/models");
  } finally {
    cleanup(root);
  }
});

test("the first steps choice survives a new module instance", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "studio-ui-"));
  try {
    ui.writeUiSettings(root, { firstStepsDismissed: true });
    delete require.cache[require.resolve("../server/ui-settings.cjs")];
    const restarted = require("../server/ui-settings.cjs");
    assert.equal(restarted.readUiSettings(root).firstStepsDismissed, true);
  } finally {
    cleanup(root);
  }
});

test("the language choice survives a real module restart", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "studio-ui-"));
  try {
    ui.writeUiSettings(root, { language: "en" });
    delete require.cache[require.resolve("../server/ui-settings.cjs")];
    const restarted = require("../server/ui-settings.cjs");
    assert.equal(restarted.readUiSettings(root).language, "en");
    restarted.writeUiSettings(root, { language: "fr" });
    assert.equal(restarted.readUiSettings(root).language, "fr");
  } finally {
    cleanup(root);
  }
});

test("unknown keys are dropped and out-of-range values are clamped", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "studio-ui-"));
  try {
    const saved = ui.writeUiSettings(root, {
      theme: "evil-theme",
      language: "xx",
      fontSize: 999,
      sidebarVisible: "yes",
      admin: true,
      textSettings: { temperature: 5, maxTokens: 1, arbitrary: "value" },
    });
    assert.equal(saved.theme, undefined);
    assert.equal(saved.language, undefined);
    assert.equal(saved.fontSize, 24, "the largest font size offered by the slider is kept");
    assert.equal(saved.sidebarVisible, undefined);
    assert.equal(saved.admin, undefined);
    assert.equal(saved.textSettings.temperature, 2);
    assert.equal(saved.textSettings.maxTokens, 16);
    assert.equal(saved.textSettings.arbitrary, undefined);
  } finally {
    cleanup(root);
  }
});

test("saving the same values keeps the file bytes and savedAt unchanged", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "studio-ui-"));
  try {
    const first = ui.writeUiSettings(root, { theme: "dark", language: "fr", firstStepsDismissed: true });
    const file = path.join(root, "app", "config", "ui-settings.json");
    const before = fs.readFileSync(file);
    const again = ui.writeUiSettings(root, { theme: "dark", language: "fr", firstStepsDismissed: true });
    assert.deepEqual(fs.readFileSync(file), before);
    assert.equal(again.savedAt, first.savedAt);
    const changed = ui.writeUiSettings(root, { fontSize: 20 });
    assert.notEqual(changed.savedAt, first.savedAt);
    assert.equal(ui.readUiSettings(root).fontSize, 20);
  } finally {
    cleanup(root);
  }
});

test("a missing or broken file reads as empty instead of crashing", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "studio-ui-"));
  try {
    assert.deepEqual(ui.readUiSettings(root), {});
    fs.mkdirSync(path.join(root, "app", "config"), { recursive: true });
    fs.writeFileSync(path.join(root, "app", "config", "ui-settings.json"), "{broken");
    assert.deepEqual(ui.readUiSettings(root), {});
  } finally {
    cleanup(root);
  }
});
