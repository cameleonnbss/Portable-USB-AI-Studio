/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * Two copies of the studio on one stick must not write the same chats. The
 * tests start two real processes on one data root: the first keeps the lock,
 * the second must refuse and leave the first one's file alone.
 */

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawn } = require("node:child_process");
const test = require("node:test");

const {
  acquireStudioLock,
  lockPathFor,
  readLock,
  releaseStudioLock,
} = require("../server/studio-lock.cjs");

const MODULE = path.resolve(__dirname, "..", "server", "studio-lock.cjs");
const SERVE = path.resolve(__dirname, "..", "server", "serve.cjs");
const ROOT = path.resolve(__dirname, "..", "..");

function tempRoot() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "studio-lock-"));
}

function readLines(stream) {
  let text = "";
  stream.on("data", (chunk) => { text += chunk.toString(); });
  return () => text;
}

test("a second process on the same root is refused and does not touch the lock", async () => {
  const root = tempRoot();
  const holderScript = `
    const lock = require(${JSON.stringify(MODULE)});
    const result = lock.acquireStudioLock(${JSON.stringify(root)}, { port: 1420 });
    process.stdout.write("RESULT " + JSON.stringify(result) + "\\n");
    setInterval(() => {}, 1000);
  `;
  const holder = spawn(process.execPath, ["-e", holderScript], { stdio: ["ignore", "pipe", "pipe"] });
  const holderOut = readLines(holder.stdout);
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("the first process did not take the lock")), 8000);
    holder.stdout.on("data", () => {
      if (holderOut().includes("RESULT")) { clearTimeout(timer); resolve(); }
    });
    holder.on("exit", (code) => { clearTimeout(timer); reject(new Error(`the first process exited early (${code})`)); });
  });
  const first = JSON.parse(holderOut().split("RESULT ")[1].split("\n")[0]);
  assert.equal(first.ok, true);

  const before = fs.readFileSync(lockPathFor(root), "utf8");
  const secondScript = `
    const lock = require(${JSON.stringify(MODULE)});
    const result = lock.acquireStudioLock(${JSON.stringify(root)});
    process.stdout.write(JSON.stringify(result) + "\\n");
  `;
  const second = spawn(process.execPath, ["-e", secondScript], { stdio: ["ignore", "pipe", "pipe"] });
  let secondOut = "";
  second.stdout.on("data", (chunk) => { secondOut += chunk.toString(); });
  const exitCode = await new Promise((resolve) => second.on("exit", resolve));

  assert.equal(exitCode, 0);
  const refused = JSON.parse(secondOut.trim());
  assert.equal(refused.ok, false);
  assert.match(refused.message, /already running/i);
  assert.match(refused.message, /close the other window/i);
  assert.equal(refused.holder.pid, first.holder.pid);
  assert.equal(fs.readFileSync(lockPathFor(root), "utf8"), before, "the refused process must not rewrite the lock");

  holder.kill("SIGKILL");
  await new Promise((resolve) => holder.on("exit", resolve));
});

test("a lock left by a killed studio is taken over on the next start", () => {
  const root = tempRoot();
  fs.mkdirSync(path.join(root, "app"), { recursive: true });
  const deadPid = 234567;
  fs.writeFileSync(lockPathFor(root), JSON.stringify({
    pid: deadPid,
    hostname: os.hostname(),
    version: "1.65.0",
    port: 1420,
    startedAt: new Date(Date.now() - 3600_000).toISOString(),
    heartbeatAt: new Date(Date.now() - 3600_000).toISOString(),
    heartbeatAtMs: Date.now() - 3600_000,
  }), "utf8");

  const result = acquireStudioLock(root, { pid: process.pid });
  assert.equal(result.ok, true);
  assert.equal(result.tookOver, true);
  assert.equal(result.previous.pid, deadPid);
  assert.equal(readLock(root).holder.pid, process.pid);
  assert.equal(releaseStudioLock(root, { pid: process.pid }), true);
  assert.equal(fs.existsSync(lockPathFor(root)), false);
});

test("a lock from another machine with a fresh heartbeat is respected", () => {
  const root = tempRoot();
  fs.mkdirSync(path.join(root, "app"), { recursive: true });
  const now = Date.now();
  fs.writeFileSync(lockPathFor(root), JSON.stringify({
    pid: 999,
    hostname: "other-machine",
    startedAt: new Date(now).toISOString(),
    heartbeatAt: new Date(now).toISOString(),
    heartbeatAtMs: now,
  }), "utf8");

  const result = acquireStudioLock(root, { pid: process.pid, now: now + 1000 });
  assert.equal(result.ok, false);
  assert.match(result.message, /other-machine/);

  const later = acquireStudioLock(root, { pid: process.pid, now: now + 120_000 });
  assert.equal(later.ok, true);
  assert.equal(later.tookOver, true);
});

test("two profiles on one stick protect their own folders, not the whole stick", () => {
  const root = tempRoot();
  const alice = path.join(root, "app", "profiles", "alice");
  const bob = path.join(root, "app", "profiles", "bob");
  fs.mkdirSync(alice, { recursive: true });
  fs.mkdirSync(bob, { recursive: true });

  const first = acquireStudioLock(root, { pid: process.pid, lockDir: alice });
  const second = acquireStudioLock(root, { pid: process.pid, lockDir: bob });
  assert.equal(first.ok, true);
  assert.equal(second.ok, true);
  assert.notEqual(first.path, second.path);
  assert.equal(fs.existsSync(path.join(alice, ".studio.lock")), true);
  assert.equal(fs.existsSync(path.join(bob, ".studio.lock")), true);

  // The same profile opened twice is still refused.
  const again = acquireStudioLock(root, { pid: 999999, lockDir: alice });
  assert.equal(again.ok, false);

  releaseStudioLock(root, { pid: process.pid, lockDir: alice });
  releaseStudioLock(root, { pid: process.pid, lockDir: bob });
});

test("the real server stops with a clear message when the key is already open", async () => {
  const root = tempRoot();
  fs.mkdirSync(path.join(root, "app", "dist"), { recursive: true });
  fs.writeFileSync(path.join(root, "app", "dist", "index.html"), "<!doctype html><title>test</title>");

  const env = {
    ...process.env,
    STUDIO_ROOT: root,
    STUDIO_NO_PREWARM: "1",
    STUDIO_NO_BROWSER: "1",
    STUDIO_HOST: "127.0.0.1",
    PORT: "3123",
  };
  const first = spawn(process.execPath, [SERVE], { cwd: ROOT, env, stdio: ["ignore", "pipe", "pipe"] });
  const firstOut = readLines(first.stdout);
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`the first server did not start:\n${firstOut()}`)), 15_000);
    first.stdout.on("data", () => {
      if (firstOut().includes("Running")) { clearTimeout(timer); resolve(); }
    });
    first.on("exit", (code) => { clearTimeout(timer); reject(new Error(`the first server exited early (${code}):\n${firstOut()}`)); });
  });
  assert.equal(readLock(root).holder.port, 3123);

  const second = spawn(process.execPath, [SERVE], {
    cwd: ROOT,
    env: { ...env, PORT: "3124" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  const secondErr = readLines(second.stderr);
  const secondOut = readLines(second.stdout);
  const code = await new Promise((resolve) => second.on("exit", resolve));

  assert.equal(code, 2, `the second copy must stop with code 2:\n${secondOut()}${secondErr()}`);
  assert.match(`${secondOut()}${secondErr()}`, /already running on this key/i);
  assert.equal(readLock(root).holder.port, 3123, "the first copy keeps its lock");

  first.kill("SIGTERM");
  await new Promise((resolve) => first.on("exit", resolve));
  const last = spawn(process.execPath, [SERVE], {
    cwd: ROOT,
    env: { ...env, PORT: "3125" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  const lastOut = readLines(last.stdout);
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`the restart after a clean stop did not start:\n${lastOut()}`)), 15_000);
    last.stdout.on("data", () => {
      if (lastOut().includes("Running")) { clearTimeout(timer); resolve(); }
    });
    last.on("exit", (code) => { clearTimeout(timer); reject(new Error(`restart exited (${code}):\n${lastOut()}`)); });
  });
  last.kill("SIGTERM");
  await new Promise((resolve) => last.on("exit", resolve));
});
