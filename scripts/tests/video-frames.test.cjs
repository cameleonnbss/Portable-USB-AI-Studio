/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const frames = require("../server/video-frames.cjs");

test("forward plays every rendered frame once", () => {
  const plan = frames.buildFramePlan(8, {});
  assert.equal(plan.length, 8);
  assert.deepEqual(plan.map((step) => step.a), [0, 1, 2, 3, 4, 5, 6, 7]);
  assert.ok(plan.every((step) => step.t === 0));
});

test("ping-pong bounces without repeating the end frames", () => {
  const plan = frames.buildFramePlan(5, { mode: "pingpong" });
  assert.deepEqual(plan.map((step) => step.a), [0, 1, 2, 3, 4, 3, 2, 1]);
  assert.equal(plan.length, 8);
  assert.equal(frames.buildFramePlan(2, { mode: "pingpong" }).length, 2);
});

test("crossfade adds fade frames back to the first frame", () => {
  const plan = frames.buildFramePlan(4, { mode: "crossfade", fadeFrames: 3 });
  assert.equal(plan.length, 7);
  const tail = plan.slice(4);
  assert.deepEqual(tail.map((step) => step.a), [3, 3, 3]);
  assert.deepEqual(tail.map((step) => step.b), [0, 0, 0]);
  assert.deepEqual(tail.map((step) => step.t), [0.25, 0.5, 0.75]);
});

test("smoothing inserts blended frames between rendered ones", () => {
  const plan = frames.buildFramePlan(3, { smooth: 2 });
  assert.equal(plan.length, 3 + 2 * 2);
  const weights = plan.map((step) => Number(step.t.toFixed(2)));
  assert.deepEqual(weights, [0, 0.33, 0.67, 0, 0.33, 0.67, 0]);
  assert.deepEqual(plan[1], { a: 0, b: 1, t: 1 / 3 });
});

test("smoothing and ping-pong compose", () => {
  const plan = frames.buildFramePlan(4, { mode: "pingpong", smooth: 1 });
  assert.equal(plan.length, (4 * 2 - 2) + (4 * 2 - 3) * 1);
  assert.equal(plan.filter((step) => step.t === 0).length, 6);
});

test("invalid options fall back to safe values", () => {
  // Unknown mode -> forward, smoothing clamps to 3, so 6 frames + 5 gaps * 3.
  const plan = frames.buildFramePlan(6, { mode: "nope", smooth: 99, fadeFrames: 0 });
  assert.equal(plan.length, 6 + 5 * 3);
  assert.ok(plan.every((step) => step.t <= 1));
  assert.equal(frames.buildFramePlan(1, { mode: "pingpong" }).length, 2, "count clamps to 2 frames");
  assert.equal(frames.buildFramePlan(999, { mode: "pingpong" }).length, 126);
});

test("blendFrames mixes pixels and refuses mismatched sizes", () => {
  const a = { width: 1, height: 1, rgba: Buffer.from([0, 0, 0, 255]) };
  const b = { width: 1, height: 1, rgba: Buffer.from([100, 200, 40, 255]) };
  assert.deepEqual([...frames.blendFrames(a, b, 0.5).rgba], [50, 100, 20, 255]);
  assert.deepEqual([...frames.blendFrames(a, b, 0).rgba], [0, 0, 0, 255]);
  assert.deepEqual([...frames.blendFrames(a, b, 1).rgba], [100, 200, 40, 255]);
  const wide = { width: 2, height: 1, rgba: Buffer.alloc(8) };
  assert.equal(frames.blendFrames(wide, a, 0.5), wide);
});

test("renderFrames returns the source buffer for unblended steps", () => {
  const sources = [0, 1, 2].map((i) => ({ width: 1, height: 1, rgba: Buffer.from([i, i, i, 255]) }));
  const plan = [{ a: 0, b: 0, t: 0 }, { a: 1, b: 2, t: 0.25 }, { a: 2, b: 2, t: 0 }];
  const out = frames.renderFrames(sources, plan);
  assert.equal(out[0], sources[0]);
  assert.equal(out[2], sources[2]);
  assert.deepEqual([...out[1].rgba], [1, 1, 1, 255]);
});

test("planDurationSeconds divides frames by fps", () => {
  assert.equal(frames.planDurationSeconds(new Array(16), 8), 2);
  assert.equal(frames.planDurationSeconds(new Array(16), 0), 0);
});
