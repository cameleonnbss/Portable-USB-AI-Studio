/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * The model list exposes the context length read from each GGUF header and a
 * memory estimate for every offered window. Asking to load a window larger
 * than the model supports is refused with a clear 400 before any backend or
 * running model is touched.
 */

"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const { spawn } = require("node:child_process");
const test = require("node:test");

const SERVE = path.resolve(__dirname, "..", "server", "serve.cjs");
const ROOT = path.resolve(__dirname, "..", "..");
const PORT = 3155;

function ggufString(value) {
  const bytes = Buffer.from(value, "utf8");
  const length = Buffer.alloc(8);
  length.writeBigUInt64LE(BigInt(bytes.length), 0);
  return Buffer.concat([length, bytes]);
}

function kvString(key, value) {
  const type = Buffer.alloc(4);
  type.writeUInt32LE(8, 0);
  return Buffer.concat([ggufString(key), type, ggufString(value)]);
}

function kvUint32(key, value) {
  const type = Buffer.alloc(4);
  type.writeUInt32LE(4, 0);
  const data = Buffer.alloc(4);
  data.writeUInt32LE(value, 0);
  return Buffer.concat([ggufString(key), type, data]);
}

function buildGguf(architecture, contextLength) {
  const metadata = [
    kvString("general.architecture", architecture),
    kvUint32(`${architecture}.context_length`, contextLength),
  ];
  const header = Buffer.alloc(24);
  header.write("GGUF", 0, "ascii");
  header.writeUInt32LE(3, 4);
  header.writeBigUInt64LE(0n, 8);
  header.writeBigUInt64LE(BigInt(metadata.length), 16);
  return Buffer.concat([header, ...metadata]);
}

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

test("the model list exposes maxContext and memory estimates, and an oversized window is refused cleanly", { timeout: 30000 }, async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "studio-context-"));
  fs.mkdirSync(path.join(root, "app", "dist"), { recursive: true });
  fs.mkdirSync(path.join(root, "app", "llm-models"), { recursive: true });
  fs.writeFileSync(path.join(root, "app", "dist", "index.html"), "<!doctype html><title>test</title>");
  const filename = "small-context-test.gguf";
  const modelFile = path.join(root, "app", "llm-models", filename);
  fs.writeFileSync(modelFile, buildGguf("llama", 8192));
  fs.truncateSync(modelFile, 16 * 1024 * 1024);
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

    const listed = await request("GET", "/api/llm/models");
    assert.equal(listed.status, 200, listed.raw);
    assert.deepEqual(listed.data.contextChoices, [2048, 4096, 8192, 16384, 32768]);
    assert.ok(listed.data.availableMemoryBytes > 0);
    const model = listed.data.models.find((item) => item.filename === filename);
    assert.ok(model, "the synthetic model is listed");
    assert.equal(model.maxContext, 8192);
    assert.equal(model.architecture, "llama");
    assert.equal(model.memoryEstimates.length, 5);
    for (const estimate of model.memoryEstimates) {
      assert.ok(estimate.requiredBytes > 0);
      assert.match(estimate.requiredLabel, /MB|GB/);
    }
    assert.ok(
      model.memoryEstimates[4].requiredBytes > model.memoryEstimates[0].requiredBytes,
      "a larger window needs more memory",
    );

    const checked = await request("POST", "/api/llm/memory-check", { model: filename, contextSize: 8192 });
    assert.equal(checked.status, 200, checked.raw);
    assert.equal(checked.data.maxContext, 8192);
    assert.equal(checked.data.contextSize, 8192);

    const refused = await request("POST", "/api/llm/start", { model: filename, contextSize: 16384 });
    assert.equal(refused.status, 400, refused.raw);
    assert.equal(refused.data.code, "CONTEXT_NOT_SUPPORTED");
    assert.match(refused.data.error, /8192/);
    assert.match(refused.data.error, /16384/);
    assert.equal(refused.data.details.maxContext, 8192);

    const withinLimit = await request("POST", "/api/llm/start", { model: filename, contextSize: 4096 });
    assert.notEqual(withinLimit.data?.code, "CONTEXT_NOT_SUPPORTED", "a supported window reaches the loader");
  } finally {
    child.kill("SIGTERM");
    await new Promise((resolve) => child.on("exit", resolve));
    fs.rmSync(root, { recursive: true, force: true });
  }
});
