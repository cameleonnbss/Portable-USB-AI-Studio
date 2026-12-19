/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * 2.0.1 — the model delete test no longer depends on the runner's free-space
 * delta, the Settings toggles are real keyboard switches, and the last model
 * picker labels follow the chosen language.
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

test("the model delete test checks the exact recovery, not the runner's free-space delta", () => {
  const source = read("scripts", "tests", "model-library-delete.test.cjs");
  assert.match(source, /assert\.equal\(forced\.data\.reclaimedBytes, BODY\.length, "the reported recovery is the real deleted file size"\);/);
  assert.match(source, /for \(const snapshot of \[forced\.data\.diskBefore, forced\.data\.diskAfter\]\) \{/);
  assert.match(source, /snapshot\.freeBytes === null \|\| \(Number\.isFinite\(snapshot\.freeBytes\) && snapshot\.freeBytes >= 0\)/);
  assert.match(source, /snapshot\.totalBytes === null \|\| \(Number\.isFinite\(snapshot\.totalBytes\) && snapshot\.totalBytes >= 0\)/);
  assert.doesNotMatch(source, /diskAfter\.freeBytes - forced\.data\.diskBefore\.freeBytes/);
  assert.doesNotMatch(source, /freed >= BODY\.length \* 0\.95/);
  assert.doesNotMatch(source, /expected about \$\{BODY\.length\} freed bytes/);
});

test("Settings toggles are real buttons with role switch and keyboard focus", () => {
  const settings = read("app", "frontend", "src", "components", "Settings.jsx");
  assert.match(settings, /<button\s*type="button"\s*className="premium-toggle"\s*role="switch"\s*aria-checked=\{checked === true\}\s*onClick=\{\(\) => onChange\(!checked\)\}\s*>/);
  assert.match(settings, /<span className=\{`premium-toggle-checkbox \$\{checked \? "checked" : ""\}`\} aria-hidden="true">/);
  assert.match(settings, /<span className="premium-toggle-label">\{label\}<\/span>/);
  assert.match(settings, /<span className="premium-toggle-desc">\{description\}<\/span>/);
  assert.match(settings, /<label className="m3-text-field-label" htmlFor="settings-image-width">Width<\/label>/);
  assert.match(settings, /<label className="m3-text-field-label" htmlFor="settings-image-height">Height<\/label>/);
  assert.match(settings, /<label className="m3-text-field-label" htmlFor="settings-image-seed">Random Seed<\/label>/);
  assert.match(settings, /aria-label="Detail Steps"/);
  assert.match(settings, /id="settings-image-width"/);
  assert.match(settings, /id="settings-image-height"/);
  assert.match(settings, /id="settings-image-seed"/);
  assert.doesNotMatch(settings, /role="checkbox"/);
  assert.doesNotMatch(settings, /<label className="premium-toggle"/);
  const css = read("app", "frontend", "src", "App.css");
  assert.match(css, /\.premium-toggle \{[\s\S]*?width: 100%;[\s\S]*?color: inherit;[\s\S]*?font: inherit;[\s\S]*?text-align: left;/);
  assert.match(css, /\.premium-toggle-label \{[\s\S]*?display: block;/);
  assert.match(css, /\.premium-toggle-desc \{[\s\S]*?display: block;/);
});

test("every language translates the model picker empty state and the local button", async () => {
  const { PHRASES, PHRASE_LANGUAGES, phraseFor } = await import(catalogUrl);
  const keys = ["No model loaded (Select GGUF)", "Use local", "Loading…", "Not loaded", "Ready"];
  assert.deepEqual(PHRASE_LANGUAGES, ["fr", "es", "de", "it", "pt", "ar", "zh", "ja"]);
  for (const language of PHRASE_LANGUAGES) {
    for (const key of keys) {
      assert.equal(typeof PHRASES[language][key], "string", `${language} misses "${key}"`);
      assert.ok(PHRASES[language][key].trim().length > 0, `${language} has an empty "${key}"`);
      assert.notEqual(PHRASES[language][key], key, `${language} leaves "${key}" in English`);
      assert.equal(phraseFor(language, key), PHRASES[language][key]);
    }
  }
  assert.equal(phraseFor("fr", "No model loaded (Select GGUF)"), "Aucun modèle chargé (choisir un GGUF)");
  assert.equal(phraseFor("fr", "Use local"), "Utiliser le local");
  assert.equal(phraseFor("es", "Use local"), "Usar local");
  assert.equal(phraseFor("en", "Use local"), "Use local");
  assert.equal(phraseFor("fr", "Not loaded"), "Non chargé");
  assert.equal(phraseFor("fr", "Ready"), "Prêt");
  assert.equal(phraseFor("fr", "Loading…"), "Chargement…");
  assert.equal(phraseFor("es", "Ready"), "Listo");
});

test("the chat model picker uses tr() for its empty state and local button", () => {
  const chat = read("app", "frontend", "src", "components", "TextChat.jsx");
  assert.equal((chat.match(/tr\("No model loaded \(Select GGUF\)"\)/g) || []).length, 2);
  assert.match(chat, /\{tr\("Use local"\)\}/);
  assert.doesNotMatch(chat, /:\s*"No model loaded \(Select GGUF\)"/);
  assert.doesNotMatch(chat, /^\s*No model loaded \(Select GGUF\)\s*$/m);
  assert.doesNotMatch(chat, /> Use local/);
});
