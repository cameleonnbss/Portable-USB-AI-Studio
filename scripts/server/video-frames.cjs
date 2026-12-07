/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * Frame planning for local animation. The image backend renders N frames; these
 * helpers decide what the GIF actually plays: straight through, ping-pong for a
 * seamless loop, a crossfade back to the first frame, and/or blended in-between
 * frames that soften the motion without rendering more images.
 *
 * Everything here is pure — buffers in, buffers/plan out — so it is testable
 * without a model.
 */

"use strict";

const LOOP_MODES = ["forward", "pingpong", "crossfade"];

function clampInt(value, min, max, fallback) {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

/**
 * Describe every played frame as a blend: {a, b, t} means a when t === 0, else
 * a mixed with b at weight t. `count` is the number of rendered frames.
 */
function buildFramePlan(count, { mode = "forward", smooth = 0, fadeFrames = 4 } = {}) {
  const n = clampInt(count, 2, 64, 2);
  const loop = LOOP_MODES.includes(mode) ? mode : "forward";
  const blends = clampInt(smooth, 0, 3, 0);
  const fade = clampInt(fadeFrames, 1, 12, 4);

  const order = [];
  for (let i = 0; i < n; i++) order.push(i);
  if (loop === "pingpong") {
    for (let i = n - 2; i >= 1; i--) order.push(i);
  }

  const steps = [];
  for (let k = 0; k < order.length; k++) {
    steps.push({ a: order[k], b: order[k], t: 0 });
    const next = order[k + 1];
    if (next === undefined) break;
    for (let s = 1; s <= blends; s++) {
      steps.push({ a: order[k], b: next, t: s / (blends + 1) });
    }
  }

  if (loop === "crossfade") {
    const last = order[order.length - 1];
    for (let s = 1; s <= fade; s++) {
      steps.push({ a: last, b: order[0], t: s / (fade + 1) });
    }
  }

  return steps;
}

/** Linear blend of two RGBA frames. Sizes must match; otherwise returns a. */
function blendFrames(a, b, t) {
  if (!a) return b;
  if (!b || !t) return a;
  const weight = Math.max(0, Math.min(1, Number(t) || 0));
  if (a.width !== b.width || a.height !== b.height || a.rgba.length !== b.rgba.length) return a;
  const rgba = Buffer.alloc(a.rgba.length);
  for (let i = 0; i < rgba.length; i += 4) {
    rgba[i] = Math.round(a.rgba[i] + (b.rgba[i] - a.rgba[i]) * weight);
    rgba[i + 1] = Math.round(a.rgba[i + 1] + (b.rgba[i + 1] - a.rgba[i + 1]) * weight);
    rgba[i + 2] = Math.round(a.rgba[i + 2] + (b.rgba[i + 2] - a.rgba[i + 2]) * weight);
    rgba[i + 3] = Math.round(a.rgba[i + 3] + (b.rgba[i + 3] - a.rgba[i + 3]) * weight);
  }
  return { width: a.width, height: a.height, rgba };
}

function renderFrames(sources, plan) {
  return plan.map((step) => (step.t > 0 ? blendFrames(sources[step.a], sources[step.b], step.t) : sources[step.a]));
}

function planDurationSeconds(plan, fps) {
  const rate = Number(fps) || 0;
  if (!rate) return 0;
  return plan.length / rate;
}

module.exports = {
  LOOP_MODES,
  buildFramePlan,
  blendFrames,
  renderFrames,
  planDurationSeconds,
};
