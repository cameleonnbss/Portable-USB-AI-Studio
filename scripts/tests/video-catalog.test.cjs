/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const catalog = require("../server/video-catalog.cjs");

test("the catalog lists the real open video families", () => {
  const local = catalog.LOCAL_VIDEO_MODELS;
  assert.ok(local.length >= 10);
  for (const model of local) {
    assert.match(model.repo, /^[\w.-]+\/[\w.-]+$/, `${model.id} needs a Hugging Face repo`);
    assert.ok(model.pipeline.endsWith("Pipeline"), `${model.id} needs a pipeline class`);
    assert.ok(model.sizeGb > 0 && model.vramGb > 0, `${model.id} needs size and VRAM`);
    assert.ok(model.capabilities.length > 0);
  }
  const ids = local.map((model) => model.id);
  assert.ok(ids.includes("wan21-t2v-1.3b"));
  assert.ok(ids.includes("wan22-ti2v-5b"));
  assert.ok(ids.includes("ltx-video"));
  assert.ok(ids.includes("cogvideox-5b"));
  assert.ok(ids.includes("hunyuanvideo"));
  assert.ok(ids.includes("mochi-1"));
  assert.ok(ids.includes("svd-xt"));
  assert.ok(ids.includes("animatediff-lightning"));
});

test("hosted models are listed but never downloaded", () => {
  const api = catalog.API_VIDEO_MODELS;
  assert.ok(api.length >= 2);
  assert.ok(api.every((model) => !model.local && model.provider));
  assert.ok(api.some((model) => /minimax/i.test(model.model)));
  assert.equal(catalog.estimateDownloadGb(api[0]), 0);
});

test("fit explains what a GPU can run", () => {
  const small = catalog.findVideoModel("wan21-t2v-1.3b");
  assert.equal(catalog.fitVideoModel(small, { vramGb: 12, ramGb: 16 }).verdict, "great");
  assert.equal(catalog.fitVideoModel(small, { vramGb: 8, ramGb: 16 }).verdict, "ok");
  assert.equal(catalog.fitVideoModel(small, { vramGb: 7, ramGb: 16 }).verdict, "tight");

  const huge = catalog.findVideoModel("hunyuanvideo");
  assert.equal(catalog.fitVideoModel(huge, { vramGb: 12 }).verdict, "too-big");

  const cpu = catalog.fitVideoModel(small, { ramGb: 32 });
  assert.equal(cpu.verdict, "cpu-only");
  assert.match(cpu.reason, /GPU/i);

  const api = catalog.fitVideoModel(catalog.findVideoModel("minimax-h3"), { ramGb: 8 });
  assert.equal(api.verdict, "api");
});

test("ranking prefers what fits and is fast", () => {
  const ranked = catalog.rankVideoModels(catalog.LOCAL_VIDEO_MODELS, { vramGb: 8, ramGb: 16 });
  assert.equal(ranked[0].id, "animatediff-lightning");
  const best = catalog.recommendVideoModel({ vramGb: 8, ramGb: 16 });
  assert.ok(["great", "ok"].includes(best.fit.verdict));
  assert.ok(best.vramGb <= 8);

  const img2vid = catalog.rankVideoModels(catalog.LOCAL_VIDEO_MODELS, { vramGb: 12, ramGb: 32 }, { capability: "i2v" });
  assert.ok(img2vid.every((model) => model.capabilities.includes("i2v")));
  assert.ok(img2vid.length >= 2);
});

test("render plans respect the model limits and keep sizes even", () => {
  const model = catalog.findVideoModel("wan21-t2v-1.3b");
  const plan = catalog.renderPlan(model, { seconds: 99, ratio: "16:9" });
  assert.equal(plan.seconds <= model.maxSeconds, true);
  assert.equal(plan.frames, Math.round(plan.seconds * plan.fps));
  assert.equal(plan.width % 16, 0);
  assert.equal(plan.height % 16, 0);
  assert.ok(plan.frames <= 257);

  const vertical = catalog.renderPlan(model, { seconds: 3, ratio: "9:16" });
  assert.ok(vertical.height > vertical.width);
  // The pixel budget stays close to the model's native resolution.
  const native = 832 * 480;
  const actual = vertical.width * vertical.height;
  assert.ok(Math.abs(actual - native) / native < 0.35);
});

test("downloads only ask for loadable weights", () => {
  const patterns = catalog.downloadAllowPatterns();
  assert.ok(patterns.includes("*.safetensors"));
  assert.ok(patterns.includes("*.json"));
  assert.ok(!patterns.some((pattern) => pattern.includes("onnx")));
});

test("model lookup is case-insensitive and unknown ids return null", () => {
  assert.equal(catalog.findVideoModel("WAN22-TI2V-5B").id, "wan22-ti2v-5b");
  assert.equal(catalog.findVideoModel("nope"), null);
  assert.match(catalog.describeModel(catalog.findVideoModel("ltx-video")), /LTX-Video/);
});
