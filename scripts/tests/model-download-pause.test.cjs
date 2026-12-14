/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * A slow local server serves several megabytes. The studio pauses in the
 * middle, resumes from the bytes already on disk (Range), verifies the size
 * and SHA-256, and the final file matches the source byte for byte. A second
 * download is cancelled in the middle: neither the file nor the .part stays.
 */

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
const FILE_PORT = 3142;
const PORT = 3143;
const BODY = crypto.randomBytes(3 * 1024 * 1024);
const BODY_SHA = crypto.createHash("sha256").update(BODY).digest("hex");
const ranges = [];

// 32 KB every 15 ms: about 1.4 s for 3 MB, enough time to pause in the middle.
function sendSlowly(res, buffer) {
  let offset = 0;
  const tick = () => {
    if (res.destroyed) return;
    if (offset >= buffer.length) { res.end(); return; }
    const chunk = buffer.subarray(offset, offset + 32768);
    offset += chunk.length;
    res.write(chunk);
    setTimeout(tick, 15);
  };
  tick();
}

function startFileServer() {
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
      sendSlowly(res, BODY.subarray(start));
      return;
    }
    ranges.push(0);
    res.writeHead(200, {
      "Content-Type": "application/octet-stream",
      "Content-Length": BODY.length,
      "Accept-Ranges": "bytes",
    });
    sendSlowly(res, BODY);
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

test("pause resumes at the same byte, verification passes, and cancel removes the partial", { timeout: 40000 }, async () => {
  const fileServer = await startFileServer();
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "studio-download-"));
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

    const filename = "tiny-test.gguf";
    const finalFile = path.join(root, "app", "llm-models", filename);
    const partFile = `${finalFile}.part`;
    const started = await request("POST", "/api/llm/download-model", {
      url: `http://127.0.0.1:${FILE_PORT}/${filename}`,
      filename,
      sizeBytes: BODY.length,
      sha256: BODY_SHA,
    });
    assert.equal(started.status, 200, started.raw);

    await waitFor(async () => {
      const progress = await request("GET", "/api/download-progress");
      return progress.data.downloadedBytes > BODY.length * 0.2 && progress.data.active;
    });
    const beforePause = (await request("GET", "/api/download-progress")).data;
    const paused = await request("POST", "/api/pause-download");
    assert.equal(paused.status, 200, paused.raw);
    assert.equal(paused.data.paused, true);
    const partSize = fs.statSync(partFile).size;
    assert.ok(partSize > 0 && partSize < BODY.length, `partial size ${partSize}`);
    assert.equal(fs.existsSync(finalFile), false);
    const afterPause = (await request("GET", "/api/download-progress")).data;
    assert.equal(afterPause.paused, true);
    assert.equal(afterPause.active, false);
    assert.equal(beforePause.totalBytes, BODY.length, "the announced size is visible before the pause");

    const resumed = await request("POST", "/api/resume-download");
    assert.equal(resumed.status, 200, resumed.raw);

    await waitFor(async () => {
      const progress = await request("GET", "/api/download-progress");
      return !progress.data.active && !progress.data.paused && (progress.data.progress === 100 || progress.data.error);
    });
    const done = (await request("GET", "/api/download-progress")).data;
    assert.equal(done.error, null, logs);
    assert.equal(done.progress, 100);
    assert.equal(done.verified, true);
    assert.equal(done.actualSha256, BODY_SHA);
    assert.equal(fs.existsSync(partFile), false, "the partial file is gone after the rename");
    assert.deepEqual(fs.readFileSync(finalFile), BODY, "the downloaded file is byte for byte the source");
    assert.ok(ranges.some((start) => start > 0), "the resume asked for a byte range, not byte 0");
    assert.ok(ranges.includes(partSize) || ranges.some((start) => start >= partSize), "the range starts at the saved bytes");

    // A second download, cancelled in the middle: no file and no .part.
    const cancelName = "cancelled-test.gguf";
    const cancelFinal = path.join(root, "app", "llm-models", cancelName);
    const cancelPart = `${cancelFinal}.part`;
    const again = await request("POST", "/api/llm/download-model", {
      url: `http://127.0.0.1:${FILE_PORT}/${cancelName}`,
      filename: cancelName,
      sizeBytes: 0,
    });
    assert.equal(again.status, 200, again.raw);
    await waitFor(async () => {
      const progress = await request("GET", "/api/download-progress");
      return progress.data.downloadedBytes > BODY.length * 0.1 && progress.data.active;
    });
    const cancelled = await request("POST", "/api/cancel-download");
    assert.equal(cancelled.data.cancelled, true);
    await waitFor(async () => !(await request("GET", "/api/download-progress")).data.active);
    assert.equal(fs.existsSync(cancelFinal), false);
    assert.equal(fs.existsSync(cancelPart), false);

    // The disk preflight refuses a file larger than the free space before the
    // server opens a connection or creates a .part file.
    const hugeName = "too-big.gguf";
    const hugeFinal = path.join(root, "app", "llm-models", hugeName);
    const hugePart = `${hugeFinal}.part`;
    const huge = await request("POST", "/api/llm/download-model", {
      url: `http://127.0.0.1:${FILE_PORT}/${hugeName}`,
      filename: hugeName,
      sizeBytes: 10 * 1024 ** 4,
    });
    assert.equal(huge.status, 507, huge.raw);
    assert.equal(huge.data.code, "INSUFFICIENT_DISK_SPACE");
    assert.match(huge.data.error, /Not enough disk space/);
    assert.equal(fs.existsSync(hugeFinal), false);
    assert.equal(fs.existsSync(hugePart), false);
  } finally {
    child.kill("SIGTERM");
    await new Promise((resolve) => child.on("exit", resolve));
    await new Promise((resolve) => fileServer.close(resolve));
    fs.rmSync(root, { recursive: true, force: true });
  }
});
