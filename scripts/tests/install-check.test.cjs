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
const { checkInstallation } = require("../server/install-check.cjs");

function makeStudio() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "studio-install-check-"));
  const dirs = [
    "app/dist",
    "app/llm-backend/linux/cpu",
    "app/llm-models",
    "app/chat-history",
    "app/config",
  ];
  for (const dir of dirs) fs.mkdirSync(path.join(root, dir), { recursive: true });
  fs.writeFileSync(path.join(root, "app/dist/index.html"), "<html></html>");
  fs.writeFileSync(path.join(root, "app/llm-backend/linux/cpu/llama-server"), "#!/bin/sh\n");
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
