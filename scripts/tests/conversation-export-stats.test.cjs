/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * Markdown and plain-text exports from the conversation list must keep the
 * model and the statistics of every answer, and the list needs a clear empty
 * state when no conversation exists.
 */

"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");

const {
  buildConversationMarkdown,
  buildConversationText,
  saveConversationExport,
} = require("../server/chat-export.cjs");

const CONVERSATION = {
  id: "chat_stats",
  title: "Long test",
  model: "qwen2.5-0.5b.gguf",
  timestamp: "2026-12-16T09:00:00.000Z",
  messages: [
    { role: "user", timestamp: "2026-12-16T09:00:01.000Z", content: "Question ?" },
    {
      role: "assistant",
      timestamp: "2026-12-16T09:00:02.000Z",
      content: "Réponse complète.",
      generationStats: {
        status: "complete",
        tokens: 87,
        tokensPerSecond: 12.345,
        firstTokenMs: 190,
        seconds: 7.1,
        finishReason: "stop",
      },
    },
    {
      role: "assistant",
      timestamp: "2026-12-16T09:01:02.000Z",
      model: "smollm2-360m.gguf",
      content: "Réponse arrêtée.",
      generationStats: {
        status: "stopped",
        tokens: 12,
        tokensPerSecond: 9.5,
        firstTokenMs: 150,
        seconds: 1.25,
      },
    },
  ],
};

test("Markdown export includes the model and stats of every answer", () => {
  const markdown = buildConversationMarkdown(CONVERSATION, { exportedAt: new Date("2026-12-16T10:00:00Z") });
  assert.match(markdown, /\*\*Model used:\*\* qwen2\.5-0\.5b\.gguf/);
  assert.match(markdown, /_Stats: Model qwen2\.5-0\.5b\.gguf · Completed · 87 tokens · 12\.35 tok\/s · First token 190 ms · Duration 7\.1 s_/);
  assert.match(markdown, /_Model: smollm2-360m\.gguf_/);
  assert.match(markdown, /_Stats: Stopped · 12 tokens · 9\.5 tok\/s · First token 150 ms · Duration 1\.25 s_/);
});

test("plain-text export is readable and keeps model and stats per answer", () => {
  const text = buildConversationText(CONVERSATION, { exportedAt: new Date("2026-12-16T10:00:00Z") });
  assert.match(text, /^Long test\n=/);
  assert.match(text, /Model used: qwen2\.5-0\.5b\.gguf/);
  assert.match(text, /USER — 2026-12-16T09:00:01\.000Z\n\nQuestion \?/);
  assert.match(text, /ASSISTANT — 2026-12-16T09:00:02\.000Z\nModel: qwen2\.5-0\.5b\.gguf\nStats: Completed · 87 tokens · 12\.35 tok\/s · First token 190 ms · Duration 7\.1 s\n\nRéponse complète\./);
  assert.match(text, /ASSISTANT — 2026-12-16T09:01:02\.000Z\nModel: smollm2-360m\.gguf\nStats: Stopped · 12 tokens/);
});

test("saving a plain-text export writes a .txt file with the same content", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "studio-txt-export-"));
  try {
    const saved = saveConversationExport(dir, CONVERSATION, "txt", { exportedAt: new Date("2026-12-16T10:00:00Z") });
    assert.equal(saved.format, "txt");
    assert.equal(saved.filename, "Long-test-2026-12-16.txt");
    assert.equal(fs.existsSync(saved.path), true);
    assert.equal(fs.readFileSync(saved.path, "utf8"), saved.content);
    assert.match(saved.content, /Stats: Completed · 87 tokens/);
    const textAlias = saveConversationExport(dir, CONVERSATION, "text", { exportedAt: new Date("2026-12-16T10:00:00Z") });
    assert.equal(textAlias.format, "txt");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("the conversation list offers Markdown and plain-text exports and a clear empty state", () => {
  const panel = fs.readFileSync(
    path.resolve(__dirname, "..", "..", "app", "frontend", "src", "components", "ConversationPanel.jsx"),
    "utf8",
  );
  const chat = fs.readFileSync(
    path.resolve(__dirname, "..", "..", "app", "frontend", "src", "components", "TextChat.jsx"),
    "utf8",
  );
  const catalog = fs.readFileSync(
    path.resolve(__dirname, "..", "..", "app", "frontend", "src", "i18n", "catalog.mjs"),
    "utf8",
  );
  assert.match(panel, /onExport\?\.\(row\.id, "md"\)/);
  assert.match(panel, /onExport\?\.\(row\.id, "txt"\)/);
  assert.match(panel, /tr\("Export Markdown"\)/);
  assert.match(panel, /tr\("Export plain text"\)/);
  assert.match(panel, /conversations\.length === 0 && !query\.trim\(\)/);
  assert.match(panel, /tr\("No conversations yet"\)/);
  assert.match(panel, /tr\("Start a new conversation to see it here\."\)/);
  assert.match(chat, /const exportSavedConversation = useCallback\(async \(id, format = "md"\) => \{/);
  assert.match(chat, /exportLlmConversation\(\{ conversation: saved, id, format, instruction: readExportImportInstruction\(\) \}\)/);
  assert.match(chat, /onExport=\{exportSavedConversation\}/);
  assert.match(chat, /format === "txt" \? "text\/plain;charset=utf-8"/);
  assert.match(chat, /tr\("Plain text \(\.txt\)"\)/);
  assert.match(catalog, /"Export plain text": "Exporter en texte brut"/);
  assert.match(catalog, /"Plain text \(\.txt\)": "Texte brut \(\.txt\)"/);
  assert.match(catalog, /"No conversations yet": "Aucune conversation"/);
});
