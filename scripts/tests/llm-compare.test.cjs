/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const { measureRun, failedRun, recordComparisonChoice } = require("../server/llm-compare.cjs");

test("two simulated answers produce TTFT, total time and tokens per second", () => {
  const a = measureRun({
    model: "model-a.gguf",
    content: "First answer",
    startedAt: 1_000,
    firstTokenAt: 1_220,
    finishedAt: 3_000,
    timings: { predicted_n: 40, predicted_per_second: 20 },
  });
  const b = measureRun({
    model: "model-b.gguf",
    content: "Second answer",
    startedAt: 1_000,
    firstTokenAt: 1_050,
    finishedAt: 2_500,
    timings: { predicted_n: 60, predicted_per_second: 41.5 },
  });

  assert.equal(a.ttftMs, 220);
  assert.equal(a.totalMs, 2_000);
  assert.equal(a.tokens, 40);
  assert.equal(a.tokensPerSecond, 20);
  assert.equal(b.ttftMs, 50);
  assert.equal(b.totalMs, 1_500);
  assert.equal(b.tokens, 60);
  assert.equal(b.tokensPerSecond, 41.5);

  const fallback = measureRun({
    model: "model-c.gguf",
    content: "No llama timings",
    startedAt: 0,
    firstTokenAt: 300,
    finishedAt: 2_100,
    usage: { completion_tokens: 36 },
  });
  assert.equal(fallback.tokens, 36);
  assert.equal(fallback.ttftMs, 300);
  assert.equal(fallback.tokensPerSecond, 20);

  const noTimings = measureRun({
    model: "model-d.gguf",
    content: "  hello  ",
    startedAt: 0,
    firstTokenAt: 100,
    finishedAt: 1100,
    timings: null,
    usage: null,
  });
  assert.equal(noTimings.content, "hello");
  assert.equal(noTimings.tokens, 0);
  assert.equal(noTimings.totalMs, 1100);
});

test("keeping the best answer records the chosen model and its measurements", () => {
  const chosen = measureRun({
    model: "model-b.gguf",
    content: "The better answer.",
    startedAt: 0,
    firstTokenAt: 100,
    finishedAt: 1_000,
    timings: { predicted_n: 20, predicted_per_second: 22.2 },
  });
  const other = measureRun({
    model: "model-a.gguf",
    content: "The slower answer.",
    startedAt: 0,
    firstTokenAt: 300,
    finishedAt: 2_000,
    timings: { predicted_n: 18, predicted_per_second: 10.5 },
  });
  const messages = recordComparisonChoice(
    [{ role: "assistant", content: "Older" }],
    { question: "Which is better?", chosen, other, at: Date.parse("2026-12-14T10:00:00Z") },
  );
  assert.equal(messages.length, 3);
  assert.equal(messages[1].role, "user");
  assert.equal(messages[1].content, "Which is better?");
  assert.equal(messages[2].content, "The better answer.");
  assert.equal(messages[2].model, "model-b.gguf");
  assert.equal(messages[2].comparison.kept, "model-b.gguf");
  assert.equal(messages[2].comparison.other, "model-a.gguf");
  assert.equal(messages[2].comparison.keptTokens, 20);
  assert.equal(messages[2].comparison.otherTokens, 18);
  assert.equal(messages[2].comparison.keptTotalMs, 1_000);
  assert.equal(messages[2].comparison.otherTotalMs, 2_000);
  assert.equal(messages[2].generationStats.tokensPerSecond, 22.2);
  assert.equal(messages[2].generationStats.firstTokenMs, 100);
  assert.equal(recordComparisonChoice([], { question: "q", chosen: null }), null);
});

test("a failed model is reported without erasing the other answer", () => {
  const failed = failedRun("model-a.gguf", new Error("out of memory"));
  assert.equal(failed.content, "");
  assert.equal(failed.error, "out of memory");
  assert.equal(failed.tokensPerSecond, 0);
});

test("the compare dialog shows duration, tokens and a keep button for each side", () => {
  const root = path.join(__dirname, "..", "..", "app", "frontend", "src");
  const dialog = fs.readFileSync(path.join(root, "components", "ModelCompareDialog.jsx"), "utf8");
  const chat = fs.readFileSync(path.join(root, "components", "TextChat.jsx"), "utf8");
  assert.match(dialog, /tr\("Duration"\)\}:\s*\{formatTime\(item\.totalMs\)\}/, "each side shows its total duration");
  assert.match(dialog, /\{item\.tokens\}\s*\{tr\("tokens"\)\}/, "each side shows its token count");
  assert.match(dialog, /tr\("First token"\)\}:\s*\{formatTime\(item\.ttftMs\)\}/, "each side shows its first-token time");
  assert.match(dialog, /className="m3-btn m3-btn-filled chat-compare-keep"/, "each answer can be kept");
  assert.match(dialog, /onClick=\{\(\) => onKeep\?\.\(/, "the keep button sends the chosen side");
  assert.match(chat, /keptTokens: selected\.tokens \|\| 0/, "the kept answer records the winning token count");
  assert.match(chat, /otherTokens: other\?\.tokens \|\| 0/, "the kept answer records the other token count");
});
