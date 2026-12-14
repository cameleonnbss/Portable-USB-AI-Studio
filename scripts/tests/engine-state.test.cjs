/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * The permanent engine chip has five states. A real server also answers with
 * the same shape before any model is loaded.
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
const PORT = 3144;

test("idle, loading, ready, generating and error map to one visible state", () => {
  const { buildEngineState } = require("../server/engine-state.cjs");
  assert.deepEqual(buildEngineState({ running: false, model: "" }), { state: "idle", model: "", error: "" });
  assert.equal(buildEngineState({ running: true, ready: false, model: "m.gguf" }).state, "loading");
  assert.equal(buildEngineState({ running: true, ready: true, model: "m.gguf" }).state, "ready");
  assert.equal(buildEngineState({ running: true, ready: true, generating: true, model: "m.gguf" }).state, "generating");
  const error = buildEngineState({ running: true, ready: true, error: "backend exited", model: "m.gguf" });
  assert.equal(error.state, "error");
  assert.match(error.error, /backend exited/);
  assert.equal(error.model, "m.gguf");
});

test("a real server reports the engine shape in /api/llm/status", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "studio-engine-"));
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
    const status = await new Promise((resolve, reject) => {
      http.get({ hostname: "127.0.0.1", port: PORT, path: "/api/llm/status" }, (res) => {
        let raw = "";
        res.on("data", (chunk) => { raw += chunk.toString(); });
        res.on("end", () => {
          try { resolve(JSON.parse(raw)); } catch (err) { reject(err); }
        });
      }).on("error", reject);
    });
    assert.equal(status.engine.state, "idle");
    assert.equal(status.engine.model, "");
    assert.equal(status.engine.error, "");
    assert.equal(status.ready, false);
    assert.equal(status.running, false);
  } finally {
    child.kill("SIGTERM");
    await new Promise((resolve) => child.on("exit", resolve));
    fs.rmSync(root, { recursive: true, force: true });
  }
});
