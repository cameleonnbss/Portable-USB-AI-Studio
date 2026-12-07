/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * End-to-end check of the Code Agent over HTTP.
 *
 * Phase 1 uses STUDIO_AGENT_LLM_URL; phase 2 saves the same server through the
 * UI/API settings and checks persistence and masked keys. Both phases run a real
 * studio process against a fake OpenAI-compatible server, so no model is needed.
 * Exits non-zero on the first failure.
 *
 *   node scripts/dev/agent-e2e.cjs
 */

"use strict";

const http = require("http");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawn } = require("child_process");

const STUDIO_PORT = Number(process.env.E2E_PORT || 3199);
const SETTINGS_PORT = STUDIO_PORT + 1;
const WORKSPACE = fs.mkdtempSync(path.join(os.tmpdir(), "studio-e2e-work-"));
const DATA_ROOT = fs.mkdtempSync(path.join(os.tmpdir(), "studio-e2e-data-"));
const SETTINGS_ROOT = fs.mkdtempSync(path.join(os.tmpdir(), "studio-e2e-settings-"));

const results = [];
function check(label, condition, detail = "") {
  results.push({ label, ok: Boolean(condition), detail });
  console.log(`${condition ? "PASS" : "FAIL"}  ${label}${detail ? ` — ${detail}` : ""}`);
  if (!condition) {
    console.error(`\nE2E failed: ${label}${detail ? ` (${detail})` : ""}`);
    process.exit(1);
  }
}

function json(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(body) });
  res.end(body);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function request(port, method, pathname, payload) {
  return new Promise((resolve, reject) => {
    const body = payload === undefined ? null : JSON.stringify(payload);
    const req = http.request({
      host: "127.0.0.1",
      port,
      path: pathname,
      method,
      timeout: 5000,
      headers: body ? { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(body) } : {},
    }, (res) => {
      let text = "";
      res.setEncoding("utf8");
      res.on("data", (chunk) => { text += chunk; });
      res.on("end", () => {
        let data = null;
        try { data = text ? JSON.parse(text) : null; } catch (_) {}
        resolve({ status: res.statusCode, data, text });
      });
    });
    req.on("timeout", () => req.destroy(new Error("request timed out")));
    req.on("error", reject);
    if (body) req.write(body);
    req.end();
  });
}

async function waitForStudio(port, timeoutMs = 20000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await request(port, "GET", "/api/version");
      if (res.status === 200 && res.data?.version) return res.data;
    } catch (_) {}
    await sleep(250);
  }
  throw new Error(`the studio on :${port} did not start`);
}

async function waitForSession(port, id, predicate, timeoutMs = 20000) {
  const deadline = Date.now() + timeoutMs;
  let session = null;
  while (Date.now() < deadline) {
    const res = await request(port, "GET", `/api/agent/sessions/${id}`);
    session = res.data?.session;
    if (session && predicate(session)) return session;
    await sleep(200);
  }
  throw new Error(`session never reached the expected state (last status: ${session?.status})`);
}

// Responses for successive model calls: tool call, then a final answer, twice.
const scriptedReplies = [
  '```tool\n{"tool":"write_file","path":"hello.txt","content":"from the agent"}\n```',
  "FINAL: wrote hello.txt with the agent.",
  '```tool\n{"tool":"write_file","path":"second.txt","content":"no approval needed"}\n```',
  "FINAL: wrote second.txt.",
];
let replyIndex = 0;

const mock = http.createServer((req, res) => {
  let body = "";
  req.on("data", (chunk) => { body += chunk; });
  req.on("end", () => {
    if (!req.url.endsWith("/chat/completions")) return json(res, 404, { error: "unknown endpoint" });
    const reply = scriptedReplies[Math.min(replyIndex, scriptedReplies.length - 1)];
    replyIndex += 1;
    json(res, 200, {
      id: "chatcmpl-e2e",
      object: "chat.completion",
      choices: [{ index: 0, message: { role: "assistant", content: reply }, finish_reason: "stop" }],
    });
  });
});

const children = [];
function startStudio(port, dataRoot, extraEnv = {}) {
  const child = spawn(process.execPath, [path.join(__dirname, "..", "exe", "entry.cjs"), "serve"], {
    cwd: path.join(__dirname, "..", ".."),
    env: {
      ...process.env,
      PORT: String(port),
      STUDIO_NO_BROWSER: "1",
      STUDIO_ROOT: dataRoot,
      ...extraEnv,
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let log = "";
  child.stdout.on("data", (chunk) => { log += chunk.toString(); });
  child.stderr.on("data", (chunk) => { log += chunk.toString(); });
  child.getLog = () => log;
  children.push(child);
  return child;
}

async function main() {
  await new Promise((resolve) => mock.listen(0, "127.0.0.1", resolve));
  const mockPort = mock.address().port;
  const mockUrl = `http://127.0.0.1:${mockPort}/v1`;
  console.log(`Mock model on :${mockPort}, workspace ${WORKSPACE}`);

  const cleanup = () => {
    for (const child of children) {
      try { child.kill("SIGKILL"); } catch (_) {}
    }
    try { mock.close(); } catch (_) {}
  };
  process.on("exit", cleanup);

  try {
    // ---------------------------------------------------------------- phase 1
    const studio = startStudio(STUDIO_PORT, DATA_ROOT, {
      STUDIO_AGENT_LLM_URL: mockUrl,
      STUDIO_AGENT_LLM_MODEL: "e2e-model",
    });

    const version = await waitForStudio(STUDIO_PORT);
    check("studio answers /api/version", /^\d+\.\d+\.\d+$/.test(String(version.version)), version.version);

    const info = await request(STUDIO_PORT, "GET", "/api/agent/tools");
    check("agent reports the external model", info.data?.llm?.ready === true && info.data?.llm?.source === "external",
      `${info.data?.llm?.source} / ${info.data?.llm?.model}`);

    const created = await request(STUDIO_PORT, "POST", "/api/agent/sessions", { workspace: WORKSPACE, requireApproval: true });
    const sessionId = created.data?.session?.id;
    check("session created with review mode", Boolean(sessionId) && created.data.session.requireApproval === true, sessionId);

    const sent = await request(STUDIO_PORT, "POST", `/api/agent/sessions/${sessionId}/message`, { message: "create hello.txt" });
    check("message accepted (202)", sent.status === 202, `HTTP ${sent.status}`);

    const paused = await waitForSession(STUDIO_PORT, sessionId, (session) => session.status === "awaiting");
    check("run paused for approval", paused.pending?.tool === "write_file", paused.pending?.tool);
    check("pending preview contains the diff", String(paused.pending?.preview || "").includes("+ from the agent"));
    check("nothing written before approval", !fs.existsSync(path.join(WORKSPACE, "hello.txt")));

    const approved = await request(STUDIO_PORT, "POST", `/api/agent/sessions/${sessionId}/approve`, { approved: true });
    check("approve accepted", approved.status === 200, `HTTP ${approved.status}`);

    const done = await waitForSession(STUDIO_PORT, sessionId, (session) => session.status === "done");
    check("file written after approval", fs.readFileSync(path.join(WORKSPACE, "hello.txt"), "utf8") === "from the agent");
    check("tool step recorded", done.steps?.length === 1 && done.steps[0].tool === "write_file");
    check("final answer present", done.messages.some((message) => message.role === "assistant" && /wrote hello\.txt/.test(message.text)));

    const auto = await request(STUDIO_PORT, "POST", "/api/agent/sessions", { workspace: WORKSPACE });
    const autoId = auto.data?.session?.id;
    await request(STUDIO_PORT, "POST", `/api/agent/sessions/${autoId}/message`, { message: "create second.txt" });
    const autoDone = await waitForSession(STUDIO_PORT, autoId, (session) => session.status === "done");
    check("session without review writes directly", fs.existsSync(path.join(WORKSPACE, "second.txt")) && autoDone.steps.length === 1);

    const listing = await request(STUDIO_PORT, "GET", `/api/agent/sessions/${autoId}/files?path=.`);
    check("explorer lists the new files", listing.data?.entries?.some((entry) => entry.name === "second.txt"));
    const preview = await request(STUDIO_PORT, "GET", `/api/agent/sessions/${autoId}/file?path=second.txt`);
    check("explorer previews the file", preview.data?.content === "no approval needed");
    const escape = await request(STUDIO_PORT, "GET", `/api/agent/sessions/${autoId}/files?path=../..`);
    check("explorer rejects escaping paths", escape.status === 400 && /escapes the workspace/.test(escape.data?.error || ""));

    try { studio.kill("SIGKILL"); } catch (_) {}

    // ---------------------------------------------------------------- phase 2
    // No environment variable: the backend comes from saved settings.
    const settingsStudio = startStudio(SETTINGS_PORT, SETTINGS_ROOT, {
      STUDIO_AGENT_LLM_URL: "",
      STUDIO_AGENT_LLM_MODEL: "",
    });
    await waitForStudio(SETTINGS_PORT);

    const before = await request(SETTINGS_PORT, "GET", "/api/agent/settings");
    check("settings start empty", before.data?.effective?.source === "local" && before.data?.config?.baseUrl === "");
    const beforeTools = await request(SETTINGS_PORT, "GET", "/api/agent/tools");
    check("agent not ready without a model", beforeTools.data?.llm?.ready === false);

    const bad = await request(SETTINGS_PORT, "POST", "/api/agent/settings", { baseUrl: "ftp://example.com" });
    check("invalid base URL rejected", bad.status === 400 && /http\(s\)/.test(bad.data?.error || ""), bad.data?.error);

    const saved = await request(SETTINGS_PORT, "POST", "/api/agent/settings", {
      baseUrl: `${mockUrl}/`,
      model: "e2e-settings-model",
      apiKey: "sk-e2e-secret-9876",
    });
    check("settings saved", saved.status === 200 && saved.data?.config?.baseUrl === mockUrl, saved.data?.config?.baseUrl);
    check("saved key is masked", saved.data?.config?.apiKeySet === true && !saved.text.includes("sk-e2e-secret-9876"),
      saved.data?.config?.apiKeyHint);

    const afterTools = await request(SETTINGS_PORT, "GET", "/api/agent/tools");
    check("agent ready from saved settings",
      afterTools.data?.llm?.ready === true && afterTools.data?.llm?.source === "external" && afterTools.data?.llm?.model === "e2e-settings-model",
      `${afterTools.data?.llm?.source} / ${afterTools.data?.llm?.model}`);

    const configFile = path.join(SETTINGS_ROOT, "app", "config", "agent-llm.json");
    const onDisk = JSON.parse(fs.readFileSync(configFile, "utf8"));
    check("settings persist on disk", onDisk.baseUrl === mockUrl && onDisk.apiKey === "sk-e2e-secret-9876");

    const savedSession = await request(SETTINGS_PORT, "POST", "/api/agent/sessions", { workspace: WORKSPACE });
    await request(SETTINGS_PORT, "POST", `/api/agent/sessions/${savedSession.data.session.id}/message`, { message: "say hi" });
    const replied = await waitForSession(SETTINGS_PORT, savedSession.data.session.id, (session) => session.status === "done");
    check("agent answers through the saved server",
      replied.messages.some((message) => message.role === "assistant" && message.text.length > 0));

    const reset = await request(SETTINGS_PORT, "POST", "/api/agent/settings", { baseUrl: "", model: "", clearApiKey: true });
    check("reset returns to the studio model", reset.data?.config?.baseUrl === "" && reset.data?.config?.apiKeySet === false);

    console.log(`\nAll ${results.length} end-to-end checks passed.`);
    cleanup();
    process.exit(0);
  } catch (err) {
    console.error(`\nE2E error: ${err.message}`);
    for (const child of children) {
      console.error((child.getLog ? child.getLog() : "").split("\n").slice(-15).join("\n"));
    }
    cleanup();
    process.exit(1);
  }
}

main();
