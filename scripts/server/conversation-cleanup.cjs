/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * Delete empty conversations and conversations older than 90 days, and undo
 * the deletion during the minutes that follow. Files are moved, not erased, so
 * undo puts back the exact same bytes.
 */

"use strict";

const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const MAX_AGE_DAYS = 90;

function messageText(message) {
  if (Array.isArray(message?.content)) {
    return message.content
      .map((item) => (item?.type === "text" ? String(item.text || "") : ""))
      .filter(Boolean)
      .join(" ");
  }
  return message?.content == null ? "" : String(message.content);
}

function conversationIsEmpty(conversation) {
  const messages = Array.isArray(conversation?.messages) ? conversation.messages : [];
  if (messages.length === 0) return true;
  return messages.every((message) => !messageText(message).trim());
}

function conversationTimestamp(conversation) {
  const number = Number(conversation?.timestamp);
  if (Number.isFinite(number) && number > 0) return number;
  const parsed = Date.parse(String(conversation?.updatedAt || conversation?.createdAt || ""));
  return Number.isFinite(parsed) ? parsed : 0;
}

/** @returns {Array<object>} candidates with a plain-language reason. */
function findConversationCandidates(dir, { now = Date.now(), maxAgeDays = MAX_AGE_DAYS, includeEmpty = true } = {}) {
  const cutoff = Number(now) - Math.max(1, Number(maxAgeDays) || MAX_AGE_DAYS) * 86400000;
  let files = [];
  try {
    files = fs.readdirSync(dir).filter((name) => name.toLowerCase().endsWith(".json"));
  } catch (_) {
    return [];
  }

  const candidates = [];
  for (const filename of files) {
    const filePath = path.join(dir, filename);
    try {
      if (!path.resolve(filePath).startsWith(path.resolve(dir) + path.sep)) continue;
      const conversation = JSON.parse(fs.readFileSync(filePath, "utf8"));
      const id = String(conversation?.id || filename.replace(/\.json$/i, ""));
      const empty = includeEmpty && conversationIsEmpty(conversation);
      const timestamp = conversationTimestamp(conversation);
      const old = timestamp > 0 && timestamp < cutoff;
      if (!empty && !old) continue;
      candidates.push({
        id,
        filename,
        title: String(conversation?.title || "Untitled conversation").slice(0, 160),
        empty,
        old,
        ageDays: timestamp > 0 ? Math.max(0, Math.floor((Number(now) - timestamp) / 86400000)) : null,
        reason: old ? `older than ${maxAgeDays} days` : "empty",
      });
    } catch (_) {
      // A broken JSON file is not a conversation to delete automatically.
    }
  }
  return candidates.sort((a, b) => Number(b.old) - Number(a.old));
}

function summarizeConversationCandidates(candidates, { maxAgeDays = MAX_AGE_DAYS } = {}) {
  const rows = (Array.isArray(candidates) ? candidates : [])
    .filter((item) => item && (item.empty === true || item.old === true));
  const empty = rows.filter((item) => item.empty === true).length;
  const old = rows.filter((item) => item.old === true).length;
  const both = rows.filter((item) => item.empty === true && item.old === true).length;
  return {
    count: rows.length,
    empty,
    old,
    both,
    maxAgeDays: Math.max(1, Number(maxAgeDays) || MAX_AGE_DAYS),
  };
}

function safeToken(token) {
  return /^[A-Za-z0-9_-]{8,80}$/.test(String(token || ""));
}

function moveFile(from, to) {
  try {
    fs.renameSync(from, to);
  } catch (err) {
    if (err.code !== "EXDEV") throw err;
    fs.copyFileSync(from, to);
    fs.unlinkSync(from);
  }
}

function deleteConversationsWithUndo(dir, trashRoot, ids = [], { now = Date.now(), maxAgeDays = MAX_AGE_DAYS, includeEmpty = true } = {}) {
  const wanted = new Set((Array.isArray(ids) ? ids : []).map((id) => String(id)));
  const candidates = findConversationCandidates(dir, { now, maxAgeDays, includeEmpty }).filter((item) => wanted.has(item.id));
  if (candidates.length === 0) {
    return { ok: true, count: 0, token: null, deleted: [] };
  }

  const token = `cleanup_${Date.now()}_${crypto.randomBytes(4).toString("hex")}`;
  const batchDir = path.join(trashRoot, token);
  fs.mkdirSync(batchDir, { recursive: true });

  const deleted = [];
  for (const candidate of candidates) {
    const from = path.join(dir, candidate.filename);
    const to = path.join(batchDir, candidate.filename);
    try {
      if (!fs.existsSync(from)) continue;
      moveFile(from, to);
      deleted.push({ id: candidate.id, filename: candidate.filename, title: candidate.title, reason: candidate.reason });
    } catch (_) {}
  }

  if (deleted.length === 0) {
    fs.rmSync(batchDir, { recursive: true, force: true });
    return { ok: true, count: 0, token: null, deleted: [] };
  }

  fs.writeFileSync(
    path.join(batchDir, "manifest.json"),
    JSON.stringify({ token, createdAt: new Date(now).toISOString(), files: deleted }, null, 2),
    "utf8"
  );
  return { ok: true, count: deleted.length, token, deleted };
}

function undoConversationCleanup(dir, trashRoot, token) {
  if (!safeToken(token)) throw new Error("Invalid cleanup token.");
  const batchDir = path.resolve(trashRoot, token);
  if (!batchDir.startsWith(path.resolve(trashRoot) + path.sep)) throw new Error("Invalid cleanup token.");
  if (!fs.existsSync(batchDir)) throw new Error("This cleanup can no longer be undone.");

  let entries = [];
  try {
    entries = fs.readdirSync(batchDir).filter((name) => name.toLowerCase().endsWith(".json") && name !== "manifest.json");
  } catch (_) {}
  const restored = [];
  for (const filename of entries) {
    const from = path.join(batchDir, filename);
    const to = path.join(dir, filename);
    try {
      if (fs.existsSync(to)) continue;
      moveFile(from, to);
      restored.push({ filename });
    } catch (_) {}
  }
  fs.rmSync(batchDir, { recursive: true, force: true });
  return { ok: true, count: restored.length, restored };
}

module.exports = {
  MAX_AGE_DAYS,
  conversationIsEmpty,
  findConversationCandidates,
  summarizeConversationCandidates,
  deleteConversationsWithUndo,
  undoConversationCleanup,
};
