/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * A real TCP connection is destroyed in the middle of a model download. The
 * studio must restart from the byte already written (Range), keep the file
 * byte for byte identical, and verify its SHA-256.
 */

"use strict";

const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const { spawn } = require("node:child_process");
const test = require("node:test");

const SERVE = path.resolve(__dirname, "..", "server", "serve.cjs");
const ROOT = path.resolve(__dirname, "..", "..");
const FILE_PORT = 3156;
const PORT = 3157;
const BODY = crypto.randomBytes(2 * 1024 * 1024);
const BODY_SHA = crypto.createHash("sha256").update(BODY).digest("hex");
const ranges = [];
let cutDone = false;

function sendChunks(res, buffer, { cutAfter = 0 } = {}) {
  let offset = 0;
  let sent = 0;
  const tick = () => {
    if (res.destroyed) return;
    if (offset >= buffer.length) { res.end(); return; }
    const chunk = buffer.subarray(offset, offset + 32768);
    offset += chunk.length;
    sent += chunk.length;
    res.write(chunk);
    if (cutAfter > 0 && sent >= cutAfter) {
      // Destroy the socket hard: no clean end, no Content-Length satisfied.
      setTimeout(() => res.destroy(), 60);
      return;
    }
    setTimeout(tick, 8);
  };
  tick();
}

function startOrigin() {
  const server = http.createServer((req, res) => {
    const match = String(req.headers.range || "").match(/^bytes=(\d+)-$/);
    if (match) {
      const start = Number(match[1]);
      ranges.push(start);
      res.writeHead(206, {
        "Content-Type": "application/octet-stream",
        "Content-Range": `bytes ${start}-${BODY.length - 1}/${BODY.length}`,
        "Content-Length": BODY.length - start,
        "Accept-Ranges": "bytes",
      });
      sendChunks(res, BODY.subarray(start));
      return;
    }
    ranges.push(0);
    res.writeHead(200, {
      "Content-Type": "application/octet-stream",
      "Content-Length": BODY.length,
      "Accept-Ranges": "bytes",
    });
    if (!cutDone) {
      cutDone = true;
      sendChunks(res, BODY, { cutAfter: 256 * 1024 });
    } else {
      sendChunks(res, BODY);
    }
  });
  return new Promise((resolve) => server.listen(FILE_PORT, "127.0.0.1", () => resolve(server)));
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

async function waitFor(check, timeoutMs = 20000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if (await check()) return;
    await new Promise((resolve) => setTimeout(resolve, 40));
  }
  throw new Error("timed out");
}

test("a hard connection cut resumes at the byte on disk and the hash matches", { timeout: 40000 }, async () => {
  ranges.length = 0;
  cutDone = false;
  const origin = await startOrigin();
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "studio-netcut-"));
  fs.mkdirSync(path.join(root, "app", "dist"), { recursive: true });
  fs.writeFileSync(path.join(root, "app", "dist", "index.html"), "<!doctype html><title>test</title>");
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

    const filename = "network-cut-test.gguf";
    const finalFile = path.join(root, "app", "llm-models", filename);
    const started = await request("POST", "/api/llm/download-model", {
      url: `http://127.0.0.1:${FILE_PORT}/${filename}`,
      filename,
      sizeBytes: BODY.length,
      sha256: BODY_SHA,
    });
    assert.equal(started.status, 200, started.raw);

    await waitFor(async () => {
      const progress = await request("GET", "/api/download-progress");
      return !progress.data.active && !progress.data.paused && (progress.data.progress === 100 || progress.data.error);
    });
    const done = (await request("GET", "/api/download-progress")).data;
    assert.equal(done.error, null, logs);
    assert.equal(done.progress, 100);
    assert.equal(done.verified, true);
    assert.equal(done.actualSha256, BODY_SHA);
    assert.equal(fs.existsSync(finalFile), true);
    assert.ok(fs.readFileSync(finalFile).equals(BODY), "the file is byte for byte the origin");
    assert.ok(ranges.length >= 2, "the dropped transfer was followed by a second request");
    assert.equal(ranges[0], 0);
    assert.ok(ranges[1] > 0 && ranges[1] < BODY.length, `the second request asked for a real byte offset (${ranges[1]})`);
    assert.ok(Number(done.resumedFrom) > 0, "the server reports the byte it resumed from");
    assert.match(logs, /Resuming .* at /, "the server log shows the resume offset");
  } finally {
    child.kill("SIGTERM");
    await new Promise((resolve) => child.on("exit", resolve));
    await new Promise((resolve) => origin.close(resolve));
    fs.rmSync(root, { recursive: true, force: true });
  }
});
