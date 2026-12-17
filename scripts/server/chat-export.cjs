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

function cleanInstruction(value) {
  return String(value ?? "").replace(/\r\n?/g, "\n").trim();
}

function conversationSystemPrompt(conversation = {}, override = "") {
  const chosen = cleanInstruction(override);
  if (chosen) return chosen;
  return cleanInstruction(conversation?.chatSettings?.systemPrompt);
}

function withPermanentInstruction(conversation = {}, override = "") {
  const instruction = conversationSystemPrompt(conversation, override);
  if (!instruction) return conversation;
  return {
    ...conversation,
    chatSettings: {
      ...(conversation.chatSettings && typeof conversation.chatSettings === "object" ? conversation.chatSettings : {}),
      systemPrompt: instruction,
    },
  };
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

function formatNumber(value, digits = 1) {
  const number = Number(value);
  if (!Number.isFinite(number)) return "";
  return number.toFixed(digits).replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, "");
}

/** One readable line with the model stats saved on an answer. */
function answerStatsSummary(message = {}) {
  const stats = message && typeof message.generationStats === "object" ? message.generationStats : null;
  if (!stats) return "";
  const parts = [];
  const status = String(stats.status || "").toLowerCase();
  if (status === "stopped") parts.push("Stopped");
  else if (status === "error") parts.push("Incomplete");
  else if (status === "interrupted") parts.push("Interrupted");
  else if (status === "complete") parts.push("Completed");
  const tokens = Number(stats.tokens);
  if (Number.isFinite(tokens) && tokens > 0) parts.push(`${Math.round(tokens)} tokens`);
  const speed = Number(stats.tokensPerSecond);
  if (Number.isFinite(speed) && speed > 0) parts.push(`${formatNumber(speed, 2)} tok/s`);
  const firstToken = Number(stats.firstTokenMs);
  if (stats.firstTokenMs !== null && stats.firstTokenMs !== undefined && Number.isFinite(firstToken) && firstToken >= 0) {
    parts.push(`First token ${Math.round(firstToken)} ms`);
  }
  const seconds = Number(stats.seconds);
  if (Number.isFinite(seconds) && seconds > 0) parts.push(`Duration ${formatNumber(seconds, 2)} s`);
  if (stats.truncated || stats.finishReason === "length") parts.push("Truncated (length)");
  return parts.join(" · ");
}

function exportedModelFor(message, conversation) {
  const own = String(message?.model || "").trim();
  if (own) return own;
  if (message?.role === "assistant") return conversationModel(conversation);
  return "";
}

function buildConversationMarkdown(conversation = {}, { exportedAt = new Date(), headingLevel = 1, includeExported = true, permanentInstruction = "" } = {}) {
  const title = String(conversation.title || "Conversation").replace(/\s+/g, " ").trim() || "Conversation";
  const messages = Array.isArray(conversation.messages) ? conversation.messages : [];
  const level = Math.max(1, Math.min(5, Number(headingLevel) || 1));
  const heading = "#".repeat(level);
  const roleHeading = "#".repeat(Math.min(6, level + 1));
  const systemPrompt = conversationSystemPrompt(conversation, permanentInstruction);
  const lines = [
    `${heading} ${title}`,
    "",
    `- **Date:** ${conversationDate(conversation)}`,
    `- **Model used:** ${conversationModel(conversation)}`,
    `- **Messages:** ${messages.length}`,
    ...(includeExported ? [`- **Exported:** ${exportTimestamp(exportedAt)}`] : []),
    "",
  ];
  if (systemPrompt) {
    lines.push("**Permanent instruction:**", "");
    for (const line of systemPrompt.split("\n")) lines.push(line ? `> ${line}` : ">");
    lines.push("");
  }
  lines.push("---", "");
  for (const message of messages) {
    // Keep the body exactly as stored. A global blank-line cleanup would edit
    // code blocks that intentionally contain empty lines.
    const text = messageBody(message).replace(/^\n+|\n+$/g, "");
    lines.push(`${roleHeading} ${roleLabel(message?.role)}`, "");
    const date = isoTimestamp(message?.timestamp ?? message?.createdAt);
    if (date) lines.push(`_Date: ${date}_`, "");
    const model = String(message?.model || "").trim();
    if (model) lines.push(`_Model: ${model}_`, "");
    const statsSummary = exportStatsSummary(message, conversation);
    if (statsSummary) lines.push(`_Stats: ${statsSummary}_`, "");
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

/** One Markdown file with every saved conversation, its model and its stats. */
function buildAllConversationsMarkdown(conversations = [], { exportedAt = new Date(), permanentInstruction = "" } = {}) {
  const list = Array.isArray(conversations) ? conversations : [];
  const models = [...new Set(list.map((conversation) => conversationModel(conversation)).filter((model) => model && model !== "Not recorded"))];
  const messageCount = list.reduce((total, conversation) => total + (Array.isArray(conversation.messages) ? conversation.messages.length : 0), 0);
  const lines = [
    "# All conversations",
    "",
    `- **Exported:** ${exportTimestamp(exportedAt)}`,
    `- **Conversations:** ${list.length}`,
    `- **Messages:** ${messageCount}`,
    `- **Models:** ${models.length > 0 ? models.join(", ") : "Not recorded"}`,
    "",
    "---",
    "",
  ];
  for (const conversation of list) {
    lines.push(buildConversationMarkdown(conversation, { exportedAt, headingLevel: 2, includeExported: false, permanentInstruction }).trimEnd(), "", "---", "");
  }
  return `${lines.join("\n").replace(/^\n+|\n+$/g, "")}\n`;
}

function exportStatsSummary(message, conversation) {
  const base = answerStatsSummary(message);
  if (!base) return "";
  const model = exportedModelFor(message, conversation);
  if (model && !String(message?.model || "").trim()) return `Model ${model} · ${base}`;
  return base;
}

/** Plain text export: every message with its model and answer statistics. */
function buildConversationText(conversation = {}, { exportedAt = new Date(), permanentInstruction = "" } = {}) {
  const title = String(conversation.title || "Conversation").replace(/\s+/g, " ").trim() || "Conversation";
  const messages = Array.isArray(conversation.messages) ? conversation.messages : [];
  const systemPrompt = conversationSystemPrompt(conversation, permanentInstruction);
  const lines = [
    title,
    "=".repeat(Math.min(72, Math.max(3, title.length))),
    "",
    `Date: ${conversationDate(conversation)}`,
    `Model used: ${conversationModel(conversation)}`,
    `Messages: ${messages.length}`,
    `Exported: ${exportTimestamp(exportedAt)}`,
    ...(systemPrompt ? [`Permanent instruction: ${systemPrompt.replace(/\n/g, "\n  ")}`] : []),
    "",
    "----------------------------------------",
    "",
  ];
  for (const message of messages) {
    const text = messageBody(message).replace(/^\n+|\n+$/g, "");
    const role = roleLabel(message?.role).toUpperCase();
    const date = isoTimestamp(message?.timestamp ?? message?.createdAt);
    const model = exportedModelFor(message, conversation);
    lines.push(date ? `${role} — ${date}` : role);
    if (model) lines.push(`Model: ${model}`);
    const stats = answerStatsSummary(message);
    if (stats) lines.push(`Stats: ${stats}`);
    const attachments = attachmentSummary(message);
    if (attachments.length > 0) lines.push(`Attachments: ${attachments.join(", ")}`);
    const reasoning = String(message?.reasoning || "").trim();
    if (reasoning) lines.push("", "Thinking:", reasoning);
    if (text) lines.push("", text);
    if (message?.error) lines.push("", `Error: ${String(message.error)}`);
    if (!text && !message?.error) lines.push("", "No text.");
    const sources = Array.isArray(message?.webSources) ? message.webSources : [];
    if (sources.length > 0) {
      lines.push("", "Sources:");
      for (const source of sources) {
        const label = String(source?.title || source?.url || "").replace(/\s+/g, " ").trim();
        const href = safeSourceUrl(source?.url);
        if (label && href) lines.push(`- ${label}: ${href}`);
        else if (label) lines.push(`- ${label}`);
      }
    }
    lines.push("", "----------------------------------------", "");
  }
  return `${lines.join("\n").replace(/^\n+|\n+$/g, "")}\n`;
}

function buildConversationJson(conversation = {}, { exportedAt = new Date(), permanentInstruction = "" } = {}) {
  const exportedConversation = withPermanentInstruction(conversation, permanentInstruction);
  return `${JSON.stringify({
    format: "uncensored-ai-studio.chat",
    version: 2,
    exportedAt: exportTimestamp(exportedAt),
    stats: conversationStats(exportedConversation),
    conversation: exportedConversation,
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
function saveConversationExport(dir, conversation, format = "md", { exportedAt = new Date(), permanentInstruction = "" } = {}) {
  const normalized = String(format || "md").toLowerCase();
  const extension = normalized === "json" ? "json" : (normalized === "txt" || normalized === "text") ? "txt" : "md";
  const content = extension === "json"
    ? buildConversationJson(conversation, { exportedAt, permanentInstruction })
    : extension === "txt"
      ? buildConversationText(conversation, { exportedAt, permanentInstruction })
      : buildConversationMarkdown(conversation, { exportedAt, permanentInstruction });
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
function saveAllConversationsExport(dir, conversations = [], { exportedAt = new Date(), permanentInstruction = "" } = {}) {
  const date = exportedAt instanceof Date ? exportedAt : new Date(exportedAt);
  const stamp = (Number.isNaN(date.getTime()) ? new Date() : date).toISOString().slice(0, 10);
  fs.mkdirSync(dir, { recursive: true });
  const folder = uniqueFolder(dir, `conversations-${stamp}`);
  fs.mkdirSync(folder, { recursive: true });
  const entries = [];
  const used = new Set();
  for (const conversation of Array.isArray(conversations) ? conversations : []) {
    const markdown = buildConversationMarkdown(conversation, { exportedAt: date, permanentInstruction });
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

/** Write every conversation in one Markdown file and return its bytes. */
function saveAllConversationsMarkdownExport(dir, conversations = [], { exportedAt = new Date(), permanentInstruction = "" } = {}) {
  const date = exportedAt instanceof Date ? exportedAt : new Date(exportedAt);
  const content = buildAllConversationsMarkdown(conversations, { exportedAt: date, permanentInstruction });
  fs.mkdirSync(dir, { recursive: true });
  const file = uniquePath(dir, conversationFilename("All conversations", date, "md"));
  writeFileAtomic(file, content, { backup: false });
  return {
    format: "md",
    filename: path.basename(file),
    path: file,
    bytes: Buffer.byteLength(content, "utf8"),
    content,
    count: Array.isArray(conversations) ? conversations.length : 0,
  };
}

module.exports = {
  buildAllConversationsMarkdown,
  buildConversationJson,
  buildConversationMarkdown,
  buildConversationText,
  conversationDate,
  conversationFilename,
  conversationModel,
  saveAllConversationsExport,
  saveAllConversationsMarkdownExport,
  saveConversationExport,
};
