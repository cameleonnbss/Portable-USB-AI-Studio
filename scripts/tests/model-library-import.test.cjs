/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * A real 2 MB .gguf goes from the browser to models/ through a live server.
 * The bytes stay identical, the SHA-256 is stored and shown in the list, and
 * the same bytes under another name are refused as a duplicate. No .part stays.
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
const PORT = 3173;
const BODY = crypto.randomBytes(2 * 1024 * 1024);
const BODY_SHA = crypto.createHash("sha256").update(BODY).digest("hex");
let child;
let root;
let logs = "";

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
        resolve({ status: res.statusCode, data, raw });
      });
    });
    req.on("error", reject);
    req.setTimeout(20000, () => req.destroy(new Error("upload timeout")));
    req.end(body);
  });
}

function getJson(route) {
  return new Promise((resolve, reject) => {
    http.get({ hostname: "127.0.0.1", port: PORT, path: route }, (res) => {
      let raw = "";
      res.on("data", (chunk) => { raw += chunk.toString(); });
      res.on("end", () => {
        try { resolve(JSON.parse(raw)); } catch (err) { reject(err); }
      });
    }).on("error", reject);
  });
}

before(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "studio-import-"));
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

test("a 2 MB import keeps every byte, stores its SHA-256, and the same bytes are refused as a duplicate", { timeout: 40000 }, async () => {
  const models = path.join(root, "app", "llm-models");
  const first = await upload("owned-model.gguf", BODY);
  assert.equal(first.status, 200, first.raw);
  assert.equal(first.data.ok, true);
  assert.equal(first.data.model.sizeBytes, BODY.length);
  assert.equal(first.data.model.sha256, BODY_SHA);
  assert.match(first.data.model.addedAt, /^\d{4}-\d{2}-\d{2}T/);

  const saved = fs.readFileSync(path.join(models, "owned-model.gguf"));
  assert.equal(saved.length, BODY.length);
  assert.equal(crypto.createHash("sha256").update(saved).digest("hex"), BODY_SHA);
  const sidecar = JSON.parse(fs.readFileSync(path.join(models, "owned-model.gguf.sha256.json"), "utf8"));
  assert.equal(sidecar.sha256, BODY_SHA);
  assert.equal(sidecar.source, "import");

  const again = await upload("owned-model-copy.gguf", BODY);
  assert.equal(again.status, 409);
  assert.equal(again.data.code, "DUPLICATE_MODEL");
  assert.equal(again.data.filename, "owned-model.gguf");
  assert.equal(fs.existsSync(path.join(models, "owned-model-copy.gguf")), false);
  assert.deepEqual(fs.readdirSync(models).filter((name) => name.includes(".part")), []);

  const list = await getJson("/api/llm/models");
  const entry = list.models.find((model) => model.filename === "owned-model.gguf");
  assert.ok(entry, "the imported model is in the list");
  assert.equal(entry.sha256, BODY_SHA);
  assert.match(entry.addedAt, /^\d{4}-\d{2}-\d{2}T/);
  assert.deepEqual(entry.usedBy, []);
});

test("an upload larger than the free space is refused with both sizes and no partial file", { timeout: 20000 }, async () => {
  // Larger than any CI runner disk, so the preflight always refuses it.
  const neededBytes = 10 * 1024 * 1024 * 1024 * 1024;
  const result = await new Promise((resolve, reject) => {
    const req = http.request({
      hostname: "127.0.0.1",
      port: PORT,
      method: "POST",
      path: "/api/llm/import-model?filename=too-big.gguf",
      headers: { "Content-Type": "application/octet-stream", "Content-Length": neededBytes },
    }, (res) => {
      let raw = "";
      res.on("data", (chunk) => { raw += chunk.toString(); });
      res.on("end", () => resolve({ status: res.statusCode, data: JSON.parse(raw) }));
    });
    req.on("error", reject);
    req.end();
  });
  assert.equal(result.status, 507);
  assert.equal(result.data.code, "INSUFFICIENT_DISK_SPACE");
  assert.equal(result.data.neededBytes, neededBytes);
  assert.ok(result.data.freeBytes > 0 && result.data.freeBytes < neededBytes);
  assert.match(result.data.error, /needed/);
  assert.match(result.data.error, /free/);
  const models = path.join(root, "app", "llm-models");
  assert.equal(fs.existsSync(path.join(models, "too-big.gguf")), false);
  assert.deepEqual(fs.readdirSync(models).filter((name) => name.includes("too-big")), []);
});
