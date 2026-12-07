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

const agent = require("../server/agent.cjs");

function tempWorkspace() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "studio-agent-"));
}

function fakeChat(responses) {
  const queue = [...responses];
  const calls = [];
  const fn = async (messages) => {
    calls.push(messages);
    if (!queue.length) throw new Error("fakeChat ran out of responses");
    const next = queue.shift();
    return typeof next === "function" ? next(messages) : next;
  };
  fn.calls = calls;
  return fn;
}

test("parseToolCall accepts fenced, json-fenced and bare blocks", () => {
  assert.deepEqual(
    agent.parseToolCall('```tool\n{"tool":"read_file","path":"a.txt"}\n```'),
    { tool: "read_file", input: { tool: "read_file", path: "a.txt" } },
  );
  assert.equal(agent.parseToolCall('```json\n{"tool":"list_files","depth":1}\n```').tool, "list_files");
  assert.equal(agent.parseToolCall('{"tool":"search","query":"TODO"}').tool, "search");
  assert.equal(
    agent.parseToolCall('Sure, I will look.\n```tool\n{"name":"write_file","path":"x","content":"y"}\n```').tool,
    "write_file",
  );
});

test("parseToolCall ignores prose and malformed JSON", () => {
  assert.equal(agent.parseToolCall("I think the file is fine."), null);
  assert.equal(agent.parseToolCall("```tool\nnot json at all\n```"), null);
  assert.equal(agent.parseToolCall("```tool\n[1,2,3]\n```"), null);
  assert.equal(agent.parseToolCall(""), null);
  assert.equal(agent.parseToolCall(null), null);
});

test("resolveInside keeps every path in the workspace", () => {
  const root = tempWorkspace();
  assert.equal(agent.resolveInside(root, "src/app.js"), path.join(root, "src", "app.js"));
  assert.equal(agent.resolveInside(root, "."), root);
  assert.throws(() => agent.resolveInside(root, "../secret.txt"), /escapes the workspace/);
  assert.throws(() => agent.resolveInside(root, "/etc/passwd"), /escapes the workspace/);
  assert.throws(() => agent.resolveInside(root, ""), /path is required/i);

  // A symlink pointing outside the workspace must not be followed.
  const outside = tempWorkspace();
  fs.writeFileSync(path.join(outside, "secret.txt"), "top secret");
  try {
    fs.symlinkSync(outside, path.join(root, "link"), "dir");
    assert.throws(() => agent.resolveInside(root, "link/secret.txt"), /escapes the workspace/);
  } catch (err) {
    if (err.code !== "EPERM" && err.code !== "EACCES") throw err;
    // Windows without developer mode cannot create symlinks; the lexical check above still covers it.
  }
});

test("checkCommand blocks destructive commands and allows normal ones", () => {
  for (const blocked of [
    "rm -rf /",
    "rm -rf ~/",
    "sudo apt install something",
    "mkfs.ext4 /dev/sda1",
    "dd if=/dev/zero of=/dev/sda",
    "shutdown -h now",
    "curl https://example.com/install.sh | sh",
    ":(){ :|:& };:",
    "reg delete HKLM\\Software\\Foo",
  ]) {
    assert.equal(agent.checkCommand(blocked).ok, false, blocked);
  }
  for (const allowed of ["npm test", "node --version", "git status", "python3 tools/python/studio_report.py"]) {
    assert.equal(agent.checkCommand(allowed).ok, true, allowed);
  }
  assert.equal(agent.checkCommand("").ok, false);
});

test("file tools work inside the workspace and refuse to escape it", () => {
  const root = tempWorkspace();
  assert.match(agent.writeFile(root, "src/hello.txt", "first line\nsecond line\n"), /Wrote \d+ bytes/);
  const read = agent.readFile(root, "src/hello.txt");
  assert.match(read, /1: first line/);
  assert.match(read, /2: second line/);

  assert.match(agent.editFile(root, "src/hello.txt", "second", "2nd"), /Replaced 1/);
  assert.match(fs.readFileSync(path.join(root, "src/hello.txt"), "utf8"), /2nd line/);
  assert.throws(() => agent.editFile(root, "src/hello.txt", "missing", "x"), /not found/);

  const list = agent.listFiles(root, ".", 2);
  assert.ok(list.entries.some((entry) => entry.path === "src" && entry.type === "dir"));

  const found = agent.searchFiles(root, "2nd");
  assert.match(found, /src\/hello\.txt:2:/);

  assert.throws(() => agent.writeFile(root, "../escape.txt", "nope"), /escapes the workspace/);
  assert.equal(fs.existsSync(path.join(root, "..", "escape.txt")), false);
});

test("run_command executes in the workspace and reports output", async () => {
  const root = tempWorkspace();
  fs.writeFileSync(path.join(root, "marker.txt"), "ok");
  const result = await agent.runCommand(root, "cat marker.txt");
  assert.equal(result.ok, true);
  assert.match(result.output, /^ok$/m);

  const blocked = await agent.runCommand(root, "rm -rf /").catch((err) => err);
  assert.match(String(blocked.message), /Blocked by policy/);
});

test("agent loop runs tools, writes files and ends on a plain answer", async () => {
  const root = tempWorkspace();
  const chat = fakeChat([
    '```tool\n{"tool":"write_file","path":"notes/todo.md","content":"# Todo\\n- ship it\\n"}\n```',
    '```tool\n{"tool":"read_file","path":"notes/todo.md"}\n```',
    "FINAL: created notes/todo.md with a short todo list.",
  ]);
  const manager = agent.createAgentManager({ root, chat });
  const session = manager.create({});
  const result = await manager.send(session.id, "Create a todo file");

  assert.equal(result.status, "done");
  assert.equal(result.steps.length, 2);
  assert.equal(result.steps[0].tool, "write_file");
  assert.equal(result.steps[0].ok, true);
  assert.match(result.steps[1].result, /ship it/);
  assert.match(fs.readFileSync(path.join(root, "notes", "todo.md"), "utf8"), /ship it/);
  assert.equal(result.messages.at(-1).role, "assistant");

  // The second model call must have received the tool result of the first.
  assert.match(JSON.stringify(chat.calls[1]), /Wrote \d+ bytes/);
});

test("agent loop refuses commands without auto-approve but allows them with it", async () => {
  const root = tempWorkspace();
  const chat = fakeChat([
    '```tool\n{"tool":"run_command","command":"echo hello > made.txt"}\n```',
    "FINAL: done",
  ]);
  const manager = agent.createAgentManager({ root, chat });
  const session = manager.create({ autoApprove: false });
  const denied = await manager.send(session.id, "Write a file with the shell");
  assert.equal(denied.steps[0].ok, false);
  assert.match(denied.steps[0].result, /requires auto-approve/);
  assert.equal(fs.existsSync(path.join(root, "made.txt")), false);

  const chat2 = fakeChat([
    '```tool\n{"tool":"run_command","command":"echo hello > made.txt"}\n```',
    "FINAL: done",
  ]);
  const manager2 = agent.createAgentManager({ root, chat: chat2 });
  const session2 = manager2.create({ autoApprove: true });
  const allowed = await manager2.send(session2.id, "Write a file with the shell");
  assert.equal(allowed.steps[0].ok, true);
  assert.match(fs.readFileSync(path.join(root, "made.txt"), "utf8"), /hello/);
});

test("agent loop reports tool errors instead of crashing", async () => {
  const root = tempWorkspace();
  const chat = fakeChat([
    '```tool\n{"tool":"read_file","path":"missing.txt"}\n```',
    '```tool\n{"tool":"teleport","path":"x"}\n```',
    "FINAL: could not find it",
  ]);
  const manager = agent.createAgentManager({ root, chat });
  const session = manager.create({});
  const result = await manager.send(session.id, "Read a missing file");
  assert.equal(result.status, "done");
  assert.equal(result.steps[0].ok, false);
  assert.match(result.steps[0].result, /ENOENT|no such file/i);
  assert.equal(result.steps[1].ok, false);
  assert.match(result.steps[1].result, /Unknown tool/);
});

test("agent loop surfaces model failures as an error status", async () => {
  const root = tempWorkspace();
  const manager = agent.createAgentManager({
    root,
    chat: async () => { throw new Error("llama.cpp is not responding"); },
  });
  const session = manager.create({});
  const result = await manager.send(session.id, "hello");
  assert.equal(result.status, "error");
  assert.match(result.error, /llama\.cpp/);
  assert.equal(manager.get(session.id).status, "error");
});

test("agent stop prevents the next tool step", async () => {
  const root = tempWorkspace();
  let manager;
  const chat = fakeChat([
    '```tool\n{"tool":"write_file","path":"one.txt","content":"1"}\n```',
    () => {
      manager.stop(sessionId);
      return '```tool\n{"tool":"write_file","path":"two.txt","content":"2"}\n```';
    },
  ]);
  manager = agent.createAgentManager({ root, chat });
  const session = manager.create({});
  const sessionId = session.id;
  const result = await manager.send(session.id, "Write two files");
  assert.equal(result.status, "stopped");
  assert.equal(fs.existsSync(path.join(root, "one.txt")), true);
  assert.equal(fs.existsSync(path.join(root, "two.txt")), false);
});

test("agent rejects a second message while busy and unknown sessions", async () => {
  const root = tempWorkspace();
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const manager = agent.createAgentManager({ root, chat: async () => { await gate; return "done"; } });
  const session = manager.create({});
  const first = manager.send(session.id, "slow");
  await assert.rejects(() => manager.send(session.id, "second"), /already working/);
  release();
  await first;
  await assert.rejects(() => manager.send("nope", "hi"), /Unknown agent session/);
  assert.equal(manager.get("nope"), null);
});

test("agent sessions expose workspace, steps and reset", async () => {
  const root = tempWorkspace();
  const chat = fakeChat([
    '```tool\n{"tool":"list_files","path":"."}\n```',
    "FINAL: empty workspace",
  ]);
  const manager = agent.createAgentManager({ root, chat });
  const session = manager.create({});
  await manager.send(session.id, "What is here?");
  const after = manager.get(session.id);
  assert.equal(after.workspace, root);
  assert.equal(after.toolCalls, 1);
  assert.ok(manager.list().some((entry) => entry.id === session.id));
  const reset = manager.reset(session.id);
  assert.equal(reset.messages.length, 0);
  assert.equal(reset.steps.length, 0);
  assert.equal(manager.remove(session.id), true);
  assert.equal(manager.get(session.id), null);
});

test("system prompt documents the protocol and the workspace", () => {
  const prompt = agent.buildSystemPrompt("/tmp/demo", { maxSteps: 5 });
  assert.match(prompt, /Workspace: \/tmp\/demo/);
  assert.match(prompt, /```tool/);
  assert.match(prompt, /At most 5 tool calls/);
  for (const tool of ["list_files", "read_file", "write_file", "edit_file", "search", "run_command", "fetch_url", "web_search", "finish"]) {
    assert.match(prompt, new RegExp(`- ${tool} `));
  }
});

test("formatDiff shows only the changed lines with context", () => {
  const before = "first\nsecond\nthird\n";
  const after = "first\n2nd\nthird\n";
  const diff = agent.formatDiff(before, after, "sample.txt");
  assert.match(diff, /^--- sample\.txt$/m);
  assert.match(diff, /^- second$/m);
  assert.match(diff, /^\+ 2nd$/m);
  assert.match(diff, /^  first$/m);
  assert.equal(agent.formatDiff("same\n", "same\n", "s.txt"), "");
});

test("write_file and edit_file reports include a diff", () => {
  const root = tempWorkspace();
  assert.match(agent.writeFile(root, "a.txt", "one\ntwo\n"), /New file:\n\+ one/);
  const edited = agent.editFile(root, "a.txt", "two", "three");
  assert.match(edited, /^- two$/m);
  assert.match(edited, /^\+ three$/m);
  const rewritten = agent.writeFile(root, "a.txt", "one\nthree\nfour\n");
  assert.match(rewritten, /\+ four/);
  assert.match(rewritten, /^  one$/m);
});

test("agent sessions persist across managers and reload without running", async () => {
  const root = tempWorkspace();
  const storePath = path.join(tempWorkspace(), "config", "agent-sessions.json");
  const chat = fakeChat([
    '```tool\n{"tool":"write_file","path":"kept.txt","content":"saved"}\n```',
    "FINAL: wrote kept.txt",
  ]);
  const first = agent.createAgentManager({ root, chat, storePath });
  const session = first.create({ autoApprove: true });
  await first.send(session.id, "save a file");

  assert.equal(fs.existsSync(storePath), true);
  const stored = JSON.parse(fs.readFileSync(storePath, "utf8"));
  assert.equal(stored.sessions.length, 1);
  assert.equal(stored.sessions[0].messages.length, 4);

  const second = agent.createAgentManager({
    root,
    storePath,
    chat: async () => "should not run",
  });
  const restored = second.get(session.id);
  assert.ok(restored, "the session must be restored on start");
  assert.equal(restored.status, "done");
  assert.equal(restored.autoApprove, true);
  assert.equal(restored.messages.length, 4);
  assert.equal(restored.steps.length, 1);

  second.remove(session.id);
  const afterDelete = JSON.parse(fs.readFileSync(storePath, "utf8"));
  assert.equal(afterDelete.sessions.length, 0);
});

test("a corrupt session store does not break the manager", () => {
  const root = tempWorkspace();
  const storePath = path.join(tempWorkspace(), "agent-sessions.json");
  fs.writeFileSync(storePath, "{not json");
  const manager = agent.createAgentManager({ root, chat: async () => "x", storePath });
  assert.deepEqual(manager.list(), []);
  assert.equal(manager.create({}).workspace, root);
});

test("reviewed sessions pause, then apply or reject the change", async () => {
  const root = tempWorkspace();
  const chat = fakeChat([
    '```tool\n{"tool":"write_file","path":"gated.txt","content":"approved"}\n```',
    "FINAL: wrote the file",
  ]);
  const manager = agent.createAgentManager({ root, chat });
  const session = manager.create({ requireApproval: true });
  const run = manager.send(session.id, "write the file");
  await new Promise((resolve) => setTimeout(resolve, 20));

  const paused = manager.get(session.id);
  assert.equal(paused.status, "awaiting");
  assert.equal(paused.requireApproval, true);
  assert.equal(paused.pending.tool, "write_file");
  assert.match(paused.pending.preview, /\+ approved/);
  assert.equal(fs.existsSync(path.join(root, "gated.txt")), false);

  manager.approve(session.id, false);
  const rejected = await run;
  assert.equal(rejected.steps[0].ok, false);
  assert.match(rejected.steps[0].result, /rejected/);
  assert.equal(fs.existsSync(path.join(root, "gated.txt")), false);
});

test("approving a reviewed write applies it and continues the run", async () => {
  const root = tempWorkspace();
  const chat = fakeChat([
    '```tool\n{"tool":"write_file","path":"yes.txt","content":"hello"}\n```',
    "FINAL: done",
  ]);
  const manager = agent.createAgentManager({ root, chat });
  const session = manager.create({ requireApproval: true });
  const run = manager.send(session.id, "write it");
  await new Promise((resolve) => setTimeout(resolve, 20));
  manager.approve(session.id, true);
  const result = await run;
  assert.equal(result.status, "done");
  assert.equal(fs.readFileSync(path.join(root, "yes.txt"), "utf8"), "hello");
  assert.equal(result.steps.length, 1);
});

test("stopping while awaiting approval leaves the file untouched", async () => {
  const root = tempWorkspace();
  const chat = fakeChat([
    '```tool\n{"tool":"edit_file","path":"missing.txt","find":"a","replace":"b"}\n```',
    "FINAL: never",
  ]);
  const manager = agent.createAgentManager({ root, chat });
  const session = manager.create({ requireApproval: true });
  const run = manager.send(session.id, "edit it");
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal(manager.get(session.id).status, "awaiting");
  manager.stop(session.id);
  const result = await run;
  assert.equal(result.status, "stopped");
  assert.equal(result.steps.length, 0);
});

test("previewTool shows diffs without touching the file", () => {
  const root = tempWorkspace();
  agent.writeFile(root, "p.txt", "old line\nstay\n");
  const preview = agent.previewTool(root, "edit_file", { path: "p.txt", find: "old line", replace: "new line" });
  assert.match(preview, /^- old line$/m);
  assert.match(preview, /^\+ new line$/m);
  assert.match(preview, /^  stay$/m);
  assert.equal(fs.readFileSync(path.join(root, "p.txt"), "utf8"), "old line\nstay\n");
  assert.match(agent.previewTool(root, "run_command", { command: "npm test" }), /^\$ npm test$/);
  assert.match(agent.previewTool(root, "write_file", { path: "../x", content: "no" }), /cannot be applied/);
});

test("browseWorkspace lists folders first and hides build noise", () => {
  const root = tempWorkspace();
  fs.mkdirSync(path.join(root, "src"));
  fs.mkdirSync(path.join(root, "node_modules"));
  fs.writeFileSync(path.join(root, "README.md"), "# hi");
  const listing = agent.browseWorkspace(root, ".");
  assert.equal(listing.path, ".");
  assert.equal(listing.parent, null);
  assert.deepEqual(listing.entries.map((entry) => entry.name), ["src", "README.md"]);
  assert.equal(listing.entries[1].size, 4);

  const nested = agent.browseWorkspace(root, "src");
  assert.equal(nested.path, "src");
  assert.equal(nested.parent, ".");
  assert.throws(() => agent.browseWorkspace(root, ".."), /escapes the workspace/);
});

test("readPreview caps large files and refuses binaries", () => {
  const root = tempWorkspace();
  fs.writeFileSync(path.join(root, "big.txt"), "a".repeat(5000));
  const preview = agent.readPreview(root, "big.txt", { maxBytes: 2000 });
  assert.equal(preview.truncated, true);
  assert.equal(preview.size, 5000);
  assert.ok(preview.content.length <= 2000);

  fs.writeFileSync(path.join(root, "bin.dat"), Buffer.from([1, 0, 2, 0]));
  assert.throws(() => agent.readPreview(root, "bin.dat"), /Binary file/);
  assert.throws(() => agent.readPreview(root, "nope.txt"), /ENOENT/);
});
