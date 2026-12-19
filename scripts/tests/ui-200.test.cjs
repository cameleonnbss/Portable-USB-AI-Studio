/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * 2.0.0 — a saved "Reduce animations" setting, focus returned to the row menu
 * button when a conversation delete is cancelled, and the last hard-coded
 * chat header labels translated in all nine languages.
 */

"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { pathToFileURL } = require("node:url");

const root = path.resolve(__dirname, "..", "..");
const read = (...parts) => fs.readFileSync(path.join(root, ...parts), "utf8");
const catalogUrl = pathToFileURL(path.join(root, "app", "frontend", "src", "i18n", "catalog.mjs")).href;
const uiSettingsUrl = pathToFileURL(path.join(root, "app", "frontend", "src", "utils", "uiSettings.mjs")).href;
const uiServer = require("../server/ui-settings.cjs");

test("the server keeps the reduceMotion boolean and drops other values", () => {
  assert.equal(uiServer.sanitizeUiSettings({ reduceMotion: true }).reduceMotion, true);
  assert.equal(uiServer.sanitizeUiSettings({ reduceMotion: false }).reduceMotion, false);
  assert.equal(uiServer.sanitizeUiSettings({ reduceMotion: "yes" }).reduceMotion, undefined);
  assert.equal(uiServer.sanitizeUiSettings({ reduceMotion: 1 }).reduceMotion, undefined);
});

test("the reduceMotion choice is collected and restored with the other interface settings", async () => {
  const { collectUiSettings, applyUiSettings, REDUCE_MOTION_KEY } = await import(uiSettingsUrl);
  assert.equal(REDUCE_MOTION_KEY, "studio.reduceMotion");
  const map = new Map();
  const storage = {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => { map.set(key, String(value)); },
    removeItem: (key) => { map.delete(key); },
  };
  const changed = applyUiSettings({ reduceMotion: true }, storage);
  assert.ok(changed.includes(REDUCE_MOTION_KEY));
  assert.equal(storage.getItem(REDUCE_MOTION_KEY), "true");
  assert.equal(collectUiSettings(storage).reduceMotion, true);
  applyUiSettings({ reduceMotion: false }, storage);
  assert.equal(storage.getItem(REDUCE_MOTION_KEY), "false");
  assert.equal(collectUiSettings(storage).reduceMotion, false);
  assert.equal(collectUiSettings(storage).reduceMotion, false);
});

test("App applies data-reduce-motion, saves it and passes the setting to Settings", () => {
  const app = read("app", "frontend", "src", "App.jsx");
  assert.match(app, /import \{ collectUiSettings, applyUiSettings, PREFERRED_MODEL_KEY, WORK_FOLDER_KEY, REDUCE_MOTION_KEY \} from "\.\/utils\/uiSettings\.mjs";/);
  assert.match(app, /const \[reduceMotion, setReduceMotion\] = useState\(\(\) => \{\s*try \{ return localStorage\.getItem\(REDUCE_MOTION_KEY\) === "true"; \} catch \(_\) \{ return false; \}\s*\}\);/);
  assert.match(app, /document\.documentElement\.setAttribute\("data-reduce-motion", reduceMotion \? "true" : "false"\);/);
  assert.match(app, /localStorage\.setItem\(REDUCE_MOTION_KEY, String\(reduceMotion\)\)/);
  assert.match(app, /if \(typeof settings\.reduceMotion === "boolean"\) setReduceMotion\(settings\.reduceMotion\);/);
  assert.match(app, /saveUiSettings\(\{ \.\.\.collectUiSettings\(\), reduceMotion, preferredModel, workFolder, firstStepsDismissed \}\)/);
  assert.match(app, /reduceMotion=\{reduceMotion\}\s*setReduceMotion=\{setReduceMotion\}/);
});

test("Settings shows a real checkbox for Reduce animations with translated text", () => {
  const settings = read("app", "frontend", "src", "components", "Settings.jsx");
  assert.match(settings, /reduceMotion = false,\s*setReduceMotion,/);
  assert.match(settings, /count=\{4\}/);
  assert.match(settings, /<label className="settings-reduce-motion">\s*<input\s*type="checkbox"\s*checked=\{reduceMotion === true\}\s*onChange=\{\(event\) => setReduceMotion\?\.\(event\.target\.checked\)\}/);
  assert.match(settings, /<input\s*type="range"\s*className="m3-slider"\s*aria-label=\{translate\("settings\.fontSize"\)\}/);
  assert.match(settings, /\{tr\("Motion"\)\}/);
  assert.match(settings, /\{tr\("Reduce animations"\)\}/);
  assert.match(settings, /\{tr\("Turns off transitions, spinners and smooth scrolling across the studio\."\)\}/);
  const css = read("app", "frontend", "src", "App.css");
  assert.match(css, /\.settings-reduce-motion \{[\s\S]*?display: flex;[\s\S]*?cursor: pointer;/);
  assert.match(css, /\.settings-reduce-motion input \{[\s\S]*?width: 20px;[\s\S]*?height: 20px;/);
  assert.match(css, /html\[data-reduce-motion="true"\] \*,\s*html\[data-reduce-motion="true"\] \*::before,\s*html\[data-reduce-motion="true"\] \*::after \{[\s\S]*?animation-duration: 0\.001ms !important;[\s\S]*?animation-iteration-count: 1 !important;[\s\S]*?transition-duration: 0\.001ms !important;[\s\S]*?scroll-behavior: auto !important;/);
});

test("every language translates the motion setting and the remaining chat labels", async () => {
  const { PHRASES, PHRASE_LANGUAGES, phraseFor } = await import(catalogUrl);
  const keys = [
    "Open conversations",
    "Conversations",
    "Start New Chat",
    "Select GGUF Model",
    "Switch back to a local model",
    "Saved instructions",
    "Instruction name",
    "The model is still writing",
    "Motion",
    "Reduce animations",
    "Turns off transitions, spinners and smooth scrolling across the studio.",
  ];
  assert.deepEqual(PHRASE_LANGUAGES, ["fr", "es", "de", "it", "pt", "ar", "zh", "ja"]);
  for (const language of PHRASE_LANGUAGES) {
    for (const key of keys) {
      assert.equal(typeof PHRASES[language][key], "string", `${language} misses "${key}"`);
      assert.ok(PHRASES[language][key].trim().length > 0, `${language} has an empty "${key}"`);
      if (!(language === "fr" && key === "Conversations")) {
        assert.notEqual(PHRASES[language][key], key, `${language} leaves "${key}" in English`);
      }
      assert.equal(phraseFor(language, key), PHRASES[language][key]);
    }
  }
  assert.equal(phraseFor("fr", "Reduce animations"), "Réduire les animations");
  assert.equal(phraseFor("fr", "Open conversations"), "Ouvrir les conversations");
  assert.equal(phraseFor("fr", "Motion"), "Mouvement");
  assert.equal(phraseFor("es", "Reduce animations"), "Reducir las animaciones");
  assert.equal(phraseFor("en", "Reduce animations"), "Reduce animations");
});

test("the chat header and instruction labels use tr() instead of hard-coded English", () => {
  const chat = read("app", "frontend", "src", "components", "TextChat.jsx");
  assert.match(chat, /title=\{tr\("Conversations"\)\}\s*aria-label=\{tr\("Open conversations"\)\}/);
  assert.match(chat, /title=\{tr\("Start New Chat"\)\}/);
  assert.match(chat, /title=\{tr\("Select GGUF Model"\)\}/);
  assert.match(chat, /role="menu"\s*aria-label=\{tr\("Select GGUF Model"\)\}/);
  assert.match(chat, /title=\{tr\("Switch back to a local model"\)\}/);
  assert.match(chat, /aria-label=\{tr\("Saved instructions"\)\}/);
  assert.match(chat, /aria-label=\{tr\("Instruction name"\)\}/);
  assert.match(chat, /aria-label=\{tr\("The model is still writing"\)\}/);
  for (const hardcoded of [
    'title="Conversations"',
    'aria-label="Open conversations"',
    'title="Start New Chat"',
    'title="Select GGUF Model"',
    'aria-label="Select GGUF Model"',
    'title="Switch back to a local model"',
    'aria-label="Saved instructions"',
    'aria-label="Instruction name"',
    'aria-label="The model is still writing"',
  ]) {
    assert.ok(!chat.includes(hardcoded), `no hard-coded ${hardcoded}`);
  }
});

test("cancelling a conversation delete returns focus to the row menu button", () => {
  const panel = read("app", "frontend", "src", "components", "ConversationPanel.jsx");
  assert.match(panel, /const trigger = row\?\.querySelector\('button\[aria-haspopup="menu"\]'\);/);
  assert.match(panel, /if \(deleted !== true\) \{\s*\/\/ Cancelled: the menu item is gone, so focus returns to the row's … button\.\s*setTimeout\(\(\) => \{\s*if \(trigger && trigger\.isConnected && typeof trigger\.focus === "function"\) \{/);
  assert.match(panel, /try \{ trigger\.focus\(\{ preventScroll: true \}\); \} catch \(_\) \{/);
});
