/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const thumbs = require("../server/thumbnails.cjs");

function tempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "studio-thumbs-"));
}

test("thumbName keeps the image name and adds .jpg", () => {
  assert.equal(thumbs.thumbName("output-2026-01-01.png"), "output-2026-01-01.png.jpg");
  assert.equal(thumbs.thumbName("photo.jpeg"), "photo.jpeg.jpg");
});

test("thumbName strips a path so the cache cannot escape its folder", () => {
  assert.equal(thumbs.thumbName("../../etc/passwd"), "passwd.jpg");
  assert.equal(thumbs.thumbName(""), "");
  assert.equal(thumbs.thumbName(null), "");
});

test("thumbnailPath joins the cache folder", () => {
  assert.equal(thumbs.thumbnailPath("/cache", "a.png"), path.join("/cache", "a.png.jpg"));
  assert.equal(thumbs.thumbnailPath("/cache", ""), "");
});

test("parseThumbnailDataUrl accepts PNG, JPEG and WebP", () => {
  const png = thumbs.parseThumbnailDataUrl("data:image/png;base64," + Buffer.from("png").toString("base64"));
  assert.equal(png.mime, "image/png");
  assert.equal(png.buffer.toString(), "png");
  const jpg = thumbs.parseThumbnailDataUrl("data:image/jpg;base64," + Buffer.from("jpg").toString("base64"));
  assert.equal(jpg.mime, "image/jpeg");
  const webp = thumbs.parseThumbnailDataUrl("data:image/webp;base64," + Buffer.from("webp").toString("base64"));
  assert.equal(webp.mime, "image/webp");
});

test("parseThumbnailDataUrl rejects text and empty payloads", () => {
  assert.throws(() => thumbs.parseThumbnailDataUrl("data:text/plain;base64,aGVsbG8="), /base64 PNG/);
  assert.throws(() => thumbs.parseThumbnailDataUrl("not a data url"), /base64 PNG/);
  assert.throws(() => thumbs.parseThumbnailDataUrl("data:image/png;base64,"), /empty/);
});

test("parseThumbnailDataUrl enforces the size limit", () => {
  const payload = Buffer.alloc(64, 1).toString("base64");
  assert.throws(
    () => thumbs.parseThumbnailDataUrl(`data:image/png;base64,${payload}`, { maxBytes: 32 }),
    /larger than/
  );
});

test("writeThumbnail writes the file and deleteThumbnail removes it", () => {
  const dir = tempDir();
  const target = thumbs.writeThumbnail(dir, "output-a.png", Buffer.from("jpeg-bytes"));
  assert.equal(target, path.join(dir, "output-a.png.jpg"));
  assert.equal(fs.readFileSync(target, "utf8"), "jpeg-bytes");
  assert.equal(thumbs.deleteThumbnail(dir, "output-a.png"), true);
  assert.equal(fs.existsSync(target), false);
  assert.equal(thumbs.deleteThumbnail(dir, "output-a.png"), false);
  fs.rmSync(dir, { recursive: true, force: true });
});

test("ensureThumbnail returns null when ffmpeg is not available", async () => {
  const dir = tempDir();
  const image = path.join(dir, "a.png");
  fs.writeFileSync(image, "png");
  const thumbnailer = thumbs.createThumbnailer({ dir, findFfmpeg: () => ({ available: false }) });
  assert.equal(await thumbnailer.ensure("a.png", image), null);
  assert.equal(fs.existsSync(path.join(dir, "a.png.jpg")), false);
  fs.rmSync(dir, { recursive: true, force: true });
});

test("ensureThumbnail runs ffmpeg once and reuses the cache", async () => {
  const dir = tempDir();
  const image = path.join(dir, "a.png");
  fs.writeFileSync(image, "png");
  let runs = 0;
  const thumbnailer = thumbs.createThumbnailer({
    dir,
    findFfmpeg: () => ({ available: true, path: "ffmpeg" }),
    run: async (_bin, args) => {
      runs += 1;
      fs.writeFileSync(args[args.length - 1], Buffer.from("thumb"));
    },
  });
  const first = await thumbnailer.ensure("a.png", image);
  const second = await thumbnailer.ensure("a.png", image);
  assert.equal(first, path.join(dir, "a.png.jpg"));
  assert.equal(second, first);
  assert.equal(runs, 1);
  assert.equal(fs.readFileSync(first, "utf8"), "thumb");
  fs.rmSync(dir, { recursive: true, force: true });
});

test("ensureThumbnail runs at most two ffmpeg jobs at once", async () => {
  const dir = tempDir();
  let active = 0;
  let peak = 0;
  const thumbnailer = thumbs.createThumbnailer({
    dir,
    concurrency: 2,
    findFfmpeg: () => ({ available: true, path: "ffmpeg" }),
    run: async (_bin, args) => {
      active += 1;
      peak = Math.max(peak, active);
      await new Promise((resolve) => setTimeout(resolve, 15));
      fs.writeFileSync(args[args.length - 1], Buffer.from("thumb"));
      active -= 1;
    },
  });
  const jobs = [];
  for (let i = 0; i < 6; i += 1) {
    const image = path.join(dir, `img-${i}.png`);
    fs.writeFileSync(image, "png");
    jobs.push(thumbnailer.ensure(`img-${i}.png`, image));
  }
  const results = await Promise.all(jobs);
  assert.equal(results.filter(Boolean).length, 6);
  assert.ok(peak <= 2, `peak concurrency was ${peak}`);
  fs.rmSync(dir, { recursive: true, force: true });
});

test("ensureThumbnail removes a partial file when ffmpeg fails", async () => {
  const dir = tempDir();
  const image = path.join(dir, "a.png");
  fs.writeFileSync(image, "png");
  const thumbnailer = thumbs.createThumbnailer({
    dir,
    findFfmpeg: () => ({ available: true, path: "ffmpeg" }),
    run: async (_bin, args) => {
      fs.writeFileSync(args[args.length - 1], Buffer.from("partial"));
      throw new Error("ffmpeg failed");
    },
  });
  await assert.rejects(() => thumbnailer.ensure("a.png", image), /ffmpeg failed/);
  assert.equal(fs.existsSync(path.join(dir, "a.png.jpg")), false);
  fs.rmSync(dir, { recursive: true, force: true });
});

test("ffmpegArgs scales to 400 px without cropping", () => {
  const args = thumbs.ffmpegArgs("/in.png", "/out.jpg");
  assert.ok(args.includes("-i"));
  assert.ok(args.includes("/in.png"));
  assert.ok(args.includes("scale=400:400:force_original_aspect_ratio=decrease"));
  assert.equal(args[args.length - 1], "/out.jpg");
});
