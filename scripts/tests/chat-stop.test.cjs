/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");

const { createChatJobManager } = require("../server/chat-jobs.cjs");

function waitFor(check, timeoutMs = 3000) {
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
    }, 5);
  });
}

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

test("Stop reaches the model in well under one second", { timeout: 5000 }, async () => {
  let generated = "";
  let cancelledAt = 0;
  let stoppedAt = 0;
  let cancelHandlerAt = 0;

  const manager = createChatJobManager({
    generate: async (_payload, callbacks) => {
      callbacks.onCancel(() => {
        cancelHandlerAt = Date.now();
      });
      while (!callbacks.isCancelled()) {
        generated += "token ";
        callbacks.onDelta("token ", generated);
        await delay(15);
      }
      stoppedAt = Date.now();
      return { content: generated };
    },
    saveConversation: (item) => item,
  });

  const job = manager.start({
    conversationId: "chat_stop",
    conversation: { id: "chat_stop", messages: [{ role: "user", content: "Write a long answer" }] },
    messages: [{ role: "user", content: "Write a long answer" }],
  });

  await waitFor(() => manager.get(job.id)?.content.includes("token token"));
  const clickAt = Date.now();
  const snapshot = manager.cancel(job.id);
  const cancelReturnedAt = Date.now();

  assert.equal(snapshot.status, "cancelled", "the job is marked cancelled at once");
  assert.ok(cancelReturnedAt - clickAt < 50, `cancel returned after ${cancelReturnedAt - clickAt} ms`);

  await waitFor(() => stoppedAt > 0);
  assert.ok(cancelHandlerAt > 0, "the upstream stop handler fires");
  assert.ok(
    cancelHandlerAt - clickAt < 1000,
    `the model stop handler fired after ${cancelHandlerAt - clickAt} ms`,
  );
  assert.ok(
    stoppedAt - clickAt < 1000,
    `generation actually stopped after ${stoppedAt - clickAt} ms (must be under 1000 ms)`,
  );
  await delay(50);
  const after = manager.get(job.id);
  assert.equal(after.status, "cancelled");
  assert.equal(after.content, generated.slice(0, after.content.length), "no token arrives after the stop");
});
