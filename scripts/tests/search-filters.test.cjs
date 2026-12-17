/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * Search results can be narrowed by type (title or message) and by source
 * (your messages or the assistant replies).
 */

"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.resolve(__dirname, "..", "..");
const read = (...parts) => fs.readFileSync(path.join(root, ...parts), "utf8");
const load = () => import("../../app/frontend/src/utils/conversationSearch.mjs");

const ROWS = [
  {
    id: "title_only",
    title: "Recette de cuisine",
    titleMatch: true,
    passage: null,
  },
  {
    id: "user_match",
    title: "Voyage",
    titleMatch: false,
    passage: { role: "user", prefix: "Je cherche ", match: "cuisine", suffix: " locale" },
  },
  {
    id: "assistant_match",
    title: "Cuisine et courses",
    titleMatch: true,
    passage: { role: "assistant", prefix: "La ", match: "cuisine", suffix: " italienne" },
  },
];

test("search results filter by type and by source", async () => {
  const {
    filterSearchResults,
    normalizeSearchResultRole,
    normalizeSearchResultType,
  } = await load();
  assert.deepEqual(filterSearchResults(ROWS).map((row) => row.id), ["title_only", "user_match", "assistant_match"]);
  assert.deepEqual(filterSearchResults(ROWS, { type: "title" }).map((row) => row.id), ["title_only", "assistant_match"]);
  assert.deepEqual(filterSearchResults(ROWS, { type: "message" }).map((row) => row.id), ["user_match", "assistant_match"]);
  assert.deepEqual(filterSearchResults(ROWS, { role: "user" }).map((row) => row.id), ["user_match"]);
  assert.deepEqual(filterSearchResults(ROWS, { role: "assistant" }).map((row) => row.id), ["assistant_match"]);
  assert.deepEqual(filterSearchResults(ROWS, { type: "message", role: "assistant" }).map((row) => row.id), ["assistant_match"]);
  assert.deepEqual(filterSearchResults(ROWS, { type: "title", role: "user" }), []);
  assert.deepEqual(filterSearchResults(null, { type: "title" }), []);
  assert.equal(normalizeSearchResultType("MESSAGE"), "message");
  assert.equal(normalizeSearchResultType("unknown"), "all");
  assert.equal(normalizeSearchResultRole("Assistant"), "assistant");
  assert.equal(normalizeSearchResultRole("robot"), "all");
});

test("server search returns a title-only match and prefers a message passage when both match", () => {
  const { searchConversations } = require("../server/conversation-search.cjs");
  const chats = [
    { id: "chat_title", title: "Cuisine rapide", timestamp: 1, messages: [{ role: "user", content: "Bonjour" }] },
    { id: "chat_body", title: "Voyage", timestamp: 2, messages: [{ role: "assistant", content: "Parlons cuisine." }] },
    { id: "chat_both", title: "Cuisine et courses", timestamp: 3, messages: [{ role: "user", content: "La cuisine italienne" }] },
  ];
  const results = searchConversations(chats, "cuisine");
  assert.equal(results.length, 3);
  const titleOnly = results.find((row) => row.id === "chat_title");
  assert.equal(titleOnly.titleMatch, true);
  assert.equal(titleOnly.messageIndex, null);
  assert.equal(titleOnly.match, "");
  assert.equal(titleOnly.role, "");
  const body = results.find((row) => row.id === "chat_body");
  assert.equal(body.titleMatch, false);
  assert.equal(body.match, "cuisine");
  const both = results.find((row) => row.id === "chat_both");
  assert.equal(both.titleMatch, true);
  assert.equal(both.messageIndex, 0);
  assert.equal(both.match, "cuisine");
});

test("a local title match carries its title flag for the type filter", async () => {
  const { searchConversations, normalizeSearchText } = await load();
  const chats = [
    { id: "chat_title", title: "Cuisine rapide", messages: [{ role: "user", content: "Bonjour" }] },
    { id: "chat_body", title: "Voyage", messages: [{ role: "assistant", content: "Parlons cuisine." }] },
  ];
  const results = searchConversations(chats, "cuisine");
  assert.equal(results.length, 2);
  const titleOnly = results.find((item) => item.conversation.id === "chat_title");
  assert.equal(titleOnly.titleMatch, true);
  assert.equal(titleOnly.passage, null);
  const body = results.find((item) => item.conversation.id === "chat_body");
  assert.equal(body.titleMatch, false);
  assert.equal(body.passage.role, "assistant");
  assert.ok(normalizeSearchText("Cuisine").includes("cuisine"));
});

test("the conversation drawer shows the type and source filters only while searching", () => {
  const panel = read("app", "frontend", "src", "components", "ConversationPanel.jsx");
  const css = read("app", "frontend", "src", "App.css");
  const catalog = read("app", "frontend", "src", "i18n", "catalog.mjs");
  assert.match(panel, /filterSearchResults\(rows, \{ type: searchType, role: searchSource \}\)/);
  assert.match(panel, /match: item\.passage\?\.match \|\| "",/);
  assert.match(panel, /\{queryActive && \(\s*<div className="chat-conversations-search-filters"/);
  assert.match(panel, /aria-label=\{tr\("Filter results by type"\)\}/);
  assert.match(panel, /aria-label=\{tr\("Filter results by source"\)\}/);
  assert.match(panel, /<option value="title">\{tr\("Titles"\)\}<\/option>/);
  assert.match(panel, /<option value="message">\{tr\("Messages"\)\}<\/option>/);
  assert.match(panel, /<option value="user">\{tr\("Your messages"\)\}<\/option>/);
  assert.match(panel, /<option value="assistant">\{tr\("Assistant replies"\)\}<\/option>/);
  assert.match(panel, /tr\("No result with these filters"\)/);
  assert.match(panel, /tr\("Reset filters"\)/);
  assert.match(css, /\.chat-conversations-search-filters \{/);
  assert.match(css, /\.chat-conversations-search-filter select \{/);
  assert.match(catalog, /"Filter search results": "Filtrer les résultats"/);
  assert.match(catalog, /"Titles": "Titres"/);
  assert.match(catalog, /"Assistant replies": "Réponses de l’assistant"/);
  assert.match(catalog, /"No result with these filters": "Aucun résultat avec ces filtres"/);
});
