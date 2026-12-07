/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const cli = require("../server/cli-agents.cjs");

test("the catalog covers the agents people actually install", () => {
  const ids = cli.AGENTS.map((agent) => agent.id);
  for (const id of ["claude", "codex", "qwen", "opencode", "aider", "gemini", "crush", "goose", "cursor-agent", "copilot"]) {
    assert.ok(ids.includes(id), `missing ${id}`);
  }
  assert.ok(cli.AGENTS.every((agent) => agent.binary && agent.install && agent.docs));
});

test("detection scans PATH plus the extra folders and reports the path", () => {
  const target = "/home/me/.local/bin/claude";
  const agents = cli.detectAgents({
    platform: "linux",
    env: { PATH: "/usr/bin:/home/me/.local/bin" },
    extraDirs: ["/studio/app/agents/bin"],
    found: (candidate) => candidate === target,
  });
  const claude = agents.find((agent) => agent.id === "claude");
  assert.equal(claude.installed, true);
  assert.equal(claude.path, target);
  assert.equal(claude.command, "claude");
  assert.equal(agents.find((agent) => agent.id === "codex").installed, false);
});

test("detection understands Windows shims and colons in paths", () => {
  const agents = cli.detectAgents({
    platform: "win32",
    env: { Path: "C:\\Users\\me\\AppData\\Roaming\\npm;C:\\tools" },
    // path.join uses the host separator, so compare the tail rather than the
    // literal string: this test also runs on Linux and macOS.
    found: (candidate) => candidate.replace(/\\/g, "/").endsWith("Roaming/npm/codex.cmd"),
  });
  const codex = agents.find((agent) => agent.id === "codex");
  assert.equal(codex.installed, true);
  assert.ok(codex.path.replace(/\\/g, "/").endsWith("Roaming/npm/codex.cmd"));
});

test("launch specs wire local OpenAI-compatible servers", () => {
  const aider = cli.findAgent("aider");
  const spec = cli.launchSpec(aider, { localBaseUrl: "http://127.0.0.1:10086/v1", model: "Qwen2.5-Coder-7B-Q4_K_M.gguf" });
  assert.equal(spec.env.OPENAI_API_BASE, "http://127.0.0.1:10086/v1");
  assert.ok(spec.args.includes("--openai-api-base"));
  assert.ok(spec.args.includes("openai/Qwen2.5-Coder-7B-Q4_K_M"));
  assert.equal(spec.command, "aider");

  const qwen = cli.launchSpec(cli.findAgent("qwen"), { localBaseUrl: "http://127.0.0.1:10086/v1" });
  assert.ok(qwen.args.includes("--openai-base-url"));
  assert.equal(qwen.env.QWEN_CODE_BASE_URL, "http://127.0.0.1:10086/v1");
});

test("cloud-only agents ignore the local server and keep their prompt flag", () => {
  const claude = cli.findAgent("claude");
  const spec = cli.launchSpec(claude, { localBaseUrl: "http://127.0.0.1:10086/v1", prompt: "fix the tests" });
  assert.equal(spec.env.OPENAI_BASE_URL, undefined);
  assert.deepEqual(spec.args, ["-p", "fix the tests"]);

  const opencode = cli.launchSpec(cli.findAgent("opencode"), { prompt: "hello" });
  assert.deepEqual(opencode.args, ["run", "hello"]);
});

test("install commands can stay inside the studio folder", () => {
  const npmAgent = cli.findAgent("codex");
  assert.match(cli.buildInstallCommand(npmAgent, { binDir: "/studio/app/agents/bin" }), /--prefix "\/studio\/app\/agents\/bin"/);
  assert.equal(cli.buildInstallCommand(npmAgent), npmAgent.install);
  assert.equal(cli.buildInstallCommand(null), "");
});

test("the summary counts what is installed", () => {
  const agents = cli.detectAgents({
    platform: "linux",
    env: { PATH: "/usr/bin" },
    found: (candidate) => /claude|aider/.test(candidate),
  });
  const summary = cli.summarizeAgents(agents);
  assert.equal(summary.total, cli.AGENTS.length);
  assert.equal(summary.installed, 2);
  assert.ok(summary.names.includes("Claude Code"));
  assert.equal(cli.splitPath("/a:/b", "linux").length, 2);
});
