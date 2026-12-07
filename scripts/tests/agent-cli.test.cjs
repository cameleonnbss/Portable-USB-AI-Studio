/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const cli = require("../exe/agent-cli.cjs");

function sink() {
  let text = "";
  return { write(chunk) { text += chunk; }, get text() { return text; } };
}

function sessionFixture(overrides = {}) {
  return {
    id: "agent-test",
    workspace: "/tmp/project",
    autoApprove: false,
    status: "idle",
    error: null,
    createdAt: 1,
    updatedAt: 1,
    messages: [],
    steps: [],
    ...overrides,
  };
}

function fakeClient({ info = { ok: true, llm: { ready: true, model: "qwen-test" }, workspace: "/tmp/project" }, final = sessionFixture(), failTools = false } = {}) {
  const calls = { posts: [], gets: [], stops: 0 };
  let polls = 0;
  return {
    calls,
    async get(pathname) {
      calls.gets.push(pathname);
      if (failTools) throw new Error("connection refused");
      if (pathname === "/api/agent/tools") return info;
      if (pathname === "/api/agent/sessions") return { ok: true, sessions: [final] };
      polls += 1;
      return { ok: true, session: { ...final, status: polls < 2 ? "running" : final.status } };
    },
    async post(pathname, body) {
      calls.posts.push({ pathname, body });
      if (pathname.endsWith("/stop")) calls.stops += 1;
      return { ok: true, session: final };
    },
  };
}

test("runAgentTask prints tool steps and the final answer", async () => {
  const out = sink();
  const err = sink();
  const final = sessionFixture({
    status: "done",
    messages: [
      { role: "user", text: "write a file", ts: 1 },
      { role: "assistant", text: '```tool\n{"tool":"write_file","path":"a.txt"}\n```', ts: 2 },
      { role: "tool", name: "write_file", text: "Wrote 3 bytes to a.txt.", ok: true, ts: 3 },
      { role: "assistant", text: "FINAL: wrote a.txt", ts: 4 },
    ],
    steps: [{ index: 0, tool: "write_file", input: {}, result: "Wrote 3 bytes to a.txt.", ok: true, ms: 7, ts: 3 }],
  });
  const client = fakeClient({ final });
  const code = await cli.runAgentTask({
    client,
    task: "write a file",
    stdout: out,
    stderr: err,
    sleep: async () => {},
  });
  assert.equal(code, 0);
  assert.match(out.text, /Workspace: \/tmp\/project/);
  assert.match(out.text, /\[1\] write_file ✓ 7ms — Wrote 3 bytes/);
  assert.match(out.text, /FINAL: wrote a\.txt/);
  assert.match(out.text, /Done — 1 tool call\./);
  assert.equal(err.text, "");
});

test("runAgentTask removes raw tool blocks from the final answer", () => {
  const answer = cli.latestAnswer([
    { role: "assistant", text: '```tool\n{"tool":"read_file"}\n```' },
    { role: "assistant", text: '```tool\n{"tool":"read_file","path":"x"}\n```\nAll good.' },
  ]);
  assert.equal(answer, "All good.");
  assert.equal(cli.latestAnswer([]), "");
});

test("runAgentTask refuses when no model is loaded", async () => {
  const out = sink();
  const err = sink();
  const client = fakeClient({ info: { ok: true, llm: { ready: false, model: "" } } });
  const code = await cli.runAgentTask({ client, task: "hi", stdout: out, stderr: err, sleep: async () => {} });
  assert.equal(code, 1);
  assert.match(err.text, /No text model is loaded/);
  assert.equal(client.calls.posts.length, 0);
});

test("runAgentTask reports an unreachable studio", async () => {
  const err = sink();
  const code = await cli.runAgentTask({ client: fakeClient({ failTools: true }), task: "hi", stdout: sink(), stderr: err });
  assert.equal(code, 1);
  assert.match(err.text, /Could not reach the studio/);
});

test("runAgentTask stops the session on timeout", async () => {
  const err = sink();
  const final = sessionFixture({ status: "running" });
  const client = fakeClient({ final });
  let clock = 0;
  const code = await cli.runAgentTask({
    client,
    task: "hang",
    stdout: sink(),
    stderr: err,
    sleep: async () => { clock += 60000; },
    now: () => clock,
    timeoutSec: 30,
  });
  assert.equal(code, 1);
  assert.match(err.text, /Timed out after 30s/);
  assert.equal(client.calls.stops, 1);
});

test("runAgentTask returns 1 when the session ends in error", async () => {
  const out = sink();
  const err = sink();
  const final = sessionFixture({ status: "error", error: "model crashed", messages: [{ role: "user", text: "x" }] });
  const code = await cli.runAgentTask({ client: fakeClient({ final }), task: "x", stdout: out, stderr: err, sleep: async () => {} });
  assert.equal(code, 1);
  assert.match(err.text, /model crashed/);
});

test("runAgentCommand requires a task and can list sessions", async () => {
  const err = sink();
  const code = await cli.runAgentCommand({ client: fakeClient(), positionals: [], stderr: err, stdout: sink() });
  assert.equal(code, 2);
  assert.match(err.text, /Usage: studio agent/);

  const out = sink();
  const listCode = await cli.runAgentCommand({
    flags: { list: true },
    client: fakeClient({ final: sessionFixture({ toolCalls: 2 }) }),
    stdout: out,
    stderr: sink(),
  });
  assert.equal(listCode, 0);
  assert.match(out.text, /agent-test/);
  assert.match(out.text, /\/tmp\/project/);
});

test("runAgentCommand passes flags through to the session request", async () => {
  const client = fakeClient({ final: sessionFixture({ status: "done", messages: [{ role: "assistant", text: "ok" }] }) });
  const code = await cli.runAgentCommand({
    flags: { workspace: "./sub", "allow-commands": true, json: true },
    positionals: ["run", "the", "tests"],
    client,
    stdout: sink(),
    stderr: sink(),
    sleep: async () => {},
  });
  assert.equal(code, 0);
  const create = client.calls.posts.find((call) => call.pathname === "/api/agent/sessions");
  assert.deepEqual(create.body, { workspace: "./sub", autoApprove: true, requireApproval: false });
  const message = client.calls.posts.find((call) => call.pathname.endsWith("/message"));
  assert.equal(message.body.message, "run the tests");
});

test("formatStep marks failures and truncates long results", () => {
  const line = cli.formatStep({ index: 3, tool: "run_command", ok: false, ms: 12, result: "x".repeat(200) });
  assert.match(line, /^\[4\] run_command ! 12ms — /);
  assert.ok(line.length < 130);
});

test("friendlyError explains an old studio instead of leaking the 404", () => {
  assert.match(
    cli.friendlyError(new Error("Unknown API endpoint"), 1441),
    /port 1441 does not expose the Code Agent routes/,
  );
  assert.match(cli.friendlyError(new Error("boom"), 3000), /^boom$/);
});

test("a reviewed session stops the CLI when approval is needed", async () => {
  const out = sink();
  const err = sink();
  const awaiting = sessionFixture({
    status: "awaiting",
    pending: { tool: "write_file", preview: "+ hello", input: { path: "a.txt" } },
    messages: [{ role: "user", text: "write" }],
  });
  const client = {
    async get(pathname) {
      if (pathname === "/api/agent/tools") return { ok: true, llm: { ready: true, model: "m" } };
      return { ok: true, session: awaiting };
    },
    async post() { return { ok: true, session: awaiting }; },
  };
  const code = await cli.runAgentTask({ client, task: "write", stdout: out, stderr: err, sleep: async () => {} });
  assert.equal(code, 1);
  assert.match(out.text, /Approval needed: write_file/);
  assert.match(out.text, /\+ hello/);
  assert.match(err.text, /rerun with --yes/);
});

test("--yes approves a reviewed session and finishes", async () => {
  const awaiting = sessionFixture({
    status: "awaiting",
    pending: { tool: "write_file", preview: "+ hello", input: {} },
    messages: [{ role: "user", text: "write" }],
  });
  const done = sessionFixture({
    status: "done",
    messages: [
      { role: "user", text: "write" },
      { role: "assistant", text: "FINAL: wrote it" },
    ],
    steps: [{ index: 0, tool: "write_file", input: {}, result: "Wrote 5 bytes.", ok: true, ms: 3, ts: 4 }],
  });
  let approved = false;
  const client = {
    async get(pathname) {
      if (pathname === "/api/agent/tools") return { ok: true, llm: { ready: true, model: "m" } };
      return { ok: true, session: approved ? done : awaiting };
    },
    async post(pathname) {
      if (pathname.endsWith("/approve")) { approved = true; return { ok: true, session: done }; }
      return { ok: true, session: awaiting };
    },
  };
  const out = sink();
  const code = await cli.runAgentTask({ client, task: "write", stdout: out, stderr: sink(), sleep: async () => {}, yes: true });
  assert.equal(code, 0);
  assert.equal(approved, true);
  assert.match(out.text, /FINAL: wrote it/);
});

function awaitingClient(answerSession) {
  const posts = [];
  const finished = sessionFixture({
    status: "done",
    messages: [{ role: "assistant", text: "FINAL: handled" }],
    steps: [{ index: 0, tool: "write_file", input: {}, result: "ok", ok: true, ms: 1, ts: 1 }],
  });
  let decided = false;
  return {
    posts,
    async get(pathname) {
      if (pathname === "/api/agent/tools") return { ok: true, llm: { ready: true, model: "m" } };
      return { ok: true, session: decided ? finished : answerSession };
    },
    async post(pathname, body) {
      posts.push({ pathname, body });
      if (pathname.endsWith("/approve")) {
        decided = true;
        return { ok: true, session: finished };
      }
      return { ok: true, session: answerSession };
    },
  };
}

test("--review asks, and yes approves the pending change", async () => {
  const awaiting = sessionFixture({
    status: "awaiting",
    pending: { tool: "edit_file", preview: "- old\n+ new", input: {} },
    messages: [{ role: "user", text: "edit" }],
  });
  const client = awaitingClient(awaiting);
  const asked = [];
  const code = await cli.runAgentTask({
    client,
    task: "edit",
    review: true,
    stdout: sink(),
    stderr: sink(),
    sleep: async () => {},
    ask: async (pending) => { asked.push(pending.tool); return "y"; },
    now: () => 0,
    timeoutSec: 1,
  });
  assert.equal(asked.length, 1);
  assert.equal(asked[0], "edit_file");
  assert.deepEqual(client.posts.at(-1).body, { approved: true, allowSession: false });
  assert.equal(code, 0);
});

test("--review 'always' also allows the rest of the session", async () => {
  const awaiting = sessionFixture({ status: "awaiting", pending: { tool: "write_file", preview: "+ x", input: {} } });
  const client = awaitingClient(awaiting);
  await cli.runAgentTask({
    client,
    task: "write",
    review: true,
    stdout: sink(),
    stderr: sink(),
    sleep: async () => {},
    ask: async () => "always",
    now: () => 0,
    timeoutSec: 1,
  });
  assert.deepEqual(client.posts.at(-1).body, { approved: true, allowSession: true });
});

test("--review 'q' stops the session without applying", async () => {
  const awaiting = sessionFixture({ status: "awaiting", pending: { tool: "run_command", preview: "$ rm x", input: {} } });
  const client = awaitingClient(awaiting);
  const err = sink();
  const code = await cli.runAgentTask({
    client,
    task: "run",
    review: true,
    stdout: sink(),
    stderr: err,
    sleep: async () => {},
    ask: async () => "q",
    now: () => 0,
    timeoutSec: 1,
  });
  assert.equal(code, 1);
  assert.ok(client.posts.some((call) => call.pathname.endsWith("/stop")));
  assert.match(err.text, /not applied/);
});

test("--review rejects with 'n' and lets the run continue", async () => {
  const awaiting = sessionFixture({ status: "awaiting", pending: { tool: "write_file", preview: "+ x", input: {} } });
  const client = awaitingClient(awaiting);
  await cli.runAgentTask({
    client,
    task: "write",
    review: true,
    stdout: sink(),
    stderr: sink(),
    sleep: async () => {},
    ask: async () => "n",
    now: () => 0,
    timeoutSec: 1,
  });
  assert.deepEqual(client.posts.at(-1).body, { approved: false, allowSession: false });
});
