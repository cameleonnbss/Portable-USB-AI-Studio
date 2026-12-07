"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const suggestions = require("../server/model-suggestions.cjs");

test("every model has a real, downloadable URL", () => {
  for (const entry of suggestions.MODELS) {
    assert.ok(entry.id && entry.name && entry.category, `incomplete entry ${entry.id}`);
    if (entry.kind === "video") continue; // handled by the video catalog downloader
    assert.match(suggestions.downloadUrlFor(entry), /^https:\/\/huggingface\.co\/.+\/resolve\/main\/.+\.(gguf|safetensors|bin|pth|onnx)$/);
  }
});

test("ids are unique and categories known", () => {
  const ids = new Set();
  const known = new Set(suggestions.CATEGORIES.map((category) => category.id));
  for (const entry of suggestions.MODELS) {
    assert.equal(ids.has(entry.id), false, `duplicate ${entry.id}`);
    ids.add(entry.id);
    assert.equal(known.has(entry.category), true, `unknown category ${entry.category}`);
  }
});

test("catalog groups by category and marks fit", () => {
  const catalog = suggestions.catalogForHardware({ ramGb: 16, vramGb: 8 }, { language: "fr" });
  assert.ok(catalog.groups.length >= 6);
  const text = catalog.groups.find((group) => group.id === "text");
  assert.ok(text.models.every((entry) => entry.fits));
  assert.ok(text.models.every((entry) => typeof entry.url === "string"));
  assert.ok(catalog.recommended.length >= 4);
  assert.ok(catalog.totalGb > 0);
});

test("the language chosen at setup changes the recommendation", () => {
  const french = suggestions.catalogForHardware({ ramGb: 12, vramGb: 8 }, { language: "fr" });
  assert.equal(suggestions.languageScore({ languages: ["multi"] }, "fr"), 3);
  assert.equal(suggestions.languageScore({ languages: ["en"] }, "fr"), 0);
  const text = french.groups.find((group) => group.id === "text");
  assert.ok(text.models[0].languages.includes("multi"));
});

test("a tiny machine is not offered a 32B", () => {
  const catalog = suggestions.catalogForHardware({ ramGb: 8, vramGb: 0 }, { language: "en" });
  const all = catalog.groups.flatMap((group) => group.models);
  assert.equal(all.some((entry) => entry.id === "qwen25-32b"), false);
  assert.equal(all.some((entry) => entry.id === "qwen25-3b"), true);
  assert.equal(all.some((entry) => entry.id === "qwen25-7b"), false);
});

test("download plan includes projector and video references", () => {
  const plan = suggestions.downloadPlan(["qwen25-vl-7b", "wan21-1.3b", "missing"]);
  assert.equal(plan.length, 2);
  assert.match(plan[0].projectorUrl, /mmproj/);
  assert.equal(plan[1].videoModelId, "wan21-t2v-1.3b");
});

test("findSuggestion is case-insensitive", () => {
  assert.equal(suggestions.findSuggestion("QWEN25-7B").id, "qwen25-7b");
  assert.equal(suggestions.findSuggestion("nope"), null);
});
