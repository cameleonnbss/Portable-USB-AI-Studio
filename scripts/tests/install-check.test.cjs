/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { checkInstallation, diskSpaceFor, writeInstallReport, probeLocalPort } = require("../server/install-check.cjs");

function makeStudio() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "studio-install-check-"));
  const dirs = [
    "app/dist",
    "app/llm-backend/linux/cpu",
    "app/tools/node-linux/bin",
    "app/llm-models",
    "app/chat-history",
    "app/config",
  ];
  for (const dir of dirs) fs.mkdirSync(path.join(root, dir), { recursive: true });
  fs.writeFileSync(path.join(root, "app/dist/index.html"), "<html></html>");
  fs.writeFileSync(path.join(root, "app/llm-backend/linux/cpu/llama-server"), "#!/bin/sh\n");
  fs.writeFileSync(path.join(root, "app/tools/node-linux/bin/node"), "#!/bin/sh\n");
  fs.writeFileSync(path.join(root, "app/llm-models/qwen2.5-0.5b.gguf"), "GGUF");
  fs.writeFileSync(path.join(root, "app/chat-history/chat_1.json"), JSON.stringify({ id: "chat_1", messages: [] }));
  return root;
}

test("a ready folder passes every required check", () => {
  const root = makeStudio();
  try {
    const report = checkInstallation({ root, platform: "linux", arch: "x64", freeBytes: 2 * 1024 ** 3 });
    assert.equal(report.ok, true, report.summary);
    assert.equal(report.models.count, 1);
    assert.equal(report.models.names[0], "qwen2.5-0.5b.gguf");
    assert.equal(report.freeSize, "2.0 GB");
    assert.equal(report.checks.find((check) => check.id === "backend").ok, true);
    assert.equal(report.node.ok, true);
    assert.equal(report.node.source, "bundled");
    assert.match(report.checks.find((check) => check.id === "node").detail, /app\/tools\/node-linux\/bin\/node/);
    assert.equal(report.checks.find((check) => check.id === "chat-write").ok, true);
    assert.match(report.summary, /Installation ready/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("a missing backend and model fail with a clear report", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "studio-install-broken-"));
  try {
    fs.mkdirSync(path.join(root, "app/dist"), { recursive: true });
    fs.writeFileSync(path.join(root, "app/dist/index.html"), "<html></html>");
    fs.mkdirSync(path.join(root, "app/chat-history"), { recursive: true });
    const report = checkInstallation({ root, platform: "linux", arch: "x64", freeBytes: 2 * 1024 ** 3 });
    assert.equal(report.ok, false);
    assert.match(report.summary, /Text backend/);
    assert.match(report.summary, /Text models/);
    assert.match(report.checks.find((check) => check.id === "models").detail, /No \.gguf/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("disk space reports a real total and a consistent free/used split", () => {
  const space = diskSpaceFor(process.cwd());
  assert.ok(space.totalBytes > 0);
  assert.ok(space.freeBytes >= 0);
  assert.equal(space.usedBytes, space.totalBytes - space.freeBytes);
  assert.ok(space.freeBytes <= space.totalBytes);
});

test("a missing portable Node runtime fails and names the exact gesture", () => {
  const root = makeStudio();
  try {
    fs.rmSync(path.join(root, "app/tools/node-linux/bin/node"), { force: true });
    const report = checkInstallation({ root, platform: "linux", arch: "x64", freeBytes: 2 * 1024 ** 3 });
    assert.equal(report.node.ok, false);
    assert.equal(report.node.source, "missing");
    assert.equal(report.installGesture.node.includes("bash linux.sh"), true);
    const check = report.checks.find((item) => item.id === "node");
    assert.equal(check.ok, false);
    assert.match(check.detail, /Missing .*node-linux/);
    assert.match(check.detail, /bash linux\.sh/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }

  const winRoot = makeStudio();
  try {
    const report = checkInstallation({ root: winRoot, platform: "win32", arch: "x64", freeBytes: 2 * 1024 ** 3 });
    assert.equal(report.node.path, path.win32.join(winRoot, "app", "tools", "node-win", "node.exe"));
    assert.match(report.installGesture.node, /windows\.bat/);
  } finally {
    fs.rmSync(winRoot, { recursive: true, force: true });
  }
});

test("the dated report is written and names the space, the models and the port", () => {
  const root = makeStudio();
  try {
    const report = checkInstallation({
      root,
      platform: "linux",
      arch: "x64",
      freeBytes: 2 * 1024 ** 3,
      port: { port: 10086, free: true, usedByStudio: false },
    });
    assert.equal(report.ok, true, report.summary);
    assert.equal(report.checks.find((check) => check.id === "port").ok, true);
    const written = writeInstallReport(report, { root, now: new Date("2026-12-13T10:20:30Z"), version: "1.62.0" });
    assert.match(written.name, /^installation-\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2}\.txt$/);
    const text = fs.readFileSync(written.path, "utf8");
    assert.match(text, /Version: 1\.62\.0/);
    assert.match(text, /Node runtime: .*node-linux/);
    assert.match(text, /Free space: 2\.0 GB/);
    assert.match(text, /Text models: 1 \(qwen2\.5-0\.5b\.gguf\)/);
    assert.match(text, /Port 10086 is free/);
    assert.match(text, /\[OK\] Text backend/);
    assert.equal(written.text, text);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("a busy text port fails the check with an explicit line", () => {
  const root = makeStudio();
  try {
    const report = checkInstallation({ root, platform: "linux", arch: "x64", freeBytes: 2 * 1024 ** 3, port: { port: 10086, free: false, usedByStudio: false, error: "EADDRINUSE" } });
    assert.equal(report.ok, false);
    assert.match(report.checks.find((check) => check.id === "port").detail, /busy: EADDRINUSE/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("the port probe reports a free port", async () => {
  const result = await probeLocalPort(39876);
  assert.equal(result.port, 39876);
  assert.equal(typeof result.free, "boolean");
});

test("low free space fails even when the files are present", () => {
  const root = makeStudio();
  try {
    const report = checkInstallation({ root, platform: "linux", arch: "x64", freeBytes: 300 * 1024 ** 2 });
    assert.equal(report.ok, false);
    assert.match(report.checks.find((check) => check.id === "space").detail, /300\.0 MB free/);
    assert.match(report.summary, /Free space/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
