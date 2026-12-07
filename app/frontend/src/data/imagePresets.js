/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * One-click style presets for the image generator. Each preset appends style
 * words to the prompt (never replacing what the user wrote) and proposes
 * settings that suit that style. Sampler is left alone on purpose: it is a
 * global setting and the backend decides which samplers a model supports.
 */

export const IMAGE_PRESETS = [
  {
    id: "portrait",
    label: "Portrait",
    prompt: "professional studio portrait, 85mm lens, soft rim lighting, shallow depth of field, detailed skin texture",
    negative: "cartoon, illustration, deformed hands, extra fingers, oversaturated",
    steps: 26,
    cfgScale: 5.5,
    width: 896,
    height: 1152,
  },
  {
    id: "cinematic",
    label: "Cinematic",
    prompt: "cinematic film still, anamorphic lens flare, dramatic volumetric lighting, film grain, color graded, 35mm",
    negative: "flat lighting, low contrast, snapshot, blurry, watermark",
    steps: 28,
    cfgScale: 6.0,
    width: 1024,
    height: 576,
  },
  {
    id: "anime",
    label: "Anime",
    prompt: "anime key visual, clean line art, vibrant cel shading, detailed background, expressive eyes",
    negative: "photorealistic, 3d render, blurry, extra limbs, bad anatomy",
    steps: 28,
    cfgScale: 7.0,
    width: 832,
    height: 1216,
  },
  {
    id: "concept",
    label: "Concept art",
    prompt: "concept art, matte painting, epic scale, atmospheric perspective, intricate design language",
    negative: "photo, low detail, cluttered, washed out",
    steps: 30,
    cfgScale: 6.5,
    width: 1216,
    height: 832,
  },
  {
    id: "product",
    label: "Product shot",
    prompt: "commercial product photography, seamless studio background, softbox lighting, macro detail, 100mm",
    negative: "clutter, harsh shadows, reflections of people, text, logo",
    steps: 24,
    cfgScale: 5.0,
    width: 1024,
    height: 1024,
  },
  {
    id: "landscape",
    label: "Landscape",
    prompt: "breathtaking landscape photography, golden hour, wide angle, high dynamic range, sharp foreground detail",
    negative: "people, buildings, oversaturated sky, soft focus",
    steps: 26,
    cfgScale: 5.5,
    width: 1216,
    height: 704,
  },
  {
    id: "dark-fantasy",
    label: "Dark fantasy",
    prompt: "dark fantasy illustration, gothic atmosphere, volumetric fog, intricate armor details, dramatic chiaroscuro",
    negative: "bright cheerful colors, cartoon, low detail, flat lighting",
    steps: 30,
    cfgScale: 6.5,
    width: 896,
    height: 1152,
  },
  {
    id: "watercolor",
    label: "Watercolor",
    prompt: "delicate watercolor painting, soft washes, textured paper, ink outlines, paper grain",
    negative: "photo, 3d render, harsh edges, digital noise",
    steps: 24,
    cfgScale: 6.0,
    width: 1024,
    height: 1024,
  },
  {
    id: "pixel",
    label: "Pixel art",
    prompt: "16-bit pixel art, limited palette, crisp pixels, game sprite, dithering",
    negative: "blurry, smooth gradients, photorealistic, 3d",
    steps: 20,
    cfgScale: 6.0,
    width: 512,
    height: 512,
  },
  {
    id: "render3d",
    label: "3D render",
    prompt: "octane render, subsurface scattering, studio HDRI lighting, high detail, physically based materials",
    negative: "flat shading, sketch, low poly, noise",
    steps: 26,
    cfgScale: 5.5,
    width: 1024,
    height: 1024,
  },
  {
    id: "cyberpunk",
    label: "Cyberpunk",
    prompt: "cyberpunk cityscape, neon signage, rain reflections, moody atmosphere, dense detail",
    negative: "daylight, rural, empty street, low detail",
    steps: 28,
    cfgScale: 6.5,
    width: 1216,
    height: 704,
  },
  {
    id: "lineart",
    label: "Line art",
    prompt: "black ink line art, stippling, high contrast, clean contours, white background",
    negative: "color, gray washes, photo, 3d, blurry lines",
    steps: 22,
    cfgScale: 6.0,
    width: 1024,
    height: 1024,
  },
];

/**
 * Combine the preset with the current prompt. Existing text is kept; the style
 * words are appended once, so clicking the same preset twice is harmless.
 */
export function buildPresetPrompt(prompt, preset) {
  const current = String(prompt || "").trim();
  if (current.toLowerCase().includes(preset.prompt.toLowerCase())) return current;
  return current ? `${current.replace(/[,\s]+$/, "")}, ${preset.prompt}` : preset.prompt;
}

export function buildPresetNegative(negative, preset) {
  const current = String(negative || "").trim();
  const existing = new Set(current.toLowerCase().split(",").map((token) => token.trim()).filter(Boolean));
  const additions = preset.negative.split(",").map((token) => token.trim()).filter((token) => token && !existing.has(token.toLowerCase()));
  if (!additions.length) return current;
  return current ? `${current.replace(/[,\s]+$/, "")}, ${additions.join(", ")}` : additions.join(", ");
}
