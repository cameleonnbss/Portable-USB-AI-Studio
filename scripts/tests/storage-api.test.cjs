/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * End-to-end proof on a real server process:
 *  - a conversation damaged in the middle of a write is repaired at startup,
 *  - an unreadable one is moved to corrupt/ and reported, never crashes,
 *  - /api/storage reports free space and the health of the folder,
 *  - a model download that cannot fit is refused with both numbers.
 */

const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const { spawn } = require("node:child_process");
const test = require("node:test");

const { writeJsonAtomic } = require("../server/atomic-store.cjs");

const SERVE = path.resolve(__dirname, "..", "server", "serve.cjs");
const ROOT = path.resolve(__dirname, "..", "..");
const PORT = 3126;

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

test("one real start repairs a cut conversation, keeps the unreadable one aside, and refuses a model that cannot fit", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "studio-storage-api-"));
  const chats = path.join(root, "app", "chat-history");
  fs.mkdirSync(chats, { recursive: true });
  fs.mkdirSync(path.join(root, "app", "dist"), { recursive: true });
  fs.writeFileSync(path.join(root, "app", "dist", "index.html"), "<!doctype html><title>test</title>");

  // A conversation saved twice, then cut in half by the unplug (no atomic
  // writer existed at that moment). The .bak holds the last complete answer.
  const repairedFile = path.join(chats, "chat_repair.json");
  writeJsonAtomic(repairedFile, { id: "chat_repair", title: "Repair", messages: [{ role: "user", content: "before" }, { role: "assistant", content: "first complete answer" }], timestamp: 1 });
  writeJsonAtomic(repairedFile, { id: "chat_repair", title: "Repair", messages: [{ role: "user", content: "before" }, { role: "assistant", content: "second complete answer" }], timestamp: 2 });
  const third = JSON.stringify({ id: "chat_repair", messages: [{ role: "user", content: "before" }] }, null, 2);
  fs.writeFileSync(repairedFile, third.slice(0, 30), "utf8");

  // A second conversation with no readable copy at all.
  fs.writeFileSync(path.join(chats, "chat_lost.json"), "{not json at all", "utf8");

  // A healthy one that must stay visible.
  const goodFile = path.join(chats, "chat_good.json");
  writeJsonAtomic(goodFile, { id: "chat_good", title: "Good", messages: [{ role: "user", content: "still here" }], timestamp: 3 });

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
  try {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`server did not start:\n${logs}`)), 15000);
      child.stdout.on("data", () => {
        if (logs.includes("Running")) { clearTimeout(timer); resolve(); }
      });
      child.on("exit", (code) => { clearTimeout(timer); reject(new Error(`server exited (${code}):\n${logs}`)); });
    });

    // 1. The damaged conversation is readable again, from its backup.
    const list = await request("GET", "/api/llm/conversations");
    assert.equal(list.status, 200);
    const ids = list.data.conversations.map((item) => item.id);
    assert.deepEqual(ids.sort(), ["chat_good", "chat_repair"]);
    const repaired = list.data.conversations.find((item) => item.id === "chat_repair");
    assert.equal(repaired.messages[1].content, "first complete answer");
    assert.ok(fs.readdirSync(path.join(chats, "corrupt")).some((name) => name.startsWith("chat_repair.damaged-")));

    // 2. The unreadable one is out of the list, kept on disk and named.
    assert.ok(!ids.includes("chat_lost"));
    assert.ok(fs.readdirSync(path.join(chats, "corrupt")).some((name) => name.startsWith("chat_lost.damaged-")));

    // 3. The storage report says both things and gives real numbers.
    const storage = await request("GET", "/api/storage");
    assert.equal(storage.status, 200);
    assert.ok(["ok", "low", "critical"].includes(storage.data.disk.level));
    assert.ok(storage.data.disk.freeBytes > 0);
    assert.equal(storage.data.chatHealth.broken.length, 1);
    assert.match(storage.data.chatHealth.message, /corrupt\//);
    assert.ok(storage.data.folders.chatHistory.files >= 3);

    // 4. A 1 PB model is refused before the first byte, with both numbers.
    const refused = await request("POST", "/api/llm/download-model", {
      url: "https://example.com/too-big.gguf",
      filename: "too-big.gguf",
      sizeBytes: 1024 ** 5,
    });
    assert.equal(refused.status, 507, refused.raw);
    assert.equal(refused.data.code, "INSUFFICIENT_DISK_SPACE");
    assert.match(refused.data.error, /Not enough disk space/);
    assert.match(refused.data.error, /needed/);
    assert.match(refused.data.error, /free/);
    assert.ok(refused.data.details.neededBytes > 1024 ** 4);
    assert.equal(fs.existsSync(path.join(root, "app", "llm-models", "too-big.gguf")), false);
    assert.equal(fs.existsSync(path.join(root, "app", "llm-models", "too-big.gguf.part")), false);
  } finally {
    child.kill("SIGTERM");
    await new Promise((resolve) => child.on("exit", resolve));
  }

  assert.equal(fs.existsSync(path.join(root, "app", ".studio.lock")), false, "a clean stop releases the key");
});

test("free space is still read when the embedded Node has no fs.statfs", () => {
  const fs = require("node:fs");
  const os = require("node:os");
  const path = require("node:path");
  const { diskSpaceFor } = require("../server/disk-space.cjs");
  const original = fs.statfsSync;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "studio-no-statfs-"));
  try {
    // pkg 5.8.1 ships Node 18.5: the property does not exist at all.
    fs.statfsSync = undefined;
    const space = diskSpaceFor(dir);
    assert.ok(space.freeBytes > 0, "df must report free bytes");
    assert.ok(space.totalBytes >= space.freeBytes);
    assert.equal(space.usedBytes, space.totalBytes - space.freeBytes);
  } finally {
    fs.statfsSync = original;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("the storage report names a low key and an almost full key", () => {
  const { buildStorageReport, LOW_SPACE_BYTES, CRITICAL_SPACE_BYTES } = require("../server/disk-space.cjs");

  const ok = buildStorageReport({ freeBytes: 8 * 1024 ** 3, totalBytes: 32 * 1024 ** 3 });
  assert.equal(ok.level, "ok");
  assert.equal(ok.warning, "");
  assert.equal(ok.usedBytes, 24 * 1024 ** 3);
  assert.equal(ok.freePercent, 25);

  const low = buildStorageReport({ freeBytes: 1.5 * 1024 ** 3, totalBytes: 32 * 1024 ** 3 });
  assert.equal(low.level, "low");
  assert.match(low.warning, /only 1\.5 GB left/i);
  assert.match(low.warning, /may not fit/i);

  const critical = buildStorageReport({ freeBytes: 300 * 1024 ** 2, totalBytes: 32 * 1024 ** 3 });
  assert.equal(critical.level, "critical");
  assert.match(critical.warning, /almost full/i);
  assert.match(critical.warning, /300(\.0)? MB/);
  assert.ok(critical.freeBytes <= CRITICAL_SPACE_BYTES);
  assert.ok(LOW_SPACE_BYTES > CRITICAL_SPACE_BYTES);

  const unknown = buildStorageReport({ freeBytes: null, totalBytes: null });
  assert.equal(unknown.level, "unknown");
  assert.match(unknown.warning, /cannot read the free space/i);
});
