/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * The permanent instruction belongs to one conversation: it is saved with it,
 * sent with every request and visible in each export. Importing the Markdown
 * brings the instruction back.
 */

"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.resolve(__dirname, "..", "..");
const read = (...parts) => fs.readFileSync(path.join(root, ...parts), "utf8");
const loadFront = () => import("../../app/frontend/src/utils/chatExport.mjs");
const serverExport = require("../server/chat-export.cjs");

const PROMPT = "Réponds toujours en français.\nGarde le code intact.";

test("Markdown, HTML and clipboard exports show the permanent instruction", async () => {
  const { buildConversationMarkdown, buildConversationHtml, buildConversationClipboard } = await loadFront();
  const messages = [
    { role: "user", content: "Bonjour" },
    { role: "assistant", content: "Salut." },
  ];
  const markdown = buildConversationMarkdown(messages, {
    title: "Consigne",
    exportedAt: new Date("2026-12-16T10:00:00Z"),
    systemPrompt: PROMPT,
  });
  assert.match(markdown, /\*\*Permanent instruction:\*\*/);
  assert.match(markdown, /> Réponds toujours en français\.\n> Garde le code intact\./);
  assert.ok(markdown.indexOf("> Garde le code intact.") < markdown.indexOf("## User"), "instruction comes before the messages");

  const plain = buildConversationMarkdown(messages, { title: "Sans consigne", exportedAt: new Date("2026-12-16T10:00:00Z") });
  assert.doesNotMatch(plain, /Permanent instruction/);

  const html = buildConversationHtml(messages, { title: "Consigne", systemPrompt: "Sois <bref> & précis." });
  assert.match(html, /<section class="permanent-instruction">/);
  assert.match(html, /<div class="role">Permanent instruction<\/div>/);
  assert.match(html, /Sois &lt;bref&gt; &amp; précis\./);
  assert.doesNotMatch(html, /<bref>/);
  assert.doesNotMatch(buildConversationHtml(messages, { title: "Sans" }), /<section class="permanent-instruction">/);

  const clipboard = buildConversationClipboard({
    title: "Consigne",
    messages,
    chatSettings: { systemPrompt: PROMPT },
  });
  assert.match(clipboard, /Permanent instruction:\nRéponds toujours en français\.\nGarde le code intact\./);
  assert.doesNotMatch(buildConversationClipboard({ title: "Sans", messages }), /Permanent instruction/);
});

test("the server Markdown and text exports carry the instruction and Markdown import restores it", async () => {
  const { parseConversationMarkdown } = await import("../../app/frontend/src/utils/conversationImport.mjs");
  const conversation = {
    id: "chat_prompt",
    title: "Consigne serveur",
    model: "qwen2.5-0.5b.gguf",
    chatSettings: { systemPrompt: PROMPT, temperature: 0.7, topP: 0.95, maxTokens: 1024, model: "" },
    messages: [
      { role: "user", content: "Bonjour" },
      { role: "assistant", content: "Salut." },
    ],
  };
  const markdown = serverExport.buildConversationMarkdown(conversation, { exportedAt: new Date("2026-12-16T10:00:00Z") });
  assert.match(markdown, /\*\*Permanent instruction:\*\*/);
  assert.match(markdown, /> Réponds toujours en français\.\n> Garde le code intact\./);
  const text = serverExport.buildConversationText(conversation, { exportedAt: new Date("2026-12-16T10:00:00Z") });
  assert.match(text, /Permanent instruction: Réponds toujours en français\./);
  const json = JSON.parse(serverExport.buildConversationJson(conversation));
  assert.equal(json.conversation.chatSettings.systemPrompt, PROMPT);

  const parsed = parseConversationMarkdown(markdown);
  assert.equal(parsed.ok, true, parsed.error);
  assert.equal(parsed.conversation.title, "Consigne serveur");
  assert.equal(parsed.conversation.messages.length, 2, "the instruction block does not become a message");
  assert.equal(parsed.conversation.chatSettings.systemPrompt, PROMPT);
  assert.equal(parsed.conversation.messages[0].content, "Bonjour");
  assert.equal(parsed.conversation.messages[1].content, "Salut.");

  const serverWithout = serverExport.buildConversationMarkdown({ ...conversation, chatSettings: {} });
  assert.doesNotMatch(serverWithout, /Permanent instruction/);
});

test("the settings field is labelled Consigne permanente, sent with each request and kept on import", () => {
  const chat = read("app", "frontend", "src", "components", "TextChat.jsx");
  const catalog = read("app", "frontend", "src", "i18n", "catalog.mjs");
  assert.match(chat, /htmlFor="chat-system-prompt">\{tr\("Permanent instruction"\)\}/);
  assert.match(chat, /id="chat-system-prompt"/);
  assert.match(chat, /applyChatSettings\(\{ systemPrompt: event\.target\.value \}\)/);
  assert.match(chat, /resolveSystemPrompt\(chatSettings, textSettings\?\.systemPrompt\)/);
  assert.match(chat, /buildChatRequestMessages\(\{[\s\S]*?systemPrompt: combinedSystemPrompt/);
  assert.match(chat, /systemPrompt: effectiveExportInstruction\(readExportImportInstruction\(\), chatSettingsRef\.current\.systemPrompt\)/, "HTML export shows the instruction");
  assert.match(chat, /chatSettings: sanitizeChatSettings\(chatSettingsRef\.current\),\n    \};/, "Markdown export sends the current instruction to the server export");
  assert.match(chat, /const importedSettings = imported\.chatSettings \? sanitizeChatSettings\(imported\.chatSettings\) : null;/);
  assert.match(chat, /saveConversationState\(id, imported\.messages, imported\.model \|\| "", title, importedSettings\)/);
  assert.match(catalog, /"Permanent instruction": "Consigne permanente"/);
  assert.match(catalog, /"Saved with this conversation\. It is sent with every message and shown in the export\.":/);
});
