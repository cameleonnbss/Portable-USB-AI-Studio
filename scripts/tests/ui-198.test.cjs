/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * 1.98.0 — the Chat composer keeps its unsent draft across reloads, the last
 * English app dialogs follow the chosen language, and the top bar theme
 * controls expose explicit names and button types.
 */

"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { pathToFileURL } = require("node:url");

const root = path.resolve(__dirname, "..", "..");
const read = (...parts) => fs.readFileSync(path.join(root, ...parts), "utf8");
const draftUrl = pathToFileURL(path.join(root, "app", "frontend", "src", "utils", "chatDraft.mjs")).href;
const catalogUrl = pathToFileURL(path.join(root, "app", "frontend", "src", "i18n", "catalog.mjs")).href;

test("the Chat draft is saved, restored and cleared in localStorage", async () => {
  const store = new Map();
  const previous = global.localStorage;
  global.localStorage = {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: (key) => store.delete(key),
  };
  try {
    const { CHAT_DRAFT_KEY, readChatDraft, saveChatDraft, clearChatDraft } = await import(draftUrl);
    assert.equal(CHAT_DRAFT_KEY, "studio.chat.draft");
    assert.equal(readChatDraft(), "");

    const text = "brouillon 198\nseconde ligne";
    assert.equal(saveChatDraft(text), true);
    assert.equal(store.get("studio.chat.draft"), text);
    assert.equal(readChatDraft(), text);

    // Saving an empty string removes the stored draft.
    assert.equal(saveChatDraft(""), true);
    assert.equal(store.has("studio.chat.draft"), false);
    assert.equal(readChatDraft(), "");

    saveChatDraft("à effacer");
    assert.equal(clearChatDraft(), true);
    assert.equal(store.has("studio.chat.draft"), false);
    assert.equal(readChatDraft(), "");
  } finally {
    if (previous === undefined) delete global.localStorage;
    else global.localStorage = previous;
  }
});

test("missing or blocked storage gives an empty Chat draft without throwing", async () => {
  const previous = global.localStorage;
  try {
    delete global.localStorage;
    const { readChatDraft, saveChatDraft, clearChatDraft } = await import(draftUrl);
    assert.equal(readChatDraft(), "");
    assert.equal(saveChatDraft("texte"), false);
    assert.equal(clearChatDraft(), false);

    global.localStorage = {
      getItem: () => { throw new Error("blocked"); },
      setItem: () => { throw new Error("blocked"); },
      removeItem: () => { throw new Error("blocked"); },
    };
    assert.equal(readChatDraft(), "");
    assert.equal(saveChatDraft("texte"), false);
    assert.equal(clearChatDraft(), false);
  } finally {
    if (previous === undefined) delete global.localStorage;
    else global.localStorage = previous;
  }
});

test("TextChat starts from the saved draft and skips saving while editing an old message", () => {
  const chat = read("app", "frontend", "src", "components", "TextChat.jsx");
  assert.match(chat, /import \{ readChatDraft, saveChatDraft, clearChatDraft \} from "\.\.\/utils\/chatDraft\.mjs";/);
  assert.match(chat, /const \[input, setInput\] = useState\(\(\) => readChatDraft\(\)\);/);
  const start = chat.indexOf("if (editingIndex !== null) return;");
  assert.ok(start > 0, "draft effect guard exists");
  const block = chat.slice(start, start + 260);
  assert.match(block, /if \(editingIndex !== null\) return;/);
  assert.match(block, /if \(input\) saveChatDraft\(input\);\s*else clearChatDraft\(\);/);
  assert.match(block, /\}, \[input, editingIndex\]\);/);
  assert.match(chat, /const clearComposer = \(\) => \{[\s\S]{0,180}else setInput\(""\);/);
  assert.match(chat, /composerEscapeAction\(\{ draft: input, busy: isBusy, editing: editingIndex !== null \}\) === "clear"\) \{ setInput\(""\); closed = true; \}/);
});

test("the remaining App dialogs use translated phrases and the cleanup message lists count and space", () => {
  const app = read("app", "frontend", "src", "App.jsx");
  assert.match(app, /title: tr\("Could not save this choice"\)/);
  assert.match(app, /title: tr\("Diagnostics Failed"\)/);
  assert.match(app, /title: tr\("Clean Safe Files\?"\)/);
  assert.match(app, /title: tr\("Cleanup Failed"\)/);
  assert.match(app, /confirmLabel: tr\("Clean"\)/);
  assert.match(app, /message: `\$\{tr\("Delete these temporary and cache files\?"\)\}\\n\$\{tr\("Items"\)\}: \$\{cleanupItems\.length\}\\n\$\{tr\("Space freed"\)\}: ~\$\{formatBytes\(totalBytes\)\}\\n\\n\$\{tr\("Models and generated outputs are not included\."\)\}`/);
  assert.doesNotMatch(app, /title: "Could not save this choice"/);
  assert.doesNotMatch(app, /title: "Diagnostics Failed"/);
  assert.doesNotMatch(app, /title: "Cleanup Failed"/);
  assert.doesNotMatch(app, /title: "Clean Safe Files\?"/);
  assert.doesNotMatch(app, /confirmLabel: "Clean"/);
});

test("every language translates the remaining App dialogs and the cleanup labels", async () => {
  const { PHRASES, PHRASE_LANGUAGES, phraseFor } = await import(catalogUrl);
  const keys = [
    "Could not save this choice",
    "Diagnostics Failed",
    "Cleanup Failed",
    "Clean Safe Files?",
    "Clean",
    "Delete these temporary and cache files?",
    "Items",
    "Space freed",
    "Models and generated outputs are not included.",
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
  assert.equal(phraseFor("fr", "Clean Safe Files?"), "Nettoyer les fichiers sans risque ?");
  assert.equal(phraseFor("fr", "Cleanup Failed"), "Échec du nettoyage");
  assert.equal(phraseFor("fr", "Items"), "Éléments");
  assert.equal(phraseFor("fr", "Space freed"), "Espace libéré");
  assert.equal(phraseFor("en", "Cleanup Failed"), "Cleanup Failed");
});

test("the top bar theme toggle exposes its name and the top bar controls are real buttons", () => {
  const topBar = read("app", "frontend", "src", "components", "TopStatusBar.jsx");
  assert.match(topBar, /<button\s+type="button"\s+className="theme-toggle-btn"\s+onClick=\{\(\) => setTheme\(isDark \? "light" : "dark"\)\}\s+title=\{isDark \? tr\("Switch to light theme"\) : tr\("Switch to dark theme"\)\}\s+aria-label=\{isDark \? tr\("Switch to light theme"\) : tr\("Switch to dark theme"\)\}\s+>/);
  assert.match(topBar, /className="sidebar-toggle-btn"\s+title=\{sidebarVisible \? tr\("Collapse Sidebar"\) : tr\("Expand Sidebar \(Ctrl\+B\)"\)\}\s+aria-label=\{sidebarVisible \? tr\("Collapse sidebar"\) : tr\("Expand sidebar"\)\}\s+type="button"/);
  assert.match(topBar, /<button\s+type="button"\s+onClick=\{onOpenPalette\}\s+className="sidebar-toggle-btn top-palette-btn"/);
  assert.match(topBar, /<button\s+type="button"\s+ref=\{themeTriggerRef\}\s+className=\{`theme-toggle-btn \$\{showThemeMenu \? "active" : ""\}`\}/);
  assert.match(topBar, /title=\{isDark \? tr\("Switch to light theme"\) : tr\("Switch to dark theme"\)\}\s+aria-label=\{isDark \? tr\("Switch to light theme"\) : tr\("Switch to dark theme"\)\}/);
});
