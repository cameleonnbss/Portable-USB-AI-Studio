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

const ROLE_LABELS = { system: "System", user: "User", assistant: "Assistant" };

function roleLabel(role) {
  return ROLE_LABELS[String(role || "").toLowerCase()] || "Message";
}

function exportTimestamp(exportedAt) {
  const date = exportedAt instanceof Date ? exportedAt : new Date(exportedAt || Date.now());
  return Number.isNaN(date.getTime()) ? new Date().toISOString() : date.toISOString();
}

function buildConversationMarkdown(conversation = {}, { exportedAt = new Date() } = {}) {
  const title = String(conversation.title || "Conversation").trim() || "Conversation";
  const lines = [`# ${title}`, "", `_Exported from Uncensored AI Studio on ${exportTimestamp(exportedAt)}_`, ""];
  for (const message of Array.isArray(conversation.messages) ? conversation.messages : []) {
    const text = messageText(message).trim();
    lines.push(`## ${roleLabel(message?.role)}`, "");
    if (text) lines.push(text);
    else if (message?.error) lines.push(`_Error: ${String(message.error)}_`);
    else lines.push("_No text._");
    lines.push("");
  }
  return `${lines.join("\n").replace(/\n{3,}/g, "\n\n").trim()}\n`;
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

module.exports = {
  buildConversationJson,
  buildConversationMarkdown,
  conversationFilename,
  saveConversationExport,
};
