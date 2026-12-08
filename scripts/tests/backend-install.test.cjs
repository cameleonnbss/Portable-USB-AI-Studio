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

const tempRoot = () => fs.mkdtempSync(path.join(os.tmpdir(), "studio-backend-"));

test("text and speech pick the right archive per platform", () => {
  assert.match(installTarget("text", "linux", "x64").url, /llama\.cpp\/releases\/download\/b\d+\/llama-b\d+-bin-ubuntu-x64\.tar\.gz$/);
  assert.match(installTarget("text", "linux", "arm64").asset, /ubuntu-arm64\.tar\.gz$/);
  assert.match(installTarget("text", "darwin", "arm64").asset, /macos-arm64\.tar\.gz$/);
  assert.match(installTarget("text", "win32", "x64").asset, /bin-win-cpu-x64\.zip$/);
  assert.equal(installTarget("text", "win32", "x64").binary, "llama-server");

  assert.match(installTarget("speech", "linux", "x64").url, /whisper\.cpp\/releases\/download\/v[\d.]+\/whisper-bin-ubuntu-x64\.tar\.gz$/);
  assert.equal(installTarget("speech", "linux", "x64").binary, "whisper-cli");
});

test("image uses stable-diffusion.cpp and renames to what the server probes", () => {
  const linux = installTarget("image", "linux", "x64");
  assert.match(linux.url, /leejet\/stable-diffusion\.cpp\/releases\/download\/master-\d+-[0-9a-f]+\/sd-master-[0-9a-f]+-bin-Linux-Ubuntu-24\.04-x86_64\.zip$/);
  assert.deepEqual(linux.dir, ["app", "backend", "linux", "cpu"]);
  assert.equal(linux.binary, "sd-server-cpu");
  assert.deepEqual([...new Set(linux.rename.map((entry) => entry.to))].sort(), ["sd-cpu", "sd-server-cpu"]);

  const win = installTarget("image", "win32", "x64");
  assert.match(win.asset, /bin-win-avx2-x64\.zip$/);
  assert.equal(win.binary, "sd-cpu.exe");

  const mac = installTarget("image", "darwin", "arm64");
  assert.deepEqual(mac.dir, ["app", "backend", "mac"]);
  assert.equal(mac.binary, "sd");
});

test("unsupported platforms answer with a reason instead of a bad download", () => {
  assert.equal(installTarget("speech", "darwin", "arm64"), null);
  assert.match(detect("speech", tempRoot(), "darwin", "arm64").hint, /brew|whisper-cli/);
  assert.equal(installTarget("image", "linux", "arm64"), null);
  assert.equal(installTarget("image", "darwin", "x64"), null);
  assert.match(detect("image", tempRoot(), "linux", "arm64").hint, /No portable build/);
});

test("detect follows the binary, its exec bit and the folder the server uses", () => {
  const root = tempRoot();
  const before = detect("image", root, "linux", "x64");
  assert.equal(before.installed, false);
  assert.equal(before.expected, path.join(root, "app", "backend", "linux", "cpu"));

  fs.mkdirSync(before.expected, { recursive: true });
  fs.writeFileSync(path.join(before.expected, "sd-server-cpu"), "#!/bin/sh\n", { mode: 0o644 });
  assert.equal(detect("image", root, "linux", "x64").installed, false, "not executable yet");

  fs.chmodSync(path.join(before.expected, "sd-server-cpu"), 0o755);
  const after = detect("image", root, "linux", "x64");
  assert.equal(after.installed, true);
  assert.equal(after.path, before.expected);
  assert.equal(after.hint, "");
});

test("tts is the kokoro-js runtime, not a binary", () => {
  const spec = installTarget("tts", "linux", "x64");
  assert.equal(spec.archive, "npm");
  const root = tempRoot();
  assert.equal(detect("tts", root, "linux", "x64").installed, false);
  const pkg = path.join(root, "app", "tts-runtime", "node_modules", "kokoro-js");
  fs.mkdirSync(pkg, { recursive: true });
  fs.writeFileSync(path.join(pkg, "package.json"), "{}");
  assert.equal(detect("tts", root, "linux", "x64").installed, true);
});
