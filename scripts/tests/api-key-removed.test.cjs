/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * A removed API key is shown clearly as “Clé retirée” until a new key is saved.
 */

"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.resolve(__dirname, "..", "..");
const read = (...parts) => fs.readFileSync(path.join(root, ...parts), "utf8");
const load = () => import("../../app/frontend/src/utils/apiKeyState.mjs");

test("a key that disappears after a save is marked as removed until it is set again", async () => {
  const { apiKeyState, removedApiKeyIds, nextRemovedApiKeys } = await load();
  assert.equal(apiKeyState({ isSet: true, removed: true }), "set");
  assert.equal(apiKeyState({ isSet: false, removed: true }), "removed");
  assert.equal(apiKeyState({ isSet: false }), "empty");

  const before = { openai: "••••set", groq: "••••set" };
  const after = { groq: "••••set" };
  assert.deepEqual(removedApiKeyIds(before, after), ["openai"]);
  assert.deepEqual(nextRemovedApiKeys([], before, after), ["openai"]);
  assert.deepEqual(nextRemovedApiKeys(["mistral"], before, after), ["mistral", "openai"]);
  assert.deepEqual(nextRemovedApiKeys(["openai"], before, { ...after, openai: "••••set" }), [], "a new key clears the removed state");
  assert.deepEqual(nextRemovedApiKeys([], {}, {}), []);
  assert.deepEqual(removedApiKeyIds({}, before), [], "a key that was never set is not removed");
});

test("Studio Agent shows the removed state and lets the user remove or save a key", () => {
  const studio = read("app", "frontend", "src", "components", "AgentStudio.jsx");
  const css = read("app", "frontend", "src", "components", "StudioControl.css");
  assert.match(studio, /nextRemovedApiKeys/);
  assert.match(studio, /const saveApiKeys = async \(\) => \{/);
  assert.match(studio, /const removeApiKey = async \(id\) => \{/);
  assert.match(studio, /saveSetupApiKeys\(\{ \[id\]: "" \}\)/);
  assert.match(studio, /const removed = !isSet && removedApiKeys\.includes\(id\);/);
  assert.match(studio, /className="sc-key-removed" role="status">\{tr\("Key removed"\)\}/);
  assert.match(studio, /className="sc-btn sc-key-remove"/);
  assert.match(studio, /tr\("Remove key"\)/);
  assert.match(css, /\.sc-key-removed \{/);
  assert.match(css, /\.sc-key-remove \{/);
});

test("the chat API key shows Clé retirée after removal and clears the removed state on a new key", () => {
  const chat = read("app", "frontend", "src", "components", "TextChat.jsx");
  const start = read("app", "frontend", "src", "components", "ChatStart.jsx");
  const agent = read("app", "frontend", "src", "components", "CodeAgent.jsx");
  const css = read("app", "frontend", "src", "App.css");
  const catalog = read("app", "frontend", "src", "i18n", "catalog.mjs");

  assert.match(chat, /const \[cloudKeyRemoved, setCloudKeyRemoved\] = useState/);
  assert.match(chat, /studio\.cloud\.keyRemoved/);
  assert.match(chat, /const handleCloudKeyChange = \(value\) => \{/);
  assert.match(chat, /const removeCloudKey = \(\) => \{/);
  assert.match(chat, /setCloudKeyRemoved\(true\)/);
  assert.match(chat, /cloudKeyRemoved=\{cloudKeyRemoved\}/);
  assert.match(chat, /onRemoveCloudKey=\{removeCloudKey\}/);
  assert.match(start, /cloudKeyRemoved = false/);
  assert.match(start, /onRemoveCloudKey = \(\) => \{\}/);
  assert.match(start, /className="chat-start-key-removed" role="status">\{tr\("Key removed"\)\}/);
  assert.match(start, /onClick=\{\(\) => \{ onRemoveCloudKey\(\); setResult\(null\); \}\}/);
  assert.match(agent, /const \[serverKeyRemoved, setServerKeyRemoved\] = useState\(false\)/);
  assert.match(agent, /setServerKeyRemoved\(true\)/);
  assert.match(agent, /serverStatus\?\.config\?\.apiKeySet \? `\(saved \$\{serverStatus\.config\.apiKeyHint\}\)` : serverKeyRemoved \? `\(\$\{tr\("Key removed"\)\}\)` : "\(optional\)"/);
  assert.match(css, /\.chat-start-key-removed \{/);
  assert.match(css, /\.chat-start-remove-key \{/);
  assert.match(catalog, /"Key removed": "Clé retirée"/);
  assert.match(catalog, /"Remove key": "Retirer la clé"/);
});
