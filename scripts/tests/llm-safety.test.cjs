/*
 * q4_0 KV cache is refused. It made Qwen2.5 1.5B return unreadable text on
 * CPU while the same model answered normally with q8_0 and f16.
 */

"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const { normalizeKvCacheType, applySafeKvCache } = require("../server/llm-safety.cjs");

test("q4_0 is refused and replaced with q8_0", () => {
  const result = normalizeKvCacheType("q4_0");
  assert.equal(result.value, "q8_0");
  assert.equal(result.refused, true);
  assert.match(result.reason, /unreadable/);
  assert.equal(normalizeKvCacheType("Q4_0").value, "q8_0");
});

test("q8_0 and f16 stay available", () => {
  assert.deepEqual(normalizeKvCacheType("q8_0"), {
    value: "q8_0",
    refused: false,
    requested: "q8_0",
    reason: "",
  });
  assert.equal(normalizeKvCacheType("f16").value, "f16");
});

test("an unknown value falls back to q8_0 without claiming a refusal", () => {
  const result = normalizeKvCacheType("q2_k", "q8_0");
  assert.equal(result.value, "q8_0");
  assert.equal(result.refused, false);
});

test("the load settings always carry the safe pair and a clear notice", () => {
  const safe = applySafeKvCache({ cacheTypeK: "q4_0", cacheTypeV: "q4_0" });
  assert.equal(safe.cacheTypeK, "q8_0");
  assert.equal(safe.cacheTypeV, "q8_0");
  assert.match(safe.kvCacheNotice, /disabled/);
  assert.match(safe.kvCacheNotice, /q8_0/);

  const normal = applySafeKvCache({ cacheTypeK: "q8_0", cacheTypeV: "f16" });
  assert.equal(normal.cacheTypeV, "f16");
  assert.equal(normal.kvCacheNotice, "");
});
