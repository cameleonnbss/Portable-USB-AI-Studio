/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * One click sets temperature and top P. The preset stays marked only while
 * both values match; a manual change clears it.
 */

const assert = require("node:assert/strict");
const test = require("node:test");

const {
  GENERATION_PRESETS,
  applyGenerationPreset,
  activePresetId,
  presetById,
  presetPreview,
} = require("../../app/frontend/src/utils/generationPresets.mjs");

test("Creative, Balanced and Precise set both values and turn inactive after a manual change", () => {
  assert.equal(GENERATION_PRESETS.length, 3);
  assert.deepEqual(GENERATION_PRESETS.map((preset) => preset.id), ["creative", "balanced", "precise"]);

  const base = { temperature: 0.6, topP: 0.9, contextSize: 8192, model: "a.gguf" };
  const creative = applyGenerationPreset(base, "creative");
  assert.equal(creative.temperature, 1.15);
  assert.equal(creative.topP, 0.98);
  assert.equal(creative.contextSize, 8192, "unrelated settings stay");
  assert.equal(activePresetId(creative), "creative");
  assert.deepEqual(presetById("creative"), GENERATION_PRESETS[0]);
  assert.match(presetPreview(GENERATION_PRESETS[0]), /temp 1\.15 · top_p 0\.98/);

  assert.equal(activePresetId({ ...creative, temperature: 0.8 }), null);
  assert.equal(activePresetId({ ...creative, topP: 0.8 }), null);

  const precise = applyGenerationPreset(base, "precise");
  assert.equal(precise.temperature, 0.25);
  assert.equal(precise.topP, 0.5);
  assert.equal(activePresetId(precise), "precise");

  const balanced = applyGenerationPreset(base, "balanced");
  assert.equal(balanced.temperature, 0.7);
  assert.equal(balanced.topP, 0.95);
  assert.equal(activePresetId(balanced), "balanced");

  assert.equal(applyGenerationPreset(base, "unknown"), null);
  assert.equal(activePresetId(null), null);
});
