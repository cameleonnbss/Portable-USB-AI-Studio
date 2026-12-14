/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");

const { createModelRecovery, isBackendCrashError } = require("../server/model-recovery.cjs");

test("only a connection loss counts as a crash", () => {
  assert.equal(isBackendCrashError(new Error("connect ECONNREFUSED 127.0.0.1:10086")), true);
  assert.equal(isBackendCrashError(new Error("llama.cpp exited with code 1")), true);
  assert.equal(isBackendCrashError(new Error("fetch failed")), true);
  assert.equal(isBackendCrashError(new Error("The prompt is too long for this context.")), false);
  assert.equal(isBackendCrashError(new Error("The model returned HTTP 400")), false);
});

test("a stopped model is reloaded automatically and says how long it took", async () => {
  let ready = false;
  let reloads = 0;
  let clock = 1000;
  const recovery = createModelRecovery({
    isReady: () => ready,
    reload: async () => { reloads += 1; clock = 2400; ready = true; },
    now: () => clock,
  });
  const result = await recovery.recover();
  assert.equal(result.ok, true);
  assert.equal(result.reloaded, true);
  assert.equal(result.seconds, 1.4);
  assert.match(result.message, /reloaded automatically/i);
  assert.equal(reloads, 1);
  assert.equal(recovery.isAttempted(), true);
});

test("a ready model is left alone", async () => {
  let reloads = 0;
  const recovery = createModelRecovery({
    isReady: () => true,
    reload: async () => { reloads += 1; },
  });
  const result = await recovery.recover();
  assert.equal(result.ok, true);
  assert.equal(result.reloaded, false);
  assert.equal(result.alreadyReady, true);
  assert.equal(reloads, 0);
});

test("a failed reload is tried only once and keeps a clear message", async () => {
  let reloads = 0;
  const recovery = createModelRecovery({
    isReady: () => false,
    reload: async () => { reloads += 1; throw new Error("Model file is missing."); },
  });
  const first = await recovery.recover();
  assert.equal(first.ok, false);
  assert.match(first.message, /Automatic reload failed/i);
  assert.match(first.message, /Model file is missing/);
  assert.match(first.message, /Load the model again/i);
  assert.equal(reloads, 1);

  const second = await recovery.recover();
  assert.equal(second.ok, false);
  assert.equal(second.alreadyAttempted, true);
  assert.match(second.message, /already tried once/i);
  assert.equal(reloads, 1, "a second request does not reload again");
});

test("a manual reload re-arms exactly one automatic retry", async () => {
  let ready = false;
  let reloads = 0;
  const recovery = createModelRecovery({
    isReady: () => ready,
    reload: async () => { reloads += 1; ready = true; },
  });
  await recovery.recover();
  assert.equal(recovery.isAttempted(), true);
  recovery.reset();
  ready = false;
  const again = await recovery.recover();
  assert.equal(again.ok, true);
  assert.equal(reloads, 2);
});

test("two callers share one reload in flight", async () => {
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  let ready = false;
  let reloads = 0;
  const recovery = createModelRecovery({
    isReady: () => ready,
    reload: async () => { reloads += 1; await gate; ready = true; },
  });
  const first = recovery.recover();
  const second = recovery.recover();
  assert.equal(reloads, 1);
  release();
  const [a, b] = await Promise.all([first, second]);
  assert.equal(a.ok, true);
  assert.equal(b.ok, true);
  assert.equal(reloads, 1);
});
