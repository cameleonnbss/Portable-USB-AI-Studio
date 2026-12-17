/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * The conversation list exports every saved chat in one Markdown file, and
 * copies one whole conversation with its model and answer statistics.
 */

"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");

const {
  buildAllConversationsMarkdown,
  saveAllConversationsMarkdownExport,
} = require("../server/chat-export.cjs");
const { buildConversationClipboard } = require("../../app/frontend/src/utils/chatExport.mjs");

const CONVERSATIONS = [
  {
    id: "chat_one",
    title: "First chat",
    model: "qwen2.5-0.5b.gguf",
    timestamp: "2026-12-16T09:00:00.000Z",
    messages: [
      { role: "user", content: "Question one?" },
      {
        role: "assistant",
        content: "Answer one.",
        generationStats: { status: "complete", tokens: 87, tokensPerSecond: 12.345, seconds: 7.1 },
      },
    ],
  },
  {
    id: "chat_two",
    title: "Second chat",
    timestamp: "2026-12-16T10:00:00.000Z",
    messages: [
      { role: "user", content: "Question two?" },
      {
        role: "assistant",
        model: "smollm2-360m.gguf",
        content: "Answer two.",
        generationStats: { status: "stopped", tokens: 12, tokensPerSecond: 9.5, seconds: 1.25 },
      },
    ],
  },
];

test("one Markdown file keeps every conversation, model and answer stats", () => {
  const markdown = buildAllConversationsMarkdown(CONVERSATIONS, { exportedAt: new Date("2026-12-16T11:00:00Z") });
  assert.match(markdown, /^# All conversations$/m);
  assert.match(markdown, /- \*\*Conversations:\*\* 2/);
  assert.match(markdown, /- \*\*Messages:\*\* 4/);
  assert.match(markdown, /- \*\*Models:\*\* qwen2\.5-0\.5b\.gguf, smollm2-360m\.gguf/);
  assert.match(markdown, /^## First chat$/m);
  assert.match(markdown, /^## Second chat$/m);
  assert.match(markdown, /^### User$/m);
  assert.match(markdown, /_Stats: Model qwen2\.5-0\.5b\.gguf · Completed · 87 tokens · 12\.35 tok\/s · Duration 7\.1 s_/);
  assert.match(markdown, /_Stats: Stopped · 12 tokens/);
  assert.ok(markdown.indexOf("First chat") < markdown.indexOf("Second chat"), "conversations keep their order");
});

test("the all-conversations export writes one file and never overwrites it", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "studio-all-markdown-"));
  try {
    const first = saveAllConversationsMarkdownExport(dir, CONVERSATIONS, { exportedAt: new Date("2026-12-16T11:00:00Z") });
    const second = saveAllConversationsMarkdownExport(dir, CONVERSATIONS, { exportedAt: new Date("2026-12-16T11:00:00Z") });
    assert.equal(first.filename, "All-conversations-2026-12-16.md");
    assert.equal(second.filename, "All-conversations-2026-12-16-2.md");
    assert.equal(first.count, 2);
    assert.equal(fs.readFileSync(first.path, "utf8"), first.content);
    assert.equal(fs.readFileSync(second.path, "utf8"), second.content);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("copying one conversation includes its title, model, messages and stats", () => {
  const text = buildConversationClipboard(CONVERSATIONS[0]);
  assert.match(text, /^First chat$/m);
  assert.match(text, /^Model: qwen2\.5-0\.5b\.gguf$/m);
  assert.match(text, /^Messages: 2$/m);
  assert.match(text, /^User:$/m);
  assert.match(text, /Question one\?/);
  assert.match(text, /^Stats: complete · 87 tokens · 12\.3 tok\/s · 7\.1 s$/m);
  assert.match(text, /Answer one\./);
});

test("the conversation list wires the all-export and copy buttons", () => {
  const root = path.resolve(__dirname, "..", "..");
  const panel = fs.readFileSync(path.join(root, "app", "frontend", "src", "components", "ConversationPanel.jsx"), "utf8");
  const chat = fs.readFileSync(path.join(root, "app", "frontend", "src", "components", "TextChat.jsx"), "utf8");
  const catalog = fs.readFileSync(path.join(root, "app", "frontend", "src", "i18n", "catalog.mjs"), "utf8");
  assert.match(panel, /onClick=\{onExportAll\}/);
  assert.match(panel, /tr\("Export all \(\.md\)"\)/);
  assert.match(panel, /onCopy\?\.\(row\.id\)/);
  assert.match(panel, /tr\("Copy conversation"\)/);
  assert.match(chat, /exportAllLlmConversationsMarkdown\(readExportImportInstruction\(\)\)/);
  assert.match(chat, /buildConversationClipboard\(saved\)/);
  assert.match(chat, /onExportAll=\{exportAllMarkdownFile\}/);
  assert.match(chat, /onCopy=\{copySavedConversation\}/);
  assert.match(catalog, /"Export all \(\.md\)": "Tout exporter \(\.md\)"/);
  assert.match(catalog, /"Copy conversation": "Copier la conversation"/);
});
