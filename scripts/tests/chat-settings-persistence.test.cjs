/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * Generation settings belong to one conversation. Change them, stop the
 * server, start it again on the same folder: the values come back and the
 * JSON export carries them.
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
const PORT = 3151;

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
        resolve({ status: res.statusCode, data });
      });
    });
    req.on("error", reject);
    req.setTimeout(10000, () => req.destroy(new Error(`timeout on ${route}`)));
    if (payload) req.write(payload);
    req.end();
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
  return child;
}

function stopServer(child) {
  return new Promise((resolve) => {
    if (child.exitCode !== null) { resolve(); return; }
    child.once("exit", resolve);
    child.kill("SIGTERM");
  });
}

test("temperature, top P and max tokens survive a restart and reach the JSON export", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "studio-chat-settings-"));
  fs.mkdirSync(path.join(root, "app", "dist"), { recursive: true });
  fs.writeFileSync(path.join(root, "app", "dist", "index.html"), "<!doctype html><title>test</title>");
  const settings = {
    systemPrompt: "Answer in short French sentences.",
    temperature: 1.25,
    topP: 0.35,
    maxTokens: 640,
    model: "",
  };
  const conversation = {
    id: "chat_settings_restart",
    title: "Settings that stay",
    model: "tiny.gguf",
    timestamp: Date.now(),
    chatSettings: settings,
    messages: [
      { role: "user", content: "Bonjour" },
      { role: "assistant", content: "Salut." },
    ],
  };

  let child = await startServer(root);
  try {
    const saved = await request("POST", "/api/llm/save-conversation", { conversation });
    assert.equal(saved.status, 200);
    assert.equal(saved.data.conversation.chatSettings.temperature, 1.25);
    assert.equal(saved.data.conversation.chatSettings.topP, 0.35);
    await stopServer(child);

    child = await startServer(root);
    const list = await request("GET", "/api/llm/conversations");
    const restored = list.data.conversations.find((item) => item.id === conversation.id);
    assert.ok(restored, "the conversation is on disk after the restart");
    assert.deepEqual(restored.chatSettings, settings);
    assert.equal(restored.messages.length, 2);

    const exported = await request("POST", "/api/llm/export-conversation", { id: conversation.id, format: "json" });
    assert.equal(exported.status, 200);
    const json = JSON.parse(exported.data.export.content);
    assert.deepEqual(json.conversation.chatSettings, settings, "the export carries every setting");
    assert.equal(json.conversation.messages[1].content, "Salut.");
  } finally {
    await stopServer(child);
    fs.rmSync(root, { recursive: true, force: true });
  }
});
