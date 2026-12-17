/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * Proof on a real server: three saved conversations, one rare word in two of
 * them. The search returns exactly those two, ignores case and accents, and
 * points at the message and the words around the match.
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
const PORT = 3132;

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

function startServer(root) {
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
  return { child, logs: () => logs };
}

async function waitForServer(child, logs) {
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`server did not start:\n${logs()}`)), 15000);
    child.stdout.on("data", () => {
      if (logs().includes("Running")) { clearTimeout(timer); resolve(); }
    });
    child.on("exit", (code) => { clearTimeout(timer); reject(new Error(`server exited (${code}):\n${logs()}`)); });
  });
}

test("a rare word in two of three conversations returns two results, with the right passage", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "studio-search-"));
  fs.mkdirSync(path.join(root, "app", "dist"), { recursive: true });
  fs.writeFileSync(path.join(root, "app", "dist", "index.html"), "<!doctype html><title>test</title>");
  const { child, logs } = startServer(root);
  try {
    await waitForServer(child, logs);

    const chats = [
      {
        id: "chat_cafe",
        title: "Café notes",
        timestamp: 1000,
        messages: [
          { role: "user", content: "Find a quiet hotel in Zanzibar, then a café for breakfast." },
          { role: "assistant", content: "The east coast is calm." },
        ],
      },
      {
        id: "chat_pack",
        title: "Packing list",
        timestamp: 2000,
        messages: [
          { role: "user", content: "What do I take?" },
          { role: "assistant", content: "We should visit ZANZIBAR in May, then the mainland." },
        ],
      },
      {
        id: "chat_salt",
        title: "Cooking",
        timestamp: 3000,
        messages: [{ role: "user", content: "The soup needs salt." }],
      },
    ];
    for (const conversation of chats) {
      const saved = await request("POST", "/api/llm/save-conversation", { conversation });
      assert.equal(saved.status, 200, saved.raw);
    }

    const found = await request("GET", `/api/llm/conversations/search?q=${encodeURIComponent("zanzibar")}`);
    assert.equal(found.status, 200);
    assert.equal(found.data.count, 2);
    const ids = found.data.results.map((result) => result.id).sort();
    assert.deepEqual(ids, ["chat_cafe", "chat_pack"]);
    assert.ok(!ids.includes("chat_salt"), "the conversation without the word is not returned");

    const cafeResult = found.data.results.find((result) => result.id === "chat_cafe");
    assert.equal(cafeResult.messageIndex, 0);
    assert.equal(cafeResult.role, "user");
    assert.equal(cafeResult.match, "Zanzibar");
    assert.match(cafeResult.before, /quiet hotel in/);
    assert.match(cafeResult.after, /\./);

    const pack = found.data.results.find((result) => result.id === "chat_pack");
    assert.equal(pack.messageIndex, 1);
    assert.equal(pack.match, "ZANZIBAR");

    // Case and accents are ignored, and the snippet keeps the saved spelling.
    const accent = await request("GET", `/api/llm/conversations/search?q=${encodeURIComponent("CAFE")}`);
    assert.equal(accent.status, 200);
    assert.equal(accent.data.count, 1);
    assert.equal(accent.data.results[0].id, "chat_cafe");
    assert.equal(accent.data.results[0].match, "café");

    // A title match without a message match is returned for the title filter,
    // with no invented passage.
    const titleOnly = await request("GET", "/api/llm/conversations/search?q=notes");
    assert.equal(titleOnly.status, 200);
    assert.equal(titleOnly.data.count, 1);
    assert.equal(titleOnly.data.results[0].id, "chat_cafe");
    assert.equal(titleOnly.data.results[0].titleMatch, true);
    assert.equal(titleOnly.data.results[0].messageIndex, null);
    assert.equal(titleOnly.data.results[0].match, "");

    // A title and message match keeps the message passage and marks the title.
    const both = await request("GET", `/api/llm/conversations/search?q=${encodeURIComponent("cafe")}`);
    assert.equal(both.data.results[0].titleMatch, true);
    assert.equal(both.data.results[0].messageIndex, 0);

    const empty = await request("GET", "/api/llm/conversations/search?q=");
    assert.equal(empty.data.count, 0);
    assert.deepEqual(empty.data.results, []);
  } finally {
    child.kill("SIGTERM");
    await new Promise((resolve) => child.on("exit", resolve));
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("normalizeText folds accents and case for the server search", () => {
  const { normalizeText, searchConversations } = require("../server/conversation-search.cjs");
  assert.equal(normalizeText("Résumé ÉTÉ"), "resume ete");
  const results = searchConversations([
    { id: "a", title: "Résumé", messages: [{ role: "assistant", content: "Le CAFÉ est ouvert." }] },
    { id: "b", title: "Other", messages: [{ role: "user", content: "Nothing here." }] },
  ], "cafe");
  assert.equal(results.length, 1);
  assert.equal(results[0].id, "a");
  assert.equal(results[0].match, "CAFÉ");
  assert.equal(results[0].messageIndex, 0);
});
