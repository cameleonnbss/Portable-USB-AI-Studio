/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * The composer shows the token count of the current draft under the text box
 * and a clear button with Escape while no answer is running.
 */

"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.resolve(__dirname, "..", "..");
const read = (...parts) => fs.readFileSync(path.join(root, ...parts), "utf8");

test("Escape stops a running answer and clears the draft only when idle", async () => {
  const { composerEscapeAction, composerClearVisible } = await import("../../app/frontend/src/utils/composerInput.mjs");
  assert.equal(composerEscapeAction({ draft: "Bonjour", busy: false }), "clear");
  assert.equal(composerEscapeAction({ draft: "Bonjour", busy: true }), "stop");
  assert.equal(composerEscapeAction({ draft: "", busy: true }), "stop");
  assert.equal(composerEscapeAction({ draft: "Bonjour", busy: false, editing: true }), "edit-cancel");
  assert.equal(composerEscapeAction({ draft: "", busy: false }), null);
  assert.equal(composerEscapeAction({ draft: "   ", busy: false }), "clear");

  assert.equal(composerClearVisible({ draft: "Bonjour", busy: false }), true);
  assert.equal(composerClearVisible({ draft: "", busy: false }), false);
  assert.equal(composerClearVisible({ draft: "Bonjour", busy: true }), false);
});

test("the token counter and the clear button sit under the composer text box", () => {
  const chat = read("app", "frontend", "src", "components", "TextChat.jsx");
  const css = read("app", "frontend", "src", "App.css");
  const catalog = read("app", "frontend", "src", "i18n", "catalog.mjs");
  assert.match(chat, /chat-composer-textarea-container[\s\S]{0,1800}chat-composer-meta/);
  assert.match(chat, /className="chat-composer-token-count"[\s\S]{0,300}draftMessageTokens\.toLocaleString\(\)/);
  assert.match(chat, /composerClearVisible\(\{ draft: input, busy: isBusy \}\)/);
  assert.match(chat, /className="chat-composer-clear-btn"[\s\S]{0,300}onClick=\{clearComposer\}/);
  assert.match(chat, /<kbd>Esc<\/kbd>/);
  assert.match(css, /\.chat-composer-meta \{\n  display: flex;/);
  assert.match(css, /\.chat-composer-clear-btn \{/);
  assert.match(catalog, /"Clear the field \(Esc\)": "Vider le champ \(Échap\)"/);
  assert.match(catalog, /"Clear": "Effacer"/);
  assert.match(catalog, /"Estimated from the current draft and its files\. About 4 characters per token\.":/);
});

test("Escape in the text box clears the draft without stopping anything when idle", () => {
  const chat = read("app", "frontend", "src", "components", "TextChat.jsx");
  const start = chat.indexOf("const clearComposer = () => {");
  assert.ok(start > 0, "clearComposer exists");
  const clearBlock = chat.slice(start, start + 350);
  assert.match(clearBlock, /if \(isBusy\) return;/);
  assert.match(clearBlock, /cancelEditMessage\(\)/);
  assert.match(clearBlock, /setInput\(""\)/);
  const keyStart = chat.indexOf('className="chat-composer-textarea"');
  const keyBlock = chat.slice(keyStart, keyStart + 1600);
  assert.match(keyBlock, /if \(event\.key === "Escape"\) \{/);
  assert.match(keyBlock, /composerEscapeAction\(\{ draft: input, busy: isBusy, editing: editingIndex !== null \}\)/);
  assert.match(keyBlock, /event\.stopPropagation\(\);\s*clearComposer\(\);/);
  assert.match(chat, /else if \(composerEscapeAction\(\{ draft: input, busy: isBusy, editing: editingIndex !== null \}\) === "clear"\) \{ setInput\(""\); closed = true; \}/);
});
