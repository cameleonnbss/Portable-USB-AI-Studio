/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * Presets for local video generation: frames/fps/size/steps combinations that
 * match common short animations. They only touch local-provider settings.
 */

export const VIDEO_PRESETS = [
  {
    id: "draft",
    label: "Draft",
    note: "Fastest, rough motion — good for trying a prompt",
    frames: 8,
    fps: 4,
    width: 384,
    height: 384,
    steps: 8,
    negative: "blurry, jitter, distortion, watermark",
  },
  {
    id: "smooth",
    label: "Smooth loop",
    note: "16 frames at 8 fps — 2 seconds, loops cleanly",
    frames: 16,
    fps: 8,
    width: 512,
    height: 512,
    steps: 16,
    negative: "blurry, jitter, flicker, distortion",
  },
  {
    id: "cinematic",
    label: "Cinematic wide",
    note: "16:9-ish 768×384, slower motion, more detail",
    frames: 20,
    fps: 6,
    width: 768,
    height: 384,
    steps: 20,
    negative: "blurry, jitter, warped faces, text, watermark",
  },
  {
    id: "portrait",
    label: "Portrait motion",
    note: "Tall 384×640 for characters and faces",
    frames: 16,
    fps: 6,
    width: 384,
    height: 640,
    steps: 18,
    negative: "blurry, extra limbs, deformed hands, jitter",
  },
  {
    id: "anime",
    label: "Anime loop",
    note: "Clean 2D motion with anime-tuned negatives",
    frames: 12,
    fps: 8,
    width: 512,
    height: 512,
    steps: 20,
    negative: "photorealistic, 3d render, extra limbs, blurry",
  },
  {
    id: "detailed",
    label: "Detailed",
    note: "Longest and heaviest — 24 frames at 640×640",
    frames: 24,
    fps: 6,
    width: 640,
    height: 640,
    steps: 28,
    negative: "blurry, low detail, jitter, distortion, watermark",
  },
];

export const LOCAL_SIZES = [
  { label: "512 × 512 (square)", width: 512, height: 512 },
  { label: "384 × 640 (portrait)", width: 384, height: 640 },
  { label: "768 × 384 (wide)", width: 768, height: 384 },
  { label: "640 × 640 (large square)", width: 640, height: 640 },
  { label: "384 × 384 (small)", width: 384, height: 384 },
];

export function videoDuration(frames, fps) {
  const f = Number(frames) || 0;
  const r = Number(fps) || 0;
  if (!f || !r) return 0;
  return f / r;
}

export function applyVideoPreset(config, preset) {
  return {
    ...config,
    provider: "local",
    frames: preset.frames,
    fps: preset.fps,
    width: preset.width,
    height: preset.height,
    steps: preset.steps,
    negativePrompt: preset.negative,
  };
}
