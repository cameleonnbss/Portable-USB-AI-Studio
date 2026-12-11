/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * End-to-end check of resumable model downloads against a real studio.
 *
 * A local origin server stands in for Hugging Face. It drops the first
 * connection on purpose, then serves byte ranges. The script proves that:
 *   - the studio retries on its own and finishes the file byte-for-byte;
 *   - the retry asked for the missing bytes (Range header), not the whole file;
 *   - a download that runs out of retries keeps its `.part` file;
 *   - pressing Download again resumes that `.part` instead of starting at 0;
 *   - cancel still removes the partial file.
 *
 *   node scripts/dev/download-resume-e2e.cjs
 *   E2E_PORT=3231 node scripts/dev/download-resume-e2e.cjs
 */

"use strict";

const crypto = require("crypto");
const fs = require("fs");
const http = require("http");
const os = require("os");
const path = require("path");
const { spawn } = require("child_process");

const PORT = Number(process.env.E2E_PORT || 3231);
const ROOT = process.env.E2E_ROOT || fs.mkdtempSync(path.join(os.tmpdir(), "studio-resume-e2e-"));
const SKIP_START = process.env.E2E_NO_SPAWN === "1";
const FILE_BYTES = 4 * 1024 * 1024;
const BODY = Buffer.alloc(FILE_BYTES);
for (let index = 0; index < BODY.length; index += 1) BODY[index] = (index * 7 + 13) % 253;
const DIGEST = crypto.createHash("sha256").update(BODY).digest("hex");

let failures = 0;
let skipped = 0;
function check(label, condition, detail = "") {
  console.log(`${condition ? "PASS" : "FAIL"}  ${label}${detail ? ` — ${detail}` : ""}`);
  if (!condition) failures += 1;
}
function skip(label, detail = "") {
  skipped += 1;
  console.log(`SKIP  ${label}${detail ? ` — ${detail}` : ""}`);
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function request(method, pathname, payload) {
  return new Promise((resolve, reject) => {
    const body = payload === undefined ? null : JSON.stringify(payload);
    const req = http.request({
      host: "127.0.0.1",
      port: PORT,
      path: pathname,
      method,
      timeout: 30000,
      headers: body ? { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(body) } : {},
    }, (res) => {
      const chunks = [];
      res.on("data", (chunk) => chunks.push(chunk));
      res.on("end", () => {
        let data = null;
        try { data = JSON.parse(Buffer.concat(chunks).toString("utf8")); } catch (_) {}
        resolve({ status: res.statusCode, data });
      });
    });
    req.on("timeout", () => req.destroy(new Error("request timed out")));
    req.on("error", reject);
    if (body) req.write(body);
    req.end();
  });
}

async function waitForStudio() {
  const deadline = Date.now() + 60000;
  while (Date.now() < deadline) {
    try {
      const res = await request("GET", "/api/version");
      if (res.status === 200) return;
    } catch (_) {}
    await sleep(250);
  }
  throw new Error("the studio did not start");
}

/**
 * Origin server. `plan` is a list of behaviours, one per request:
 *   { mode: "abort", after } — send `after` bytes then drop the socket
 *   { mode: "range" } — honour Range, else 200
 *   { mode: "slow" } — send slowly (for cancel)
 * Once the plan is exhausted, "range" is used.
 */
function startOrigin(plan = []) {
  const requests = [];
  const server = http.createServer((req, res) => {
    requests.push({ range: req.headers.range || "" });
    const step = plan.shift() || { mode: "range" };
    if (step.mode === "abort") {
      res.writeHead(200, { "Content-Type": "application/octet-stream", "Content-Length": BODY.length });
      res.write(BODY.subarray(0, step.after));
      setTimeout(() => res.destroy(), 10);
      return;
    }
    if (step.mode === "slow") {
      res.writeHead(200, { "Content-Type": "application/octet-stream", "Content-Length": BODY.length });
      let offset = 0;
      const timer = setInterval(() => {
        if (offset >= BODY.length) { clearInterval(timer); res.end(); return; }
        res.write(BODY.subarray(offset, offset + 2048));
        offset += 2048;
      }, 10);
      req.on("close", () => clearInterval(timer));
      return;
    }
    const match = /^bytes=(\d+)-$/.exec(req.headers.range || "");
    if (match && Number(match[1]) < BODY.length) {
      const start = Number(match[1]);
      res.writeHead(206, {
        "Content-Type": "application/octet-stream",
        "Content-Length": BODY.length - start,
        "Content-Range": `bytes ${start}-${BODY.length - 1}/${BODY.length}`,
      });
      res.end(BODY.subarray(start));
      return;
    }
    res.writeHead(200, { "Content-Type": "application/octet-stream", "Content-Length": BODY.length });
    res.end(BODY);
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      resolve({
        url: `http://127.0.0.1:${server.address().port}/demo-model.gguf`,
        requests,
        plan,
        close: () => new Promise((done) => server.close(done)),
        reset() { requests.length = 0; },
      });
    });
  });
}

/** Poll until a parallel batch is no longer running. */
async function waitForBatch(timeoutMs = 60000) {
  const deadline = Date.now() + timeoutMs;
  let last = null;
  while (Date.now() < deadline) {
    const res = await request("GET", "/api/models/batch/progress");
    last = res.data || null;
    if (last && last.running === false) return last;
    await sleep(200);
  }
  throw new Error(`the batch did not settle: ${JSON.stringify(last)}`);
}

/** Poll until the single download is no longer active. */
async function waitForDownload(timeoutMs = 60000) {
  const deadline = Date.now() + timeoutMs;
  let last = null;
  while (Date.now() < deadline) {
    const res = await request("GET", "/api/download-progress");
    last = res.data || null;
    if (last && last.active === false) return last;
    await sleep(200);
  }
  throw new Error(`the download did not settle: ${JSON.stringify(last)}`);
}

async function main() {
  fs.mkdirSync(path.join(ROOT, "app", "config"), { recursive: true });
  fs.writeFileSync(path.join(ROOT, "app", "config", "plugins.json"), "{\"version\":1,\"plugins\":{}}\n");
  const modelsDir = path.join(ROOT, "app", "models");

  let studio = null;
  let log = "";
  if (!SKIP_START) {
    studio = spawn(process.execPath, [path.join(__dirname, "..", "exe", "entry.cjs"), "serve"], {
      cwd: path.join(__dirname, "..", ".."),
      env: { ...process.env, PORT: String(PORT), STUDIO_NO_BROWSER: "1", STUDIO_ROOT: ROOT },
      stdio: ["ignore", "pipe", "pipe"],
    });
    studio.stdout.on("data", (chunk) => { log += chunk.toString(); });
    studio.stderr.on("data", (chunk) => { log += chunk.toString(); });
  }

  let origin = null;
  try {
    if (!SKIP_START) await waitForStudio();

    // ── 1. One press, one dropped connection, finished file ────────────────
    origin = await startOrigin([{ mode: "abort", after: 1024 * 1024 }]);
    const first = await request("POST", "/api/download-model", { url: origin.url });
    check("the download starts", first.status === 200 && first.data?.ok === true, String(first.data?.error || ""));
    const settled = await waitForDownload();
    check("the download finishes after the dropped connection", settled?.error === null, String(settled?.error || ""));
    check("the studio retried on its own", origin.requests.length === 2, `${origin.requests.length} requests`);
    const retryStart = Number((/^bytes=(\d+)-$/.exec(origin.requests[1]?.range || "") || [])[1] || 0);
    check("the retry asked for the missing bytes", retryStart > 0, origin.requests[1]?.range || "(none)");
    check("the progress reports the resume offset", Number(settled?.resumedFrom) === retryStart, `${settled?.resumedFrom} vs ${retryStart}`);
    check("the progress reaches 100", Number(settled?.progress) === 100, String(settled?.progress));

    const saved = path.join(modelsDir, "demo-model.gguf");
    const savedOk = fs.existsSync(saved);
    check("the model file is saved", savedOk);
    if (savedOk) {
      const digest = crypto.createHash("sha256").update(fs.readFileSync(saved)).digest("hex");
      check("the resumed file is byte-for-byte identical", digest === DIGEST, `${fs.statSync(saved).size} bytes`);
      check("the partial file is gone", fs.existsSync(`${saved}.part`) === false);
    }
    fs.rmSync(saved, { force: true });
    await origin.close();

    // ── 2. Out of retries: the partial file survives ───────────────────────
    origin = await startOrigin(Array.from({ length: 8 }, () => ({ mode: "abort", after: 512 * 1024 })));
    const startAgain = await request("POST", "/api/download-model", { url: origin.url });
    check("a second model download starts", startAgain.status === 200, String(startAgain.data?.error || ""));
    const failed = await waitForDownload();
    check("the download reports an error after its retries", Boolean(failed?.error), String(failed?.error || "").slice(0, 80));
    const partSize = (() => { try { return fs.statSync(`${saved}.part`).size; } catch (_) { return 0; } })();
    check("the partial file is kept for the next try", partSize > 0, `${partSize} bytes`);
    check("no broken model file is saved", fs.existsSync(saved) === false);

    // ── 3. Pressing Download again resumes the partial file ───────────────
    await origin.close();
    origin = await startOrigin([{ mode: "range" }]);
    const third = await request("POST", "/api/download-model", { url: origin.url });
    check("the retry starts", third.status === 200, String(third.data?.error || ""));
    const resumed = await waitForDownload();
    check("the third attempt completes", resumed?.error === null, String(resumed?.error || ""));
    check("it asked for the resume offset, not byte 0", /^bytes=[1-9]\d*-$/.test(origin.requests[0]?.range || ""), origin.requests[0]?.range || "(none)");
    const finalOk = fs.existsSync(saved) && crypto.createHash("sha256").update(fs.readFileSync(saved)).digest("hex") === DIGEST;
    check("the resumed model is byte-for-byte identical", finalOk);
    fs.rmSync(saved, { force: true });
    await origin.close();

    // ── 4. Cancel still deletes the partial file ──────────────────────────
    origin = await startOrigin([{ mode: "slow" }]);
    const slow = await request("POST", "/api/download-model", { url: origin.url });
    check("the slow download starts", slow.status === 200, String(slow.data?.error || ""));
    await sleep(300);
    const cancel = await request("POST", "/api/cancel-download");
    check("cancel is accepted", cancel.status === 200 && cancel.data?.ok === true);
    await sleep(300);
    check("cancel removes the partial file", fs.existsSync(`${saved}.part`) === false);
    check("cancel reports a stopped download", (await request("GET", "/api/download-progress")).data?.active === false);
    await origin.close();

    // ── 5. The parallel multi-model download resumes too ──────────────────
    origin = await startOrigin([{ mode: "abort", after: 200 * 1024 }]);
    const batchName = "batch-model.gguf";
    const batch = await request("POST", "/api/models/batch", {
      kind: "image",
      items: [{ filename: batchName, url: origin.url, kind: "image" }],
    });
    check("the batch starts", batch.status === 200 && batch.data?.ok === true, String(batch.data?.error || ""));
    const batchDone = await waitForBatch();
    const batchItem = (batchDone?.items || []).find((item) => item.filename === batchName) || {};
    check("the batch item completes", batchItem.error === null && batchItem.progress === 100, String(batchItem.error || batchItem.progress));
    check("the batch item reports its resume offset", Number(batchItem.resumedFrom) > 0, String(batchItem.resumedFrom));
    const batchPath = path.join(modelsDir, batchName);
    const batchOk = fs.existsSync(batchPath) && crypto.createHash("sha256").update(fs.readFileSync(batchPath)).digest("hex") === DIGEST;
    check("the batch model is byte-for-byte identical", batchOk);
    fs.rmSync(batchPath, { force: true });
    await origin.close();
  } catch (err) {
    console.error("download resume e2e failed:", err.message || err);
    failures += 1;
  } finally {
    if (origin) { try { await origin.close(); } catch (_) {} }
    if (studio) {
      try { studio.kill("SIGTERM"); } catch (_) {}
    }
    if (failures > 0 && log) {
      console.log("\n--- studio log tail ---");
      console.log(log.slice(-2500));
    }
    if (!process.env.E2E_ROOT) {
      try { fs.rmSync(ROOT, { recursive: true, force: true }); } catch (_) {}
    }
  }

  console.log(`\n${failures === 0 ? "All download resume checks passed" : `${failures} download resume check(s) failed`}${skipped ? ` (${skipped} skipped)` : ""}.`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error("download resume e2e failed:", err);
  process.exit(1);
});
