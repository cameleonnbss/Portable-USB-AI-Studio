/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * Three messages, known lengths: the panel and the JSON export must agree on
 * the count, the approximate token count and the summed generation time.
 */

const assert = require("node:assert/strict");
const test = require("node:test");

test("three messages give the same counts in the panel and in the JSON export", async () => {
  const { conversationStats } = require("../server/conversation-stats.cjs");
  const { buildConversationJson } = require("../server/chat-export.cjs");
  const frontend = await import("../../app/frontend/src/utils/conversationStats.mjs");

  const conversation = {
    id: "chat_stats",
    title: "Counting",
    model: "tiny-local.gguf",
    timestamp: 1700000000000,
    messages: [
      { role: "user", content: "Hello" },                                        // 5 characters
      { role: "assistant", content: "Hi there friend", generationStats: { seconds: 2.5 } }, // 15
      { role: "user", content: "Bonjour" },                                      // 7
    ],
  };

  const expected = { messages: 3, tokens: 7, durationSeconds: 2.5, model: "tiny-local.gguf" };
  assert.deepEqual(conversationStats(conversation), expected);
  assert.deepEqual(frontend.conversationStats(conversation), expected, "the panel uses the same rule");

  const exported = JSON.parse(buildConversationJson(conversation, { exportedAt: new Date("2026-12-14T10:00:00Z") }));
  assert.deepEqual(exported.stats, expected);
  assert.equal(exported.conversation.messages.length, 3);
  assert.equal(exported.conversation.messages[1].role, "assistant");
  assert.equal(exported.stats.model, "tiny-local.gguf");
});
