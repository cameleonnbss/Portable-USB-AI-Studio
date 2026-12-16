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

test("theme, preferred model, context size and work folder survive a restart", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "studio-ui-"));
  try {
    ui.writeUiSettings(root, {
      theme: "material-expressive",
      preferredModel: "smollm2-360m-instruct-q8_0.gguf",
      workFolder: "/home/me/workspace",
      textSettings: { contextSize: 8192, temperature: 0.4 },
    });
    delete require.cache[require.resolve("../server/ui-settings.cjs")];
    const restarted = require("../server/ui-settings.cjs");
    const read = restarted.readUiSettings(root);
    assert.equal(read.theme, "material-expressive");
    assert.equal(read.preferredModel, "smollm2-360m-instruct-q8_0.gguf");
    assert.equal(read.workFolder, "/home/me/workspace");
    assert.equal(read.textSettings.contextSize, 8192);
  } finally {
    cleanup(root);
  }
});

test("the reset button puts the four saved choices back to their defaults", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "studio-ui-"));
  try {
    ui.writeUiSettings(root, {
      theme: "dark",
      language: "fr",
      fontSize: 18,
      preferredModel: "chosen.gguf",
      workFolder: "/home/me/workspace",
      textSettings: { contextSize: 8192, temperature: 0.4 },
    });
    const reset = ui.resetUiSettingsAt(path.join(root, "app", "config"));
    assert.equal(reset.theme, undefined);
    assert.equal(reset.preferredModel, undefined);
    assert.equal(reset.workFolder, undefined);
    assert.equal(reset.textSettings.contextSize, undefined);
    assert.equal(reset.language, "fr", "other settings are kept");
    assert.equal(reset.fontSize, 18);
    assert.equal(reset.textSettings.temperature, 0.4);
    const onDisk = JSON.parse(fs.readFileSync(path.join(root, "app", "config", "ui-settings.json"), "utf8"));
    assert.equal(onDisk.preferredModel, undefined);
    assert.equal(onDisk.workFolder, undefined);
  } finally {
    cleanup(root);
  }
});

test("the browser snapshot carries and restores the preferred model and work folder", async () => {
  const { collectUiSettings, applyUiSettings, PREFERRED_MODEL_KEY, WORK_FOLDER_KEY } = await import("../../app/frontend/src/utils/uiSettings.mjs");
  const values = new Map();
  const storage = {
    getItem: (key) => (values.has(key) ? values.get(key) : null),
    setItem: (key, value) => values.set(key, String(value)),
  };
  applyUiSettings({
    theme: "dark",
    preferredModel: "model.gguf",
    workFolder: "/media/key/work",
    textSettings: { contextSize: 4096 },
  }, storage);
  assert.equal(values.get("theme"), "dark");
  assert.equal(values.get(PREFERRED_MODEL_KEY), "model.gguf");
  assert.equal(values.get(WORK_FOLDER_KEY), "/media/key/work");
  const snapshot = collectUiSettings(storage);
  assert.equal(snapshot.theme, "dark");
  assert.equal(snapshot.preferredModel, "model.gguf");
  assert.equal(snapshot.workFolder, "/media/key/work");
  assert.equal(snapshot.textSettings.contextSize, 4096);
});

test("App, Settings, TextChat and CodeAgent wire the saved choices and the reset button", () => {
  const frontend = path.resolve(__dirname, "..", "..", "app", "frontend", "src");
  const app = fs.readFileSync(path.join(frontend, "App.jsx"), "utf8");
  const settings = fs.readFileSync(path.join(frontend, "components", "Settings.jsx"), "utf8");
  const chat = fs.readFileSync(path.join(frontend, "components", "TextChat.jsx"), "utf8");
  const agent = fs.readFileSync(path.join(frontend, "components", "CodeAgent.jsx"), "utf8");
  assert.match(app, /preferredModel=\{preferredModel\}/);
  assert.match(app, /workFolder=\{workFolder\}/);
  assert.match(app, /preferredModel,\s*workFolder,\s*firstStepsDismissed/);
  assert.match(app, /settings\.preferredModel/);
  assert.match(app, /settings\.workFolder/);
  assert.match(settings, /resetUiSettings\(\)/);
  assert.match(settings, /Reset all settings/);
  assert.match(settings, /id="central-work-folder"/);
  assert.match(chat, /onPreferredModelChange/);
  assert.match(chat, /studio:settings-reset/);
  assert.match(agent, /onWorkFolderChange/);
  const serve = fs.readFileSync(path.resolve(__dirname, "..", "server", "serve.cjs"), "utf8");
  assert.match(serve, /"\/api\/settings\/reset"/);
  assert.match(serve, /resetUiSettingsAt\(requestProfile\.configDir\)/);
  assert.match(fs.readFileSync(path.join(frontend, "services", "api.js"), "utf8"), /export async function resetUiSettings/);
});
