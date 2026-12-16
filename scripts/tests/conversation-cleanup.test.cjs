/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const {
  findConversationCandidates,
  deleteConversationsWithUndo,
  undoConversationCleanup,
} = require("../server/conversation-cleanup.cjs");

const NOW = new Date("2026-12-13T10:00:00.000Z").getTime();
const DAY = 86400000;

function makeStudio() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "studio-cleanup-"));
  const dir = path.join(root, "app", "chat-history");
  const trash = path.join(root, "app", "cleanup-trash");
  fs.mkdirSync(dir, { recursive: true });
  const write = (id, title, messages, ageDays) => {
    const timestamp = NOW - ageDays * DAY;
    const file = path.join(dir, `${id}.json`);
    fs.writeFileSync(file, JSON.stringify({ id, title, timestamp, messages }, null, 2));
    return file;
  };
  write("chat_empty", "Empty chat", [], 1);
  write("chat_old", "Old chat", [{ role: "user", content: "Bonjour" }], 120);
  write("chat_recent", "Recent chat", [{ role: "user", content: "Salut" }], 2);
  return { root, dir, trash };
}

test("empty and older-than-90-days conversations are the only candidates", () => {
  const { root, dir } = makeStudio();
  try {
    const found = findConversationCandidates(dir, { now: NOW });
    assert.deepEqual(found.map((item) => item.id).sort(), ["chat_empty", "chat_old"]);
    assert.equal(found.find((item) => item.id === "chat_empty").reason, "empty");
    assert.match(found.find((item) => item.id === "chat_old").reason, /older than 90 days/);
    assert.ok(found.find((item) => item.id === "chat_old").ageDays >= 90);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("delete then undo puts back the exact same files", () => {
  const { root, dir, trash } = makeStudio();
  try {
    const before = Object.fromEntries(
      ["chat_empty", "chat_old"].map((id) => [id, fs.readFileSync(path.join(dir, `${id}.json`))])
    );
    const result = deleteConversationsWithUndo(dir, trash, ["chat_empty", "chat_old"], { now: NOW });
    assert.equal(result.count, 2);
    assert.ok(result.token);
    assert.equal(fs.existsSync(path.join(dir, "chat_empty.json")), false);
    assert.equal(fs.existsSync(path.join(dir, "chat_old.json")), false);
    assert.equal(fs.existsSync(path.join(dir, "chat_recent.json")), true);

    const undone = undoConversationCleanup(dir, trash, result.token);
    assert.equal(undone.count, 2);
    for (const [id, bytes] of Object.entries(before)) {
      const after = fs.readFileSync(path.join(dir, `${id}.json`));
      assert.deepEqual(after, bytes, `${id} came back byte-identical`);
    }
    assert.equal(fs.existsSync(path.join(trash, result.token)), false);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("a recent non-empty conversation is never removed by the cleanup", () => {
  const { root, dir, trash } = makeStudio();
  try {
    const result = deleteConversationsWithUndo(dir, trash, ["chat_recent"], { now: NOW });
    assert.equal(result.count, 0);
    assert.equal(fs.existsSync(path.join(dir, "chat_recent.json")), true);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("an invalid undo token is refused", () => {
  const { root, trash } = makeStudio();
  try {
    assert.throws(() => undoConversationCleanup(path.join(root, "app", "chat-history"), trash, "../escape"), /Invalid cleanup token/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("the 30-day old-only cleanup removes old chats and skips empty recent chats", () => {
  const { root, dir, trash } = makeStudio();
  try {
    const candidates = findConversationCandidates(dir, { now: NOW, maxAgeDays: 30, includeEmpty: false });
    assert.deepEqual(candidates.map((item) => item.id), ["chat_old"]);
    assert.equal(candidates[0].empty, false);
    assert.match(candidates[0].reason, /older than 30 days/);
    const result = deleteConversationsWithUndo(dir, trash, ["chat_empty", "chat_old"], {
      now: NOW,
      maxAgeDays: 30,
      includeEmpty: false,
    });
    assert.equal(result.count, 1);
    assert.equal(fs.existsSync(path.join(dir, "chat_empty.json")), true, "an empty recent chat is not removed");
    assert.equal(fs.existsSync(path.join(dir, "chat_old.json")), false);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("the panel has a 30-day button wired to the old-only cleanup with confirmation", () => {
  const panel = fs.readFileSync(path.resolve(__dirname, "..", "..", "app", "frontend", "src", "components", "ConversationPanel.jsx"), "utf8");
  const api = fs.readFileSync(path.resolve(__dirname, "..", "..", "app", "frontend", "src", "services", "api.js"), "utf8");
  const serve = fs.readFileSync(path.resolve(__dirname, "..", "server", "serve.cjs"), "utf8");
  assert.match(panel, /handleCleanup\(\{ days: 30, oldOnly: true \}\)/);
  assert.match(panel, /Delete > 30 days/);
  assert.match(panel, /showConfirm\(\{/);
  assert.match(panel, /setLastDeleted\(result\.count\)/);
  assert.match(panel, /oldOnly/);
  assert.match(api, /oldOnly=1/);
  assert.match(api, /deleteConversationCleanup\(ids, \{ days, oldOnly = false \} = \{\}\)/);
  assert.match(serve, /oldOnly/);
});
