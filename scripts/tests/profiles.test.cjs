/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const { spawn } = require("node:child_process");

const profiles = require("../server/profiles.cjs");

const CLEANUP = [];
test.after(() => {
  for (const dir of CLEANUP) fs.rmSync(dir, { recursive: true, force: true });
});

function tempRoot() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "studio-profile-"));
  CLEANUP.push(root);
  return root;
}

function request(port, method, urlPath, body) {
  return new Promise((resolve, reject) => {
    const data = body === undefined ? null : JSON.stringify(body);
    const req = http.request(
      {
        hostname: "127.0.0.1",
        port,
        path: urlPath,
        method,
        headers: data ? { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(data) } : {},
        timeout: 4000,
      },
      (res) => {
        let raw = "";
        res.setEncoding("utf8");
        res.on("data", (chunk) => { raw += chunk; });
        res.on("end", () => {
          try {
            resolve({ status: res.statusCode, body: JSON.parse(raw || "{}") });
          } catch (_) {
            reject(new Error(`Invalid JSON from ${urlPath}: ${raw.slice(0, 200)}`));
          }
        });
      },
    );
    req.on("timeout", () => req.destroy(new Error(`Timeout on ${urlPath}`)));
    req.on("error", reject);
    if (data) req.write(data);
    req.end();
  });
}

async function startServer(root, profile, port) {
  const child = spawn(process.execPath, [path.join(__dirname, "..", "server", "serve.cjs")], {
    env: {
      ...process.env,
      STUDIO_ROOT: root,
      STUDIO_PROFILE: profile,
      PORT: String(port),
      STUDIO_NO_PREWARM: "1",
      STUDIO_NO_BROWSER: "1",
      STUDIO_CONFIG_DIR: "",
      STUDIO_HOST: "127.0.0.1",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let output = "";
  child.stdout.on("data", (chunk) => { output += chunk; });
  child.stderr.on("data", (chunk) => { output += chunk; });

  const deadline = Date.now() + 20000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error(`Server for ${profile} exited early:\n${output}`);
    }
    try {
      const answer = await request(port, "GET", "/api/profile");
      if (answer.status === 200) return { child, port, output: () => output };
    } catch (_) {}
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  child.kill("SIGKILL");
  throw new Error(`Server for ${profile} did not start:\n${output}`);
}

async function stopServer(server) {
  if (!server || server.child.exitCode !== null) return;
  await new Promise((resolve) => {
    const timer = setTimeout(() => { try { server.child.kill("SIGKILL"); } catch (_) {} resolve(); }, 3000);
    server.child.once("exit", () => { clearTimeout(timer); resolve(); });
    server.child.kill("SIGTERM");
  });
}

function basePort() {
  return 39000 + (process.pid % 200) * 10;
}

test("profile names are safe and distinct", () => {
  assert.equal(profiles.normalizeProfileId("Alice"), "alice");
  assert.equal(profiles.normalizeProfileId("  Second User  "), "second-user");
  assert.equal(profiles.normalizeProfileId("../escape"), null);
  assert.equal(profiles.normalizeProfileId(""), null);
  assert.equal(profiles.normalizeProfileId("default"), null);
  assert.equal(profiles.normalizeProfileId("!!!@@@"), null);

  const root = tempRoot();
  assert.equal(profiles.resolveProfile(root).isolated, false);
  assert.equal(profiles.resolveProfile(root, { profile: "alice" }).isolated, true);
  assert.throws(() => profiles.resolveProfile(root, { profile: "../bad" }), /not valid/i);
});

test("two profiles on one stick never see each other's chats, settings or models", { timeout: 60000 }, async () => {
  const root = tempRoot();
  const portA = basePort();
  const portB = portA + 1;

  // Alice starts with one private text model.
  const aliceModels = path.join(root, "app", "profiles", "alice", "llm-models");
  fs.mkdirSync(aliceModels, { recursive: true });
  fs.writeFileSync(path.join(aliceModels, "alice-private.gguf"), Buffer.alloc(1024, 1));

  const alice = await startServer(root, "alice", portA);
  let bob = null;
  try {
    const aliceProfile = await request(portA, "GET", "/api/profile");
    assert.equal(aliceProfile.body.profile.id, "alice");
    assert.equal(aliceProfile.body.profile.isolated, true);
    assert.match(aliceProfile.body.profile.modelsFolder, /app\/profiles\/alice\/llm-models$/);

    await request(portA, "POST", "/api/llm/save-conversation", {
      conversation: {
        id: "chat_alice",
        title: "Alice private chat",
        messages: [{ role: "user", content: "alice secret question" }],
      },
    });
    await request(portA, "POST", "/api/settings/ui", {
      settings: { theme: "dark", language: "fr", textSettings: { temperature: 0.3 } },
    });

    bob = await startServer(root, "bob", portB);
    const bobProfile = await request(portB, "GET", "/api/profile");
    assert.equal(bobProfile.body.profile.id, "bob");
    assert.equal(bobProfile.body.profile.isolated, true);

    const bobChats = await request(portB, "GET", "/api/llm/conversations");
    assert.deepEqual(bobChats.body.conversations, [], "Bob must see no conversation of Alice");
    const bobSettings = await request(portB, "GET", "/api/settings/ui");
    assert.deepEqual(bobSettings.body.settings, {}, "Bob must see no setting of Alice");
    const bobModels = await request(portB, "GET", "/api/llm/models");
    assert.deepEqual(bobModels.body.models, [], "Bob must see no model of Alice");

    const aliceChats = await request(portA, "GET", "/api/llm/conversations");
    assert.equal(aliceChats.body.conversations.length, 1);
    assert.equal(aliceChats.body.conversations[0].id, "chat_alice");
    const aliceSettings = await request(portA, "GET", "/api/settings/ui");
    assert.equal(aliceSettings.body.settings.language, "fr");
    const aliceModelList = await request(portA, "GET", "/api/llm/models");
    assert.deepEqual(aliceModelList.body.models.map((model) => model.filename), ["alice-private.gguf"]);

    // Bob writes his own data. Alice's files and answers must stay unchanged.
    await request(portB, "POST", "/api/llm/save-conversation", {
      conversation: { id: "chat_bob", title: "Bob private chat", messages: [{ role: "user", content: "bob secret" }] },
    });
    await request(portB, "POST", "/api/settings/ui", { settings: { theme: "light", language: "en" } });

    const aliceAgain = await request(portA, "GET", "/api/llm/conversations");
    assert.deepEqual(aliceAgain.body.conversations.map((chat) => chat.id), ["chat_alice"]);
    const aliceSettingsAgain = await request(portA, "GET", "/api/settings/ui");
    assert.equal(aliceSettingsAgain.body.settings.language, "fr");
    const bobChatsAgain = await request(portB, "GET", "/api/llm/conversations");
    assert.deepEqual(bobChatsAgain.body.conversations.map((chat) => chat.id), ["chat_bob"]);
    const bobSettingsAgain = await request(portB, "GET", "/api/settings/ui");
    assert.equal(bobSettingsAgain.body.settings.language, "en");

    // The files themselves live in two different folders.
    const aliceFile = path.join(root, "app", "profiles", "alice", "chat-history", "chat_alice.json");
    const bobFile = path.join(root, "app", "profiles", "bob", "chat-history", "chat_bob.json");
    assert.equal(fs.existsSync(aliceFile), true);
    assert.equal(fs.existsSync(bobFile), true);
    assert.match(fs.readFileSync(aliceFile, "utf8"), /alice secret question/);
    assert.match(fs.readFileSync(bobFile, "utf8"), /bob secret/);
    assert.equal(fs.readFileSync(bobFile, "utf8").includes("alice"), false);
  } finally {
    await stopServer(alice);
    await stopServer(bob);
  }
});
