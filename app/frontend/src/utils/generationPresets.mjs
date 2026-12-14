/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * Three presets set temperature and top P together. A preset is active only
 * while both values still match it; any manual change clears the mark.
 */

export const GENERATION_PRESETS = Object.freeze([
  {
    id: "creative",
    label: "Creative",
    temperature: 1.15,
    topP: 0.98,
    description: "More surprise, wider word choice.",
  },
  {
    id: "balanced",
    label: "Balanced",
    temperature: 0.7,
    topP: 0.95,
    description: "The normal mix of focus and variety.",
  },
  {
    id: "precise",
    label: "Precise",
    temperature: 0.25,
    topP: 0.5,
    description: "Fewer detours, steadier wording.",
  },
]);

const round2 = (value) => Math.round((Number(value) || 0) * 100) / 100;

export function presetById(id) {
  return GENERATION_PRESETS.find((preset) => preset.id === id) || null;
}

export function applyGenerationPreset(settings, id) {
  const preset = presetById(id);
  if (!preset) return null;
  return { ...settings, temperature: preset.temperature, topP: preset.topP };
}

/** Which preset the current values exactly match, or null after a manual edit. */
export function activePresetId(settings) {
  if (!settings) return null;
  const temperature = round2(settings.temperature);
  const topP = round2(settings.topP);
  const match = GENERATION_PRESETS.find(
    (preset) => preset.temperature === temperature && preset.topP === topP,
  );
  return match ? match.id : null;
}

export function presetPreview(preset) {
  if (!preset) return "";
  return `temp ${preset.temperature.toFixed(2)} · top_p ${preset.topP.toFixed(2)}`;
}
