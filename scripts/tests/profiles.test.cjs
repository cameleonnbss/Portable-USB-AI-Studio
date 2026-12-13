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

test("profile files can be created, renamed and deleted without mixing users", () => {
  const root = tempRoot();
  const created = profiles.createProfile(root, "Carol");
  assert.equal(created.id, "carol");
  assert.equal(fs.existsSync(path.join(root, "app", "profiles", "carol", "chat-history")), true);
  assert.throws(() => profiles.createProfile(root, "carol"), /already exists/i);

  fs.writeFileSync(path.join(root, "app", "profiles", "carol", "chat-history", "chat_carol.json"), "{}");
  const renamed = profiles.renameProfile(root, "carol", "dave");
  assert.equal(renamed.id, "dave");
  assert.equal(fs.existsSync(path.join(root, "app", "profiles", "carol")), false);
  assert.equal(fs.existsSync(path.join(root, "app", "profiles", "dave", "chat-history", "chat_carol.json")), true);

  profiles.deleteProfile(root, "dave");
  assert.equal(fs.existsSync(path.join(root, "app", "profiles", "dave")), false);
  assert.throws(() => profiles.deleteProfile(root, "default"), /cannot be deleted/i);
});

test("two real roots on one machine never see each other's files", { timeout: 60000 }, async () => {
  const rootA = tempRoot();
  const rootB = tempRoot();
  const portA = basePort() + 2;
  const portB = portA + 1;

  // Each stick has its own private model before the server starts.
  fs.mkdirSync(path.join(rootA, "app", "llm-models"), { recursive: true });
  fs.mkdirSync(path.join(rootB, "app", "llm-models"), { recursive: true });
  fs.writeFileSync(path.join(rootA, "app", "llm-models", "root-a-private.gguf"), Buffer.alloc(512, 1));
  fs.writeFileSync(path.join(rootB, "app", "llm-models", "root-b-private.gguf"), Buffer.alloc(512, 2));

  const serverA = await startServer(rootA, "", portA);
  const serverB = await startServer(rootB, "", portB);
  try {
    await request(portA, "POST", "/api/llm/save-conversation", {
      conversation: { id: "chat_root_a", title: "Stick A", messages: [{ role: "user", content: "root-a-secret" }] },
    });
    await request(portA, "POST", "/api/settings/ui", { settings: { theme: "dark", language: "fr" } });

    const bChats = await request(portB, "GET", "/api/llm/conversations");
    assert.deepEqual(bChats.body.conversations, [], "stick B must start empty");
    const bModels = await request(portB, "GET", "/api/llm/models");
    assert.deepEqual(bModels.body.models.map((model) => model.filename), ["root-b-private.gguf"]);
    const bSettings = await request(portB, "GET", "/api/settings/ui");
    assert.deepEqual(bSettings.body.settings, {});

    await request(portB, "POST", "/api/llm/save-conversation", {
      conversation: { id: "chat_root_b", title: "Stick B", messages: [{ role: "user", content: "root-b-secret" }] },
    });

    // Neither folder contains the other stick's chat, settings or model.
    assert.equal(fs.existsSync(path.join(rootB, "app", "chat-history", "chat_root_a.json")), false);
    assert.equal(fs.existsSync(path.join(rootB, "app", "llm-models", "root-a-private.gguf")), false);
    assert.equal(fs.existsSync(path.join(rootA, "app", "chat-history", "chat_root_b.json")), false);
    assert.equal(fs.existsSync(path.join(rootA, "app", "llm-models", "root-b-private.gguf")), false);
    const bFiles = [];
    const walk = (dir) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else bFiles.push(full);
      }
    };
    walk(rootB);
    for (const file of bFiles) {
      const raw = fs.readFileSync(file);
      assert.equal(raw.includes("root-a-secret"), false, `${file} leaked stick A data`);
      assert.equal(raw.includes("root-a-private"), false, `${file} leaked stick A model`);
    }
    assert.match(fs.readFileSync(path.join(rootA, "app", "chat-history", "chat_root_a.json"), "utf8"), /root-a-secret/);
    assert.match(fs.readFileSync(path.join(rootB, "app", "chat-history", "chat_root_b.json"), "utf8"), /root-b-secret/);
  } finally {
    await stopServer(serverA);
    await stopServer(serverB);
  }
});

test("switching profiles through the API keeps each profile's own data", { timeout: 90000 }, async () => {
  const root = tempRoot();
  const port = basePort() + 4;
  const server = await startServer(root, "", port);
  try {
    for (const name of ["alice", "bob"]) {
      const created = await request(port, "POST", "/api/profiles/create", { name });
      assert.equal(created.status, 200, created.body.error);
    }
    const listed = await request(port, "GET", "/api/profiles");
    assert.deepEqual(listed.body.profiles.map((item) => item.id), ["alice", "bob"]);

    const toAlice = await request(port, "POST", "/api/profile/switch", { profile: "alice" });
    assert.equal(toAlice.body.switched, true);
    assert.equal(toAlice.body.profile.id, "alice");
    await request(port, "POST", "/api/llm/save-conversation", {
      conversation: { id: "chat_alice", title: "Alice UI", messages: [{ role: "user", content: "alice-keeps-this" }] },
    });
    await request(port, "POST", "/api/settings/ui", { settings: { language: "fr", theme: "dark" } });
    fs.writeFileSync(path.join(root, "app", "profiles", "alice", "llm-models", "alice-private.gguf"), Buffer.alloc(256, 1));

    const toBob = await request(port, "POST", "/api/profile/switch", { profile: "bob" });
    assert.equal(toBob.body.profile.id, "bob");
    const bobChats = await request(port, "GET", "/api/llm/conversations");
    assert.deepEqual(bobChats.body.conversations, [], "bob must not receive alice's conversation");
    const bobSettings = await request(port, "GET", "/api/settings/ui");
    assert.deepEqual(bobSettings.body.settings, {});
    const bobModels = await request(port, "GET", "/api/llm/models");
    assert.deepEqual(bobModels.body.models, []);
    await request(port, "POST", "/api/llm/save-conversation", {
      conversation: { id: "chat_bob", title: "Bob UI", messages: [{ role: "user", content: "bob-keeps-this" }] },
    });
    await request(port, "POST", "/api/settings/ui", { settings: { language: "en", theme: "light" } });

    const backToAlice = await request(port, "POST", "/api/profile/switch", { profile: "alice" });
    assert.equal(backToAlice.body.profile.id, "alice");
    const aliceChats = await request(port, "GET", "/api/llm/conversations");
    assert.deepEqual(aliceChats.body.conversations.map((chat) => chat.id), ["chat_alice"]);
    assert.match(JSON.stringify(aliceChats.body.conversations), /alice-keeps-this/);
    const aliceSettings = await request(port, "GET", "/api/settings/ui");
    assert.equal(aliceSettings.body.settings.language, "fr");
    const aliceModels = await request(port, "GET", "/api/llm/models");
    assert.deepEqual(aliceModels.body.models.map((model) => model.filename), ["alice-private.gguf"]);

    const backToBob = await request(port, "POST", "/api/profile/switch", { profile: "bob" });
    assert.equal(backToBob.body.profile.id, "bob");
    const bobAgain = await request(port, "GET", "/api/llm/conversations");
    assert.deepEqual(bobAgain.body.conversations.map((chat) => chat.id), ["chat_bob"]);
    assert.equal(JSON.stringify(bobAgain.body.conversations).includes("alice-keeps-this"), false);
  } finally {
    await stopServer(server);
  }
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
