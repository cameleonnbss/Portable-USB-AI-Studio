/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

"use strict";

const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const { installTarget, detect } = require("../server/backend-install.cjs");

function tempRoot() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "studio-backend-"));
}

test("every supported platform gets a real release asset", () => {
  const linux = installTarget("text", "linux", "x64");
  assert.match(linux.url, /^https:\/\/github\.com\/ggml-org\/llama\.cpp\/releases\/download\/b\d+\//);
  assert.match(linux.asset, /llama-b\d+-bin-ubuntu-x64\.tar\.gz$/);
  assert.equal(linux.dest.join("/"), "app/llm-backend/linux/cpu");

  const linuxArm = installTarget("text", "linux", "arm64");
  assert.match(linuxArm.asset, /ubuntu-arm64\.tar\.gz$/);

  const mac = installTarget("text", "darwin", "arm64");
  assert.deepEqual(mac.dest, ["app", "llm-backend", "mac", "arm64"]);

  const win = installTarget("text", "win32", "x64");
  assert.match(win.asset, /bin-win-cpu-x64\.zip$/);
  assert.equal(win.binary, "llama-server.exe");

  const speech = installTarget("speech", "linux", "x64");
  assert.match(speech.url, /whisper\.cpp\/releases\/download\/v[\d.]+\//);
  assert.match(speech.asset, /whisper-bin-ubuntu-x64\.tar\.gz$/);
  assert.equal(speech.binary, "whisper-cli");
});

test("macOS has no portable whisper build and says so", () => {
  assert.equal(installTarget("speech", "darwin", "arm64"), null);
  const info = detect("speech", tempRoot(), "darwin", "arm64");
  assert.equal(info.installed, false);
  assert.equal(info.supported, false);
  assert.match(info.hint, /brew|whisper-cli/);
});

test("detect finds the engine once its binary exists", () => {
  const root = tempRoot();
  const before = detect("text", root, "linux", "x64");
  assert.equal(before.installed, false);
  assert.equal(before.expected, path.join(root, "app", "llm-backend", "linux", "cpu"));

  const dir = before.expected;
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "llama-server"), "#!/bin/sh\n", { mode: 0o755 });
  const after = detect("text", root, "linux", "x64");
  assert.equal(after.installed, true);
  assert.equal(after.path, dir);
  assert.equal(after.hint, "");
});

test("a non-executable llama-server does not count as installed", () => {
  const root = tempRoot();
  const dir = path.join(root, "app", "llm-backend", "linux", "cpu");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "llama-server"), "#!/bin/sh\n", { mode: 0o644 });
  assert.equal(detect("text", root, "linux", "x64").installed, false);
});

test("the TTS engine is the kokoro-js runtime, not a binary", () => {
  const target = installTarget("tts", "linux", "x64");
  assert.equal(target.archive, "npm");
  assert.deepEqual(target.dest, ["app", "tts-runtime"]);
  const root = tempRoot();
  assert.equal(detect("tts", root, "linux", "x64").installed, false);
  const pkg = path.join(root, "app", "tts-runtime", "node_modules", "kokoro-js");
  fs.mkdirSync(pkg, { recursive: true });
  fs.writeFileSync(path.join(pkg, "package.json"), "{}");
  assert.equal(detect("tts", root, "linux", "x64").installed, true);
});
