/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");

const contextWindow = require("../server/context-window.cjs");

function message(role, text) {
  return { role, content: text };
}

test("a simulated conversation beyond the limit summarizes old messages and keeps recent ones", () => {
  const messages = [];
  for (let index = 0; index < 40; index += 1) {
    messages.push(message(index % 2 ? "assistant" : "user", `Message ${index}: ${"détail important ".repeat(8)}`));
  }
  const plan = contextWindow.buildContextPlan({
    messages,
    systemPrompt: "You are a helpful assistant.",
    contextSize: 1024,
    threshold: 0.5,
  });

  assert.equal(plan.needsSummary, true);
  assert.ok(plan.oldCount > 0, `expected old messages, got ${plan.oldCount}`);
  assert.ok(plan.recentCount > 0, "recent messages must stay");
  assert.equal(plan.oldMessages.length + plan.recentMessages.length, messages.length);
  assert.ok(plan.estimatedTokens > plan.triggerTokens);
  assert.ok(plan.estimatedAfterSummary <= plan.contextSize);
  assert.match(plan.notice, /older message/);
});

test("the newest messages are kept and the exact old slice is the summary input", () => {
  const messages = Array.from({ length: 12 }, (_, index) => message("user", `Question ${index} ${"x".repeat(120)}`));
  const plan = contextWindow.buildContextPlan({ messages, contextSize: 700, threshold: 0.4 });
  assert.ok(plan.oldMessages.length > 0);
  assert.deepEqual(plan.recentMessages, messages.slice(messages.length - plan.recentCount));
  assert.deepEqual(plan.oldMessages, messages.slice(0, plan.oldCount));
  assert.notEqual(plan.recentMessages[0], plan.oldMessages[plan.oldMessages.length - 1]);
});

test("a summary is visible as one retained message and reports the number it replaced", () => {
  const result = contextWindow.applyContextSummary({
    summary: "Earlier: the user chose a 3B Q4 model and asked for French answers.",
    recentMessages: [message("assistant", "The newest answer.")],
    oldCount: 7,
  });
  assert.equal(result.messages.length, 2);
  assert.equal(result.messages[0].summary, true);
  assert.equal(result.messages[0].summarizedCount, 7);
  assert.equal(result.messages[1].content, "The newest answer.");
  assert.match(result.notice, /7 older messages summarized/);
});

test("a short conversation is left untouched and gets no summary", () => {
  const messages = [message("user", "Bonjour"), message("assistant", "Bonjour !")];
  const plan = contextWindow.buildContextPlan({ messages, contextSize: 4096, draft: "Question" });
  assert.equal(plan.needsSummary, false);
  assert.equal(plan.oldCount, 0);
  assert.deepEqual(plan.recentMessages, messages);
});

test("a long old history is split for the model without losing any words", () => {
  const messages = Array.from({ length: 20 }, (_, index) => message("user", `MARQUEUR-${index} ${"contenu ".repeat(60)}`));
  const chunks = contextWindow.splitMessagesForSummary(messages, 120);
  assert.ok(chunks.length > 1, `expected several chunks, got ${chunks.length}`);
  const combined = chunks.flat().map((chunk) => chunk.content).join("\n");
  for (let index = 0; index < messages.length; index += 1) {
    assert.ok(combined.includes(`MARQUEUR-${index}`), `marker ${index} was lost`);
  }
  for (const chunk of chunks) {
    assert.ok(contextWindow.estimateTextTokens(chunk.map((m) => m.content).join(" ")) <= 400, "a chunk stayed small enough for the model");
  }
});

test("the summary prompt carries the old text and asks for facts, not new content", () => {
  const prompt = contextWindow.summaryPrompt([
    message("user", "Le projet s'appelle Orion."),
    message("assistant", "D'accord."),
  ]);
  assert.match(prompt, /Orion/);
  assert.match(prompt, /Do not add facts/);
  assert.match(prompt, /User:/);
  assert.ok(prompt.length > 0);
});
