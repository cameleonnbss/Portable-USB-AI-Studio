/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const load = () => import("../../app/frontend/src/utils/chatExport.mjs");

test("the export keeps roles as headings", async () => {
  const { buildConversationMarkdown } = await load();
  const markdown = buildConversationMarkdown([
    { role: "user", content: "Hello" },
    { role: "assistant", content: "Hi there" },
  ], { title: "Greeting", exportedAt: new Date("2026-12-11T10:00:00Z") });
  assert.match(markdown, /^# Greeting$/m);
  assert.match(markdown, /^## User$/m);
  assert.match(markdown, /^## Assistant$/m);
  assert.match(markdown, /Hello/);
  assert.match(markdown, /Hi there/);
});

test("the export keeps fenced code blocks exactly", async () => {
  const { buildConversationMarkdown } = await load();
  const code = "```js\nconst x = 1;\nconsole.log(x);\n```";
  const markdown = buildConversationMarkdown([
    { role: "assistant", content: `Here is the fix:\n\n${code}\n\nIt runs.` },
  ], { title: "Code", exportedAt: new Date("2026-12-11T10:00:00Z") });
  assert.ok(markdown.includes(code), markdown);
  assert.match(markdown, /Here is the fix:/);
});

test("the export writes thinking in a details block and sources as links", async () => {
  const { buildConversationMarkdown } = await load();
  const markdown = buildConversationMarkdown([
    {
      role: "assistant",
      content: "The answer.",
      reasoning: "Step one, step two.",
      webSources: [{ index: 1, title: "Docs", url: "https://example.com/docs" }],
    },
  ], {
    title: "Reasoning",
    exportedAt: new Date("2026-12-11T10:00:00Z"),
    process: (message) => ({ content: message.content, reasoning: message.reasoning }),
  });
  assert.match(markdown, /<details>/);
  assert.match(markdown, /<summary>Thinking<\/summary>/);
  assert.match(markdown, /Step one, step two\./);
  assert.match(markdown, /### Sources/);
  assert.match(markdown, /\[Docs\]\(https:\/\/example\.com\/docs\)/);
});

test("the export handles attachment content and errors", async () => {
  const { buildConversationMarkdown } = await load();
  const markdown = buildConversationMarkdown([
    {
      role: "user",
      content: [{ type: "text", text: "What is this?" }, { type: "image_url", image_url: { url: "data:image/png;base64,xx" } }],
      attachments: [{ name: "atlas-notes.md", type: "document", sizeBytes: 128, truncated: false }],
    },
    { role: "assistant", content: "", error: "Model stopped" },
  ], { title: "Attachments", exportedAt: new Date("2026-12-11T10:00:00Z") });
  assert.match(markdown, /What is this\?/);
  assert.match(markdown, /\[Attached image\]/);
  assert.match(markdown, /\*\*Attachments:\*\*/);
  assert.match(markdown, /atlas-notes\.md/);
  assert.match(markdown, /_Error: Model stopped_/);
});

test("the filename is safe and dated", async () => {
  const { conversationFilename } = await load();
  assert.equal(conversationFilename("My chat / 2026", new Date("2026-12-11T10:00:00Z")), "My-chat-2026-2026-12-11.md");
  assert.equal(conversationFilename("", new Date("2026-12-11T10:00:00Z")), "conversation-2026-12-11.md");
  assert.equal(conversationFilename("../../etc/passwd", new Date("2026-12-11T10:00:00Z")), "etc-passwd-2026-12-11.md");
});
