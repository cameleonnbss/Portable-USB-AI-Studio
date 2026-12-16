/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * Import a conversation from a Markdown file exported earlier: preview first,
 * then validate. The parser keeps roles, reasoning, stats, sources and code.
 */

"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.resolve(__dirname, "..", "..");
const read = (...parts) => fs.readFileSync(path.join(root, ...parts), "utf8");
const load = () => import("../../app/frontend/src/utils/conversationImport.mjs");

const SERVER_EXPORT = `# Recette importée

- **Date:** 2026-12-15T10:00:00.000Z
- **Model used:** qwen2.5-0.5b.gguf
- **Messages:** 3
- **Exported:** 2026-12-15T11:00:00.000Z

---

## User

_Date: 2026-12-15T10:00:01.000Z_

Bonjour, explique le tri.

## Assistant

_Date: 2026-12-15T10:00:02.000Z_
_Model: qwen2.5-0.5b.gguf_
_Stats: Completed · 12 tokens · 20 tok/s · First token 80 ms · Duration 0.6 s_

<details>
<summary>Thinking</summary>

Je réfléchis au tri.

</details>

On trie par date, titre ou taille.

### Sources

- [Docs](https://example.com/docs)
- Une note sans lien

## User

_Date: 2026-12-15T10:00:03.000Z_

\`\`\`md
## Assistant
Ce titre est dans un bloc de code.
\`\`\`
`;

test("a server Markdown export comes back with its roles, stats, thinking, sources and code", async () => {
  const { parseConversationMarkdown } = await load();
  const parsed = parseConversationMarkdown(SERVER_EXPORT, { now: Date.parse("2026-12-16T08:00:00Z") });
  assert.equal(parsed.ok, true, parsed.error);
  const { conversation } = parsed;
  assert.equal(conversation.title, "Recette importée");
  assert.equal(conversation.model, "qwen2.5-0.5b.gguf");
  assert.equal(conversation.createdAt, "2026-12-15T10:00:00.000Z");
  assert.equal(conversation.messages.length, 3, "a role heading inside a code block does not split the message");
  assert.deepEqual(conversation.messages.map((message) => message.role), ["user", "assistant", "user"]);
  assert.equal(conversation.messages[0].content, "Bonjour, explique le tri.");
  const assistant = conversation.messages[1];
  assert.equal(assistant.content, "On trie par date, titre ou taille.");
  assert.equal(assistant.reasoning, "Je réfléchis au tri.");
  assert.equal(assistant.model, "qwen2.5-0.5b.gguf");
  assert.equal(assistant.generationStats.status, "complete");
  assert.equal(assistant.generationStats.tokens, 12);
  assert.equal(assistant.generationStats.tokensPerSecond, 20);
  assert.equal(assistant.generationStats.firstTokenMs, 80);
  assert.equal(assistant.generationStats.seconds, 0.6);
  assert.equal(assistant.webSources.length, 2);
  assert.equal(assistant.webSources[0].url, "https://example.com/docs");
  assert.equal(assistant.webSources[1].title, "Une note sans lien");
  assert.ok(conversation.messages[2].content.includes("## Assistant\nCe titre est dans un bloc de code."));
  assert.equal(conversation.messages[2].timestamp, "2026-12-15T10:00:03.000Z");
});

test("a browser Markdown export imported and exported again keeps its text", async () => {
  const { parseConversationMarkdown } = await load();
  const { buildConversationMarkdown } = await import("../../app/frontend/src/utils/chatExport.mjs");
  const markdown = buildConversationMarkdown([
    { role: "user", content: "Une question" },
    {
      role: "assistant",
      content: "Une réponse.\n\n```js\nconst ok = true;\n```",
      reasoning: "Mon raisonnement.",
      webSources: [{ title: "Page", url: "https://example.org/page" }],
    },
  ], { title: "Export navigateur", exportedAt: new Date("2026-12-15T12:00:00Z") });
  const parsed = parseConversationMarkdown(markdown, { fallbackTitle: "fichier.md" });
  assert.equal(parsed.ok, true, parsed.error);
  assert.equal(parsed.conversation.title, "Export navigateur");
  assert.equal(parsed.conversation.messages.length, 2);
  assert.equal(parsed.conversation.messages[1].reasoning, "Mon raisonnement.");
  assert.match(parsed.conversation.messages[1].content, /```js\nconst ok = true;\n```/);
  assert.equal(parsed.conversation.messages[1].webSources[0].url, "https://example.org/page");
});

test("placeholders, errors, attachments and fallback title are handled without crashing", async () => {
  const { parseConversationMarkdown } = await load();
  const markdown = `# Notes

## User

_Date: 2026-12-15T10:00:00Z_

**Attachments:**

- notes.txt
- image.png

_No text._

## Assistant

_Error: Model stopped_

## User

Question avec fichier`;
  const parsed = parseConversationMarkdown(markdown, { fallbackTitle: "mon-export.md" });
  assert.equal(parsed.ok, true, parsed.error);
  assert.equal(parsed.conversation.messages[0].content, "");
  assert.equal(parsed.conversation.messages[1].content, "");
  assert.equal(parsed.conversation.messages[1].error, "Model stopped");
  assert.equal(parsed.conversation.messages[2].content, "Question avec fichier");
  assert.equal(parsed.warnings.length, 1);
  assert.match(parsed.warnings[0], /Attachments/);

  const noTitle = "## User\n\nBonjour";
  assert.equal(parseConversationMarkdown(noTitle, { fallbackTitle: "mon-export.md" }).conversation.title, "mon-export");
});

test("empty files, multi-conversation files and files without messages are refused", async () => {
  const { parseConversationMarkdown } = await load();
  assert.deepEqual(parseConversationMarkdown("   "), { ok: false, error: "The file is empty." });
  assert.equal(parseConversationMarkdown("# All conversations\n\n## Chat\n\n### User\n\nHi").ok, false);
  assert.match(parseConversationMarkdown("# All conversations\n\n## Chat\n\n### User\n\nHi").error, /several conversations/);
  const plain = parseConversationMarkdown("# A simple note\n\nNothing to import here.");
  assert.equal(plain.ok, true, "a plain Markdown note is now accepted as one message");
  assert.equal(plain.conversation.title, "A simple note");
  assert.equal(plain.conversation.messages.length, 1);
  assert.match(plain.conversation.messages[0].content, /Nothing to import here/);
  assert.match(plain.warnings[0], /one message/);
  const titleOnly = parseConversationMarkdown("# Only a title\n\n");
  assert.equal(titleOnly.ok, false);
  assert.match(titleOnly.error, /no text to import/);
  const binary = parseConversationMarkdown("# Broken\n\n\u0000\u0001\u0002not text");
  assert.equal(binary.ok, false);
  assert.match(binary.error, /not readable text/);
});

test("the conversation drawer previews an imported Markdown file before validation", () => {
  const panel = read("app", "frontend", "src", "components", "ConversationPanel.jsx");
  const chat = read("app", "frontend", "src", "components", "TextChat.jsx");
  const catalog = read("app", "frontend", "src", "i18n", "catalog.mjs");
  assert.match(panel, /parseConversationMarkdown/);
  assert.match(panel, /CONVERSATION_IMPORT_LIMIT_BYTES/);
  assert.match(panel, /Import a conversation from a Markdown file/);
  assert.match(panel, /Import \(\.md\)/);
  assert.match(panel, /importPreview/);
  assert.match(panel, /chat-import-preview/);
  assert.match(panel, /Preview before import/);
  assert.match(panel, /Import the conversation/);
  assert.match(panel, /onImport\?\.\(/);
  assert.match(panel, /setImportPreview\(null\);\s*onClose\?\.\(\);\s*onImport\?\.\(conversation\);/);
  assert.match(chat, /onImport=\{/);
  assert.match(chat, /saveConversationState\(id,/, "the imported conversation is saved as a new thread");
  assert.match(catalog, /"Preview before import":/);
  assert.match(catalog, /"Import the conversation":/);
});
