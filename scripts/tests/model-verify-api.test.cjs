/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * The model page must show the saved hash, check it again on demand, and
 * refuse a changed file. Pause and Resume keep a partial download on disk.
 */

"use strict";

const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const { spawn } = require("node:child_process");
const { after, before, test } = require("node:test");

const SERVE = path.resolve(__dirname, "..", "server", "serve.cjs");
const ROOT_DIR = path.resolve(__dirname, "..", "..");
const PORT = 3196;
const BODY = Buffer.concat([Buffer.from("GGUF"), crypto.randomBytes(2 * 1024 * 1024 + 123)]);
const SHA = crypto.createHash("sha256").update(BODY).digest("hex");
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
    req.setTimeout(15000, () => req.destroy(new Error(`timeout on ${route}`)));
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
        resolve({ status: res.statusCode, data, raw });
      });
    });
    req.on("error", reject);
    req.end(body);
  });
}

before(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "studio-verify-api-"));
  fs.mkdirSync(path.join(root, "app", "dist"), { recursive: true });
  fs.writeFileSync(path.join(root, "app", "dist", "index.html"), "<!doctype html><title>test</title>");
  child = spawn(process.execPath, [SERVE], {
    cwd: ROOT_DIR,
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

test("the model page records, displays and re-checks the SHA-256 of a downloaded file", async () => {
  const filename = "hash-check.gguf";
  const uploaded = await upload(filename, BODY);
  assert.equal(uploaded.status, 200, uploaded.raw);

  const first = await request("POST", "/api/llm/verify-model", { filename });
  assert.equal(first.status, 200, first.raw);
  assert.equal(first.data.verification.sha256, SHA);
  assert.equal(first.data.verification.bytes, BODY.length);
  assert.equal(first.data.verification.baselineCreated, false, "the imported file already has a checksum");
  assert.ok(first.data.verification.size);

  const list = (await request("GET", "/api/llm/models")).data;
  const entry = list.models.find((model) => model.filename === filename);
  assert.equal(entry.sha256, SHA);
  assert.equal(entry.sizeBytes, BODY.length);

  const second = await request("POST", "/api/llm/verify-model", { filename });
  assert.equal(second.status, 200, second.raw);
  assert.equal(second.data.verification.baselineCreated, false);
  assert.equal(second.data.verification.sha256, SHA);

  // A changed file is refused and the old expected hash stays on disk.
  const modelPath = path.join(root, "app", "llm-models", filename);
  fs.appendFileSync(modelPath, Buffer.from("changed"));
  const broken = await request("POST", "/api/llm/verify-model", { filename });
  assert.equal(broken.status, 409, broken.raw);
  assert.equal(broken.data.code, "MODEL_CORRUPTED");
  assert.equal(broken.data.expectedSha256, SHA);
  assert.match(broken.data.error, /damaged/);

  const missing = await request("POST", "/api/llm/verify-model", { filename: "absent.gguf" });
  assert.equal(missing.status, 404);
});

test("the model screen shows the full hash, a verify button and resume controls", () => {
  const manager = fs.readFileSync(
    path.resolve(ROOT_DIR, "app", "frontend", "src", "components", "ModelManager.jsx"),
    "utf8",
  );
  const api = fs.readFileSync(
    path.resolve(ROOT_DIR, "app", "frontend", "src", "services", "api.js"),
    "utf8",
  );
  assert.match(manager, /verifyLlmModel/);
  assert.match(manager, /model-hash-full/);
  assert.match(manager, /tr\("Verify hash"\)/);
  assert.match(manager, /handleVerifyModelHash\(filename\)/);
  assert.match(manager, /const hashLines = String\(verification\.sha256 \|\| ""\)\.replace/);
  assert.match(manager, /resumeModelDownload\(\)/);
  assert.match(manager, /tr\("Resume"\)/);
  assert.match(api, /export async function verifyLlmModel\(filename\)/);
  assert.match(api, /"\/api\/llm\/verify-model"/);
});
