/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * A renamed, pinned and archived conversation must come back the same after a
 * full server restart. The pinned one stays first even when a newer chat is
 * saved after it.
 */

const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const { spawn } = require("node:child_process");
const test = require("node:test");

const SERVE = path.resolve(__dirname, "..", "server", "serve.cjs");
const ROOT = path.resolve(__dirname, "..", "..");
const PORT = 3134;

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
        resolve({ status: res.statusCode, data, raw });
      });
    });
    req.on("error", reject);
    req.setTimeout(15000, () => req.destroy(new Error(`timeout on ${route}`)));
    if (payload) req.write(payload);
    req.end();
  });
}

async function start(root) {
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
    child.stdout.on("data", () => {
      if (logs.includes("Running")) { clearTimeout(timer); resolve(); }
    });
    child.on("exit", (code) => { clearTimeout(timer); reject(new Error(`server exited (${code}):\n${logs}`)); });
  });
  return child;
}

async function stop(child) {
  child.kill("SIGTERM");
  await new Promise((resolve) => child.on("exit", resolve));
}

test("rename, pin and archive survive a server restart; the pinned one stays first", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "studio-meta-"));
  fs.mkdirSync(path.join(root, "app", "dist"), { recursive: true });
  fs.writeFileSync(path.join(root, "app", "dist", "index.html"), "<!doctype html><title>test</title>");

  let child = await start(root);
  try {
    await request("POST", "/api/llm/save-conversation", {
      conversation: {
        id: "chat_old",
        title: "Old name",
        timestamp: 1000,
        messages: [{ role: "user", content: "Keep this." }],
      },
    });
    await request("POST", "/api/llm/save-conversation", {
      conversation: {
        id: "chat_new",
        title: "Newer chat",
        timestamp: 5000,
        messages: [{ role: "user", content: "This one is newer." }],
      },
    });

    // The same request the menu sends after a rename, a pin and an archive.
    const changed = await request("POST", "/api/llm/save-conversation", {
      conversation: {
        id: "chat_old",
        title: "Road trip notes",
        timestamp: 1000,
        pinned: true,
        archived: true,
        messages: [{ role: "user", content: "Keep this." }],
      },
    });
    assert.equal(changed.status, 200, changed.raw);
    assert.equal(changed.data.conversation.title, "Road trip notes");
    assert.equal(changed.data.conversation.pinned, true);
    assert.equal(changed.data.conversation.archived, true);
  } finally {
    await stop(child);
  }

  // Full restart on the same key.
  child = await start(root);
  try {
    const list = await request("GET", "/api/llm/conversations");
    assert.equal(list.status, 200);
    const conversations = list.data.conversations;
    assert.equal(conversations.length, 2);
    const old = conversations.find((conversation) => conversation.id === "chat_old");
    assert.equal(old.title, "Road trip notes");
    assert.equal(old.pinned, true);
    assert.equal(old.archived, true);
    assert.equal(old.messages[0].content, "Keep this.");
    assert.equal(conversations[0].id, "chat_old", "the pinned conversation is first");
    assert.equal(conversations[1].id, "chat_new");
    assert.equal(conversations[1].archived, false);
  } finally {
    await stop(child);
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("the local chat store keeps the archived flag and moves it back", async () => {
  const { archiveConversation, sanitizeConversation } = await import("../../app/frontend/src/utils/chatStore.mjs");
  const base = sanitizeConversation({
    id: "a",
    title: "Chat",
    timestamp: 10,
    messages: [{ role: "user", content: "hi" }],
  });
  assert.equal(base.archived, false);
  const archived = archiveConversation([base], "a", true, 50);
  assert.equal(archived[0].archived, true);
  assert.equal(archived[0].archivedAt, 50);
  const restored = archiveConversation(archived, "a", false);
  assert.equal(restored[0].archived, false);
  assert.equal(restored[0].archivedAt, null);
});
