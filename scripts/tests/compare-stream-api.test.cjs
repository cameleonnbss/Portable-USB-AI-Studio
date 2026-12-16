/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * Two models answer the same question at the same time. This test uses a
 * small fake llama-server executable that streams tokens slowly and logs the
 * start and end of each request, so it can prove the two requests overlap.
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
const PORT = 3158;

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

function buildGguf() {
  const metadata = [
    kvString("general.architecture", "llama"),
    kvUint32("llama.context_length", 8192),
  ];
  const header = Buffer.alloc(24);
  header.write("GGUF", 0, "ascii");
  header.writeUInt32LE(3, 4);
  header.writeBigUInt64LE(0n, 8);
  header.writeBigUInt64LE(BigInt(metadata.length), 16);
  return Buffer.concat([header, ...metadata]);
}

function writeFakeLlamaServer(root, eventsFile) {
  const dir = path.join(root, "app", "llm-backend", "linux", "cpu");
  fs.mkdirSync(dir, { recursive: true });
  const script = path.join(dir, "llama-server");
  const source = `#!/usr/bin/env node
const http = require("http");
const fs = require("fs");
const args = process.argv.slice(2);
if (args.includes("--list-devices")) {
  console.log("Available devices:\\n CPU: fake cpu (0 MiB, 0 MiB free)");
  process.exit(0);
}
const value = (flag) => args[args.indexOf(flag) + 1];
const port = Number(value("--port"));
const model = String(value("--model") || "model.gguf");
const events = ${JSON.stringify(eventsFile)};
const log = (kind) => fs.appendFileSync(events, kind + " " + model + " " + Date.now() + "\\n");
const server = http.createServer((req, res) => {
  if (req.url === "/v1/models") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ data: [{ id: model }] }));
    return;
  }
  if (req.url === "/v1/chat/completions" && req.method === "POST") {
    let body = "";
    req.on("data", (chunk) => { body += chunk; });
    req.on("end", () => {
      log("START");
      res.writeHead(200, { "Content-Type": "text/event-stream" });
      let index = 0;
      const total = 8;
      const timer = setInterval(() => {
        if (res.destroyed) { clearInterval(timer); return; }
        if (index >= total) {
          res.write("data: " + JSON.stringify({ choices: [{ delta: {}, finish_reason: "stop" }] }) + "\\n\\n");
          res.write("data: [DONE]\\n\\n");
          res.end();
          clearInterval(timer);
          log("END");
          return;
        }
        const token = (model.startsWith("modelA") ? "A" : "B") + index + " ";
        res.write("data: " + JSON.stringify({ choices: [{ delta: { content: token } }] }) + "\\n\\n");
        index += 1;
      }, 120);
    });
    return;
  }
  res.writeHead(404);
  res.end("{}");
});
server.listen(port, "127.0.0.1");
process.on("SIGTERM", () => { server.close(() => process.exit(0)); setTimeout(() => process.exit(0), 300); });
`;
  fs.writeFileSync(script, source, { mode: 0o755 });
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
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error("timed out");
}

test("two models stream at the same time with live token rates", { timeout: 45000 }, async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "studio-compare-"));
  fs.mkdirSync(path.join(root, "app", "dist"), { recursive: true });
  fs.mkdirSync(path.join(root, "app", "llm-models"), { recursive: true });
  fs.writeFileSync(path.join(root, "app", "dist", "index.html"), "<!doctype html><title>test</title>");
  const eventsFile = path.join(root, "compare-events.log");
  fs.writeFileSync(eventsFile, "");
  writeFakeLlamaServer(root, eventsFile);
  fs.writeFileSync(path.join(root, "app", "llm-models", "modelA-test.gguf"), buildGguf());
  fs.writeFileSync(path.join(root, "app", "llm-models", "modelB-test.gguf"), buildGguf());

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

    const started = await request("POST", "/api/llm/compare/start", {
      modelA: "modelA-test.gguf",
      modelB: "modelB-test.gguf",
      question: "Say hello on both sides.",
      maxTokens: 64,
    });
    assert.equal(started.status, 202, started.raw);
    assert.ok(started.data.job.id);
    assert.equal(started.data.job.results.length, 2);

    let sawBothGenerating = false;
    let sawLiveRates = false;
    await waitFor(async () => {
      const polled = await request("GET", `/api/llm/compare/jobs/${started.data.job.id}`);
      assert.equal(polled.status, 200, polled.raw);
      const job = polled.data.job;
      const both = job.results.every((item) => item.status === "generating" && item.tokens > 0 && item.content.length > 0);
      if (both) sawBothGenerating = true;
      if (job.results.every((item) => item.tokensPerSecond > 0)) sawLiveRates = true;
      return job.status === "done" || job.status === "error";
    }, 20000);

    const final = (await request("GET", `/api/llm/compare/jobs/${started.data.job.id}`)).data.job;
    assert.equal(final.status, "done", JSON.stringify(final));
    assert.ok(sawBothGenerating, "both sides were generating during the same snapshot");
    assert.ok(sawLiveRates, "both sides showed a live token rate while streaming");
    for (const item of final.results) {
      assert.equal(item.status, "done");
      assert.ok(item.content.length > 0);
      assert.ok(item.tokens > 0);
      assert.ok(item.tokensPerSecond > 0);
      assert.equal(typeof item.totalMs, "number");
      assert.match(item.content, /^[AB]0 /, "each side received its own stream");
    }
    const events = fs.readFileSync(eventsFile, "utf8").trim().split("\n").map((line) => {
      const [kind, model, at] = line.split(" ");
      return { kind, model, at: Number(at) };
    });
    const startA = events.find((event) => event.kind === "START" && event.model === "modelA-test.gguf");
    const startB = events.find((event) => event.kind === "START" && event.model === "modelB-test.gguf");
    const endA = events.find((event) => event.kind === "END" && event.model === "modelA-test.gguf");
    const endB = events.find((event) => event.kind === "END" && event.model === "modelB-test.gguf");
    assert.ok(startA && startB && endA && endB, `missing events: ${JSON.stringify(events)}`);
    assert.ok(Math.max(startA.at, startB.at) < Math.min(endA.at, endB.at), `the two generations did not overlap: ${JSON.stringify(events)}`);

    const stopped = await request("POST", `/api/llm/compare/jobs/${started.data.job.id}/cancel`);
    assert.equal(stopped.status, 200, stopped.raw);
  } finally {
    child.kill("SIGTERM");
    await new Promise((resolve) => child.on("exit", resolve));
    fs.rmSync(root, { recursive: true, force: true });
  }
});
