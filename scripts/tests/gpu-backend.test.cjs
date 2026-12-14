/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");

const {
  installTarget,
  shouldAutoInstallGpu,
  verifyFileSha256,
} = require("../server/backend-install.cjs");

test("the Vulkan build for Linux and Windows is pinned by SHA-256", () => {
  const linux = installTarget("text-gpu", "linux", "x64");
  assert.equal(linux.asset, "llama-b9668-bin-ubuntu-vulkan-x64.tar.gz");
  assert.equal(linux.sha256, "83e1671747f40ba218acd65d19da70e1f1a516e5b1e4d4a057ecf2938e668f55");
  assert.deepEqual(linux.dir, ["app", "llm-backend", "linux", "vulkan"]);
  assert.equal(linux.binary, "llama-server");

  const windows = installTarget("text-gpu", "win32", "x64");
  assert.equal(windows.asset, "llama-b9668-bin-win-vulkan-x64.zip");
  assert.equal(windows.sha256, "76bc136cffe2d340726d629d7f00563c30c6fd27990fab215e563c0bd30baddd");
  assert.equal(windows.binary, "llama-server.exe");

  assert.equal(installTarget("text-gpu", "darwin", "arm64"), null, "Metal is already in the macOS build");
});

test("an archive with the wrong SHA-256 is refused before extraction", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "studio-gpu-sha-"));
  const file = path.join(dir, "llama.tar.gz");
  fs.writeFileSync(file, "not the official archive");
  const wrong = verifyFileSha256(file, "0".repeat(64));
  assert.equal(wrong.ok, false);
  assert.equal(wrong.expected, "0".repeat(64));
  assert.equal(wrong.sha256.length, 64);

  const good = verifyFileSha256(file, wrong.sha256);
  assert.equal(good.ok, true);
  fs.rmSync(dir, { recursive: true, force: true });
});

test("a detected GPU starts one automatic Vulkan install, never a second one", () => {
  const gpu = { name: "Intel GPU (0x0d57)" };
  const cpuOnly = [{ key: "cpu", installed: true, detected: true }];
  assert.equal(shouldAutoInstallGpu({ gpu, backends: cpuOnly }), true);
  assert.equal(shouldAutoInstallGpu({ gpu: null, backends: cpuOnly }), false);
  assert.equal(shouldAutoInstallGpu({ gpu, backends: cpuOnly, attempted: true }), false);
  assert.equal(shouldAutoInstallGpu({
    gpu,
    backends: [...cpuOnly, { key: "vulkan", installed: true, detected: true }],
  }), false);
  assert.equal(shouldAutoInstallGpu({ gpu, backends: cpuOnly, platform: "darwin", arch: "arm64" }), false);
});
