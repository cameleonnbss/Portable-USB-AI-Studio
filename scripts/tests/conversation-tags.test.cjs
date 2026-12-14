/*
 * Conversation tags: every conversation can carry several user labels, the
 * list filters by one tag, and the labels come back after a real restart.
 */

"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const { spawn } = require("node:child_process");
const test = require("node:test");

const TAG_UTILS = import("../../app/frontend/src/utils/conversationTags.mjs");
const STORE = import("../../app/frontend/src/utils/chatStore.mjs");

const SERVE = path.resolve(__dirname, "..", "server", "serve.cjs");
const ROOT = path.resolve(__dirname, "..", "..");
const PORT = 3152;

function request(method, route, body) {
  return new Promise((resolve, reject) => {
    const payload = body ? JSON.stringify(body) : "";
    const req = http.request({
      hostname: "127.0.0.1",
      port: PORT,
      path: route,
      method,
      headers: payload ? { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(payload) } : {},
    }, (res) => {
      let raw = "";
      res.on("data", (chunk) => { raw += chunk.toString(); });
      res.on("end", () => {
        let data = null;
        try { data = JSON.parse(raw); } catch (_) {}
        resolve({ status: res.statusCode, data });
      });
    });
    req.on("error", reject);
    req.setTimeout(10000, () => req.destroy(new Error(`timeout on ${route}`)));
    if (payload) req.write(payload);
    req.end();
  });
}

async function startServer(root) {
  const child = spawn(process.execPath, [SERVE], {
    cwd: ROOT,
    env: {
      ...process.env,
      STUDIO_ROOT: root,
      STUDIO_NO_PREWARM: "1",
      STUDIO_NO_BROWSER: "1",
      STUDIO_HOST: "127.0.0.1",
      PORT: String(PORT),
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let logs = "";
  child.stdout.on("data", (chunk) => { logs += chunk.toString(); });
  child.stderr.on("data", (chunk) => { logs += chunk.toString(); });
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`server did not start:\n${logs}`)), 15000);
    const poll = setInterval(() => {
      if (logs.includes("Running")) { clearInterval(poll); clearTimeout(timer); resolve(); }
    }, 50);
    child.on("exit", (code) => {
      clearInterval(poll);
      clearTimeout(timer);
      reject(new Error(`server exited (${code}):\n${logs}`));
    });
  });
  return child;
}

function stopServer(child) {
  return new Promise((resolve) => {
    if (child.exitCode !== null) { resolve(); return; }
    child.once("exit", resolve);
    child.kill("SIGTERM");
  });
}

test("tags are cleaned, unique and capped without losing the user's spelling", async () => {
  const { sanitizeConversationTags, MAX_CONVERSATION_TAGS, MAX_TAG_CHARS } = await TAG_UTILS;
  assert.deepEqual(sanitizeConversationTags("Work, Perso; work  "), ["Work", "Perso"]);
  assert.deepEqual(sanitizeConversationTags(["  Été 2026 ", "", null, "ÉTÉ 2026"]), ["Été 2026"]);
  const many = sanitizeConversationTags(Array.from({ length: 12 }, (_, index) => `tag ${index}`));
  assert.equal(many.length, MAX_CONVERSATION_TAGS);
  assert.equal(sanitizeConversationTags(["x".repeat(80)])[0].length, MAX_TAG_CHARS);
});

test("add, remove, collect and filter use several tags per conversation", async () => {
  const {
    addConversationTag,
    removeConversationTag,
    collectConversationTags,
    filterConversationsByTag,
  } = await TAG_UTILS;
  let tags = addConversationTag([], "Work");
  tags = addConversationTag(tags, "urgent");
  tags = addConversationTag(tags, "WORK");
  assert.deepEqual(tags, ["Work", "urgent"]);
  assert.deepEqual(removeConversationTag(tags, "Urgent"), ["Work"]);

  const conversations = [
    { id: "a", tags: ["Work", "Urgent"] },
    { id: "b", tags: ["Work"] },
    { id: "c", tags: ["Perso"] },
  ];
  assert.deepEqual(collectConversationTags(conversations), [
    { tag: "Perso", count: 1 },
    { tag: "Urgent", count: 1 },
    { tag: "Work", count: 2 },
  ]);
  assert.deepEqual(filterConversationsByTag(conversations, "work").map((item) => item.id), ["a", "b"]);
  assert.deepEqual(filterConversationsByTag(conversations, "").map((item) => item.id), ["a", "b", "c"]);
});

test("the local store keeps tags and puts them in the JSON export", async () => {
  const store = await STORE;
  const saved = store.sanitizeConversation({
    id: "chat_tagged",
    title: "Tagged chat",
    timestamp: 10,
    tags: ["Work", "work", " Été "],
    messages: [{ role: "user", content: "Bonjour" }],
  });
  assert.deepEqual(saved.tags, ["Work", "Été"]);

  const updated = store.setConversationTags([saved], "chat_tagged", ["Perso", "Work"], 500);
  assert.equal(updated[0].tagsUpdatedAt, 500);
  const exported = JSON.parse(store.buildConversationJsonExport(updated[0]));
  assert.deepEqual(exported.conversation.tags, ["Perso", "Work"]);

  // A stale browser copy has the same conversation timestamp and no tags.
  // The tagged copy must win, or a reload erases the labels.
  const stale = { ...saved, tags: [], tagsUpdatedAt: 0 };
  const merged = store.mergeConversations([stale], updated);
  assert.deepEqual(merged[0].tags, ["Perso", "Work"]);

  // Even a newer copy saved before the tag edit must not erase the labels.
  const newerUntagged = { ...stale, timestamp: saved.timestamp + 5000 };
  const kept = store.mergeConversations([newerUntagged], updated);
  assert.equal(kept[0].timestamp, newerUntagged.timestamp);
  assert.deepEqual(kept[0].tags, ["Perso", "Work"]);

  // A real tag removal has a newer tag clock, so the empty list wins.
  const cleared = store.setConversationTags(updated, "chat_tagged", [], 900);
  assert.deepEqual(store.mergeConversations(updated, cleared)[0].tags, []);
});

test("tags survive a server restart and the exported JSON carries them", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "studio-chat-tags-"));
  fs.mkdirSync(path.join(root, "app", "dist"), { recursive: true });
  fs.writeFileSync(path.join(root, "app", "dist", "index.html"), "<!doctype html><title>test</title>");
  const conversation = {
    id: "chat_tags_restart",
    title: "Tags that stay",
    model: "tiny.gguf",
    timestamp: Date.now(),
    tags: ["Work", "Urgent", "work", "Été 2026"],
    tagsUpdatedAt: 500,
    messages: [
      { role: "user", content: "Bonjour" },
      { role: "assistant", content: "Salut." },
    ],
  };

  let child = await startServer(root);
  try {
    const saved = await request("POST", "/api/llm/save-conversation", { conversation });
    assert.equal(saved.status, 200);
    assert.deepEqual(saved.data.conversation.tags, ["Work", "Urgent", "Été 2026"]);
    await stopServer(child);

    child = await startServer(root);
    const list = await request("GET", "/api/llm/conversations");
    const restored = list.data.conversations.find((item) => item.id === conversation.id);
    assert.ok(restored, "the tagged conversation is on disk after the restart");
    assert.deepEqual(restored.tags, ["Work", "Urgent", "Été 2026"]);
    assert.equal(restored.tagsUpdatedAt, 500);

    const exported = await request("POST", "/api/llm/export-conversation", { id: conversation.id, format: "json" });
    assert.equal(exported.status, 200);
    const json = JSON.parse(exported.data.export.content);
    assert.deepEqual(json.conversation.tags, ["Work", "Urgent", "Été 2026"]);
  } finally {
    await stopServer(child);
    fs.rmSync(root, { recursive: true, force: true });
  }
});
