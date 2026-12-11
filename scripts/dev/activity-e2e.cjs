/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * End-to-end check of GET /api/activity against a real studio:
 *   - a slow model download appears as a running download row;
 *   - an offline video render appears as a running video row;
 *   - both finish and appear once in `recent`;
 *   - a cancelled download is reported as cancelled;
 *   - repeated polls do not duplicate a result.
 *
 *   node scripts/dev/activity-e2e.cjs
 *   E2E_PORT=3232 node scripts/dev/activity-e2e.cjs
 */

"use strict";

const fs = require("fs");
const http = require("http");
const os = require("os");
const path = require("path");
const { spawn } = require("child_process");

const PORT = Number(process.env.E2E_PORT || 3232);
const ROOT = process.env.E2E_ROOT || fs.mkdtempSync(path.join(os.tmpdir(), "studio-activity-e2e-"));
const SKIP_START = process.env.E2E_NO_SPAWN === "1";
const FILE_BYTES = 40 * 1024 * 1024;
const BODY = Buffer.alloc(FILE_BYTES, 5);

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

/** A slow origin so the download stays visible long enough to be observed. */
function startOrigin() {
  const server = http.createServer((req, res) => {
    const match = /^bytes=(\d+)-$/.exec(req.headers.range || "");
    const start = match ? Number(match[1]) : 0;
    res.writeHead(match ? 206 : 200, {
      "Content-Type": "application/octet-stream",
      "Content-Length": FILE_BYTES - start,
      ...(match ? { "Content-Range": `bytes ${start}-${FILE_BYTES - 1}/${FILE_BYTES}` } : {}),
    });
    let sent = start;
    const chunk = Buffer.alloc(256 * 1024, 5);
    const timer = setInterval(() => {
      if (sent >= FILE_BYTES) { clearInterval(timer); res.end(); return; }
      res.write(chunk);
      sent += chunk.length;
    }, 60); // ~4 MB/s
    req.on("close", () => clearInterval(timer));
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      resolve({
        url: `http://127.0.0.1:${server.address().port}`,
        close: () => new Promise((done) => server.close(done)),
      });
    });
  });
}

async function activity() {
  const res = await request("GET", "/api/activity");
  return res.data || {};
}

async function waitFor(predicate, timeoutMs = 30000, label = "condition") {
  const deadline = Date.now() + timeoutMs;
  let last = null;
  while (Date.now() < deadline) {
    last = await activity();
    if (predicate(last)) return last;
    await sleep(150);
  }
  throw new Error(`timed out waiting for ${label}: ${JSON.stringify(last).slice(0, 400)}`);
}

async function main() {
  fs.mkdirSync(path.join(ROOT, "app", "config"), { recursive: true });
  fs.writeFileSync(path.join(ROOT, "app", "config", "plugins.json"), "{\"version\":1,\"plugins\":{}}\n");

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

    const empty = await activity();
    check("the activity endpoint answers", empty.ok === true && Array.isArray(empty.active) && Array.isArray(empty.recent));
    check("nothing runs on a fresh studio", empty.active.length === 0, `${empty.active.length} active`);

    // ── A slow download is visible while it runs ──────────────────────────
    origin = await startOrigin();
    const started = await request("POST", "/api/download-model", { url: `${origin.url}/activity-model.safetensors` });
    check("the download starts", started.status === 200, String(started.data?.error || ""));
    const running = await waitFor(
      (data) => (data.active || []).some((item) => item.id === "download:activity-model.safetensors"),
      15000,
      "the download row"
    );
    const downloadRow = running.active.find((item) => item.id === "download:activity-model.safetensors");
    check("the download row is a download", downloadRow.kind === "download" && downloadRow.kindLabel === "Download");
    check("the download row points at Model Manager", downloadRow.tab === "models");
    check("the download row has a progress", downloadRow.progress != null && downloadRow.progress >= 0, String(downloadRow.progress));

    // ── An offline video render is visible while it runs ──────────────────
    const motion = await request("POST", "/api/video/motion", {
      prompt: "a cat walking on the moon",
      seconds: 8,
      fps: 24,
      ratio: "16:9",
    });
    check("the motion render starts", motion.status === 200 && Boolean(motion.data?.task?.id), String(motion.data?.error || ""));
    const videoId = motion.data?.task?.id;
    // A short render can finish before the first poll; it is then already in
    // `recent`, which is exactly the alert the UI shows.
    const withVideo = await waitFor(
      (data) => (data.active || []).some((item) => item.id === `video:${videoId}`)
        || (data.recent || []).some((item) => item.id === `video:${videoId}`),
      15000,
      "the video row"
    );
    const videoRow = (withVideo.active || []).find((item) => item.id === `video:${videoId}`)
      || (withVideo.recent || []).find((item) => item.id === `video:${videoId}`);
    check("the video row is a video", videoRow.kind === "video" && videoRow.tab === "video");
    check("the video row names the prompt", /cat walking on the moon/i.test(videoRow.title), videoRow.title);

    // ── Both finish and land in recent exactly once ───────────────────────
    const finished = await waitFor(
      (data) => {
        const recent = data.recent || [];
        return recent.some((item) => item.id === "download:activity-model.safetensors")
          && recent.some((item) => item.id === `video:${videoId}`)
          && (data.active || []).length === 0;
      },
      90000,
      "both results"
    );
    const downloadResult = finished.recent.find((item) => item.id === "download:activity-model.safetensors");
    const videoResult = finished.recent.find((item) => item.id === `video:${videoId}`);
    check("the download result is done", downloadResult.status === "done", downloadResult.status);
    check("the video result is done", videoResult.status === "done", videoResult.status);
    check("the result carries a finish time", Boolean(downloadResult.finishedAt) && Boolean(videoResult.finishedAt));

    const again = await activity();
    const downloadCount = (again.recent || []).filter((item) => item.id === "download:activity-model.safetensors").length;
    check("a repeated poll does not duplicate the result", downloadCount === 1, `${downloadCount} entries`);

    // ── A cancelled download is reported as cancelled ─────────────────────
    const second = await request("POST", "/api/download-model", { url: `${origin.url}/cancel-me.safetensors` });
    check("the second download starts", second.status === 200, String(second.data?.error || ""));
    await waitFor(
      (data) => (data.active || []).some((item) => item.id === "download:cancel-me.safetensors"),
      15000,
      "the second download row"
    );
    const cancel = await request("POST", "/api/cancel-download");
    check("cancel is accepted", cancel.status === 200 && cancel.data?.ok === true);
    const cancelled = await waitFor(
      (data) => (data.recent || []).some((item) => item.id === "download:cancel-me.safetensors"),
      15000,
      "the cancelled result"
    );
    const cancelRow = cancelled.recent.find((item) => item.id === "download:cancel-me.safetensors");
    check("the cancelled download is reported as cancelled", cancelRow.status === "cancelled", cancelRow.status);
  } catch (err) {
    console.error("activity e2e failed:", err.message || err);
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

  console.log(`\n${failures === 0 ? "All activity checks passed" : `${failures} activity check(s) failed`}${skipped ? ` (${skipped} skipped)` : ""}.`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error("activity e2e failed:", err);
  process.exit(1);
});
