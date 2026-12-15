/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * One conversation, written twice: a readable Markdown file and a complete
 * JSON file. Both are saved in app/exports/ with the same content the browser
 * downloads, so a copy stays on the key even when the download folder is lost.
 */

"use strict";

const fs = require("fs");
const path = require("path");
const { writeFileAtomic } = require("./atomic-store.cjs");
const { messageText } = require("./conversation-search.cjs");
const { conversationStats } = require("./conversation-stats.cjs");
const { buildStoreZip } = require("./zip-store.cjs");

const ROLE_LABELS = { system: "System", user: "User", assistant: "Assistant" };

function roleLabel(role) {
  return ROLE_LABELS[String(role || "").toLowerCase()] || "Message";
}

function exportTimestamp(exportedAt) {
  const date = exportedAt instanceof Date ? exportedAt : new Date(exportedAt || Date.now());
  return Number.isNaN(date.getTime()) ? new Date().toISOString() : date.toISOString();
}

function conversationModel(conversation = {}) {
  if (conversation.model) return String(conversation.model);
  const models = (Array.isArray(conversation.messages) ? conversation.messages : [])
    .map((message) => String(message?.model || "").trim())
    .filter(Boolean);
  return [...new Set(models)].join(", ") || "Not recorded";
}

function conversationDate(conversation = {}) {
  const first = (Array.isArray(conversation.messages) ? conversation.messages : []).find((message) => message?.timestamp);
  const value = conversation.timestamp || conversation.createdAt || first?.timestamp || Date.now();
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Not recorded" : date.toISOString();
}

function isoTimestamp(value) {
  if (value == null || value === "") return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toISOString();
}

function attachmentSummary(message) {
  const attachments = Array.isArray(message?.attachments) ? message.attachments : [];
  return attachments
    .filter((item) => item && item.name)
    .map((item) => `${String(item.name).replace(/\s+/g, " ")}${item.pages ? ` (${item.pages} pages)` : ""}${item.truncated ? " [truncated]" : ""}`);
}

/** Array content keeps its image markers; plain text stays byte-for-byte. */
function messageBody(message) {
  if (!Array.isArray(message?.content)) return messageText(message);
  return message.content
    .map((item) => {
      if (item?.type === "text") return String(item.text || "");
      if (item?.type === "image_url") return "[Attached image]";
      return "";
    })
    .filter(Boolean)
    .join("\n\n");
}

function markdownLabel(value) {
  return String(value || "").replace(/[\[\]]/g, "\\$&").replace(/\s+/g, " ").trim();
}

function safeSourceUrl(value) {
  try {
    const url = new URL(String(value || "").trim());
    return url.protocol === "http:" || url.protocol === "https:" ? url.href.replace(/\(/g, "%28").replace(/\)/g, "%29") : "";
  } catch (_) {
    return "";
  }
}

function buildConversationMarkdown(conversation = {}, { exportedAt = new Date() } = {}) {
  const title = String(conversation.title || "Conversation").replace(/\s+/g, " ").trim() || "Conversation";
  const messages = Array.isArray(conversation.messages) ? conversation.messages : [];
  const lines = [
    `# ${title}`,
    "",
    `- **Date:** ${conversationDate(conversation)}`,
    `- **Model used:** ${conversationModel(conversation)}`,
    `- **Messages:** ${messages.length}`,
    `- **Exported:** ${exportTimestamp(exportedAt)}`,
    "",
    "---",
    "",
  ];
  for (const message of messages) {
    // Keep the body exactly as stored. A global blank-line cleanup would edit
    // code blocks that intentionally contain empty lines.
    const text = messageBody(message).replace(/^\n+|\n+$/g, "");
    lines.push(`## ${roleLabel(message?.role)}`, "");
    const date = isoTimestamp(message?.timestamp ?? message?.createdAt);
    if (date) lines.push(`_Date: ${date}_`, "");
    const model = String(message?.model || "").trim();
    if (model) lines.push(`_Model: ${model}_`, "");
    const attachments = attachmentSummary(message);
    if (attachments.length > 0) {
      lines.push("**Attachments:**", "");
      for (const name of attachments) lines.push(`- ${name}`);
      lines.push("");
    }
    const reasoning = String(message?.reasoning || "").trim();
    if (reasoning) {
      lines.push("<details>", "<summary>Thinking</summary>", "", reasoning, "", "</details>", "");
    }
    if (text) lines.push(text);
    if (message?.error) {
      if (text) lines.push("");
      lines.push(`_Error: ${String(message.error)}_`);
    }
    if (!text && !message?.error) lines.push("_No text._");
    const sources = Array.isArray(message?.webSources) ? message.webSources : [];
    const sourceLines = [];
    for (const source of sources) {
      const label = markdownLabel(source?.title || source?.url || "");
      const href = safeSourceUrl(source?.url);
      if (label && href) sourceLines.push(`- [${label}](${href})`);
      else if (label) sourceLines.push(`- ${label}`);
    }
    if (sourceLines.length > 0) {
      lines.push("", "### Sources", "", ...sourceLines);
    }
    lines.push("");
  }
  return `${lines.join("\n").replace(/^\n+|\n+$/g, "")}\n`;
}

function buildConversationJson(conversation = {}, { exportedAt = new Date() } = {}) {
  return `${JSON.stringify({
    format: "uncensored-ai-studio.chat",
    version: 2,
    exportedAt: exportTimestamp(exportedAt),
    stats: conversationStats(conversation),
    conversation,
  }, null, 2)}\n`;
}

/** "My chat / 2026" → "My-chat-2026-2026-12-13.md" */
function conversationFilename(title, date = new Date(), extension = "md") {
  const base = String(title || "conversation")
    .replace(/[^\w.-]+/g, "-")
    .replace(/^[.-]+|[.-]+$/g, "")
    .replace(/-{2,}/g, "-")
    .slice(0, 60) || "conversation";
  const stamp = (date instanceof Date ? date : new Date(date)).toISOString().slice(0, 10);
  return `${base}-${stamp}.${String(extension || "md").replace(/^\./, "")}`;
}

function uniquePath(dir, filename) {
  const parsed = path.parse(filename);
  let candidate = path.join(dir, filename);
  let counter = 2;
  while (fs.existsSync(candidate)) {
    candidate = path.join(dir, `${parsed.name}-${counter}${parsed.ext}`);
    counter += 1;
  }
  return candidate;
}

/**
 * Write the export in app/exports/ (or <profile>/exports/). Never overwrites an
 * older export: a second export of the same title becomes "-2".
 */
function saveConversationExport(dir, conversation, format = "md", { exportedAt = new Date() } = {}) {
  const normalized = String(format || "md").toLowerCase();
  const extension = normalized === "json" ? "json" : "md";
  const content = extension === "json"
    ? buildConversationJson(conversation, { exportedAt })
    : buildConversationMarkdown(conversation, { exportedAt });
  fs.mkdirSync(dir, { recursive: true });
  const file = uniquePath(dir, conversationFilename(conversation?.title, exportedAt, extension));
  writeFileAtomic(file, content, { backup: false });
  return {
    format: extension,
    filename: path.basename(file),
    path: file,
    bytes: Buffer.byteLength(content, "utf8"),
    content,
  };
}

function uniqueFolder(dir, name) {
  let candidate = path.join(dir, name);
  let counter = 2;
  while (fs.existsSync(candidate)) {
    candidate = path.join(dir, `${name}-${counter}`);
    counter += 1;
  }
  return candidate;
}

/**
 * Write every saved conversation as its own Markdown file in one folder, then
 * a ZIP of that folder for the browser download. Filenames are made unique so
 * two chats with the same title both survive.
 */
function saveAllConversationsExport(dir, conversations = [], { exportedAt = new Date() } = {}) {
  const date = exportedAt instanceof Date ? exportedAt : new Date(exportedAt);
  const stamp = (Number.isNaN(date.getTime()) ? new Date() : date).toISOString().slice(0, 10);
  fs.mkdirSync(dir, { recursive: true });
  const folder = uniqueFolder(dir, `conversations-${stamp}`);
  fs.mkdirSync(folder, { recursive: true });
  const entries = [];
  const used = new Set();
  for (const conversation of Array.isArray(conversations) ? conversations : []) {
    const markdown = buildConversationMarkdown(conversation, { exportedAt: date });
    let filename = conversationFilename(conversation?.title, date, "md");
    let counter = 2;
    while (used.has(filename)) {
      filename = filename.replace(/(-\d{4}-\d{2}-\d{2})(?:\.md)$/, `-${counter}$1.md`);
      counter += 1;
    }
    used.add(filename);
    writeFileAtomic(path.join(folder, filename), markdown, { backup: false });
    entries.push({ name: filename, content: markdown });
  }
  const zip = buildStoreZip(entries, date);
  const zipName = `${path.basename(folder)}.zip`;
  const zipPath = path.join(dir, zipName);
  writeFileAtomic(zipPath, zip, { backup: false });
  return { folder, zipPath, zipName, count: entries.length, files: entries.map((entry) => entry.name), bytes: zip.length };
}

module.exports = {
  buildConversationJson,
  buildConversationMarkdown,
  conversationDate,
  conversationFilename,
  conversationModel,
  saveAllConversationsExport,
  saveConversationExport,
};
