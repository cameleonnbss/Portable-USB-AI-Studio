/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * A reply started from a search result stays in the same conversation and
 * carries the found message into the request sent to the model.
 */

"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.resolve(__dirname, "..", "..");
const read = (...parts) => fs.readFileSync(path.join(root, ...parts), "utf8");
const load = () => import("../../app/frontend/src/utils/conversationReply.mjs");

test("a search hit becomes a reply context with the found message and its position", async () => {
  const { buildReplyContext } = await load();
  const conversation = {
    id: "chat_thread",
    title: "Long thread",
    messages: [
      { role: "user", content: "First question" },
      { role: "assistant", content: "  The   matching\nanswer about gardens.  " },
    ],
  };
  const context = buildReplyContext(conversation, 1);
  assert.equal(context.conversationId, "chat_thread");
  assert.equal(context.messageIndex, 1);
  assert.equal(context.role, "assistant");
  assert.equal(context.excerpt, "The matching answer about gardens.");
  assert.equal(context.text, "The   matching\nanswer about gardens.");
  assert.equal(buildReplyContext(conversation, 9), null, "a missing message has no context");
  assert.equal(buildReplyContext({ id: "x", messages: [{ role: "user", content: "   " }] }, 0), null);
});

test("the request instruction keeps the found message and forbids starting over", async () => {
  const { buildReplyPromptContext, REPLY_CONTEXT_MAX_CHARS } = await load();
  const longText = "mot ".repeat(700).trim();
  const instruction = buildReplyPromptContext({
    conversationId: "chat_thread",
    messageIndex: 4,
    role: "user",
    excerpt: "short",
    text: longText,
  });
  assert.match(instruction, /existing conversation/i);
  assert.match(instruction, /message 5/);
  assert.match(instruction, /earlier user message/i);
  assert.match(instruction, /Do not restart the conversation from zero/);
  assert.ok(instruction.includes(longText.slice(0, REPLY_CONTEXT_MAX_CHARS)), "the message is really included");
  assert.ok(instruction.length < longText.length + 300, "the context stays bounded");
  assert.equal(buildReplyPromptContext(null), "");
});

test("the conversation drawer offers a reply action only on search passages", () => {
  const panel = read("app", "frontend", "src", "components", "ConversationPanel.jsx");
  const chat = read("app", "frontend", "src", "components", "TextChat.jsx");
  assert.match(panel, /onReply/);
  assert.match(panel, /row\.passage && row\.messageIndex != null/);
  assert.match(panel, /chat-conversation-reply/);
  assert.match(panel, /tr\("Reply"\)/);
  assert.match(chat, /buildReplyContext/);
  assert.match(chat, /setReplyContext\(/);
  assert.match(chat, /chat-reply-context/);
  assert.match(chat, /replyTo:\s*\{/, "the sent message keeps the quoted excerpt");
  assert.match(chat, /buildReplyPromptContext\(replyForSend\)/, "the model receives the found message");
  assert.match(chat, /onReply=\{/, "the panel is wired to the same conversation");
});
