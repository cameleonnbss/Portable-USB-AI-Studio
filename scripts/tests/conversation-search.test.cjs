/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const load = () => import("../../app/frontend/src/utils/conversationSearch.mjs");

const chats = [
  {
    id: "a",
    title: "Morning notes",
    messages: [
      { role: "user", content: "Plan the garden." },
      { role: "assistant", content: "Plant tomatoes after the last frost." },
    ],
  },
  {
    id: "b",
    title: "Travel plan",
    messages: [
      { role: "user", content: "Find a quiet hotel in Zanzibar." },
      { role: "assistant", content: "The east coast has calm beaches." },
    ],
  },
  {
    id: "c",
    title: "Code review",
    messages: [
      { role: "user", content: [{ type: "text", text: "Why does this loop stop?" }] },
      { role: "assistant", content: "The counter is never incremented." },
    ],
  },
];

test("a content word finds only the conversation that contains it", async () => {
  const { searchConversations } = await load();
  const results = searchConversations(chats, "zanzibar");
  assert.equal(results.length, 1);
  assert.equal(results[0].conversation.id, "b");
  assert.equal(results[0].titleMatch, false);
});

test("the matching passage keeps the exact word and its context", async () => {
  const { searchConversations } = await load();
  const [result] = searchConversations(chats, "zanzibar");
  assert.equal(result.passage.match, "Zanzibar");
  assert.match(result.passage.prefix, /quiet hotel in/);
  assert.match(result.passage.suffix, /\./);
  assert.equal(result.passage.role, "user");
  assert.equal(result.passage.messageIndex, 0);
});

test("a title match does not invent a content passage", async () => {
  const { searchConversations } = await load();
  const [result] = searchConversations(chats, "travel");
  assert.equal(result.conversation.id, "b");
  assert.equal(result.titleMatch, true);
  assert.equal(result.passage, null);
});

test("array message content is searched as text", async () => {
  const { searchConversations } = await load();
  const [result] = searchConversations(chats, "counter");
  assert.equal(result.conversation.id, "c");
  assert.equal(result.passage.match, "counter");
  assert.equal(result.passage.role, "assistant");
});

test("an empty search returns every conversation without a highlight", async () => {
  const { searchConversations } = await load();
  const results = searchConversations(chats, "   ");
  assert.equal(results.length, 3);
  assert.ok(results.every((result) => result.passage === null));
});
