/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * Minimal GIF89a encoder: 8-bit RGB, one global palette built from the first
 * frame, LZW-compressed frames. Pure Buffer in / Buffer out so it can be tested
 * without a model.
 */

"use strict";

function encodeGif(frames, delayCs) {
  // Minimal GIF89a encoder: 8-bit RGB, global palette, LZW per frame.
  // frames: array of { width, height, rgba } where rgba is a Buffer.
  const delay = Math.max(2, Math.min(65535, Math.round(delayCs || 10)));

  function buildPalette(rgba, len) {
    // Quantize to 256 colors by 3-3-2 bit slicing + popularity for the rest.
    const count = new Map();
    for (let i = 0; i < len; i++) {
      const r = rgba[i * 4], g = rgba[i * 4 + 1], b = rgba[i * 4 + 2];
      const key = ((r >> 5) << 6) | ((g >> 5) << 3) | (b >> 6);
      count.set(key, (count.get(key) || 0) + 1);
    }
    const sorted = [...count.entries()].sort((a, b) => b[1] - a[1]);
    const palette = [];
    for (const [key] of sorted.slice(0, 256)) {
      palette.push([(key >> 6) & 7, (key >> 3) & 7, key & 3].map((v, i) => v * [36, 36, 85][i]));
    }
    while (palette.length < 256) palette.push([0, 0, 0]);
    const map = new Map();
    for (let i = 0; i < palette.length; i++) map.set(((palette[i][0] >> 5) << 6) | ((palette[i][1] >> 5) << 3) | (palette[i][2] >> 6), i);
    return { palette, map };
  }

  function lzwEncode(indices) {
    // GIF LZW: start at 9-bit codes, then grow to 10, 11 and 12 as the
    // dictionary fills, and emit a clear code at 4096. The previous version
    // jumped straight to 12 bits, so decoders could not read any real frame.
    const minCodeSize = 8;
    const clearCode = 1 << minCodeSize;
    const endCode = clearCode + 1;
    const out = [];
    let bitBuffer = 0;
    let bitCount = 0;
    let codeSize = minCodeSize + 1;
    let dict = new Map();
    let nextCode = endCode + 1;

    const emit = (code) => {
      bitBuffer |= code << bitCount;
      bitCount += codeSize;
      while (bitCount >= 8) {
        out.push(bitBuffer & 0xff);
        bitBuffer >>= 8;
        bitCount -= 8;
      }
    };

    emit(clearCode);
    let prev = indices[0];
    for (let i = 1; i < indices.length; i++) {
      const cur = indices[i];
      const key = prev * 4096 + cur;
      if (dict.has(key)) {
        prev = dict.get(key);
        continue;
      }
      emit(prev);
      if (nextCode < 4096) {
        dict.set(key, nextCode++);
        // Decoders add their dictionary entry one code later than the encoder,
        // so the code size must grow one entry later too: switching at exactly
        // 2^codeSize made Chromium report "Unexpected end of image".
        if (nextCode === (1 << codeSize) + 1 && codeSize < 12) codeSize += 1;
      } else {
        emit(clearCode);
        dict = new Map();
        nextCode = endCode + 1;
        codeSize = minCodeSize + 1;
      }
      prev = cur;
    }
    emit(prev);
    emit(endCode);
    if (bitCount > 0) out.push(bitBuffer & 0xff);
    return out;
  }

  const first = frames[0];
  const width = first.width, height = first.height;
  const { palette, map } = buildPalette(first.rgba, width * height);

  const header = Buffer.from("GIF89a");
  const lsb = (v) => [v & 0xff, (v >> 8) & 0xff];
  const lsd = Buffer.from([...lsb(width), ...lsb(height), 0xf7, 0x00, 0x00]); // 256 colors, no sort
  const gct = Buffer.alloc(256 * 3);
  palette.forEach(([r, g, b], i) => { gct[i * 3] = r; gct[i * 3 + 1] = g; gct[i * 3 + 2] = b; });

  const chunks = [header, lsd, gct];

  for (const frame of frames) {
    const fw = frame.width, fh = frame.height;
    const indices = new Uint8Array(fw * fh);
    for (let i = 0; i < fw * fh; i++) {
      const r = frame.rgba[i * 4], g = frame.rgba[i * 4 + 1], b = frame.rgba[i * 4 + 2];
      const key = ((r >> 5) << 6) | ((g >> 5) << 3) | (b >> 6);
      indices[i] = map.get(key) ?? 0;
    }
    // Graphic control extension
    const gce = Buffer.from([0x21, 0xf9, 0x04, 0x04, ...lsb(delay), 0x00, 0x00]);
    const imgDesc = Buffer.from([0x2c, 0x00, 0x00, 0x00, 0x00, ...lsb(fw), ...lsb(fh), 0x00]);
    const compressed = lzwEncode(indices);
    // GIF image data is a chain of sub-blocks, each at most 255 bytes. Writing
    // the whole stream as one block produced files no decoder accepts.
    // Image descriptor, then the LZW minimum code size byte (8), then the
    // sub-block chain. Omitting that byte made decoders read the first length
    // as the code size and reject the file.
    const parts = [gce, imgDesc, Buffer.from([8])];
    const bytes = Buffer.from(compressed);
    for (let offset = 0; offset < bytes.length; offset += 255) {
      const piece = bytes.subarray(offset, offset + 255);
      parts.push(Buffer.from([piece.length]), piece);
    }
    parts.push(Buffer.from([0x00]));
    chunks.push(...parts);
  }
  chunks.push(Buffer.from([0x3b])); // trailer
  return Buffer.concat(chunks);
}

module.exports = { encodeGif };
