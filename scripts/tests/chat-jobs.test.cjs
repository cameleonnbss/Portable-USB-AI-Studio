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
