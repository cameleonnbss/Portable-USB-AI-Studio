/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");

const { MAX_HISTORY, normalizeMeasurement, summarizeModelMeasurements } = require("../server/model-metrics.cjs");

function measurement(tokensPerSecond, firstTokenMs, overrides = {}) {
  return {
    model: "qwen-test.gguf",
    ok: true,
    hardwareHash: "machine-a",
    predicted_per_second: tokensPerSecond,
    predicted_n: 100,
    firstTokenMs,
    source: "chat",
    createdAt: "2026-12-14T12:00:00.000Z",
    ...overrides,
  };
}

test("two known generations give the average speed and first-token time", () => {
  const summary = summarizeModelMeasurements([
    measurement(20, 300, { createdAt: "2026-12-14T12:02:00.000Z" }),
    measurement(10, 500, { createdAt: "2026-12-14T12:01:00.000Z" }),
  ], { model: "qwen-test.gguf", hardwareHash: "machine-a" });

  assert.equal(summary.samples, 2);
  assert.equal(summary.tokensPerSecond, 15);
  assert.equal(summary.latestTokensPerSecond, 20);
  assert.equal(summary.firstTokenMs, 400);
  assert.equal(summary.latestFirstTokenMs, 300);
  assert.equal(summary.history.length, 2);
  assert.equal(summary.history[0].tokensPerSecond, 20);
  assert.equal(summary.history[1].tokensPerSecond, 10);
});

test("the history keeps a bounded window and ignores other models or machines", () => {
  const results = [];
  for (let index = 0; index < MAX_HISTORY + 3; index += 1) {
    results.push(measurement(10 + index, 100 + index));
  }
  results.push(measurement(99, 50, { model: "other.gguf" }));
  results.push(measurement(98, 40, { hardwareHash: "machine-b" }));
  results.push(measurement(0, 10));
  const summary = summarizeModelMeasurements(results, { model: "qwen-test.gguf", hardwareHash: "machine-a" });
  assert.equal(summary.samples, MAX_HISTORY);
  assert.equal(summary.history.length, MAX_HISTORY);
  assert.ok(!summary.history.some((item) => item.tokensPerSecond === 99));
  assert.ok(!summary.history.some((item) => item.tokensPerSecond === 98));
});

test("an older measurement without first-token time is still averaged, without inventing a number", () => {
  const legacy = normalizeMeasurement({
    model: "legacy.gguf",
    ok: true,
    predicted_per_second: 12.345,
    predicted_n: 32,
    createdAt: "2026-12-14T12:00:00.000Z",
  });
  assert.equal(legacy.tokensPerSecond, 12.35);
  assert.equal(legacy.firstTokenMs, null);

  const summary = summarizeModelMeasurements([
    measurement(10, 500),
    measurement(20, null),
  ], { model: "qwen-test.gguf", hardwareHash: "machine-a" });
  assert.equal(summary.tokensPerSecond, 15);
  assert.equal(summary.firstTokenMs, 500);
});

test("a finished chat job reports its first-token delay and speed once", async () => {
  const { createChatJobManager } = require("../server/chat-jobs.cjs");
  let clock = 1000;
  const completed = [];
  const manager = createChatJobManager({
    generate: async (_payload, callbacks) => {
      clock = 1400;
      callbacks.onDelta("Bon", "Bon");
      clock = 2400;
      return { content: "Bonjour", timings: { predicted_n: 2 } };
    },
    saveConversation: (item) => item,
    onComplete: (summary) => completed.push(summary),
    now: () => clock,
  });
  const job = manager.start({
    conversationId: "chat_metrics",
    conversation: { id: "chat_metrics", model: "qwen-test.gguf", messages: [] },
    messages: [{ role: "user", content: "Bonjour" }],
  });
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal(completed.length, 1);
  assert.equal(completed[0].model, "qwen-test.gguf");
  assert.equal(completed[0].firstTokenMs, 400);
  assert.equal(completed[0].generationStats.tokens, 2);
  assert.equal(completed[0].generationStats.firstTokenMs, 400);
  assert.ok(completed[0].generationStats.tokensPerSecond > 0);
});
