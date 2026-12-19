/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * 2.0.3 — image size inputs stay valid numbers, chat tooltips and actions
 * follow the chosen language, and the Model Manager discovery controls are
 * translated.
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
const dimensionsUrl = pathToFileURL(path.join(root, "app", "frontend", "src", "utils", "imageDimensions.mjs")).href;

const PHRASE_KEYS = [
  "System instructions, temperature, reply length and local model for this conversation",
  "Delete this instruction",
  "Edit this message and send it again",
  "Generate this answer again",
  "Stop the answer now",
  "Voice input + reply language",
  "Edit",
  "Regenerate",
  "Save current",
  "Listening…",
  "Voice",
  "Copy failed",
  "Send message",
  "Search Hugging Face GGUF models...",
  "Search Hugging Face models",
  "Clear model search",
  "Model filters",
  "Clear filters",
  "Loading models from Hugging Face...",
  "Showing the built-in fallback catalog.",
  "Vision",
  "Uncensored",
  "Set the quantization for every Qwen size",
  "Stop Download",
  "Paste a Hugging Face model link or direct URL...",
  "Downloaded",
  "Downloading",
  "Download Vision File",
];

test("image dimensions stay a multiple of 64 between 64 and 2048", async () => {
  const { normalizeImageDimension, IMAGE_DIMENSION_MIN, IMAGE_DIMENSION_MAX, IMAGE_DIMENSION_STEP } = await import(dimensionsUrl);
  assert.equal(IMAGE_DIMENSION_MIN, 64);
  assert.equal(IMAGE_DIMENSION_MAX, 2048);
  assert.equal(IMAGE_DIMENSION_STEP, 64);
  assert.equal(normalizeImageDimension("1024", 1024), 1024);
  assert.equal(normalizeImageDimension("512", 1024), 512);
  assert.equal(normalizeImageDimension("100", 1024), 128);
  assert.equal(normalizeImageDimension("95", 1024), 64);
  assert.equal(normalizeImageDimension("", 768), 768, "an empty field keeps the last valid size");
  assert.equal(normalizeImageDimension("abc", 768), 768, "letters keep the last valid size");
  assert.equal(normalizeImageDimension("0", 768), 64, "zero clamps to the minimum");
  assert.equal(normalizeImageDimension("-100", 768), 64, "a negative size clamps to the minimum");
  assert.equal(normalizeImageDimension("99999", 768), 2048, "a huge size clamps to the maximum");
  assert.equal(normalizeImageDimension(" 576 ", 768), 576);
  assert.equal(normalizeImageDimension("", Number.NaN), 1024, "a bad fallback uses 1024");
  assert.equal(normalizeImageDimension(undefined, 512), 512);
  for (const input of ["64", "65", "127", "128", "1000", "2048", "4000"]) {
    const value = normalizeImageDimension(input, 1024);
    assert.ok(Number.isFinite(value), `${input} gives a finite number`);
    assert.ok(value >= 64 && value <= 2048 && value % 64 === 0, `${input} gives ${value}`);
  }
});

test("Settings uses the safe image dimension helper for width and height", () => {
  const settings = read("app", "frontend", "src", "components", "Settings.jsx");
  assert.match(settings, /import \{ normalizeImageDimension \} from "\.\.\/utils\/imageDimensions\.mjs";/);
  assert.match(settings, /onChange=\{\(e\) => updateConstraint\("width", normalizeImageDimension\(e\.target\.value, constraints\.width\)\)\}/);
  assert.match(settings, /onChange=\{\(e\) => updateConstraint\("height", normalizeImageDimension\(e\.target\.value, constraints\.height\)\)\}/);
  assert.doesNotMatch(settings, /Math\.round\(parseInt\(e\.target\.value\) \/ 64\) \* 64/);
});

test("chat tooltips and message actions use translated phrases", () => {
  const chat = read("app", "frontend", "src", "components", "TextChat.jsx");
  for (const key of [
    "System instructions, temperature, reply length and local model for this conversation",
    "Delete this instruction",
    "Edit this message and send it again",
    "Generate this answer again",
    "Stop the answer now",
    "Voice input + reply language",
    "Save current",
    "Copy failed",
    "Edit",
    "Regenerate",
    "Listening…",
    "Voice",
    "Send message",
  ]) {
    assert.ok(chat.includes(`tr("${key}")`), `TextChat calls tr("${key}")`);
  }
  assert.doesNotMatch(chat, /title="(?:System instructions, temperature|Delete this instruction|Edit this message|Generate this answer again|Stop the answer now|Voice input \+ reply language|Send message)/);
  assert.doesNotMatch(chat, /<span>(?:Edit|Regenerate)<\/span>/);
  assert.doesNotMatch(chat, /"Listening…" : "Voice"/);
  assert.match(chat, /\{listening \? tr\("Listening…"\) : tr\("Voice"\)\}/);
});

test("Model Manager discovery controls and download actions use translated phrases", () => {
  const manager = read("app", "frontend", "src", "components", "ModelManager.jsx");
  for (const key of [
    "Search Hugging Face GGUF models...",
    "Search Hugging Face models",
    "Clear search",
    "Clear model search",
    "Model filters",
    "Clear filters",
    "Loading models from Hugging Face...",
    "Showing the built-in fallback catalog.",
    "Set the quantization for every Qwen size",
    "Stop Download",
    "Paste a Hugging Face model link or direct URL...",
    "Downloaded",
    "Downloading",
    "Download",
    "Download Vision File",
  ]) {
    assert.ok(manager.includes(`tr("${key}")`), `ModelManager calls tr("${key}")`);
  }
  assert.match(manager, /\{tr\(filter\.label\)\}/);
  assert.match(manager, /<span[^>]*>\s*\{tr\("Uncensored"\)\}\s*<\/span>/);
  assert.doesNotMatch(manager, /placeholder="Search Hugging Face GGUF models\.\.\."/);
  assert.doesNotMatch(manager, /aria-label="Search Hugging Face models"/);
  assert.doesNotMatch(manager, /aria-label="Model filters"/);
  assert.doesNotMatch(manager, />\s*Stop Download\s*</);
  assert.doesNotMatch(manager, /placeholder="Paste a Hugging Face model link or direct URL\.\.\."/);
});

test("every language covers the 2.0.3 phrases", async () => {
  const { PHRASES, PHRASE_LANGUAGES, phraseFor } = await import(catalogUrl);
  assert.deepEqual(PHRASE_LANGUAGES, ["fr", "es", "de", "it", "pt", "ar", "zh", "ja"]);
  for (const language of PHRASE_LANGUAGES) {
    for (const key of PHRASE_KEYS) {
      const value = PHRASES[language][key];
      assert.equal(typeof value, "string", `${language} misses "${key}"`);
      assert.ok(value.trim().length > 0, `${language} has an empty "${key}"`);
      assert.equal(phraseFor(language, key), value);
    }
  }
  assert.equal(phraseFor("en", "Edit"), "Edit");
  assert.equal(phraseFor("fr", "Edit"), "Modifier");
  assert.equal(phraseFor("fr", "Regenerate"), "Régénérer");
  assert.equal(phraseFor("fr", "Stop Download"), "Arrêter le téléchargement");
  assert.equal(phraseFor("fr", "Search Hugging Face models"), "Rechercher des modèles Hugging Face");
  assert.equal(phraseFor("fr", "Uncensored"), "Sans censure");
  assert.equal(phraseFor("es", "Voice"), "Voz");
  assert.equal(phraseFor("de", "Edit this message and send it again"), "Diese Nachricht bearbeiten und erneut senden");
  assert.equal(phraseFor("ja", "Listening…"), "聞き取り中…");
  for (const [english, french] of [
    ["Delete this instruction", "Supprimer cette instruction"],
    ["Generate this answer again", "Générer à nouveau cette réponse"],
    ["Model filters", "Filtres de modèles"],
    ["Clear filters", "Effacer les filtres"],
    ["Downloaded", "Téléchargé"],
  ]) {
    assert.notEqual(phraseFor("fr", english), english, `${english} is translated in French`);
    assert.equal(phraseFor("fr", english), french);
  }
});
