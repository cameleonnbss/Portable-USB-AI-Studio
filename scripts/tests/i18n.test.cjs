/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * The interface catalog is data, so it can be checked in plain Node. These
 * tests catch the failure a half-finished translation produces in practice:
 * a language that is listed in the picker but missing the labels a screen
 * renders, or an empty string that leaves a blank button.
 */

"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const CATALOG = path.join(__dirname, "..", "..", "app", "frontend", "src", "i18n", "catalog.mjs");

async function catalog() {
  return import(pathToFileURL(CATALOG).href);
}

test("nine languages are offered and each one has a catalog row", async () => {
  const { LANGUAGES, languageIds, hasLanguage, DICT } = await catalog();
  assert.equal(LANGUAGES.length, 9);
  assert.deepEqual(languageIds(), ["en", "fr", "es", "de", "it", "pt", "ar", "zh", "ja"]);
  for (const language of LANGUAGES) {
    assert.ok(hasLanguage(language.id), `no catalog row for ${language.id}`);
    assert.ok(DICT[language.id], `no translations for ${language.id}`);
    assert.ok(language.label.trim().length > 0, `empty label for ${language.id}`);
  }
  assert.equal(hasLanguage("xx"), false);
});

test("every language translates the navigation, settings, common and agent keys", async () => {
  const { DICT, KEYED_LANGUAGES } = await catalog();
  const englishKeys = Object.keys(DICT.en);
  assert.ok(englishKeys.length >= 55, `only ${englishKeys.length} keys in English`);

  for (const language of KEYED_LANGUAGES) {
    const missing = englishKeys.filter((key) => typeof DICT[language][key] !== "string" || !DICT[language][key].trim());
    assert.deepEqual(missing, [], `${language} is missing ${missing.length} keys: ${missing.slice(0, 5).join(", ")}`);
  }
});

test("no translation is empty and no key was invented", async () => {
  const { DICT, KEYED_LANGUAGES } = await catalog();
  const englishKeys = new Set(Object.keys(DICT.en));
  for (const language of KEYED_LANGUAGES) {
    for (const [key, value] of Object.entries(DICT[language])) {
      assert.ok(englishKeys.has(key), `${language} has a key English does not: ${key}`);
      assert.equal(typeof value, "string", `${language}/${key} is not a string`);
      assert.ok(value.trim().length > 0, `${language}/${key} is empty`);
    }
  }
});

test("the phrase catalog covers the eight non-English languages", async () => {
  const { PHRASES, PHRASE_LANGUAGES, LANGUAGES } = await catalog();
  const expected = LANGUAGES.map((entry) => entry.id).filter((id) => id !== "en");
  assert.deepEqual(PHRASE_LANGUAGES, expected);
  for (const language of expected) {
    const entries = Object.entries(PHRASES[language]);
    assert.ok(entries.length >= 50, `${language} only has ${entries.length} phrases`);
    const empty = entries.filter(([, value]) => typeof value !== "string" || !value.trim());
    assert.deepEqual(empty.map(([key]) => key), [], `${language} has empty phrases`);
  }
});

test("lookups fall back to English and unknown sentences pass through", async () => {
  const { translateFor, phraseFor, resolveKey } = await catalog();
  assert.equal(translateFor("fr", "nav.chat"), "Chat");
  assert.equal(translateFor("ja", "nav.terminal"), "ターミナル");
  assert.equal(translateFor("de", "not.a.key"), "not.a.key");
  assert.equal(translateFor("xx", "nav.image"), "Image Generator");
  assert.equal(translateFor("fr", "chat"), "Chat", "the old short names still resolve");
  assert.equal(resolveKey("image"), "nav.image");
  assert.equal(resolveKey("nav.image"), "nav.image");

  assert.equal(phraseFor("fr", "Gallery"), "Galerie");
  assert.equal(phraseFor("en", "Gallery"), "Gallery");
  assert.equal(phraseFor("fr", "a sentence nobody translated"), "a sentence nobody translated");
  assert.equal(phraseFor("xx", "Gallery"), "Gallery");
});
