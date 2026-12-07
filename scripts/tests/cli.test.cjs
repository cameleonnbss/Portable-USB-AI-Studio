/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");

const root = path.resolve(__dirname, "..", "..");
const entry = path.join(root, "scripts", "exe", "entry.cjs");
const { VERSION } = require("../version.cjs");

function run(args, { env = {}, timeout = 25000 } = {}) {
  return spawnSync(process.execPath, [entry, ...args], {
    cwd: root,
    encoding: "utf8",
    timeout,
    env: { ...process.env, STUDIO_NO_BROWSER: "1", ...env },
  });
}

test("the CLI documents every command and prints its version", () => {
  const help = run(["help"]);
  assert.equal(help.status, 0);
  for (const command of ["serve", "status", "models", "update", "version", "where"]) {
    assert.match(help.stdout, new RegExp(`\\b${command}\\b`), `help should mention ${command}`);
  }

  const version = run(["version", "--json"]);
  assert.equal(version.status, 0);
  const payload = JSON.parse(version.stdout);
  assert.equal(payload.version, VERSION);
  assert.equal(payload.name, "Portable AI Studio");
  assert.ok(["linux", "win32", "darwin"].includes(payload.platform));
});

test("models lists what is actually on disk in STUDIO_ROOT", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "studio-cli-"));
  fs.mkdirSync(path.join(dir, "app/llm-models"), { recursive: true });
  fs.mkdirSync(path.join(dir, "app/models"), { recursive: true });
  fs.writeFileSync(path.join(dir, "app/llm-models/qwen-test.gguf"), Buffer.alloc(2048));
  fs.writeFileSync(path.join(dir, "app/llm-models/incomplete.gguf.part"), Buffer.alloc(10));

  const result = run(["models", "--json"], { env: { STUDIO_ROOT: dir } });
  assert.equal(result.status, 0);
  const payload = JSON.parse(result.stdout);
  const text = payload.models.find((entry) => entry.kind === "text");
  assert.equal(text.count, 1, "partial downloads are not listed");
  assert.equal(text.files[0].name, "qwen-test.gguf");
  assert.equal(payload.models.find((entry) => entry.kind === "image").count, 0);

  const filtered = run(["models", "--kind", "image"], { env: { STUDIO_ROOT: dir } });
  assert.equal(filtered.status, 0);
  assert.match(filtered.stdout, /Image checkpoints/);
  assert.doesNotMatch(filtered.stdout, /qwen-test\.gguf/);
});

test("status reports when no studio is running and exits with a failure code", () => {
  const result = run(["status", "--port", "49700", "--json"], { timeout: 30000 });
  assert.equal(result.status, 1);
  const payload = JSON.parse(result.stdout);
  assert.equal(payload.running, false);
});

test("unknown commands are rejected without starting a server", () => {
  const result = run(["frobnicate"]);
  assert.equal(result.status, 2);
  assert.match(result.stderr, /Unknown command/);
});

test("where prints the data folder used by this copy", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "studio-where-"));
  const result = run(["where", "--json"], { env: { STUDIO_ROOT: dir } });
  assert.equal(result.status, 0);
  const payload = JSON.parse(result.stdout);
  assert.equal(payload.root, fs.realpathSync(dir));
  assert.equal(payload.writable, true);
});
