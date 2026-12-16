/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * Any third-party Markdown file can be imported: a conversation with role
 * headings and no metadata, or a plain document with headings, lists, code
 * blocks and quotes. Unreadable files explain why they are refused.
 */

"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.resolve(__dirname, "..", "..");
const read = (...parts) => fs.readFileSync(path.join(root, ...parts), "utf8");
const load = () => import("../../app/frontend/src/utils/conversationImport.mjs");

const THIRD_PARTY = `# Notes de cours

## Utilisateur

Peux-tu expliquer ce code ?

- point un
- point deux

> Citation importante

\`\`\`js
const x = 1;
console.log(x);
\`\`\`

## Assistant

Oui, voici les étapes.

1. Premier pas
2. Deuxième pas

> Réponse citée

\`\`\`text
ligne 1

ligne 2
\`\`\`
`;

test("a third-party conversation with French role headings and no metadata preserves Markdown", async () => {
  const { parseConversationMarkdown } = await load();
  const now = Date.parse("2026-12-16T09:00:00Z");
  const parsed = parseConversationMarkdown(THIRD_PARTY, { fallbackTitle: "notes.md", now });
  assert.equal(parsed.ok, true, parsed.error);
  const { conversation } = parsed;
  assert.equal(conversation.title, "Notes de cours");
  assert.equal(conversation.model, "");
  assert.equal(conversation.createdAt, new Date(now).toISOString(), "no date metadata: now is used");
  assert.deepEqual(conversation.messages.map((message) => message.role), ["user", "assistant"]);
  assert.deepEqual(parsed.warnings, []);
  const [user, assistant] = conversation.messages;
  assert.equal(user.timestamp, undefined);
  assert.equal(assistant.generationStats, undefined);
  assert.match(user.content, /Peux-tu expliquer ce code \?/);
  assert.match(user.content, /- point un\n- point deux/);
  assert.match(user.content, /> Citation importante/);
  assert.match(user.content, /```js\nconst x = 1;\nconsole\.log\(x\);\n```/);
  assert.match(assistant.content, /1\. Premier pas\n2\. Deuxième pas/);
  assert.match(assistant.content, /> Réponse citée/);
  assert.match(assistant.content, /```text\nligne 1\n\nligne 2\n```/);
});

test("a plain Markdown document without speaker labels becomes one user message", async () => {
  const { parseConversationMarkdown } = await load();
  const document = `# Guide rapide

Intro avec **gras**.

- Étape 1
- Étape 2

> Attention à ce détail.

\`\`\`bash
echo ok
\`\`\`
`;
  const parsed = parseConversationMarkdown(document, { fallbackTitle: "guide.md" });
  assert.equal(parsed.ok, true, parsed.error);
  assert.equal(parsed.conversation.title, "Guide rapide");
  assert.equal(parsed.conversation.messages.length, 1);
  assert.equal(parsed.conversation.messages[0].role, "user");
  assert.match(parsed.conversation.messages[0].content, /Intro avec \*\*gras\*\*/);
  assert.match(parsed.conversation.messages[0].content, /- Étape 1\n- Étape 2/);
  assert.match(parsed.conversation.messages[0].content, /> Attention à ce détail\./);
  assert.match(parsed.conversation.messages[0].content, /```bash\necho ok\n```/);
  assert.doesNotMatch(parsed.conversation.messages[0].content, /^# Guide rapide/);
  assert.match(parsed.warnings[0], /No speaker labels/);

  const noHeading = parseConversationMarkdown("Juste deux lignes.\n\n- une liste", { fallbackTitle: "notes-perso.md" });
  assert.equal(noHeading.ok, true, noHeading.error);
  assert.equal(noHeading.conversation.title, "notes-perso");
  assert.equal(noHeading.conversation.messages[0].content, "Juste deux lignes.\n\n- une liste");
});

test("an unreadable file says why: binary, empty or title only", async () => {
  const { parseConversationMarkdown } = await load();
  const binary = parseConversationMarkdown("# Broken\n\n\u0000\u0001\u0002\u0007not text");
  assert.equal(binary.ok, false);
  assert.match(binary.error, /not readable text/);
  const tooManyReplacements = parseConversationMarkdown("# Broken\n\n" + "\uFFFD".repeat(20));
  assert.equal(tooManyReplacements.ok, false);
  assert.match(tooManyReplacements.error, /not readable text/);
  assert.deepEqual(parseConversationMarkdown(" \n\t"), { ok: false, error: "The file is empty." });
  const titleOnly = parseConversationMarkdown("# Seul un titre\n\n");
  assert.equal(titleOnly.ok, false);
  assert.match(titleOnly.error, /no text to import/);
});

test("the import preview shows the permanent instruction and the read error in French", () => {
  const panel = read("app", "frontend", "src", "components", "ConversationPanel.jsx");
  const catalog = read("app", "frontend", "src", "i18n", "catalog.mjs");
  assert.match(panel, /chat-import-system/);
  assert.match(panel, /importPreview\.conversation\.chatSettings\?\.systemPrompt/);
  assert.match(panel, /detail: err\.message \|\| String\(err\)/);
  assert.match(panel, /importPreview\.detail/);
  assert.match(panel, /raw\s*\n\s*\.replace\(\/\\r\\n\?\/g, "\\n"\)/, "the preview keeps Markdown line breaks");
  const css = read("app", "frontend", "src", "App.css");
  assert.match(css, /\.chat-import-message p \{[\s\S]{0,220}white-space: pre-wrap;/, "import preview paragraphs show lists, quotes and code on separate lines");
  assert.match(catalog, /"The file is not readable text\. Choose a UTF-8 Markdown file\.": "Le fichier n’est pas du texte lisible\. Choisissez un fichier Markdown UTF-8\."/);
  assert.match(catalog, /"The file could not be read\.": "Le fichier n’a pas pu être lu\."/);
  assert.match(catalog, /"The file has no text to import\.": "Le fichier ne contient aucun texte à importer\."/);
  assert.match(catalog, /"No speaker labels were found: the file is imported as one message\.":/);
});
