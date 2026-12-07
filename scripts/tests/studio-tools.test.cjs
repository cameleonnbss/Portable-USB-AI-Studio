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
  return fs.mkdtempSync(path.join(os.tmpdir(), "studio-tools-"));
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

const toolBlock = (name, input = {}) => `\`\`\`tool\n${JSON.stringify({ tool: name, ...input })}\n\`\`\``;

test("write_file is refused when files.write is not granted", async () => {
  const root = tempWorkspace();
  const chat = fakeChat([toolBlock("write_file", { path: "a.txt", content: "hello" }), "done"]);
  const manager = agent.createAgentManager({ root, chat });
  const session = manager.create({ permissions: [] });
  const after = await manager.send(session.id, "write a file");
  assert.equal(after.steps[0].ok, false);
  assert.match(after.steps[0].result, /Permission denied: the "files.write"/);
  assert.equal(fs.existsSync(path.join(root, "a.txt")), false);
});

test("write_file runs once the capability is granted", async () => {
  const root = tempWorkspace();
  const chat = fakeChat([toolBlock("write_file", { path: "a.txt", content: "hello" }), "done"]);
  const manager = agent.createAgentManager({ root, chat, getPermissions: () => ["files.write"] });
  const session = manager.create();
  const after = await manager.send(session.id, "write a file");
  assert.equal(after.steps[0].ok, true);
  assert.equal(fs.readFileSync(path.join(root, "a.txt"), "utf8"), "hello");
});

test("studio tools are offered to the model and executed", async () => {
  const root = tempWorkspace();
  let calls = 0;
  const extraTools = {
    studio_status: {
      capability: "models.list",
      help: "- studio_status {} — loaded models and hardware.",
      run: async () => {
        calls += 1;
        return "2 models loaded, 16 GB RAM";
      },
    },
  };
  const chat = fakeChat([toolBlock("studio_status"), "All good."]);
  const manager = agent.createAgentManager({ root, chat, extraTools });
  const session = manager.create({ permissions: ["models.list"] });
  const after = await manager.send(session.id, "how are we doing?");
  assert.equal(calls, 1);
  assert.equal(after.steps[0].tool, "studio_status");
  assert.match(after.steps[0].result, /16 GB RAM/);
  assert.match(chat.calls[0][0].content, /studio_status \{\}/);
});

test("reviewed studio tools wait for approval and show their preview", async () => {
  const root = tempWorkspace();
  const extraTools = {
    generate_video: {
      capability: "media.video",
      reviewed: true,
      preview: (input) => `video: ${input.prompt}`,
      help: "- generate_video {prompt} — render a video.",
      run: async () => "video ready: clip.gif",
    },
  };
  const chat = fakeChat([toolBlock("generate_video", { prompt: "a cat" }), "done"]);
  const manager = agent.createAgentManager({ root, chat, extraTools });
  const session = manager.create({ requireApproval: true, permissions: ["media.video"] });
  const running = manager.send(session.id, "make a video");

  let pending = null;
  for (let i = 0; i < 40 && !pending; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 10));
    pending = manager.get(session.id).pending;
  }
  assert.ok(pending, "the tool call should wait for approval");
  assert.equal(pending.preview, "video: a cat");
  assert.equal(manager.get(session.id).status, "awaiting");

  manager.approve(session.id, true);
  const after = await running;
  assert.equal(after.steps[0].ok, true);
  assert.match(after.steps[0].result, /clip\.gif/);
});

test("a denied studio tool becomes a tool result, not a crash", async () => {
  const root = tempWorkspace();
  const extraTools = {
    migrate_studio: {
      capability: "usb.migrate",
      reviewed: true,
      help: "- migrate_studio {target}",
      run: async () => "should not run",
    },
  };
  const chat = fakeChat([toolBlock("migrate_studio", { target: "E:\\Studio" }), "ok"]);
  const manager = agent.createAgentManager({ root, chat, extraTools });
  const session = manager.create({ requireApproval: true, permissions: ["usb.migrate"] });
  const running = manager.send(session.id, "copy it");
  for (let i = 0; i < 40 && !manager.get(session.id).pending; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  manager.approve(session.id, false);
  const after = await running;
  assert.equal(after.steps[0].ok, false);
  assert.match(after.steps[0].result, /rejected/);
});

test("setPermissions updates a live session and is persisted in the public view", () => {
  const root = tempWorkspace();
  const manager = agent.createAgentManager({ root, chat: async () => "ok" });
  const session = manager.create({ permissions: [] });
  const updated = manager.setPermissions(session.id, ["media.video"], true);
  assert.ok(updated.permissions.includes("media.video"));
  assert.deepEqual(manager.get(session.id).permissions, ["media.video"]);
});
