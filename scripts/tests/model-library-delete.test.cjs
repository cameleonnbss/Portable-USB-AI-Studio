/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * A model used by a saved conversation is not deleted without force. The
 * server answers MODEL_IN_USE with the conversation title. A forced delete
 * removes the file and its checksum sidecar and reports the freed space.
 */

const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const { spawn } = require("node:child_process");
const { after, before, test } = require("node:test");

const SERVE = path.resolve(__dirname, "..", "server", "serve.cjs");
const PROJECT = path.resolve(__dirname, "..", "..");
const PORT = 3174;
const BODY = crypto.randomBytes(3 * 1024 * 1024);
let child;
let root;
let logs = "";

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
    req.setTimeout(20000, () => req.destroy(new Error(`timeout on ${route}`)));
    if (payload) req.write(payload);
    req.end();
  });
}

function upload(filename, body) {
  return new Promise((resolve, reject) => {
    const req = http.request({
      hostname: "127.0.0.1",
      port: PORT,
      method: "POST",
      path: `/api/llm/import-model?filename=${encodeURIComponent(filename)}`,
      headers: { "Content-Type": "application/octet-stream", "Content-Length": body.length },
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
    req.end(body);
  });
}

before(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "studio-delete-"));
  fs.mkdirSync(path.join(root, "app", "dist"), { recursive: true });
  fs.writeFileSync(path.join(root, "app", "dist", "index.html"), "<!doctype html><title>test</title>");
  child = spawn(process.execPath, [SERVE], {
    cwd: PROJECT,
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
  child.stdout.on("data", (chunk) => { logs += chunk.toString(); });
  child.stderr.on("data", (chunk) => { logs += chunk.toString(); });
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`server did not start:\n${logs}`)), 20000);
    child.stdout.on("data", () => {
      if (logs.includes("Running")) { clearTimeout(timer); resolve(); }
    });
    child.on("exit", (code) => { clearTimeout(timer); reject(new Error(`server exited (${code}):\n${logs}`)); });
  });
});

after(() => {
  if (child && !child.killed) child.kill("SIGTERM");
  if (root) fs.rmSync(root, { recursive: true, force: true });
});

test("a model used by a conversation is refused, then force delete frees its bytes", { timeout: 40000 }, async () => {
  const models = path.join(root, "app", "llm-models");
  const imported = await upload("delete-me.gguf", BODY);
  assert.equal(imported.status, 200, JSON.stringify(imported.data));

  const saved = await request("POST", "/api/llm/save-conversation", {
    conversation: {
      id: "chat_model_usage",
      title: "Packing list",
      model: "delete-me.gguf",
      messages: [{ role: "assistant", content: "Packed.", model: "delete-me.gguf" }],
      timestamp: Date.now(),
    },
  });
  assert.equal(saved.status, 200, saved.raw);

  const list = (await request("GET", "/api/llm/models")).data;
  const entry = list.models.find((model) => model.filename === "delete-me.gguf");
  assert.equal(entry.usedBy.length, 1);
  assert.equal(entry.usedBy[0].title, "Packing list");

  const refused = await request("POST", "/api/llm/delete-model", { filename: "delete-me.gguf" });
  assert.equal(refused.status, 409);
  assert.equal(refused.data.code, "MODEL_IN_USE");
  assert.equal(refused.data.usedBy[0].id, "chat_model_usage");
  assert.equal(fs.existsSync(path.join(models, "delete-me.gguf")), true);

  const forced = await request("POST", "/api/llm/delete-model", { filename: "delete-me.gguf", force: true });
  assert.equal(forced.status, 200, forced.raw);
  assert.equal(forced.data.sizeBytes, BODY.length);
  assert.equal(forced.data.reclaimedBytes, BODY.length, "the reported recovery is the real deleted file size");
  assert.equal(fs.existsSync(path.join(models, "delete-me.gguf")), false);
  assert.equal(fs.existsSync(path.join(models, "delete-me.gguf.sha256.json")), false);
  // Free space on a shared runner also moves for other processes, so the test
  // checks the exact reported recovery and the shape of the disk snapshots
  // instead of a free-space delta that can be noisy or negative.
  for (const snapshot of [forced.data.diskBefore, forced.data.diskAfter]) {
    assert.equal(typeof snapshot, "object");
    assert.ok(snapshot !== null, "the delete reports a disk snapshot");
    assert.ok(snapshot.freeBytes === null || (Number.isFinite(snapshot.freeBytes) && snapshot.freeBytes >= 0), "freeBytes is a number or null");
    assert.ok(snapshot.totalBytes === null || (Number.isFinite(snapshot.totalBytes) && snapshot.totalBytes >= 0), "totalBytes is a number or null");
  }
  assert.deepEqual(fs.readdirSync(models).filter((name) => name.includes(".part")), []);
});
