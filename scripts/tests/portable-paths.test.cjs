/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { buildPortablePaths } = require("../server/portable-paths.cjs");

test("Windows paths keep backslashes, spaces and accents", () => {
  const root = "C:\\Mes outils\\Clé USB\\Studio IA";
  const paths = buildPortablePaths(root, "win32", "x64");

  assert.equal(paths.llmModels, "C:\\Mes outils\\Clé USB\\Studio IA\\app\\llm-models");
  assert.equal(paths.chatHistory, "C:\\Mes outils\\Clé USB\\Studio IA\\app\\chat-history");
  assert.equal(paths.distIndex, "C:\\Mes outils\\Clé USB\\Studio IA\\app\\dist\\index.html");
  assert.equal(paths.backendCandidates[0], "C:\\Mes outils\\Clé USB\\Studio IA\\app\\llm-backend\\win\\cpu\\llama-server.exe");
  assert.ok(paths.llmModels.includes(" "));
  assert.ok(paths.llmModels.includes("é"));
  assert.ok(!paths.llmModels.includes("/"), "Windows paths must not contain forward slashes");
  assert.ok(paths.llmModels.startsWith(root));
});

test("macOS arm64 picks the arm64 backend before x64", () => {
  const paths = buildPortablePaths("/Volumes/Clé Studio/Mes outils", "darwin", "arm64");
  assert.equal(paths.backendCandidates[0], "/Volumes/Clé Studio/Mes outils/app/llm-backend/mac/arm64/llama-server");
  assert.equal(paths.backendCandidates[1], "/Volumes/Clé Studio/Mes outils/app/llm-backend/mac/x64/llama-server");
});

test("Linux paths keep spaces and accents without a Windows separator", () => {
  const paths = buildPortablePaths("/tmp/Mes outils/Clé USB/Studio IA", "linux", "x64");
  assert.equal(paths.llmModels, "/tmp/Mes outils/Clé USB/Studio IA/app/llm-models");
  assert.equal(paths.backendCandidates[0], "/tmp/Mes outils/Clé USB/Studio IA/app/llm-backend/linux/cpu/llama-server");
  assert.ok(paths.llmModels.includes("é"));
  assert.ok(!paths.chatHistory.includes("\\"));
});
