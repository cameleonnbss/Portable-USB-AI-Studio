/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");

const { createChatJobManager } = require("../server/chat-jobs.cjs");

function waitFor(check, timeoutMs = 2000) {
  const startedAt = Date.now();
  return new Promise((resolve, reject) => {
    const timer = setInterval(() => {
      if (check()) {
        clearInterval(timer);
        resolve();
      } else if (Date.now() - startedAt > timeoutMs) {
        clearInterval(timer);
        reject(new Error("timed out"));
      }
    }, 10);
  });
}

function conversation() {
  return {
    id: "chat_job",
    title: "Job chat",
    messages: [{ role: "user", content: "Say hello" }],
  };
}

test("a job finishes and saves the answer after the tab is gone", async () => {
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const saved = [];
  const manager = createChatJobManager({
    generate: async (_payload, callbacks) => {
      callbacks.onDelta("Hello", "Hello");
      await gate;
      callbacks.onDelta(" world", "Hello world");
      return { content: "Hello world", timings: { predicted_n: 2 }, finishReason: "stop" };
    },
    saveConversation: (item) => { saved.push(item); return item; },
  });

  const started = manager.start({
    conversationId: "chat_job",
    conversation: conversation(),
    messages: conversation().messages,
    options: {},
  });
  assert.match(started.id, /^job_/);

  await waitFor(() => manager.get(started.id)?.content === "Hello");
  const partial = manager.get(started.id);
  assert.equal(partial.status, "running");
  assert.equal(saved.length, 0, "the conversation is not saved before the answer ends");

  release();
  await waitFor(() => saved.length === 1);
  const done = manager.get(started.id);
  assert.equal(done.status, "done");
  assert.equal(done.content, "Hello world");
  assert.equal(done.saved, true);
  assert.equal(done.generationStats.tokens, 2);
  assert.equal(saved[0].messages.length, 2);
  assert.equal(saved[0].messages[1].role, "assistant");
  assert.equal(saved[0].messages[1].content, "Hello world");
});

test("the newest job of a conversation is found again on reload", async () => {
  let releaseFirst;
  const gate = new Promise((resolve) => { releaseFirst = resolve; });
  const manager = createChatJobManager({
    generate: async () => {
      await gate;
      return { content: "late", finishReason: "stop" };
    },
    saveConversation: (item) => item,
  });

  const job = manager.start({ conversationId: "chat_x", conversation: { id: "chat_x", messages: [] }, messages: [{ role: "user", content: "Hi" }] });
  const found = manager.findByConversation("chat_x");
  assert.equal(found.id, job.id);
  assert.ok(["starting", "running"].includes(found.status));
  assert.equal(manager.findByConversation("chat_other"), null);
  releaseFirst();
  await waitFor(() => manager.get(job.id)?.status === "done");
  assert.equal(manager.findByConversation("chat_x").status, "done");
});

test("cancel stops the job and keeps the partial text", async () => {
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const saved = [];
  const manager = createChatJobManager({
    generate: async (_payload, callbacks) => {
      callbacks.onDelta("Half", "Half");
      await gate;
      return { content: "Half done" };
    },
    saveConversation: (item) => { saved.push(item); return item; },
  });

  const job = manager.start({ conversationId: "chat_c", conversation: { id: "chat_c", messages: [] }, messages: [{ role: "user", content: "Go" }] });
  await waitFor(() => manager.get(job.id)?.content === "Half");
  const cancelled = manager.cancel(job.id);
  assert.equal(cancelled.status, "cancelled");
  assert.equal(cancelled.content, "Half");
  release();
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.equal(saved.length, 0, "a cancelled answer is not saved by the job");
});

test("a returning tab finds a stopped job with its frozen text and stopped state", async () => {
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const saved = [];
  let clock = 1000;
  const manager = createChatJobManager({
    generate: async (_payload, callbacks) => {
      callbacks.onDelta("Frozen", "Frozen");
      await gate;
      callbacks.onDelta(" late", "Frozen late");
      return { content: "Frozen late" };
    },
    saveConversation: (item) => item,
    savePartial: (item) => { saved.push(JSON.parse(JSON.stringify(item))); return item; },
    now: () => clock,
    partialIntervalMs: 10000,
  });
  const started = manager.start({ conversationId: "chat_return", conversation: { id: "chat_return", messages: [{ role: "user", content: "Go" }] }, messages: [{ role: "user", content: "Go" }] });
  await waitFor(() => manager.get(started.id)?.content === "Frozen");
  clock += 400;
  manager.cancel(started.id);
  const restored = manager.findByConversation("chat_return");
  assert.equal(restored.id, started.id);
  assert.equal(restored.status, "cancelled");
  assert.equal(restored.content, "Frozen");
  assert.equal(restored.generationStats.status, "stopped");
  assert.equal(restored.generationStats.tokens, 1);
  assert.equal(restored.firstTokenMs, 0);
  assert.equal(saved.length, 1, "the frozen partial is on disk before the tab returns");
  release();
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.equal(manager.findByConversation("chat_return").content, "Frozen");
  assert.equal(saved.length, 1, "later tokens never change the stopped answer");
});

test("Stop freezes the text already received on disk before it returns", async () => {
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  let clock = 1000;
  const saved = [];
  const manager = createChatJobManager({
    generate: async (_payload, callbacks) => {
      callbacks.onDelta("Hello", "Hello");
      clock += 350;
      callbacks.onDelta(" world", "Hello world");
      await gate;
      callbacks.onDelta(" late", "Hello world late");
      return { content: "Hello world late" };
    },
    saveConversation: (item) => item,
    savePartial: (item) => { saved.push(JSON.parse(JSON.stringify(item))); return item; },
    now: () => clock,
    partialIntervalMs: 10000,
  });

  const job = manager.start({ conversationId: "chat_freeze", conversation: { id: "chat_freeze", messages: [{ role: "user", content: "Go" }] }, messages: [{ role: "user", content: "Go" }] });
  await waitFor(() => manager.get(job.id)?.content === "Hello world");
  const startedAt = Date.now();
  const cancelled = manager.cancel(job.id);
  const elapsed = Date.now() - startedAt;

  assert.ok(elapsed < 1000, `Stop must return in under one second (was ${elapsed} ms)`);
  assert.equal(cancelled.status, "cancelled");
  assert.equal(cancelled.content, "Hello world");
  assert.equal(saved.length, 1, "cancel writes the partial conversation at once");
  const frozen = saved[0];
  assert.equal(frozen.messages.length, 2);
  assert.equal(frozen.messages[1].role, "assistant");
  assert.equal(frozen.messages[1].content, "Hello world");
  assert.equal(frozen.messages[1].generationStats.status, "stopped");
  assert.equal(frozen.messages[1].generationStats.tokens, 2);
  assert.equal(frozen.messages[1].generationStats.firstTokenMs, 0);
  assert.ok(frozen.messages[1].generationStats.tokensPerSecond > 0);

  // The model finishes later (or throws): the frozen copy must not change.
  release();
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.equal(saved.length, 1);
  assert.equal(saved[0].messages[1].content, "Hello world");
  assert.equal(manager.get(job.id).content, "Hello world");
});

test("the text written so far is saved while the answer runs", async () => {
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  let clock = 1000;
  const partials = [];
  const manager = createChatJobManager({
    generate: async (_payload, callbacks) => {
      clock += 600;
      callbacks.onDelta("Hello", "Hello");
      await gate;
      return { content: "Hello world" };
    },
    saveConversation: (item) => item,
    savePartial: (item) => { partials.push(item); return item; },
    now: () => clock,
    partialIntervalMs: 400,
  });

  const job = manager.start({ conversationId: "chat_p", conversation: { id: "chat_p", messages: [{ role: "user", content: "Hi" }] }, messages: [{ role: "user", content: "Hi" }] });
  await waitFor(() => partials.length === 1);
  const partial = partials[0];
  assert.equal(partial.messages.length, 2);
  assert.equal(partial.messages[1].role, "assistant");
  assert.equal(partial.messages[1].content, "Hello");
  assert.equal(partial.messages[1].generationStats.status, "streaming");
  release();
  await waitFor(() => manager.get(job.id)?.status === "done");
});

test("a continuation keeps one assistant message with the old prefix", async () => {
  const saved = [];
  const manager = createChatJobManager({
    generate: async () => ({ content: "more text.", finishReason: "stop" }),
    saveConversation: (item) => { saved.push(item); return item; },
  });

  const conversation = {
    id: "chat_cont",
    messages: [
      { role: "user", content: "Tell a story" },
      { role: "assistant", content: "Once upon a time." },
    ],
  };
  const job = manager.start({
    conversationId: "chat_cont",
    conversation,
    continuation: true,
    messages: [...conversation.messages, { role: "user", content: "Continue." }],
  });
  await waitFor(() => manager.get(job.id)?.status === "done");
  assert.equal(saved.length, 1);
  assert.equal(saved[0].messages.length, 2);
  assert.equal(saved[0].messages[1].role, "assistant");
  assert.equal(saved[0].messages[1].content, "Once upon a time. more text.");
});

test("two browser scopes cannot see or cancel each other's job", async () => {
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const savedFor = [];
  const manager = createChatJobManager({
    generate: async (payload, callbacks) => {
      const label = payload.options.label;
      callbacks.onDelta(`${label} answer`, `${label} answer`);
      if (label === "bob") await gate;
      return { content: `chat_same ${label}` };
    },
    saveConversation: (item, context) => { savedFor.push({ item, context }); return item; },
    savePartial: (item, context) => { savedFor.push({ item, context }); return item; },
  });
  const alice = manager.start({
    conversationId: "chat_same",
    conversation: { id: "chat_same", messages: [] },
    messages: [{ role: "user", content: "Hi" }],
    options: { label: "alice" },
    scope: "alice",
    chatHistory: "alice-history",
  });
  const bob = manager.start({
    conversationId: "chat_same",
    conversation: { id: "chat_same", messages: [] },
    messages: [{ role: "user", content: "Hi" }],
    options: { label: "bob" },
    scope: "bob",
    chatHistory: "bob-history",
  });
  await waitFor(() => manager.get(bob.id, "bob")?.content === "bob answer");
  assert.equal(manager.get(alice.id, "bob"), null, "Bob cannot read Alice's job by id");
  assert.equal(manager.get(bob.id, "alice"), null, "Alice cannot read Bob's job by id");
  assert.equal(manager.findByConversation("chat_same", "alice").id, alice.id);
  assert.equal(manager.findByConversation("chat_same", "bob").id, bob.id);
  assert.deepEqual(manager.list("alice").map((job) => job.id), [alice.id]);
  assert.equal(manager.cancel(bob.id, "alice"), null, "Alice cannot cancel Bob's job");
  assert.equal(manager.get(bob.id, "bob").status, "running");

  release();
  await waitFor(() => manager.list("alice").every((job) => job.status === "done") && manager.list("bob").every((job) => job.status === "done"));
  const aliceSave = savedFor.find((entry) => entry.context.scope === "alice" && entry.item.messages.some((message) => message.content === "chat_same alice"));
  const bobSave = savedFor.find((entry) => entry.context.scope === "bob" && entry.item.messages.some((message) => message.content === "chat_same bob"));
  assert.equal(aliceSave.context.chatHistory, "alice-history");
  assert.equal(bobSave.context.chatHistory, "bob-history");
});

test("an error is reported with its message and no conversation write", async () => {
  const saved = [];
  const manager = createChatJobManager({
    generate: async () => { throw new Error("The model ran out of memory."); },
    saveConversation: (item) => { saved.push(item); return item; },
  });
  const job = manager.start({ conversationId: "chat_e", conversation: { id: "chat_e", messages: [] }, messages: [{ role: "user", content: "Go" }] });
  await waitFor(() => manager.get(job.id)?.status === "error");
  const failed = manager.get(job.id);
  assert.match(failed.error, /out of memory/);
  assert.equal(saved.length, 0);
});
