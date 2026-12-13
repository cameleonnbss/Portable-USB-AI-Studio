/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

test("the first-run download offer has a readable size and a labelled time", async (t) => {
  const estimate = await import("../../app/frontend/src/utils/downloadEstimate.mjs");

  await t.test("sizes use MB below 1 GB and GB above", () => {
    assert.equal(estimate.formatModelSize(0.491), "503 MB");
    assert.equal(estimate.formatModelSize(2), "2 GB");
  });

  await t.test("the estimate says the reference speed", () => {
    assert.equal(estimate.formatDownloadEta(0.491, 8), "about 2 min at 8 MB/s");
    assert.match(estimate.formatDownloadEta(2, 8), /about 5 min at 8 MB\/s/);
  });

  await t.test("a faster speed gives a shorter time", () => {
    const slow = estimate.estimateDownloadSeconds(2, 4);
    const fast = estimate.estimateDownloadSeconds(2, 16);
    assert.equal(slow, fast * 4);
    assert.equal(estimate.formatDownloadEta(0, 8), "time unknown");
  });

  await t.test("the default reference is explicit", () => {
    assert.equal(estimate.DEFAULT_REFERENCE_MBPS, 8);
    assert.match(estimate.formatDownloadEta(1.5), /8 MB\/s/);
  });
});
