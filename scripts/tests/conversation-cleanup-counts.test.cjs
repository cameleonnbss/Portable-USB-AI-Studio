/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const { summarizeConversationCandidates } = require("../server/conversation-cleanup.cjs");

test("the cleanup preview counts empty and old conversations separately", () => {
  const summary = summarizeConversationCandidates([
    { empty: true, old: false },
    { empty: true, old: true },
    { empty: false, old: true },
    { empty: false, old: false },
    null,
  ], { maxAgeDays: 30 });
  assert.equal(summary.count, 3);
  assert.equal(summary.empty, 2);
  assert.equal(summary.old, 2);
  assert.equal(summary.both, 1);
  assert.equal(summary.maxAgeDays, 30);
});

test("the requested age is kept, with a safe default", () => {
  assert.equal(summarizeConversationCandidates([], { maxAgeDays: 7 }).maxAgeDays, 7);
  assert.equal(summarizeConversationCandidates([], { maxAgeDays: 0 }).maxAgeDays, 90);
  assert.equal(summarizeConversationCandidates(null).count, 0);
});
