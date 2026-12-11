/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * Gallery thumbnails. The grid must not download a 4 MB PNG for a 180 px card,
 * so every output gets a small JPEG in app/cache/thumbnails.
 *
 * Two ways to make one:
 *   - the browser sends a canvas-made JPEG with the save (no dependency);
 *   - ffmpeg resizes an existing image when it is installed.
 * Without either, the client falls back to the full image once and uploads a
 * thumbnail, so the next visit is fast.
 */

"use strict";

const fs = require("fs");
const path = require("path");
const { execFile } = require("child_process");

const THUMB_MAX = 400;
const THUMB_QUALITY = 4;
const MAX_THUMB_BYTES = 2 * 1024 * 1024;
const DATA_URL_RE = /^data:image\/(png|jpe?g|webp);base64,([A-Za-z0-9+/=\s]*)$/i;

/** `output-….png` → `output-….png.jpg`; never escapes the cache folder. */
function thumbName(imageFilename) {
  const base = path.basename(String(imageFilename || ""));
  return base ? `${base}.jpg` : "";
}

function thumbnailPath(dir, imageFilename) {
  const name = thumbName(imageFilename);
  return name ? path.join(dir, name) : "";
}

/** Decode the data URL the browser sends. Throws on anything that is not an image. */
function parseThumbnailDataUrl(dataUrl, { maxBytes = MAX_THUMB_BYTES } = {}) {
  const match = String(dataUrl || "").match(DATA_URL_RE);
  if (!match) throw new Error("Expected a base64 PNG, JPEG or WebP thumbnail.");
  const buffer = Buffer.from(match[2], "base64");
  if (buffer.length === 0) throw new Error("The thumbnail is empty.");
  if (buffer.length > maxBytes) {
    throw new Error(`The thumbnail is larger than ${Math.round(maxBytes / (1024 * 1024))} MB.`);
  }
  const mime = `image/${match[1].toLowerCase() === "jpg" ? "jpeg" : match[1].toLowerCase()}`;
  return { buffer, mime };
}

function writeThumbnail(dir, imageFilename, buffer) {
  const target = thumbnailPath(dir, imageFilename);
  if (!target) throw new Error("A thumbnail needs an image filename.");
  fs.mkdirSync(dir, { recursive: true });
  const temp = `${target}.tmp-${process.pid}-${Date.now()}`;
  fs.writeFileSync(temp, buffer);
  fs.renameSync(temp, target);
  return target;
}

function deleteThumbnail(dir, imageFilename) {
  const target = thumbnailPath(dir, imageFilename);
  if (!target) return false;
  try {
    if (fs.existsSync(target)) {
      fs.unlinkSync(target);
      return true;
    }
  } catch (_) {}
  return false;
}

function ffmpegArgs(input, output) {
  return [
    "-y",
    "-i", input,
    "-vf", `scale=${THUMB_MAX}:${THUMB_MAX}:force_original_aspect_ratio=decrease`,
    "-frames:v", "1",
    "-q:v", String(THUMB_QUALITY),
    output,
  ];
}

function runFfmpeg(bin, args, { timeoutMs = 30000 } = {}) {
  return new Promise((resolve, reject) => {
    execFile(bin, args, { timeout: timeoutMs, maxBuffer: 1024 * 1024 }, (err, _stdout, stderr) => {
      if (err) {
        reject(new Error(`ffmpeg could not make a thumbnail: ${String(stderr || err.message).slice(-400)}`));
        return;
      }
      resolve();
    });
  });
}

/**
 * A small queue so a gallery of hundreds of images does not start hundreds of
 * ffmpeg processes at once. Two at a time is enough to fill the cache quickly
 * without starving the rest of the studio.
 */
function createThumbnailer({ dir, findFfmpeg = () => ({ available: false }), run = runFfmpeg, concurrency = 2 } = {}) {
  let active = 0;
  const waiting = [];

  function pump() {
    while (active < concurrency && waiting.length > 0) {
      const job = waiting.shift();
      active += 1;
      job().finally(() => {
        active -= 1;
        pump();
      });
    }
  }

  function enqueue(task) {
    return new Promise((resolve, reject) => {
      waiting.push(() => task().then(resolve, reject));
      pump();
    });
  }

  async function ensure(imageFilename, imagePath) {
    const target = thumbnailPath(dir, imageFilename);
    if (!target) return null;
    if (fs.existsSync(target)) return target;
    const ffmpeg = findFfmpeg();
    if (!ffmpeg || !ffmpeg.available) return null;
    return enqueue(async () => {
      if (fs.existsSync(target)) return target;
      try {
        await run(ffmpeg.path, ffmpegArgs(imagePath, target));
        return fs.existsSync(target) ? target : null;
      } catch (err) {
        try { fs.unlinkSync(target); } catch (_) {}
        throw err;
      }
    });
  }

  return { ensure, dir, concurrency };
}

module.exports = {
  THUMB_MAX,
  MAX_THUMB_BYTES,
  thumbName,
  thumbnailPath,
  parseThumbnailDataUrl,
  writeThumbnail,
  deleteThumbnail,
  ffmpegArgs,
  createThumbnailer,
};
