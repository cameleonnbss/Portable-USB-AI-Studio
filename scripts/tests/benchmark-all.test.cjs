/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const { buildBenchmarkTable } = require("../server/benchmark-all.cjs");

test("the table is sorted by tokens/s and carries the first-token duration", () => {
  const rows = buildBenchmarkTable([
    { model: "slow.gguf", winner: { backendMode: "CPU", predicted_per_second: 5.5, firstTokenMs: 900 } },
    { model: "fast.gguf", winner: { backendMode: "Vulkan", predicted_per_second: 22.25, prompt_ms: 120 } },
    { model: "mid.gguf", winner: { backendKey: "cpu", predicted_per_second: 11, total_ms: 5000 } },
  ]);
  assert.deepEqual(rows.map((row) => row.model), ["fast.gguf", "mid.gguf", "slow.gguf"]);
  assert.equal(rows[0].backend, "Vulkan");
  assert.equal(rows[0].tokensPerSecond, 22.25);
  assert.equal(rows[0].firstTokenMs, 120);
  assert.equal(rows[1].backend, "cpu");
  assert.equal(rows[2].firstTokenMs, 900);
});

test("a failed model stays visible at the end with its error", () => {
  const rows = buildBenchmarkTable([
    { model: "broken.gguf", winner: null, error: "the model did not load" },
    { model: "good.gguf", winner: { backendMode: "CPU", predicted_per_second: 9 } },
  ]);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].model, "good.gguf");
  assert.equal(rows[1].ok, false);
  assert.match(rows[1].error, /did not load/);
  assert.equal(rows[1].tokensPerSecond, 0);
});

test("an empty batch is an empty table, never an invented row", () => {
  assert.deepEqual(buildBenchmarkTable([]), []);
  assert.deepEqual(buildBenchmarkTable(null), []);
});
