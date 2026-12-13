/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { buildGuidedModels, estimateRequiredMemoryBytes, GUIDED_MODELS } = require("../server/guided-models.cjs");

test("the guided shelf always offers exactly three models", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "studio-guided-"));
  try {
    const models = buildGuidedModels({ modelsFolder: root, installedModels: [] });
    assert.equal(GUIDED_MODELS.length, 3);
    assert.equal(models.length, 3);
    assert.equal(models[0].filename, "qwen2.5-0.5b-instruct-q4_k_m.gguf");
    assert.deepEqual(models.map((model) => model.installed), [false, false, false]);
    assert.ok(models.every((model) => model.requiredRamBytes > 0));
    assert.ok(models.every((model) => model.speed === null), "a missing model must not show an invented speed");
    assert.match(models[0].speedLabel, /after the download/i);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("disk size and speed come from the real file and a recorded measurement", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "studio-guided-"));
  try {
    const filename = GUIDED_MODELS[0].filename;
    fs.writeFileSync(path.join(root, filename), Buffer.alloc(1000, 1));
    const measuredAt = "2026-12-13T08:00:00.000Z";
    const models = buildGuidedModels({
      modelsFolder: root,
      installedModels: [
        {
          filename,
          sizeBytes: 1000,
          measured: { tokensPerSecond: 21.5, backendMode: "CPU", createdAt: measuredAt, memoryBytes: 900 * 1024 * 1024 },
        },
      ],
    });
    const first = models[0];
    assert.equal(first.installed, true);
    assert.equal(first.diskBytes, 1000);
    assert.match(first.diskLabel, /1000 B|1000/);
    assert.equal(first.speed.tokensPerSecond, 21.5);
    assert.equal(first.speed.backendMode, "CPU");
    assert.equal(first.speed.measuredAt, measuredAt);
    assert.equal(first.speed.source, "measured");
    assert.match(first.speedLabel, /21\.5 tokens\/s measured on this machine/);
    assert.equal(models[1].speed, null);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("the memory estimate grows with the weights and never drops below the catalog floor", () => {
  const small = estimateRequiredMemoryBytes(500 * 1024 ** 2, 2);
  const large = estimateRequiredMemoryBytes(4 * 1024 ** 3, 2);
  assert.ok(small >= 2 * 1024 ** 3);
  assert.ok(large > small);
  assert.ok(large >= 4 * 1024 ** 3);
});
