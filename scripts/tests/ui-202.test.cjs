/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * 2.0.2 — the remaining Settings controls have names, the install banner and
 * the gallery follow the chosen language, and the chat model loading label
 * uses the translated loading phrase.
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

test("Text, Speech and TTS settings controls have labels or accessible names", () => {
  const settings = read("app", "frontend", "src", "components", "Settings.jsx");
  const pairs = [
    ["settings-text-system-prompt", "System Prompt"],
    ["settings-text-seed", "Seed"],
    ["settings-speech-backend", "Default Backend"],
    ["settings-speech-language", "Default Language"],
    ["settings-tts-voice", "Default Voice"],
  ];
  for (const [id, label] of pairs) {
    assert.match(settings, new RegExp(`<label className="m3-text-field-label" htmlFor="${id}">${label}</label>`), `${label} label is linked to ${id}`);
    assert.match(settings, new RegExp(`id="${id}"`), `control ${id} exists`);
  }
  for (const name of ["Context Size", "Temperature", "Max Response Tokens", "GPU Layers", "Batch Size", "Speed"]) {
    assert.match(settings, new RegExp(`aria-label="${name}"`), `the ${name} slider has an accessible name`);
  }
  assert.equal((settings.match(/aria-label="CPU Threads"/g) || []).length, 2, "both CPU Threads sliders have a name");
  assert.doesNotMatch(settings, /<label className="m3-text-field-label">(?:System Prompt|Seed|Default Backend|Default Language|Default Voice)<\/label>/);
});

test("the install banner follows the chosen language", () => {
  const pwa = read("app", "frontend", "src", "components", "PwaInstall.jsx");
  assert.match(pwa, /import \{ tr, useLanguage \} from "\.\.\/i18n";/);
  assert.match(pwa, /export default function PwaInstall\(\) \{\s*useLanguage\(\);/);
  for (const key of [
    "Install this app",
    "Opens like an app. The local server stays the source of truth.",
    "Opening…",
    "Install",
    "Not now",
  ]) {
    assert.ok(pwa.includes(`tr("${key}")`), `PwaInstall calls tr("${key}")`);
  }
  assert.doesNotMatch(pwa, /<strong>Install this app<\/strong>/);
  assert.doesNotMatch(pwa, /aria-label="Not now"/);
  assert.doesNotMatch(pwa, /\? "Opening…" : "Install"/);
});

test("the gallery uses translated labels, messages and accessible names", () => {
  const gallery = read("app", "frontend", "src", "components", "Gallery.jsx");
  for (const key of [
    "Open full size",
    "No preview",
    "generated image",
    "No prompt",
    "seed",
    "Showing {shown} of {total}",
    "Load more",
    "Image preview",
    "All models",
    "Search the gallery",
    "Clear search",
    "Filter by model",
    "Select",
    "Loading gallery…",
    "Deleted",
    "Delete Failed",
    "The local server returned an invalid gallery response.",
    "Could not load the gallery from the local server.",
    "Retry",
    "Refresh",
    "Delete",
    "Download",
    "Close",
    "Model",
    "Seed",
  ]) {
    assert.ok(gallery.includes(`tr("${key}")`), `Gallery calls tr("${key}")`);
  }
  assert.match(gallery, /aria-label=\{`\$\{tr\("Select"\)\}: \$\{item\.prompt \|\| tr\("generated image"\)\}`\}/);
  assert.match(gallery, /aria-label=\{tr\("Search the gallery"\)\}/);
  assert.match(gallery, /<select aria-label=\{tr\("Filter by model"\)\}/);
  assert.match(gallery, /tr\("Showing \{shown\} of \{total\}"\)\.replace\("\{shown\}", shown\.length\)\.replace\("\{total\}", filtered\.length\)/);
  assert.match(gallery, /tr\(toDelete\.length === 1 \? "\{count\} image removed from the USB drive\." : "\{count\} images removed from the USB drive\."\)\.replace\("\{count\}", toDelete\.length\)/);
  assert.doesNotMatch(gallery, /aria-label="(?:Search the gallery|Clear search|Filter by model|Image preview)"/);
  assert.doesNotMatch(gallery, />\s*(?:Retry|Load more|Download|Close)\s*</);
  assert.equal((gallery.match(/Loading gallery…/g) || []).length, 1);
  assert.match(gallery, /\{tr\("Loading gallery…"\)\}/);
  assert.doesNotMatch(gallery, /\{item\.prompt \|\| "no prompt"\}/);
  assert.match(gallery, /import \{ currentLanguage, tr, useLanguage \} from "\.\.\/i18n";/);
  assert.match(gallery, /new Date\(iso\)\.toLocaleString\(DATE_LOCALES\[currentLanguage\(\)\] \|\| undefined\)/);
});

test("the gallery lightbox Close button uses the light-on-dark button style", () => {
  const css = read("app", "frontend", "src", "ui.css");
  assert.match(css, /\.lightbox-btn,\n\.gallery-lightbox \.m3-btn-outlined \{[\s\S]*?color: #ffffff;/);
  assert.match(css, /\.lightbox-btn:hover:not\(:disabled\),\n\.gallery-lightbox \.m3-btn-outlined:hover:not\(:disabled\) \{[\s\S]*?color: #ffffff;/);
});

test("the chat loading label, stop title and instruction placeholder are translated", () => {
  const chat = read("app", "frontend", "src", "components", "TextChat.jsx");
  assert.match(chat, /\? `\$\{tr\("Loading…"\)\} \$\{loadingModel\}`/);
  assert.match(chat, /placeholder=\{tr\("Name this instruction"\)\}/);
  assert.match(chat, /title=\{tr\("Stop generation"\)\} aria-label=\{tr\("Stop generation"\)\}/);
  assert.doesNotMatch(chat, /`Loading \$\{loadingModel\}…`/);
  assert.doesNotMatch(chat, /placeholder="Name this instruction"/);
  assert.doesNotMatch(chat, /title="Stop generation"/);
});

test("every language covers the 2.0.2 phrases and keeps the placeholders", async () => {
  const { PHRASES, PHRASE_LANGUAGES, phraseFor } = await import(catalogUrl);
  const keys = [
    "Install this app",
    "Opens like an app. The local server stays the source of truth.",
    "Opening…",
    "Not now",
    "Name this instruction",
    "Open full size",
    "No preview",
    "generated image",
    "No prompt",
    "seed",
    "Showing {shown} of {total}",
    "Load more",
    "Image preview",
    "All models",
    "Search the gallery",
    "Clear search",
    "Filter by model",
    "Select",
    "Loading gallery…",
    "Deleted",
    "{count} image removed from the USB drive.",
    "{count} images removed from the USB drive.",
    "The local server returned an invalid gallery response.",
    "Could not load the gallery from the local server.",
    "Retry",
    "Close",
    "Model",
    "Install",
    "Stop generation",
    "unknown",
  ];
  assert.deepEqual(PHRASE_LANGUAGES, ["fr", "es", "de", "it", "pt", "ar", "zh", "ja"]);
  for (const language of PHRASE_LANGUAGES) {
    for (const key of keys) {
      const value = PHRASES[language][key];
      assert.equal(typeof value, "string", `${language} misses "${key}"`);
      assert.ok(value.trim().length > 0, `${language} has an empty "${key}"`);
      assert.notEqual(value, key, `${language} leaves "${key}" in English`);
      assert.equal(phraseFor(language, key), value);
    }
    assert.ok(PHRASES[language]["Showing {shown} of {total}"].includes("{shown}") && PHRASES[language]["Showing {shown} of {total}"].includes("{total}"), `${language} keeps the showing placeholders`);
    assert.ok(PHRASES[language]["{count} image removed from the USB drive."].includes("{count}"), `${language} keeps the singular count placeholder`);
    assert.ok(PHRASES[language]["{count} images removed from the USB drive."].includes("{count}"), `${language} keeps the plural count placeholder`);
  }
  assert.equal(phraseFor("en", "Install this app"), "Install this app");
  assert.equal(phraseFor("fr", "Install this app"), "Installer cette application");
  assert.equal(phraseFor("fr", "Not now"), "Pas maintenant");
  assert.equal(phraseFor("fr", "Name this instruction"), "Nom de l’instruction");
  assert.equal(phraseFor("fr", "Showing {shown} of {total}"), "Affichage de {shown} sur {total}");
  assert.equal(phraseFor("es", "Close"), "Cerrar");
  assert.equal(phraseFor("ja", "Stop generation"), "生成を停止");
});
