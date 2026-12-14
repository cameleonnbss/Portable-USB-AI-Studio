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
const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const CATALOG = path.join(__dirname, "..", "..", "app", "frontend", "src", "i18n", "catalog.mjs");
const FRONTEND = path.join(__dirname, "..", "..", "app", "frontend", "src");

// The screens a first-run user sees first. Every visible phrase must go through
// tr()/t()/translate(); a French sentence left in the source would show up in
// English mode and fail this list.
const BILINGUAL_FILES = [
  "App.jsx",
  "components/Sidebar.jsx",
  "components/TopStatusBar.jsx",
  "components/CommandPalette.jsx",
  "components/ConversationPanel.jsx",
  "components/ChatStart.jsx",
  "components/Install.jsx",
  "components/SetupWizard.jsx",
  "components/Settings.jsx",
];

function withoutCommentsAndTranslations(source) {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:])\/\/.*$/gm, "$1")
    .replace(/(?:tr|t|translate)\(\s*(?:"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`)\s*\)/g, "");
}

test("no French sentence is left outside the translation calls on the primary screens", () => {
  const french = /[àâçéèêëîïôûùüÿœ]|\b(?:Aucun|Aucune|Veuillez|Merci|Oui|Fermer|Supprimer|Enregistrer|Choisir|Langue|Paramètres|Réglages|Modèle|Télécharger|Charger|Arrêter)\b/i;
  const failures = [];
  for (const relative of BILINGUAL_FILES) {
    const file = path.join(FRONTEND, relative);
    assert.ok(fs.existsSync(file), `missing screen file: ${relative}`);
    const lines = withoutCommentsAndTranslations(fs.readFileSync(file, "utf8"))
      .split(/\r?\n/);
    lines.forEach((line, index) => {
      // Voice names keep their native language label, like any proper noun.
      if (line.includes("ff_siwis") || line.includes("pf_dora")) return;
      if (french.test(line)) failures.push(`${relative}:${index + 1}: ${line.trim().slice(0, 120)}`);
    });
  }
  assert.deepEqual(failures, [], `French text outside tr()/t():\n${failures.join("\n")}`);
});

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

test("English mode never returns a French catalog phrase", async () => {
  const { PHRASES, phraseFor } = await catalog();
  const leaked = Object.keys(PHRASES.fr).filter((english) => phraseFor("en", english) !== english);
  assert.deepEqual(leaked, []);
});

test("French is the default and a saved choice still wins", async () => {
  const { DEFAULT_LANGUAGE, resolveLanguage, phraseFor } = await catalog();
  assert.equal(DEFAULT_LANGUAGE, "fr");
  assert.equal(resolveLanguage(undefined), "fr");
  assert.equal(resolveLanguage(""), "fr");
  assert.equal(resolveLanguage("xx"), "fr");
  assert.equal(resolveLanguage("en"), "en");
  assert.equal(resolveLanguage("fr"), "fr");
  assert.equal(phraseFor("fr", "Context nearly full"), "Le contexte est presque plein");
  assert.equal(phraseFor("en", "Context nearly full"), "Context nearly full");
});

test("the Model Manager and context controls switch labels and errors between French and English", async () => {
  const { phraseFor } = await catalog();
  const pairs = [
    ["Hardware acceleration", "Accélération matérielle"],
    ["No usable GPU was detected. CPU is used with 0 layers.", "Aucun GPU utilisable détecté. Le CPU est utilisé avec 0 couche."],
    ["Summarize old messages", "Résumer les anciens messages"],
    ["The downloaded file is corrupt (SHA-256 mismatch) and was removed. Try again.", "Le fichier téléchargé est corrompu (SHA-256 différent) et a été supprimé. Réessayez."],
    ["The downloaded file is truncated: its size does not match the expected size. It was removed.", "Le fichier téléchargé est tronqué : sa taille ne correspond pas à la taille attendue. Il a été supprimé."],
  ];
  for (const [english, french] of pairs) {
    assert.equal(phraseFor("en", english), english);
    assert.equal(phraseFor("fr", english), french);
    assert.notEqual(phraseFor("fr", english), english);
  }
});

test("the primary screens have French entries for their visible actions", async () => {
  const { PHRASES, phraseFor } = await catalog();
  const required = [
    "Start your first chat",
    "New conversation",
    "Clear all",
    "Search title or message text",
    "Create a backup",
    "Restore a backup",
    "Phone & Network Access",
    "Check for updates",
    "Confirm Action",
    "Command palette",
    "No saved chats",
    "Test local model",
    "Download everything recommended",
    "Text engine (llama.cpp)",
    "Turn on phone access",
    "Show chat history",
  ];
  const missing = required.filter((phrase) => typeof PHRASES.fr[phrase] !== "string" || !PHRASES.fr[phrase].trim());
  assert.deepEqual(missing, [], `French phrases missing: ${missing.join(", ")}`);
  for (const phrase of required) {
    assert.equal(phraseFor("en", phrase), phrase, `${phrase} must stay English in English mode`);
  }
  assert.equal(phraseFor("fr", "Start your first chat"), "Commencez votre première discussion");
  assert.equal(phraseFor("fr", "Phone & Network Access"), "Téléphone et accès réseau");
  assert.equal(phraseFor("fr", "Test local model"), "Tester le modèle local");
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
