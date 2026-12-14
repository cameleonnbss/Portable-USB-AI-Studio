/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const { DEFAULT_LIMIT, buildMeasurementHistory } = require("../server/measurement-history.cjs");

function entry(overrides = {}) {
  return {
    model: "qwen.gguf",
    ok: true,
    backendMode: "CPU",
    predicted_per_second: 20,
    createdAt: "2026-12-14T12:00:00.000Z",
    ...overrides,
  };
}

test("the newest measurements come first with model, backend and speed", () => {
  const rows = buildMeasurementHistory([
    entry({ predicted_per_second: 12, createdAt: "2026-12-14T11:00:00.000Z" }),
    entry({ model: "other.gguf", backendMode: "Vulkan", predicted_per_second: 33, createdAt: "2026-12-14T13:00:00.000Z" }),
    entry({ predicted_per_second: 21.555, createdAt: "2026-12-14T12:00:00.000Z" }),
  ]);
  assert.deepEqual(rows.map((row) => row.model), ["other.gguf", "qwen.gguf", "qwen.gguf"]);
  assert.equal(rows[0].backend, "Vulkan");
  assert.equal(rows[1].tokensPerSecond, 21.56);
  assert.equal(rows[0].tokensPerSecond, 33);
  assert.equal(rows[0].createdAt, "2026-12-14T13:00:00.000Z");
});

test("failed, empty and speed-less records are left out", () => {
  const rows = buildMeasurementHistory([
    entry({ ok: false }),
    entry({ model: "" }),
    entry({ predicted_per_second: 0 }),
    null,
    entry(),
  ]);
  assert.equal(rows.length, 1);
});

test("the table keeps only the requested window", () => {
  const results = Array.from({ length: DEFAULT_LIMIT + 5 }, (_, index) => entry({
    predicted_per_second: index + 1,
    createdAt: new Date(Date.UTC(2026, 11, 14, 12, index)).toISOString(),
  }));
  const rows = buildMeasurementHistory(results);
  assert.equal(rows.length, DEFAULT_LIMIT);
  assert.equal(rows[0].tokensPerSecond, DEFAULT_LIMIT + 5);
  assert.equal(buildMeasurementHistory(results, { limit: 3 }).length, 3);
});

test("a benchmark without a backend key is shown as unknown, never invented", () => {
  const rows = buildMeasurementHistory([entry({ backendMode: "", backendKey: "" })]);
  assert.equal(rows[0].backend, "unknown");
});
