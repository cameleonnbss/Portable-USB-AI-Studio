// Image size inputs in Settings (width and height). The server and the image
// backends expect a multiple of 64 between 64 and 2048; an empty or partial
// value must keep the last valid size instead of turning into NaN.

export const IMAGE_DIMENSION_MIN = 64;
export const IMAGE_DIMENSION_MAX = 2048;
export const IMAGE_DIMENSION_STEP = 64;

export function normalizeImageDimension(value, fallback = 1024) {
  const safeFallback = Number.isFinite(fallback) ? fallback : 1024;
  const parsed = Number.parseInt(String(value ?? ""), 10);
  if (!Number.isFinite(parsed)) return safeFallback;
  const rounded = Math.round(parsed / IMAGE_DIMENSION_STEP) * IMAGE_DIMENSION_STEP;
  return Math.min(IMAGE_DIMENSION_MAX, Math.max(IMAGE_DIMENSION_MIN, rounded));
}
