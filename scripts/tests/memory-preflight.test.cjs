/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { checkGenerationMemory, readAvailableMemoryBytes, estimateRequiredMemoryBytes } = require("../server/memory-preflight.cjs");

test("simulated low memory warns before the generation with exactly two steps", () => {
  const result = checkGenerationMemory({
    modelBytes: 1.5 * 1024 ** 3,
    availableBytes: 512 * 1024 ** 2,
    contextSize: 4096,
  });
  assert.equal(result.warning, true);
  assert.equal(result.ok, false);
  assert.ok(result.requiredBytes > result.availableBytes);
  assert.equal(result.steps.length, 2);
  assert.match(result.steps[0], /close other apps|smaller/i);
  assert.match(result.steps[1], /2048/i);
  assert.match(result.message, /needs about/i);
});

test("enough memory passes without a warning or steps", () => {
  const result = checkGenerationMemory({
    modelBytes: 0.5 * 1024 ** 3,
    availableBytes: 8 * 1024 ** 3,
  });
  assert.equal(result.warning, false);
  assert.equal(result.ok, true);
  assert.deepEqual(result.steps, []);
  assert.match(result.message, /Enough memory/);
});

test("a larger context needs more memory than a small one", () => {
  const model = 2 * 1024 ** 3;
  const sizes = [2048, 4096, 8192, 16384, 32768].map((contextSize) => estimateRequiredMemoryBytes(model, contextSize));
  for (let index = 1; index < sizes.length; index += 1) {
    assert.ok(sizes[index] > sizes[index - 1], `context ${index} should need more memory: ${sizes.join(", ")}`);
  }
});

test("the available memory probe returns a real positive number", () => {
  const available = readAvailableMemoryBytes();
  assert.ok(Number.isFinite(available));
  assert.ok(available > 0);
});
