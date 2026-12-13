/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * Export one saved conversation, then read the file on disk: the order, the
 * roles and the code block must be the same as the conversation.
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
const PORT = 3133;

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

test("a saved conversation exports a readable Markdown file and a complete JSON file", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "studio-export-"));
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

    const code = "```js\nconst a = 1;\n  const b = 2;\n```";
    const conversation = {
      id: "chat_export",
      title: "Fix guide",
      model: "local.gguf",
      timestamp: 1700000000000,
      messages: [
        { role: "user", content: "Why is the loop broken?" },
        { role: "assistant", content: `Here is the fix:\n\n${code}\n\nThat keeps the indent.` },
        { role: "user", content: "Thank you." },
      ],
    };
    const saved = await request("POST", "/api/llm/save-conversation", { conversation });
    assert.equal(saved.status, 200, saved.raw);

    const markdown = await request("POST", "/api/llm/export-conversation", { id: "chat_export", format: "md" });
    assert.equal(markdown.status, 200, markdown.raw);
    assert.equal(markdown.data.export.format, "md");
    assert.match(markdown.data.export.path, /^app\/exports\/Fix-guide-\d{4}-\d{2}-\d{2}\.md$/);

    const file = path.join(root, "app", "exports", markdown.data.export.filename);
    assert.ok(fs.existsSync(file), "the Markdown file is on the key");
    const text = fs.readFileSync(file, "utf8");
    assert.equal(text, markdown.data.export.content, "the download and the saved file are the same bytes");
    assert.match(text, /^# Fix guide$/m);
    const firstUser = text.indexOf("## User");
    const assistant = text.indexOf("## Assistant");
    const lastUser = text.indexOf("## User", firstUser + 1);
    assert.ok(firstUser >= 0 && assistant > firstUser && lastUser > assistant, "messages keep their order");
    assert.ok(text.includes(code), "the code fence and its indentation are kept whole");
    assert.match(text, /That keeps the indent\./);

    const json = await request("POST", "/api/llm/export-conversation", { id: "chat_export", format: "json" });
    assert.equal(json.status, 200, json.raw);
    assert.equal(json.data.export.format, "json");
    const jsonFile = path.join(root, "app", "exports", json.data.export.filename);
    const parsed = JSON.parse(fs.readFileSync(jsonFile, "utf8"));
    assert.equal(parsed.format, "uncensored-ai-studio.chat");
    assert.equal(parsed.version, 2);
    assert.equal(parsed.conversation.title, "Fix guide");
    assert.deepEqual(parsed.conversation.messages.map((message) => message.role), ["user", "assistant", "user"]);
    assert.equal(parsed.conversation.messages[1].content, `Here is the fix:\n\n${code}\n\nThat keeps the indent.`);

    const missing = await request("POST", "/api/llm/export-conversation", { id: "chat_absent", format: "md" });
    assert.equal(missing.status, 404);
  } finally {
    child.kill("SIGTERM");
    await new Promise((resolve) => child.on("exit", resolve));
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("a second export with the same title never overwrites the first", () => {
  const fs = require("node:fs");
  const os = require("node:os");
  const path = require("node:path");
  const { saveConversationExport } = require("../server/chat-export.cjs");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "studio-export-name-"));
  try {
    const conversation = { id: "a", title: "Same name", messages: [{ role: "user", content: "one" }] };
    const first = saveConversationExport(dir, conversation, "md", { exportedAt: new Date("2026-12-13T10:00:00Z") });
    const second = saveConversationExport(dir, conversation, "md", { exportedAt: new Date("2026-12-13T10:00:00Z") });
    assert.equal(first.filename, "Same-name-2026-12-13.md");
    assert.equal(second.filename, "Same-name-2026-12-13-2.md");
    assert.equal(fs.readFileSync(first.path, "utf8"), first.content);
    assert.equal(fs.readFileSync(second.path, "utf8"), second.content);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
