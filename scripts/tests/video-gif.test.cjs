/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const { encodeGif } = require("../server/video-gif.cjs");
const { buildFramePlan, renderFrames } = require("../server/video-frames.cjs");

function gradientFrame(width, height, offset = 0) {
  const rgba = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      rgba[i] = (x * 17 + offset) & 0xff;
      rgba[i + 1] = (y * 23 + offset) & 0xff;
      rgba[i + 2] = (x * y + offset) & 0xff;
      rgba[i + 3] = 255;
    }
  }
  return { width, height, rgba };
}

// Walk the GIF block structure and count frames + read their delays.
function parseGif(buf) {
  assert.equal(buf.toString("ascii", 0, 6), "GIF89a");
  const width = buf.readUInt16LE(6);
  const height = buf.readUInt16LE(8);
  const packed = buf[10];
  const gctSize = packed & 0x80 ? 3 * 2 ** ((packed & 0x07) + 1) : 0;
  let pos = 13 + gctSize;
  const delays = [];
  let pendingDelay = null;
  let frames = 0;
  while (pos < buf.length) {
    const marker = buf[pos];
    if (marker === 0x3b) {
      pos += 1;
      break;
    }
    if (marker === 0x21) {
      const label = buf[pos + 1];
      pos += 2;
      if (label === 0xf9) {
        const size = buf[pos];
        pendingDelay = buf.readUInt16LE(pos + 2);
        pos += size + 1;
      }
      // Skip data sub-blocks.
      while (buf[pos] !== 0x00) pos += buf[pos] + 1;
      pos += 1;
      continue;
    }
    if (marker === 0x2c) {
      frames += 1;
      delays.push(pendingDelay);
      pendingDelay = null;
      const localPacked = buf[pos + 9];
      pos += 10;
      if (localPacked & 0x80) pos += 3 * 2 ** ((localPacked & 0x07) + 1);
      pos += 1; // LZW minimum code size
      while (buf[pos] !== 0x00) pos += buf[pos] + 1;
      pos += 1;
      continue;
    }
    throw new Error(`Unexpected GIF block 0x${marker.toString(16)} at ${pos}`);
  }
  return { width, height, frames, delays, terminated: buf[buf.length - 1] === 0x3b };
}

test("encodeGif writes a valid GIF with one frame per planned step", () => {
  const sources = [0, 1, 2, 3].map((i) => gradientFrame(8, 8, i * 40));
  const plan = buildFramePlan(sources.length, { mode: "pingpong", smooth: 1 });
  assert.equal(plan.length, 6 + 5);

  const gif = encodeGif(renderFrames(sources, plan), 10);
  const parsed = parseGif(gif);
  assert.equal(parsed.frames, plan.length);
  assert.equal(parsed.width, 8);
  assert.equal(parsed.height, 8);
  assert.equal(parsed.terminated, true);
  assert.ok(parsed.delays.every((delay) => delay === 10));
});

test("crossfade adds exactly the fade frames to the file", () => {
  const sources = [0, 1, 2].map((i) => gradientFrame(4, 4, i * 60));
  const plan = buildFramePlan(sources.length, { mode: "crossfade", fadeFrames: 5 });
  const gif = encodeGif(renderFrames(sources, plan), 25);
  const parsed = parseGif(gif);
  assert.equal(parsed.frames, 3 + 5);
  assert.ok(parsed.delays.every((delay) => delay === 25));
});

test("frame delay is clamped to the GIF minimum, zero means default", () => {
  assert.equal(parseGif(encodeGif([gradientFrame(4, 4)], 1)).delays[0], 2);
  assert.equal(parseGif(encodeGif([gradientFrame(4, 4)], 0)).delays[0], 10);
});

// Independent LZW decoder: proves the bitstream decodes to one palette index
// per pixel (the encoder used to be unreadable for any real frame).
function lzwDecode(bytes, width, height) {
  const minCodeSize = 8;
  const clear = 1 << minCodeSize;
  const end = clear + 1;
  let dict = [];
  const reset = () => { dict = []; for (let i = 0; i < clear; i++) dict.push([i]); dict.push(null, null); };
  reset();
  let codeSize = minCodeSize + 1;
  let bitPos = 0;
  const readCode = () => {
    let code = 0;
    for (let i = 0; i < codeSize; i++) {
      const byte = bytes[(bitPos >> 3)];
      if (byte === undefined) return null;
      code |= ((byte >> (bitPos & 7)) & 1) << i;
      bitPos += 1;
    }
    return code;
  };
  const out = [];
  let prev = null;
  for (;;) {
    const code = readCode();
    if (code === null || code === end) break;
    if (code === clear) { reset(); codeSize = minCodeSize + 1; prev = null; continue; }
    let entry;
    if (code < dict.length && dict[code]) entry = dict[code];
    else if (prev) entry = [...prev, prev[0]];
    else throw new Error(`Invalid LZW code ${code}`);
    out.push(...entry);
    if (prev) dict.push([...prev, entry[0]]);
    prev = entry;
    if (dict.length === (1 << codeSize) && codeSize < 12) codeSize += 1;
    if (dict.length >= 4096) { /* encoder resets with a clear code */ }
  }
  assert.equal(out.length, width * height, "decoded pixel count");
  return out;
}

test("large noisy frames survive dictionary growth and clears", () => {
  const width = 128;
  const height = 128;
  const rgba = Buffer.alloc(width * height * 4);
  let state = 123456789;
  for (let i = 0; i < width * height; i++) {
    state = (state * 1103515245 + 12345) & 0x7fffffff;
    rgba[i * 4] = state & 0xff;
    rgba[i * 4 + 1] = (state >> 8) & 0xff;
    rgba[i * 4 + 2] = (state >> 16) & 0xff;
    rgba[i * 4 + 3] = 255;
  }
  const gif = encodeGif([{ width, height, rgba }], 4);
  const start = gif.indexOf(Buffer.from([0x2c]), 781);
  let pos = start + 10;
  pos += 1;
  const data = [];
  while (gif[pos] !== 0x00) {
    const size = gif[pos];
    data.push(...gif.subarray(pos + 1, pos + 1 + size));
    pos += size + 1;
  }
  // 16 384 pixels push the dictionary past 512 and past 4096 entries.
  lzwDecode(data, width, height);
});

test("encoded pixels decode back with one palette index per pixel", () => {
  const width = 8;
  const height = 8;
  const rgba = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const on = (x + y) % 2 === 0;
      rgba[i] = on ? 255 : 0;
      rgba[i + 1] = on ? 255 : 0;
      rgba[i + 2] = on ? 255 : 0;
      rgba[i + 3] = 255;
    }
  }
  const gif = encodeGif([{ width, height, rgba }], 8);
  // Pull the first image block's compressed bytes back out of the file.
  const start = gif.indexOf(Buffer.from([0x2c]), 781);
  assert.ok(start > 0);
  let pos = start + 10;
  const minCodeSize = gif[pos];
  pos += 1;
  const data = [];
  while (gif[pos] !== 0x00) {
    const size = gif[pos];
    data.push(...gif.subarray(pos + 1, pos + 1 + size));
    pos += size + 1;
  }
  assert.equal(minCodeSize, 8);
  const pixels = lzwDecode(data, width, height);
  assert.equal(new Set(pixels).size, 2, "two colours in, two palette entries out");
});
