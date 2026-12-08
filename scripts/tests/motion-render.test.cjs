/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * The offline motion renderer is the only video path that needs neither a GPU
 * nor weights, so its contract is worth pinning: the prompt must really change
 * what is drawn, the same plan must render the same pixels, and the PNG it
 * writes must be a PNG that ffmpeg can read.
 */

"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const zlib = require("node:zlib");
const motion = require("../server/motion-render.cjs");

test("detectScene maps the prompt to a scene and its modifiers", () => {
  assert.equal(motion.detectScene("a drone shot over the ocean at sunrise").scene.id, "ocean");
  assert.equal(motion.detectScene("neon city at night, cyberpunk street").scene.id, "city");
  assert.deepEqual(motion.detectScene("neon city at night").modifiers.sort(), ["neon", "night"]);
  assert.equal(motion.detectScene("galaxy nebula in deep space").scene.id, "space");
  assert.equal(motion.detectScene("a mountain valley with snow").scene.id, "mountain");
  // Unknown prompts fall back to the abstract renderer instead of throwing.
  assert.equal(motion.detectScene("xyzzy plugh").scene.id, "abstract");
  assert.equal(motion.detectScene("").scene.id, "abstract");
});

test("planMotion clamps input and keeps the frame count honest", () => {
  const plan = motion.planMotion({ prompt: "ocean", seconds: 4, fps: 25, width: 641, height: 361 });
  assert.equal(plan.width % 2, 0);
  assert.equal(plan.height % 2, 0);
  assert.equal(plan.frames, 100);
  assert.equal(plan.seconds, 4);

  const tiny = motion.planMotion({ prompt: "ocean", seconds: 0, fps: 999, width: 1, height: 1 });
  assert.ok(tiny.fps <= 30 && tiny.fps >= 4);
  assert.ok(tiny.width >= 96 && tiny.height >= 54);
  assert.ok(tiny.frames >= 2);

  const huge = motion.planMotion({ prompt: "ocean", seconds: 600, fps: 30 });
  assert.ok(huge.frames <= 900);
});

test("drawFrame is deterministic and honours the frame index", () => {
  const plan = motion.planMotion({ prompt: "ocean at sunset", seconds: 1, fps: 4, width: 96, height: 54 });
  const a = motion.drawFrame(plan, 0);
  const b = motion.drawFrame(plan, 0);
  const c = motion.drawFrame(plan, 2);
  assert.equal(a.length, 96 * 54 * 4);
  assert.deepEqual(a, b);
  assert.notDeepEqual(a, c);
  for (let i = 3; i < a.length; i += 4) assert.equal(a[i], 255);
});

test("the prompt changes the pixels, not just the metadata", () => {
  const ocean = motion.planMotion({ prompt: "ocean", seconds: 1, fps: 4, width: 120, height: 68 });
  const city = motion.planMotion({ prompt: "city at night", seconds: 1, fps: 4, width: 120, height: 68 });
  assert.notEqual(ocean.sceneId, city.sceneId);
  assert.notDeepEqual(motion.drawFrame(ocean, 1), motion.drawFrame(city, 1));
});

test("encodePng writes a real PNG with the right dimensions", () => {
  const width = 64;
  const height = 32;
  const rgba = Buffer.alloc(width * height * 4, 120);
  const png = motion.encodePng({ width, height, rgba });
  assert.equal(png.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
  assert.equal(png.subarray(12, 16).toString("ascii"), "IHDR");
  assert.equal(png.readUInt32BE(16), width);
  assert.equal(png.readUInt32BE(20), height);
  // IDAT inflates to one filter byte + a full RGBA scanline per row.
  const idatStart = png.indexOf(Buffer.from("IDAT", "ascii"));
  const idatLength = png.readUInt32BE(idatStart - 4);
  const raw = zlib.inflateSync(png.subarray(idatStart + 4, idatStart + 4 + idatLength));
  assert.equal(raw.length, (width * 4 + 1) * height);
  assert.equal(raw[0], 0);
});

test("renderStill returns one valid PNG for any point in the clip", () => {
  const plan = motion.planMotion({ prompt: "forest", seconds: 2, fps: 12, width: 128, height: 72 });
  const start = motion.renderStill(plan, 0);
  const middle = motion.renderStill(plan, 0.5);
  const end = motion.renderStill(plan, 1);
  for (const png of [start, middle, end]) {
    assert.equal(png.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
    assert.equal(png.readUInt32BE(16), 128);
    assert.equal(png.readUInt32BE(20), 72);
  }
  assert.notDeepEqual(start, middle);
  assert.notDeepEqual(middle, end);
  // Out-of-range positions clamp instead of throwing.
  assert.equal(motion.renderStill(plan, -3).readUInt32BE(16), 128);
  assert.equal(motion.renderStill(plan, 9).readUInt32BE(16), 128);
});

test("renderMotion walks every frame and reports progress", () => {
  const plan = motion.planMotion({ prompt: "desert dunes", seconds: 1, fps: 6, width: 96, height: 54 });
  const seen = [];
  const progress = [];
  const summary = motion.renderMotion(plan, {
    onFrame: (index) => seen.push(index),
    onProgress: (percent) => progress.push(percent),
  });
  assert.equal(seen.length, plan.frames);
  assert.deepEqual(seen, [...Array(plan.frames).keys()]);
  assert.equal(progress.at(-1), 100);
  assert.equal(summary.scene, "desert");
  assert.equal(summary.width, 96);
});
