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

const orchestrator = require("../server/orchestrator.cjs");

const GB = 1024 ** 3;

function model(filename, gb, kind = "text") {
  return { filename, sizeBytes: Math.round(gb * GB), kind };
}

test("classify reads family, quantization, size and vision from the filename", () => {
  const meta = orchestrator.classify(model("Qwen2.5-Coder-7B-Instruct-Q4_K_M.gguf", 4.7));
  assert.equal(meta.kind, "text");
  assert.equal(meta.family.id, "qwen");
  assert.equal(meta.quant.id, "q4_k");
  assert.equal(meta.params, 7);
  assert.equal(meta.vision, false);
  assert.equal(meta.auxiliary, false);
  assert.ok(meta.footprintGb > 4.7, "footprint includes KV cache and overhead");
});

test("classify detects vision models and auxiliary projector files", () => {
  const vision = orchestrator.classify(model("Qwen2.5-VL-7B-Instruct-Q5_K_M.gguf", 5.2));
  assert.equal(vision.vision, true);
  const projector = orchestrator.classify(model("mmproj-model-f16.gguf", 0.6));
  assert.equal(projector.auxiliary, true);
});

test("classify treats safetensors as image models and reads their family", () => {
  const meta = orchestrator.classify(model("DreamShaperXL_Lightning.safetensors", 6.5, "image"));
  assert.equal(meta.kind, "image");
  assert.equal(meta.family.id, "sdxl");
  assert.equal(meta.quant, null);
});

test("estimateFootprintGb grows with parameters for the same file size", () => {
  const small = orchestrator.estimateFootprintGb({ sizeGb: 4, params: 3 });
  const large = orchestrator.estimateFootprintGb({ sizeGb: 4, params: 20 });
  assert.ok(large > small, `${large} should exceed ${small}`);
});

test("fitVerdict separates VRAM, RAM and impossible loads", () => {
  assert.equal(orchestrator.fitVerdict(5, { ramGb: 32, vramGb: 12 }).level, "gpu");
  assert.equal(orchestrator.fitVerdict(9, { ramGb: 32, vramGb: 8 }).level, "ram");
  assert.equal(orchestrator.fitVerdict(30, { ramGb: 8, vramGb: 0 }).level, "no");
});

test("rankModels prefers a coder model for the agent on a 16 GB machine", () => {
  const models = [
    model("Llama-3.2-3B-Instruct-Q4_K_M.gguf", 2),
    model("Qwen2.5-Coder-7B-Instruct-Q4_K_M.gguf", 4.7),
    model("SmolLM2-1.7B-Instruct-Q4_K_M.gguf", 1.1),
  ];
  const ranked = orchestrator.rankModels(models, "agent", { ramGb: 16, vramGb: 0 });
  assert.equal(ranked[0].filename, "Qwen2.5-Coder-7B-Instruct-Q4_K_M.gguf");
  assert.ok(ranked[0].reasons.length > 0);
});

test("rankModels refuses to recommend a model that cannot fit", () => {
  const models = [
    model("Qwen2.5-32B-Instruct-Q4_K_M.gguf", 20),
    model("Llama-3.2-3B-Instruct-Q4_K_M.gguf", 2),
  ];
  const best = orchestrator.pickBestModel(models, "chat", { ramGb: 8, vramGb: 0 });
  assert.equal(best.model.filename, "Llama-3.2-3B-Instruct-Q4_K_M.gguf");
});

test("pickBestModel explains itself and stays empty when nothing is downloaded", () => {
  const empty = orchestrator.pickBestModel([], "chat", { ramGb: 16 });
  assert.equal(empty.model, null);
  assert.match(empty.reason, /No .* downloaded/i);
  const best = orchestrator.pickBestModel([model("gemma-2-2b-it-Q4_K_M.gguf", 1.7)], "chat", { ramGb: 16 });
  assert.match(best.reason, /RAM|GB|balance/i);
});

test("permissions default to safe capabilities and normalize wildcards", () => {
  const defaults = orchestrator.defaultPermissions();
  assert.ok(defaults.includes("models.load"));
  assert.ok(!defaults.includes("shell.run"), "shell is opt-in");
  assert.ok(!defaults.includes("models.download"), "downloads are opt-in");

  const granted = orchestrator.normalizePermissions(["media.*", "files.write"]);
  assert.ok(granted.includes("media.video"));
  assert.ok(granted.includes("files.write"));
  assert.ok(!granted.includes("shell.run"));

  assert.equal(orchestrator.can(granted, "media.video"), true);
  assert.equal(orchestrator.can(granted, "shell.run"), false);
});

test("unknown capabilities are dropped instead of trusted", () => {
  const granted = orchestrator.normalizePermissions(["root.everything", "models.load"]);
  assert.deepEqual(granted, ["models.load"]);
});

test("permission store round-trips through disk", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "studio-perms-"));
  const file = path.join(dir, "agent-permissions.json");
  orchestrator.writePermissionStore(file, ["models.load", "media.video"]);
  const read = orchestrator.readPermissionStore(file);
  assert.deepEqual(read.permissions, ["media.video", "models.load"]);
  assert.ok(read.updatedAt);
});

test("suggested models mark what is installed and what fits", () => {
  const list = orchestrator.suggestedModels(
    { ramGb: 8 },
    ["qwen2.5-3b-instruct-q4_k_m.gguf"],
  );
  const qwen = list.find((entry) => entry.id === "qwen25-3b");
  assert.equal(qwen.installed, true);
  const big = list.find((entry) => entry.id === "qwen25-coder-7b");
  assert.equal(big.fits, false, "7B needs more than 8 GB");
  assert.ok(list.every((entry) => entry.url.startsWith("https://huggingface.co/")));
});

test("createOrchestrator auto-loads the best model and skips redundant loads", async () => {
  const loaded = [];
  let current = { text: { loaded: false, model: "" }, image: { loaded: false, model: "" } };
  const manager = orchestrator.createOrchestrator({
    listModels: () => [
      model("Qwen2.5-Coder-7B-Instruct-Q4_K_M.gguf", 4.7),
      model("Llama-3.2-3B-Instruct-Q4_K_M.gguf", 2),
    ],
    hardware: () => ({ ramGb: 32, vramGb: 12 }),
    runtime: () => current,
    loadText: async (filename) => {
      loaded.push(filename);
      current = { ...current, text: { loaded: true, model: filename } };
    },
    unloadText: async () => { current = { ...current, text: { loaded: false, model: "" } }; },
  });

  const first = await manager.auto("agent");
  assert.equal(first.model, "Qwen2.5-Coder-7B-Instruct-Q4_K_M.gguf");
  assert.deepEqual(loaded, ["Qwen2.5-Coder-7B-Instruct-Q4_K_M.gguf"]);

  const second = await manager.auto("agent");
  assert.equal(second.already, true);
  assert.equal(loaded.length, 1, "a loaded model is not loaded twice");

  const state = manager.state();
  assert.equal(state.runtime.text.loaded, true);
  assert.equal(state.models.find((entry) => entry.filename === first.model).loaded, true);
  assert.ok(state.recommendations.length >= 4);
});

test("createOrchestrator reports a readable error when nothing is downloaded", async () => {
  const manager = orchestrator.createOrchestrator({
    listModels: () => [],
    hardware: () => ({ ramGb: 16 }),
    loadText: async () => {},
  });
  await assert.rejects(() => manager.auto("chat"), /No .* downloaded/i);
});
