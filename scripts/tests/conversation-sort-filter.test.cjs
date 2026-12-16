/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * The conversation list can be sorted by date, title or size, and filtered
 * to the conversations that used one model.
 */

"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.resolve(__dirname, "..", "..");
const read = (...parts) => fs.readFileSync(path.join(root, ...parts), "utf8");
const load = () => import("../../app/frontend/src/utils/conversationSort.mjs");

const rows = [
  { id: "old", title: "Zèbre", timestamp: 100, pinned: false, model: "qwen2.5-0.5b.gguf", sizeBytes: 900 },
  { id: "new", title: "Alpha", timestamp: 300, pinned: false, model: "smollm2-360m.gguf", sizeBytes: 1200 },
  { id: "mid", title: "Écho", timestamp: 200, pinned: false, model: "qwen2.5-0.5b.gguf", sizeBytes: 4500 },
  { id: "pin", title: "Épinglée", timestamp: 50, pinned: true, model: "", sizeBytes: 100 },
];

test("date sort puts the newest first and keeps pinned conversations on top", async () => {
  const { sortConversationRows } = await load();
  assert.deepEqual(sortConversationRows(rows, "date").map((row) => row.id), ["pin", "new", "mid", "old"]);
  assert.deepEqual(sortConversationRows(rows, "date").slice(1).map((row) => row.id), ["new", "mid", "old"]);
});

test("title sort is alphabetical with accents and numbers, size sort is largest first", async () => {
  const { sortConversationRows } = await load();
  const unpinned = rows.filter((row) => !row.pinned);
  assert.deepEqual(sortConversationRows(unpinned, "title").map((row) => row.id), ["new", "mid", "old"]);
  assert.deepEqual(sortConversationRows(unpinned, "size").map((row) => row.id), ["mid", "new", "old"]);
  assert.deepEqual(sortConversationRows(rows, "size").map((row) => row.id), ["pin", "mid", "new", "old"]);
});

test("the model filter keeps only the chosen model and the list of models is clean", async () => {
  const { conversationModels, filterConversationRows, normalizeConversationSort } = await load();
  assert.deepEqual(conversationModels([
    ...rows,
    { id: "dup", model: "qwen2.5-0.5b.gguf" },
    { id: "empty", model: "  " },
  ]), ["qwen2.5-0.5b.gguf", "smollm2-360m.gguf"]);
  assert.deepEqual(filterConversationRows(rows, "qwen2.5-0.5b.gguf").map((row) => row.id), ["old", "mid"]);
  assert.equal(filterConversationRows(rows, "smollm2-360m.gguf").length, 1);
  assert.equal(filterConversationRows(rows, "").length, rows.length);
  assert.equal(filterConversationRows(rows, "not-installed.gguf").length, 0);
  assert.equal(normalizeConversationSort("size"), "size");
  assert.equal(normalizeConversationSort("bogus"), "date");
});

test("conversation sizes fall back to the JSON byte length when no file size is known", async () => {
  const { conversationSizeBytes, formatConversationSize } = await load();
  assert.equal(conversationSizeBytes({ sizeBytes: 2048 }), 2048);
  assert.ok(conversationSizeBytes({ title: "Hello", messages: [{ role: "user", content: "Hi" }] }) > 10);
  assert.equal(formatConversationSize(512), "512 B");
  assert.equal(formatConversationSize(2048), "2.0 KB");
  assert.equal(formatConversationSize(1024 * 1024 * 3), "3.0 MB");
});

test("the conversation drawer wires sort and model filter controls", () => {
  const panel = read("app", "frontend", "src", "components", "ConversationPanel.jsx");
  const css = read("app", "frontend", "src", "App.css");
  const catalog = read("app", "frontend", "src", "i18n", "catalog.mjs");
  assert.match(panel, /from "\.\.\/utils\/conversationSort\.mjs"/);
  assert.match(panel, /sortConversationRows\(/);
  assert.match(panel, /filterConversationRows\(/);
  assert.match(panel, /conversationModels\(/);
  assert.match(panel, /chat-conversations-sort/);
  assert.match(panel, /chat-conversations-model-filter/);
  assert.match(panel, /tr\("Date \(newest\)"\)/);
  assert.match(panel, /tr\("Title \(A-Z\)"\)/);
  assert.match(panel, /tr\("Size \(largest\)"\)/);
  assert.match(panel, /tr\("Filter conversations by model"\)/);
  assert.match(panel, /tr\("All models"\)/);
  assert.match(css, /\.chat-conversations-controls/);
  assert.match(catalog, /"Date \(newest\)":/);
  assert.match(catalog, /"Filter conversations by model":/);
});
