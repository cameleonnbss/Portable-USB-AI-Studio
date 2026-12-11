/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * Make a small JPEG in the browser. The studio has no image library on the
 * server, and ffmpeg is optional, so the canvas is the one decoder that is
 * always there. The result is sent with the save, or uploaded once for an
 * image that was generated before thumbnails existed.
 */

const DEFAULT_MAX = 400;
const DEFAULT_QUALITY = 0.82;

export function makeThumbnailDataUrl(source, { max = DEFAULT_MAX, quality = DEFAULT_QUALITY } = {}) {
  return new Promise((resolve) => {
    if (typeof document === "undefined" || !source) {
      resolve("");
      return;
    }
    const image = new Image();
    image.decoding = "async";
    image.onload = () => {
      try {
        const width = image.naturalWidth || image.width;
        const height = image.naturalHeight || image.height;
        if (!width || !height) {
          resolve("");
          return;
        }
        const scale = Math.min(1, max / Math.max(width, height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(width * scale));
        canvas.height = Math.max(1, Math.round(height * scale));
        const context = canvas.getContext("2d");
        if (!context) {
          resolve("");
          return;
        }
        context.imageSmoothingEnabled = true;
        context.imageSmoothingQuality = "high";
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", quality));
      } catch (_) {
        resolve("");
      }
    };
    image.onerror = () => resolve("");
    image.src = source;
  });
}
