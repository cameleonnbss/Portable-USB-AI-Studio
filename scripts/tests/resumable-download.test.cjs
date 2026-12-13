/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * Tests for scripts/server/resumable-download.cjs against a real local HTTP
 * server: a clean download, a connection dropped mid-file that resumes with a
 * Range request, a server that ignores Range, a full partial file, a 404, a
 * cancelled download and the retry budget.
 */

"use strict";

const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const http = require("http");
const os = require("os");
const path = require("path");

const { downloadWithResume, parseContentRange, fileSize } = require("../server/resumable-download.cjs");

const BODY = Buffer.alloc(256 * 1024);
for (let index = 0; index < BODY.length; index += 1) BODY[index] = index % 251;

function tempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "studio-resume-"));
}

/**
 * Local origin server.
 * mode: "range" | "no-range" | "404" | "abort-once" | "slow" | "always-abort"
 */
function startServer(mode, { abortAfter = 64 * 1024 } = {}) {
  const requests = [];
  let served = 0;
  const server = http.createServer((req, res) => {
    requests.push({ range: req.headers.range || "", method: req.method });
    if (mode === "404") {
      res.writeHead(404, { "Content-Type": "text/plain" });
      res.end("not here");
      return;
    }
    if (mode === "abort-once" && served === 0) {
      served += 1;
      res.writeHead(200, { "Content-Type": "application/octet-stream", "Content-Length": BODY.length });
      res.write(BODY.subarray(0, abortAfter));
      setTimeout(() => res.destroy(), 10);
      return;
    }
    if (mode === "always-abort") {
      res.writeHead(200, { "Content-Type": "application/octet-stream", "Content-Length": BODY.length });
      res.write(BODY.subarray(0, abortAfter));
      setTimeout(() => res.destroy(), 10);
      return;
    }
    if (mode === "slow") {
      res.writeHead(200, { "Content-Type": "application/octet-stream", "Content-Length": BODY.length });
      let offset = 0;
      const timer = setInterval(() => {
        if (offset >= BODY.length) {
          clearInterval(timer);
          res.end();
          return;
        }
        res.write(BODY.subarray(offset, offset + 1024));
        offset += 1024;
      }, 5);
      req.on("close", () => clearInterval(timer));
      return;
    }

    const range = /^bytes=(\d+)-$/.exec(req.headers.range || "");
    if (range && mode !== "no-range") {
      const start = Number(range[1]);
      if (start >= BODY.length) {
        res.writeHead(416, { "Content-Range": `bytes */${BODY.length}` });
        res.end();
        return;
      }
      res.writeHead(206, {
        "Content-Type": "application/octet-stream",
        "Content-Length": BODY.length - start,
        "Content-Range": `bytes ${start}-${BODY.length - 1}/${BODY.length}`,
        "Accept-Ranges": "bytes",
      });
      res.end(BODY.subarray(start));
      return;
    }
    res.writeHead(200, { "Content-Type": "application/octet-stream", "Content-Length": BODY.length });
    res.end(BODY);
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const url = `http://127.0.0.1:${server.address().port}/weights.gguf`;
      resolve({ url, requests, close: () => new Promise((done) => server.close(done)) });
    });
  });
}

test("parseContentRange reads real and unknown totals", () => {
  assert.deepStrictEqual(parseContentRange("bytes 10-19/100"), { start: 10, end: 19, total: 100 });
  assert.deepStrictEqual(parseContentRange("bytes 10-19/*"), { start: 10, end: 19, total: 0 });
  assert.deepStrictEqual(parseContentRange("bytes */262144"), { start: null, end: null, total: 262144 });
  assert.strictEqual(parseContentRange("garbage"), null);
});

test("a clean download writes the file and removes the partial", async () => {
  const origin = await startServer("range");
  const dir = tempDir();
  const dest = path.join(dir, "model.gguf");
  const progress = [];
  try {
    const result = await downloadWithResume({
      url: origin.url,
      destPath: dest,
      onProgress: (p) => progress.push(p.downloadedBytes),
    }).promise;
    assert.strictEqual(result.bytes, BODY.length);
    assert.ok(fs.readFileSync(dest).equals(BODY));
    assert.strictEqual(fs.existsSync(`${dest}.part`), false);
    assert.strictEqual(origin.requests.length, 1);
    assert.strictEqual(origin.requests[0].range, "", "a fresh download asks for no range");
    assert.strictEqual(progress.at(-1), BODY.length);
  } finally {
    await origin.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("a dropped connection resumes from the bytes already on disk", async () => {
  const origin = await startServer("abort-once", { abortAfter: 64 * 1024 });
  const dir = tempDir();
  const dest = path.join(dir, "model.gguf");
  const retries = [];
  try {
    const result = await downloadWithResume({
      url: origin.url,
      destPath: dest,
      retryDelayMs: 20,
      onRetry: (info) => retries.push(info),
    }).promise;
    assert.ok(retries.length >= 1, "the helper retried on its own");
    assert.strictEqual(origin.requests.length, 2);
    assert.strictEqual(origin.requests[1].range, `bytes=${64 * 1024}-`, "the retry asked for the missing bytes");
    assert.ok(result.resumedFrom >= 64 * 1024, `resumedFrom was ${result.resumedFrom}`);
    assert.strictEqual(result.bytes, BODY.length);
    assert.ok(fs.readFileSync(dest).equals(BODY), "resumed bytes are not duplicated or shifted");
  } finally {
    await origin.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("a server that ignores Range still produces the right file", async () => {
  const origin = await startServer("no-range");
  const dir = tempDir();
  const dest = path.join(dir, "model.gguf");
  // Simulate a partial left by an earlier run.
  fs.writeFileSync(`${dest}.part`, BODY.subarray(0, 50 * 1024));
  try {
    const result = await downloadWithResume({
      url: origin.url,
      destPath: dest,
      retryDelayMs: 20,
    }).promise;
    assert.strictEqual(origin.requests[0].range, `bytes=${50 * 1024}-`);
    assert.strictEqual(result.bytes, BODY.length);
    assert.ok(fs.readFileSync(dest).equals(BODY), "the ignored range did not append a second copy");
  } finally {
    await origin.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("a partial file that is already complete is kept without downloading again", async () => {
  const origin = await startServer("range");
  const dir = tempDir();
  const dest = path.join(dir, "model.gguf");
  fs.writeFileSync(`${dest}.part`, BODY);
  try {
    const result = await downloadWithResume({ url: origin.url, destPath: dest }).promise;
    assert.strictEqual(result.bytes, BODY.length);
    assert.ok(fs.readFileSync(dest).equals(BODY));
    assert.strictEqual(origin.requests.length, 1);
    assert.strictEqual(origin.requests[0].range, `bytes=${BODY.length}-`);
  } finally {
    await origin.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("an HTTP error is reported once and is not retried", async () => {
  const origin = await startServer("404");
  const dir = tempDir();
  const dest = path.join(dir, "model.gguf");
  try {
    await assert.rejects(
      downloadWithResume({
        url: origin.url,
        destPath: dest,
        describeHttpError: (status) => `custom ${status}`,
      }).promise,
      /custom 404/
    );
    assert.strictEqual(origin.requests.length, 1);
    assert.strictEqual(fs.existsSync(dest), false);
  } finally {
    await origin.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("the retry budget stops, and the partial file stays for the next try", async () => {
  const origin = await startServer("always-abort", { abortAfter: 32 * 1024 });
  const dir = tempDir();
  const dest = path.join(dir, "model.gguf");
  try {
    await assert.rejects(
      downloadWithResume({
        url: origin.url,
        destPath: dest,
        maxRetries: 1,
        retryDelayMs: 20,
      }).promise
    );
    assert.strictEqual(origin.requests.length, 2);
    assert.ok(fileSize(`${dest}.part`) > 0, "the partial file is kept for a later resume");
    assert.strictEqual(fs.existsSync(dest), false);
  } finally {
    await origin.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("a refused preflight leaves no partial file", async () => {
  const origin = await startServer("range");
  const dir = tempDir();
  const dest = path.join(dir, "model.gguf");
  try {
    await assert.rejects(
      downloadWithResume({
        url: origin.url,
        destPath: dest,
        onHeaders: () => {
          throw Object.assign(new Error("Not enough disk space"), { code: "INSUFFICIENT_DISK_SPACE" });
        },
      }).promise,
      /Not enough disk space/
    );
    assert.strictEqual(fs.existsSync(`${dest}.part`), false);
    assert.strictEqual(fs.existsSync(dest), false);
  } finally {
    await origin.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("cancel stops the request and rejects with cancelled", async () => {
  const origin = await startServer("slow");
  const dir = tempDir();
  const dest = path.join(dir, "model.gguf");
  try {
    const controller = downloadWithResume({
      url: origin.url,
      destPath: dest,
      maxRetries: 0,
    });
    setTimeout(() => controller.cancel(), 30);
    await assert.rejects(controller.promise, (err) => err.cancelled === true);
    assert.strictEqual(fs.existsSync(dest), false);
  } finally {
    await origin.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
