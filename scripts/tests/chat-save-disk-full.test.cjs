/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * A real full disk: the chat history lives on a 64 KiB tmpfs. The first save
 * fits. The second answer does not. The server must answer 507 with a clear
 * message and keep the first copy whole.
 */

"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const { spawn, spawnSync } = require("node:child_process");
const test = require("node:test");

const ROOT = path.resolve(__dirname, "..", "..");
const SERVE = path.join(ROOT, "scripts", "server", "serve.cjs");
const PORT = 3147;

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

test("a full disk keeps the previous answer and returns a clear 507", async (t) => {
  const probe = spawnSync("unshare", ["-Ur", "-m", "true"], { encoding: "utf8" });
  if (probe.status !== 0) {
    t.skip("user namespaces and tmpfs mounts are not available here");
    return;
  }

  const root = fs.mkdtempSync(path.join(os.tmpdir(), "studio-disk-full-"));
  fs.mkdirSync(path.join(root, "app", "dist"), { recursive: true });
  fs.writeFileSync(path.join(root, "app", "dist", "index.html"), "<!doctype html><title>test</title>");
  fs.mkdirSync(path.join(root, "app", "chat-history"), { recursive: true });

  const helper = `
    const { execFileSync } = require("node:child_process");
    const path = require("node:path");
    const root = process.argv[1];
    const port = process.argv[2];
    const serve = process.argv[3];
    execFileSync("mount", ["-t", "tmpfs", "-o", "size=64k", "tmpfs", path.join(root, "app", "chat-history")]);
    process.env.STUDIO_ROOT = root;
    process.env.STUDIO_NO_PREWARM = "1";
    process.env.STUDIO_NO_BROWSER = "1";
    process.env.STUDIO_HOST = "127.0.0.1";
    process.env.PORT = port;
    require(serve);
  `;

  const child = spawn("unshare", ["-Ur", "-m", process.execPath, "-e", helper, root, String(PORT), SERVE], {
    cwd: ROOT,
    stdio: ["ignore", "pipe", "pipe"],
  });
  let logs = "";
  child.stdout.on("data", (chunk) => { logs += chunk.toString(); });
  child.stderr.on("data", (chunk) => { logs += chunk.toString(); });

  try {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`server did not start:\n${logs}`)), 20000);
      const check = () => {
        if (logs.includes("Running")) {
          clearTimeout(timer);
          resolve();
        }
      };
      child.stdout.on("data", check);
      child.on("exit", (code) => {
        clearTimeout(timer);
        reject(new Error(`server exited (${code}):\n${logs}`));
      });
    });

    const small = {
      id: "chat_disk",
      title: "Disk test",
      model: "qwen.gguf",
      messages: [
        { role: "user", content: "Keep this question." },
        { role: "assistant", content: "Old answer kept." },
      ],
    };
    const first = await request("POST", "/api/llm/save-conversation", { conversation: small });
    assert.equal(first.status, 200, first.raw);

    const large = {
      ...small,
      messages: [
        ...small.messages,
        { role: "user", content: "Write a long answer." },
        { role: "assistant", content: "x".repeat(200000) },
      ],
    };
    const second = await request("POST", "/api/llm/save-conversation", { conversation: large });
    assert.equal(second.status, 507, second.raw);
    assert.equal(second.data.code, "ENOSPC");
    assert.match(second.data.error, /disk is full/i);
    assert.match(second.data.error, /free space/i);
    assert.match(second.data.error, /previous copy is still intact/i);

    const list = await request("GET", "/api/llm/conversations");
    assert.equal(list.status, 200, list.raw);
    const kept = list.data.conversations.find((conversation) => conversation.id === "chat_disk");
    assert.ok(kept, "the first conversation is still listed");
    assert.equal(kept.messages[1].content, "Old answer kept.");
    assert.equal(kept.messages.length, 2, "the failed save did not replace the old copy");
  } finally {
    child.kill("SIGTERM");
    await new Promise((resolve) => {
      if (child.exitCode !== null) resolve();
      else child.on("exit", resolve);
    });
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("the chat screen shows the save failure and keeps the text", () => {
  const app = fs.readFileSync(path.join(ROOT, "app", "frontend", "src", "App.jsx"), "utf8");
  const chat = fs.readFileSync(path.join(ROOT, "app", "frontend", "src", "components", "TextChat.jsx"), "utf8");
  const css = fs.readFileSync(path.join(ROOT, "app", "frontend", "src", "ui.css"), "utf8");
  const catalog = fs.readFileSync(path.join(ROOT, "app", "frontend", "src", "i18n", "catalog.mjs"), "utf8");
  assert.match(app, /setChatSaveError\(\{/);
  assert.match(app, /saveError=\{chatSaveError\}/);
  assert.match(app, /onRetrySave=\{retryChatSave\}/);
  assert.match(chat, /className="chat-save-error-banner"/);
  assert.match(chat, /tr\("The answer is not saved on the key"\)/);
  assert.match(chat, /tr\("Your text stays on screen\. Nothing already written is lost\."\)/);
  assert.match(chat, /onClick=\{onRetrySave\}/);
  assert.match(css, /\.chat-save-error-banner/);
  assert.match(catalog, /"The answer is not saved on the key": "La réponse n’est pas enregistrée sur la clé"/);
});
