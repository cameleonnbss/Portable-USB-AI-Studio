/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * A model comparison or an answer comparison can be saved in this browser and
 * loaded again later.
 */

"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.resolve(__dirname, "..", "..");
const read = (...parts) => fs.readFileSync(path.join(root, ...parts), "utf8");
const load = () => import("../../app/frontend/src/utils/savedComparisons.mjs");

function memoryStorage() {
  const data = new Map();
  return {
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => data.set(key, String(value)),
    removeItem: (key) => data.delete(key),
  };
}

const MODEL_ENTRY = {
  kind: "models",
  question: "Explique la photosynthèse.",
  modelA: "qwen2.5-0.5b.gguf",
  modelB: "smollm2-360m.gguf",
  status: "done",
  results: [
    { model: "qwen2.5-0.5b.gguf", content: "Les plantes fabriquent du sucre.", status: "done", tokens: 20, tokensPerSecond: 22.5, ttftMs: 120, totalMs: 900 },
    { model: "smollm2-360m.gguf", content: "La photosynthèse utilise la lumière.", status: "done", tokens: 18, tokensPerSecond: 30.1, ttftMs: 80, totalMs: 600 },
  ],
};

const ANSWER_ENTRY = {
  kind: "answers",
  columns: [
    { key: "previous", model: "qwen2.5-0.5b.gguf", content: "Ancienne réponse", chatSettings: { temperature: 0.7, topP: 0.95, maxTokens: 1024 }, generationStats: { tokens: 42 } },
    { key: "current", model: "smollm2-360m.gguf", content: "Réponse actuelle", chatSettings: { temperature: 0.2 }, generationStats: { tokens: 35 } },
  ],
};

test("a model comparison is saved, listed and loaded again from storage", async () => {
  const { listSavedComparisons, saveSavedComparison } = await load();
  const store = memoryStorage();
  const { item } = saveSavedComparison(MODEL_ENTRY, store);
  assert.ok(item.id);
  assert.equal(item.kind, "models");
  assert.equal(item.savedAt !== "", true);
  const reloaded = listSavedComparisons(store, "models");
  assert.equal(reloaded.length, 1);
  assert.equal(reloaded[0].id, item.id);
  assert.equal(reloaded[0].question, MODEL_ENTRY.question);
  assert.equal(reloaded[0].results.length, 2);
  assert.equal(reloaded[0].results[0].tokensPerSecond, 22.5);
  assert.equal(reloaded[0].results[1].content, "La photosynthèse utilise la lumière.");
  assert.deepEqual(listSavedComparisons(store, "answers"), []);
});

test("an answer comparison keeps both versions and its settings", async () => {
  const { listSavedComparisons, saveSavedComparison } = await load();
  const store = memoryStorage();
  const { item } = saveSavedComparison(ANSWER_ENTRY, store);
  assert.equal(item.kind, "answers");
  const [reloaded] = listSavedComparisons(store, "answers");
  assert.equal(reloaded.id, item.id);
  assert.equal(reloaded.columns.length, 2);
  assert.equal(reloaded.columns[0].key, "previous");
  assert.equal(reloaded.columns[0].content, "Ancienne réponse");
  assert.equal(reloaded.columns[0].chatSettings.temperature, 0.7);
  assert.equal(reloaded.columns[0].generationStats.tokens, 42);
  assert.equal(reloaded.columns[1].key, "current");
  assert.equal(reloaded.columns[1].content, "Réponse actuelle");
});

test("saving the same id replaces its record and the list stays bounded", async () => {
  const { SAVED_COMPARISONS_MAX, listSavedComparisons, saveSavedComparison, removeSavedComparison } = await load();
  const store = memoryStorage();
  const first = saveSavedComparison(MODEL_ENTRY, store).item;
  const updated = saveSavedComparison({ ...first, question: "Nouvelle question" }, store).item;
  assert.equal(updated.id, first.id);
  const all = listSavedComparisons(store);
  assert.equal(all.length, 1);
  assert.equal(all[0].question, "Nouvelle question");

  for (let index = 0; index < SAVED_COMPARISONS_MAX + 5; index += 1) {
    saveSavedComparison({ ...MODEL_ENTRY, id: `saved_${index}`, question: `Question ${index}` }, store);
  }
  assert.equal(listSavedComparisons(store).length, SAVED_COMPARISONS_MAX);

  const newest = listSavedComparisons(store)[0];
  const removed = removeSavedComparison(newest.id, store);
  assert.equal(removed.some((entry) => entry.id === newest.id), false);
  assert.equal(listSavedComparisons(store).length, SAVED_COMPARISONS_MAX - 1);
});

test("bad records are ignored and a broken storage gives an empty list", async () => {
  const { sanitizeSavedComparison, listSavedComparisons, saveSavedComparison } = await load();
  assert.equal(sanitizeSavedComparison(null), null);
  assert.equal(sanitizeSavedComparison({ kind: "other" }), null);
  assert.equal(sanitizeSavedComparison({ kind: "models", results: [] }), null);
  assert.equal(sanitizeSavedComparison({ kind: "answers", columns: [] }), null);
  const store = memoryStorage();
  store.setItem("studio.savedComparisons", "{not json");
  assert.deepEqual(listSavedComparisons(store), []);
  assert.equal(saveSavedComparison({ kind: "unknown" }, store).item, null);
});

test("both compare dialogs wire save, load and delete", () => {
  const dialog = read("app", "frontend", "src", "components", "ModelCompareDialog.jsx");
  const chat = read("app", "frontend", "src", "components", "TextChat.jsx");
  const css = read("app", "frontend", "src", "App.css");
  const catalog = read("app", "frontend", "src", "i18n", "catalog.mjs");

  assert.match(dialog, /listSavedComparisons\(null, "models"\)/);
  assert.match(dialog, /saveSavedComparison\(\{\s*id: savedId \|\| "",\s*kind: "models"/);
  assert.match(dialog, /removeSavedComparison\(savedId\)/);
  assert.match(dialog, /tr\("Save comparison"\)/);
  assert.match(dialog, /tr\("Saved comparisons"\)/);
  assert.match(dialog, /onChange=\{\(event\) => loadSavedComparison\(event\.target\.value\)\}/);
  assert.match(dialog, /tr\("Delete saved comparison"\)/);
  assert.match(dialog, /tr\("Saved comparison loaded\."\)/);

  assert.match(chat, /listSavedComparisons\(null, "answers"\)/);
  assert.match(chat, /saveSavedComparison\(\{\s*kind: "answers",\s*columns:/);
  assert.match(chat, /removeSavedComparison\(compareState\.savedId\)/);
  assert.match(chat, /onChange=\{\(event\) => loadAnswerComparison\(event\.target\.value\)\}/);
  assert.match(chat, /const savedView = compareState\.saved \|\| null;/);
  assert.match(chat, /!savedView && \(/);

  assert.match(css, /\.chat-compare-saved \{/);
  assert.match(css, /\.chat-compare-saved-note \{/);
  assert.match(catalog, /"Save comparison": "Enregistrer la comparaison"/);
  assert.match(catalog, /"Saved comparisons": "Comparaisons enregistrées"/);
  assert.match(catalog, /"Delete saved comparison": "Supprimer la comparaison enregistrée"/);
});
