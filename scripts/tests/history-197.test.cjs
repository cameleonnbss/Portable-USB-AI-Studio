/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * 1.97.0 — the sidebar remembers its open history sections, focus stays in
 * the list after a confirmed delete, and the delete confirmations follow the
 * selected language.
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
const sectionsUrl = pathToFileURL(path.join(root, "app", "frontend", "src", "utils", "sidebarSections.mjs")).href;

test("the three sidebar history sections keep their open state across reloads", async () => {
  const store = new Map();
  const previous = global.localStorage;
  global.localStorage = {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
  };
  try {
    const { readSidebarSectionOpen, saveSidebarSectionOpen, SIDEBAR_SECTION_KEYS } = await import(sectionsUrl);
    assert.equal(readSidebarSectionOpen("chat"), false);
    assert.equal(readSidebarSectionOpen("speech"), false);
    assert.equal(readSidebarSectionOpen("tts"), false);

    assert.equal(saveSidebarSectionOpen("chat", true), true);
    assert.equal(saveSidebarSectionOpen("tts", true), true);
    assert.equal(store.get(SIDEBAR_SECTION_KEYS.chat), "true");
    assert.equal(store.has(SIDEBAR_SECTION_KEYS.speech), false);
    assert.equal(store.get(SIDEBAR_SECTION_KEYS.tts), "true");
    assert.equal(readSidebarSectionOpen("chat"), true);
    assert.equal(readSidebarSectionOpen("speech"), false);
    assert.equal(readSidebarSectionOpen("tts"), true);

    saveSidebarSectionOpen("chat", false);
    assert.equal(store.get(SIDEBAR_SECTION_KEYS.chat), "false");
    assert.equal(readSidebarSectionOpen("chat"), false);

    store.set(SIDEBAR_SECTION_KEYS.speech, "not-a-boolean");
    assert.equal(readSidebarSectionOpen("speech"), false);
    assert.equal(readSidebarSectionOpen("speech", true), true);

    assert.equal(readSidebarSectionOpen("unknown", true), true);
    assert.equal(saveSidebarSectionOpen("unknown", true), false);
  } finally {
    if (previous === undefined) delete global.localStorage;
    else global.localStorage = previous;
  }
});

test("missing or blocked storage falls back to closed without throwing", async () => {
  const previous = global.localStorage;
  try {
    delete global.localStorage;
    const { readSidebarSectionOpen, saveSidebarSectionOpen } = await import(sectionsUrl);
    assert.equal(readSidebarSectionOpen("chat"), false);
    assert.equal(readSidebarSectionOpen("chat", true), true);
    assert.equal(saveSidebarSectionOpen("chat", true), false);

    global.localStorage = {
      getItem: () => { throw new Error("blocked"); },
      setItem: () => { throw new Error("blocked"); },
    };
    assert.equal(readSidebarSectionOpen("tts", true), true);
    assert.equal(saveSidebarSectionOpen("tts", true), false);
  } finally {
    if (previous === undefined) delete global.localStorage;
    else global.localStorage = previous;
  }
});

test("App reads and saves the three sidebar history sections", () => {
  const app = read("app", "frontend", "src", "App.jsx");
  assert.match(app, /import \{ readSidebarSectionOpen, saveSidebarSectionOpen \} from "\.\/utils\/sidebarSections\.mjs";/);
  assert.match(app, /const \[showHistory, setShowHistory\] = useState\(\(\) => readSidebarSectionOpen\("chat"\)\);/);
  assert.match(app, /const \[showSpeechHistory, setShowSpeechHistory\] = useState\(\(\) => readSidebarSectionOpen\("speech"\)\);/);
  assert.match(app, /const \[showTtsHistory, setShowTtsHistory\] = useState\(\(\) => readSidebarSectionOpen\("tts"\)\);/);
  for (const section of ["chat", "speech", "tts"]) {
    assert.match(app, new RegExp(`saveSidebarSectionOpen\\("${section}", show(?:History|SpeechHistory|TtsHistory)\\)`));
  }
});

test("a confirmed history delete moves focus to the next row or the section arrow", () => {
  const sidebar = read("app", "frontend", "src", "components", "Sidebar.jsx");
  const app = read("app", "frontend", "src", "App.jsx");
  assert.match(sidebar, /const deleteHistoryItem = \(event, action\) => \{/);
  assert.match(sidebar, /const row = button\.closest\("\.sidebar-history-item"\);/);
  assert.match(sidebar, /const neighbor = row\?\.nextElementSibling \|\| row\?\.previousElementSibling;/);
  assert.match(sidebar, /const target = neighbor\?\.querySelector\("\.sidebar-history-open"\) \|\| wrapper\?\.querySelector\("\.history-toggle-arrow"\);/);
  assert.match(sidebar, /if \(deleted !== true\) return;/);
  assert.match(sidebar, /const next = target && target\.isConnected \? target : fallback;/);
  assert.match(sidebar, /onClick=\{\(e\) => deleteHistoryItem\(e, \(\) => onDeleteConversation\(conv\.id, e\)\)\}/);
  assert.match(sidebar, /onClick=\{\(e\) => deleteHistoryItem\(e, \(\) => onDeleteSpeechTranscription\?\.\(item, e\)\)\}/);
  assert.match(sidebar, /onClick=\{\(e\) => deleteHistoryItem\(e, \(\) => onDeleteTtsOutput\?\.\(item, e\)\)\}/);

  const conversation = app.slice(app.indexOf("const handleDeleteConversation"), app.indexOf("const handleClearConversations"));
  assert.match(conversation, /if \(!ok\) return false;/);
  assert.match(conversation, /return true;/);
  const speech = app.slice(app.indexOf("const handleDeleteSpeechTranscription"), app.indexOf("const handleDeleteTtsOutput"));
  assert.match(speech, /if \(!ok\) return false;/);
  assert.match(speech, /await refreshSpeechTranscriptions\(\);\s*return true;/);
  assert.match(speech, /catch \(err\) \{[\s\S]*?return false;/);
  const tts = app.slice(app.indexOf("const handleDeleteTtsOutput"), app.indexOf("// Load hardware specifications on mount"));
  assert.match(tts, /if \(!ok\) return false;/);
  assert.match(tts, /await refreshTtsOutputs\(\);\s*return true;/);
  assert.match(tts, /catch \(err\) \{[\s\S]*?return false;/);
});

test("delete confirmations use translated phrases in every language", async () => {
  const { PHRASES, PHRASE_LANGUAGES, phraseFor } = await import(catalogUrl);
  const keys = [
    "Delete conversation?",
    "Delete this conversation from this browser and the app folder? It cannot be undone.",
    "Delete all conversations?",
    "This deletes every saved chat from this browser and the app folder. It cannot be undone.",
    "Delete all",
    "Delete Failed",
    "Delete Transcription",
    "Delete this transcription from the app folder? It cannot be undone.",
    "Delete TTS Output",
    "Delete this audio file from the app folder? It cannot be undone.",
    "Untitled chat",
    "this transcription",
    "this audio file",
  ];
  assert.deepEqual(PHRASE_LANGUAGES, ["fr", "es", "de", "it", "pt", "ar", "zh", "ja"]);
  for (const language of PHRASE_LANGUAGES) {
    for (const key of keys) {
      assert.equal(typeof PHRASES[language][key], "string", `${language} misses "${key}"`);
      assert.ok(PHRASES[language][key].trim().length > 0, `${language} has an empty "${key}"`);
      assert.notEqual(PHRASES[language][key], key, `${language} leaves "${key}" in English`);
      assert.equal(phraseFor(language, key), PHRASES[language][key]);
    }
  }
  assert.equal(phraseFor("fr", "Delete conversation?"), "Supprimer la conversation ?");
  assert.equal(phraseFor("fr", "Delete all"), "Tout supprimer");
  assert.equal(phraseFor("fr", "Delete Failed"), "Échec de la suppression");
  assert.equal(phraseFor("fr", "Untitled chat"), "Conversation sans titre");
  assert.equal(phraseFor("en", "Delete conversation?"), "Delete conversation?");

  const app = read("app", "frontend", "src", "App.jsx");
  assert.match(app, /title: tr\("Delete conversation\?"\)/);
  assert.match(app, /confirmLabel: tr\("Delete"\),/);
  assert.match(app, /title: tr\("Delete all conversations\?"\)/);
  assert.match(app, /confirmLabel: tr\("Delete all"\)/);
  assert.match(app, /title: tr\("Delete Transcription"\)/);
  assert.match(app, /title: tr\("Delete TTS Output"\)/);
  assert.match(app, /title: tr\("Delete Failed"\)/);
  assert.doesNotMatch(app, /confirmLabel: "Delete"/);
});
