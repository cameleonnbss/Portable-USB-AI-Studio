/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const sessions = require("../server/cli-sessions.cjs");

function manager(options = {}) {
  const spawn = sessions.createFakeSpawn();
  const instance = sessions.createCliSessionManager({
    spawn,
    platform: "linux",
    now: () => 1700000000000,
    hasScript: false,
    ...options,
  });
  return { spawn, instance };
}

test("starting an agent session spawns it and reports running", () => {
  const { spawn, instance } = manager();
  const session = instance.start({ command: "codex", args: ["exec", "hi"], cwd: "/tmp", label: "Codex", agentId: "codex" });
  assert.equal(session.status, "running");
  assert.equal(session.command, "codex");
  assert.deepEqual(session.args, ["exec", "hi"]);
  assert.equal(spawn.calls.length, 1);
  assert.equal(spawn.calls[0].command, "codex");
  assert.deepEqual(spawn.calls[0].args, ["exec", "hi"]);
  assert.equal(instance.list().length, 1);
});

test("output is streamed by cursor, not replayed", () => {
  const { spawn, instance } = manager();
  const session = instance.start({ command: "claude", label: "Claude" });
  spawn.calls[0].child.stdout.emit("data", Buffer.from("hello "));
  spawn.calls[0].child.stderr.emit("data", Buffer.from("world"));

  const first = instance.poll(session.id, { offset: 0 });
  assert.equal(first.chunk, "hello world");
  assert.equal(first.cursor, 11);
  assert.equal(first.status, "running");

  const second = instance.poll(session.id, { offset: first.cursor });
  assert.equal(second.chunk, "");

  spawn.calls[0].child.stdout.emit("data", Buffer.from(" again"));
  const third = instance.poll(session.id, { offset: first.cursor });
  assert.equal(third.chunk, " again");
  assert.equal(third.hasMore, true);
});

test("input goes to the agent's stdin", () => {
  const { spawn, instance } = manager();
  const session = instance.start({ command: "opencode" });
  instance.write(session.id, "2+2\r");
  assert.deepEqual(spawn.calls[0].child.stdin.written, ["2+2\r"]);
});

test("exit codes decide exited vs failed", () => {
  const { spawn, instance } = manager();
  const ok = instance.start({ command: "qwen" });
  spawn.calls[0].child.emit("exit", 0, null);
  assert.equal(instance.get(ok.id).status, "exited");
  assert.equal(instance.get(ok.id).exitCode, 0);

  const bad = instance.start({ command: "aider" });
  spawn.calls[1].child.emit("exit", 2, null);
  assert.equal(instance.get(bad.id).status, "failed");
  assert.match(instance.get(bad.id).error, /code 2/);
  assert.throws(() => instance.write(bad.id, "x"), /already ended/);
});

test("kill marks the session and close removes it", () => {
  const { spawn, instance } = manager();
  const session = instance.start({ command: "gemini" });
  assert.equal(instance.kill(session.id), true);
  assert.equal(instance.get(session.id).status, "killed");
  assert.equal(spawn.calls[0].child.killedWith, "SIGTERM");
  assert.equal(instance.remove(session.id), true);
  assert.equal(instance.list().length, 0);
  assert.throws(() => instance.poll("nope"), /Unknown agent session/);
});

test("a pseudo-terminal is used when script exists", () => {
  const { spawn, instance } = manager({ hasScript: true });
  instance.start({ command: "claude", args: ["--resume"] });
  assert.equal(spawn.calls[0].command, "script");
  assert.equal(spawn.calls[0].args[0], "-qfc");
  assert.match(spawn.calls[0].args[1], /'claude' '--resume'/);
  assert.equal(spawn.calls[0].args[2], "/dev/null");
});

test("output is capped instead of growing forever", () => {
  const { spawn, instance } = manager({ maxOutput: 20000 });
  const session = instance.start({ command: "claude" });
  spawn.calls[0].child.stdout.emit("data", Buffer.from("x".repeat(25000)));
  const result = instance.poll(session.id, { offset: 0 });
  assert.equal(result.chunk.length, 20000);
  assert.equal(result.cursor, 20000);
});

test("the session cap is enforced", () => {
  const { instance } = manager();
  for (let i = 0; i < sessions.MAX_SESSIONS; i++) instance.start({ command: `agent-${i}` });
  assert.throws(() => instance.start({ command: "one-too-many" }), /Too many agent terminals/);
});

test("shell quoting survives apostrophes", () => {
  assert.equal(sessions.shellQuote("it's"), `'it'\\''s'`);
});
