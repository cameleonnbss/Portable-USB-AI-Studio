/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * The retry delay grows and stops at 30 s. A real server answers health,
 * disappears, and answers again on the same folder: the banner can hide.
 */

const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const { spawn } = require("node:child_process");
const test = require("node:test");

const SERVE = path.resolve(__dirname, "..", "server", "serve.cjs");
const ROOT = path.resolve(__dirname, "..", "..");
const PORT = 3152;

function health() {
  return new Promise((resolve) => {
    const req = http.get({ hostname: "127.0.0.1", port: PORT, path: "/api/health", timeout: 2000, agent: false }, (res) => {
      let raw = "";
      res.on("data", (chunk) => { raw += chunk.toString(); });
      res.on("end", () => {
        try { resolve({ ok: res.statusCode === 200, data: JSON.parse(raw) }); }
        catch (_) { resolve({ ok: false, data: null }); }
      });
    });
    req.on("error", () => resolve({ ok: false, data: null }));
    req.on("timeout", () => { req.destroy(); resolve({ ok: false, data: null }); });
  });
}

async function startServer(root) {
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
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`server did not start:\n${logs}`)), 15000);
    const poll = setInterval(() => {
      if (logs.includes("Running")) { clearInterval(poll); clearTimeout(timer); resolve(); }
    }, 50);
    child.on("exit", (code) => {
      clearInterval(poll); clearTimeout(timer);
      reject(new Error(`server exited (${code}):\n${logs}`));
    });
  });
  child.readLogs = () => logs;
  return child;
}

function stopServer(child) {
  return new Promise((resolve) => {
    if (child.exitCode !== null) { resolve(); return; }
    child.once("exit", resolve);
    child.kill("SIGTERM");
  });
}

test("the retry delay grows 2, 4, 8, 16, then stays at 30 seconds", async () => {
  const { nextRetryDelay, retrySecondsLeft } = await import("../../app/frontend/src/utils/serverWatch.mjs");
  assert.deepEqual([0, 1, 2, 3, 4, 5, 99].map(nextRetryDelay), [2, 4, 8, 16, 30, 30, 30]);
  assert.equal(nextRetryDelay(-3), 2);
  assert.equal(retrySecondsLeft(Date.now() + 2100, Date.now()), 3);
  assert.equal(retrySecondsLeft(Date.now() - 5000, Date.now()), 0);
});

test("health fails while the server is down and answers again after a restart", { timeout: 30000 }, async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "studio-server-watch-"));
  fs.mkdirSync(path.join(root, "app", "dist"), { recursive: true });
  fs.writeFileSync(path.join(root, "app", "dist", "index.html"), "<!doctype html><title>test</title>");

  let child = await startServer(root);
  try {
    const before = await health();
    assert.equal(before.ok, true, "the server answers before the cut");
    assert.ok(Array.isArray(before.data.checks));

    await stopServer(child);
    await new Promise((resolve) => setTimeout(resolve, 600));
    const down = await health();
    assert.equal(down.ok, false, "no answer while the server is stopped");

    child = await startServer(root);
    await new Promise((resolve) => setTimeout(resolve, 400));
    let after = await health();
    for (let tryIndex = 0; tryIndex < 50 && !after.ok; tryIndex += 1) {
      await new Promise((resolve) => setTimeout(resolve, 100));
      after = await health();
    }
    assert.equal(after.ok, true, `the same folder answers again\n${child.readLogs()}`);
    assert.ok(after.data, "the health report is readable after the restart");
  } finally {
    await stopServer(child);
    fs.rmSync(root, { recursive: true, force: true });
  }
});
