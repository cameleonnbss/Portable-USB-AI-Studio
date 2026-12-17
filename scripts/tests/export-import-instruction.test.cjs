/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * One permanent instruction for exports and imports: set in the conversation
 * drawer, saved in this browser, used by every export and given to imports.
 */

"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");

const root = path.resolve(__dirname, "..", "..");
const read = (...parts) => fs.readFileSync(path.join(root, ...parts), "utf8");
const load = () => import("../../app/frontend/src/utils/exportImportInstruction.mjs");
const serverExport = require("../server/chat-export.cjs");

function memoryStorage() {
  const data = new Map();
  return {
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => data.set(key, String(value)),
    removeItem: (key) => data.delete(key),
  };
}

test("the export/import instruction is stored in this browser and bounded", async () => {
  const {
    EXPORT_IMPORT_INSTRUCTION_KEY,
    EXPORT_IMPORT_INSTRUCTION_MAX,
    readExportImportInstruction,
    writeExportImportInstruction,
    sanitizeExportImportInstruction,
  } = await load();
  const store = memoryStorage();
  assert.equal(readExportImportInstruction(store), "");
  writeExportImportInstruction("Réponds en français.\r\nGarde le code.", store);
  assert.equal(readExportImportInstruction(store), "Réponds en français.\nGarde le code.");
  assert.equal(store.getItem(EXPORT_IMPORT_INSTRUCTION_KEY), "Réponds en français.\nGarde le code.");
  writeExportImportInstruction("   ", store);
  assert.equal(store.getItem(EXPORT_IMPORT_INSTRUCTION_KEY), null, "an empty instruction clears the setting");
  const long = sanitizeExportImportInstruction("x".repeat(EXPORT_IMPORT_INSTRUCTION_MAX + 50));
  assert.equal(long.length, EXPORT_IMPORT_INSTRUCTION_MAX);
});

test("the configured instruction wins for exports and is applied to imports", async () => {
  const { effectiveExportInstruction, withExportInstruction, applyImportInstruction } = await load();
  assert.equal(effectiveExportInstruction("Consigne globale", "Consigne locale"), "Consigne globale");
  assert.equal(effectiveExportInstruction("", "Consigne locale"), "Consigne locale");
  assert.equal(effectiveExportInstruction("  ", ""), "");

  const conversation = { title: "Chat", chatSettings: { systemPrompt: "Locale", temperature: 0.7 }, messages: [] };
  const exported = withExportInstruction(conversation, "Globale");
  assert.equal(exported.chatSettings.systemPrompt, "Globale");
  assert.equal(exported.chatSettings.temperature, 0.7);
  assert.equal(conversation.chatSettings.systemPrompt, "Locale", "the original conversation is not changed");
  assert.equal(withExportInstruction({ title: "Sans" }, "Globale").chatSettings.systemPrompt, "Globale");
  const keep = { title: "Locale", chatSettings: { systemPrompt: "Locale" } };
  assert.equal(withExportInstruction(keep, "").chatSettings.systemPrompt, "Locale");

  const imported = applyImportInstruction({ title: "Import", messages: [] }, "Globale");
  assert.equal(imported.chatSettings.systemPrompt, "Globale");
  const importedEmpty = { title: "Import", chatSettings: { systemPrompt: "Du fichier" }, messages: [] };
  assert.equal(applyImportInstruction(importedEmpty, "").chatSettings.systemPrompt, "Du fichier");
  assert.equal(applyImportInstruction(importedEmpty, "Globale").chatSettings.systemPrompt, "Globale");
});

test("server exports apply the export/import instruction to Markdown, text, JSON and all-conversations files", () => {
  const conversation = {
    id: "chat_global",
    title: "Export global",
    model: "qwen2.5-0.5b.gguf",
    chatSettings: { systemPrompt: "Consigne locale" },
    messages: [
      { role: "user", content: "Bonjour" },
      { role: "assistant", content: "Salut." },
    ],
  };
  const exportedAt = new Date("2026-12-17T10:00:00Z");
  const markdown = serverExport.buildConversationMarkdown(conversation, { exportedAt, permanentInstruction: "Consigne globale" });
  assert.match(markdown, /Permanent instruction:\*\*\n\n> Consigne globale/);
  assert.doesNotMatch(markdown, /Consigne locale/);
  const text = serverExport.buildConversationText(conversation, { exportedAt, permanentInstruction: "Consigne globale" });
  assert.match(text, /Permanent instruction: Consigne globale/);
  const json = JSON.parse(serverExport.buildConversationJson(conversation, { exportedAt, permanentInstruction: "Consigne globale" }));
  assert.equal(json.conversation.chatSettings.systemPrompt, "Consigne globale");
  const all = serverExport.buildAllConversationsMarkdown([conversation], { exportedAt, permanentInstruction: "Consigne globale" });
  assert.match(all, /> Consigne globale/);
  assert.doesNotMatch(all, /Consigne locale/);

  const withoutSetting = serverExport.buildConversationMarkdown(conversation, { exportedAt });
  assert.match(withoutSetting, /> Consigne locale/, "an empty setting keeps the conversation instruction");

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "studio-export-instruction-"));
  try {
    const saved = serverExport.saveConversationExport(dir, conversation, "md", { exportedAt, permanentInstruction: "Consigne globale" });
    assert.match(saved.content, /> Consigne globale/);
    const savedJson = serverExport.saveConversationExport(dir, conversation, "json", { exportedAt, permanentInstruction: "Consigne globale" });
    assert.equal(JSON.parse(savedJson.content).conversation.chatSettings.systemPrompt, "Consigne globale");
    const allSaved = serverExport.saveAllConversationsExport(dir, [conversation], { exportedAt, permanentInstruction: "Consigne globale" });
    assert.equal(allSaved.count, 1);
    const allMarkdown = serverExport.saveAllConversationsMarkdownExport(dir, [conversation], { exportedAt, permanentInstruction: "Consigne globale" });
    assert.match(allMarkdown.content, /> Consigne globale/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("the conversation drawer edits the export/import instruction and the exports and imports use it", () => {
  const panel = read("app", "frontend", "src", "components", "ConversationPanel.jsx");
  const chat = read("app", "frontend", "src", "components", "TextChat.jsx");
  const api = read("app", "frontend", "src", "services", "api.js");
  const serve = read("scripts", "server", "serve.cjs");
  const css = read("app", "frontend", "src", "App.css");
  const catalog = read("app", "frontend", "src", "i18n", "catalog.mjs");

  assert.match(panel, /readExportImportInstruction/);
  assert.match(panel, /writeExportImportInstruction/);
  assert.match(panel, /applyImportInstruction\(parsed\.conversation, configuredInstruction\)/);
  assert.match(panel, /htmlFor="chat-export-import-instruction"/);
  assert.match(panel, /tr\("Permanent instruction for export and import"\)/);
  assert.match(panel, /tr\("Applied to every export and to imported conversations\. Saved in this browser\."\)/);
  assert.match(panel, /writeExportImportInstruction\(next\)/);
  assert.match(css, /\.chat-export-instruction \{/);

  assert.match(chat, /instruction: readExportImportInstruction\(\)/, "conversation exports send the instruction");
  assert.match(chat, /exportAllLlmConversationsMarkdown\(readExportImportInstruction\(\)\)/);
  assert.match(chat, /exportAllLlmConversations\(readExportImportInstruction\(\)\)/);
  assert.match(chat, /withExportInstruction\(found, readExportImportInstruction\(\)\)/);
  assert.match(chat, /effectiveExportInstruction\(readExportImportInstruction\(\), chatSettingsRef\.current\.systemPrompt\)/, "HTML export uses the instruction");
  assert.match(panel, /appliedInstruction: configuredInstruction/, "the import preview marks the export/import instruction");
  assert.match(api, /permanentInstruction: String\(instruction \|\| ""\)/);
  assert.match(serve, /chatExport\.saveConversationExport\(profileExportsDir\(requestProfile\), saved, body\.format, \{ permanentInstruction: body\.permanentInstruction \}\)/);
  assert.match(serve, /chatExport\.saveAllConversationsExport\(exportDir, conversations, \{ permanentInstruction: body\.permanentInstruction \}\)/);
  assert.match(serve, /chatExport\.saveAllConversationsMarkdownExport\(exportDir, conversations, \{ permanentInstruction: body\.permanentInstruction \}\)/);
  assert.match(catalog, /"Permanent instruction for export and import": "Consigne permanente pour l’export et l’import"/);
  assert.match(catalog, /"Applied to every export and to imported conversations\. Saved in this browser\.": "Appliquée à chaque export et aux conversations importées\. Enregistrée dans ce navigateur\."/);
});
