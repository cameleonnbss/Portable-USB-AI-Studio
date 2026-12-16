/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * Read the context length declared inside a GGUF header.
 *
 * A model file says how many tokens it can hold (`<architecture>.context_length`).
 * The loader uses that number to refuse a larger window before llama.cpp
 * starts, instead of failing later with a vague backend error. Only the
 * metadata block is read; weights are never loaded.
 */

"use strict";

const fs = require("fs");

const GGUF_MAGIC = Buffer.from("GGUF", "ascii");
const SCALAR_BYTES = {
  0: 1, // UINT8
  1: 1, // INT8
  2: 2, // UINT16
  3: 2, // INT16
  4: 4, // UINT32
  5: 4, // INT32
  6: 4, // FLOAT32
  7: 1, // BOOL
  10: 8, // UINT64
  11: 8, // INT64
  12: 8, // FLOAT64
};
const MAX_METADATA_KV = 100000;
const MAX_STRING_BYTES = 16 * 1024 * 1024;
const MAX_ARRAY_ITEMS = 10000000;

function readHeaderMetadata(filePath) {
  let fd;
  try {
    fd = fs.openSync(filePath, "r");
    const stat = fs.fstatSync(fd);
    if (stat.size < 24) return null;
    let pos = 0;

    function readExact(length) {
      if (!Number.isInteger(length) || length < 0) throw new Error("invalid length");
      const buffer = Buffer.alloc(length);
      let filled = 0;
      while (filled < length) {
        const got = fs.readSync(fd, buffer, filled, length - filled, pos + filled);
        if (got <= 0) throw new Error("unexpected end of file");
        filled += got;
      }
      pos += length;
      return buffer;
    }

    function skipBytes(length) {
      if (!Number.isInteger(length) || length < 0) throw new Error("invalid length");
      if (pos + length > stat.size) throw new Error("unexpected end of file");
      pos += length;
    }

    const magic = readExact(4);
    if (!magic.equals(GGUF_MAGIC)) return null;
    const version = readExact(4).readUInt32LE(0);
    if (version < 1 || version > 3) return null;
    // Version 1 stored both counts as uint32; version 2 and 3 use uint64.
    readExact(version === 1 ? 8 : 16);

    const readString = () => {
      const length = Number(readExact(8).readBigUInt64LE(0));
      if (!Number.isFinite(length) || length < 0 || length > MAX_STRING_BYTES || pos + length > stat.size) {
        throw new Error("invalid string length");
      }
      const bytes = readExact(length);
      return bytes.toString("utf8");
    };

    const readBigScalar = (type) => {
      if (type === 4) return Number(readExact(4).readUInt32LE(0));
      if (type === 5) return readExact(4).readInt32LE(0);
      if (type === 10) return Number(readExact(8).readBigUInt64LE(0));
      if (type === 11) return Number(readExact(8).readBigInt64LE(0));
      if (type === 2) return readExact(2).readUInt16LE(0);
      if (type === 3) return readExact(2).readInt16LE(0);
      if (type === 0) return readExact(1).readUInt8(0);
      if (type === 1) return readExact(1).readInt8(0);
      if (type === 7) return readExact(1).readUInt8(0) !== 0;
      if (type === 6) return readExact(4).readFloatLE(0);
      if (type === 12) return readExact(8).readDoubleLE(0);
      return undefined;
    };

    const skipValue = (type, depth = 0) => {
      if (SCALAR_BYTES[type]) {
        skipBytes(SCALAR_BYTES[type]);
        return;
      }
      if (type === 8) {
        const length = Number(readExact(8).readBigUInt64LE(0));
        if (!Number.isFinite(length) || length < 0 || length > MAX_STRING_BYTES) throw new Error("invalid string length");
        skipBytes(length);
        return;
      }
      if (type === 9) {
        if (depth > 4) throw new Error("nested array");
        const elementType = readExact(4).readUInt32LE(0);
        const count = Number(readExact(8).readBigUInt64LE(0));
        if (!Number.isFinite(count) || count < 0 || count > MAX_ARRAY_ITEMS) throw new Error("invalid array length");
        if (SCALAR_BYTES[elementType]) {
          skipBytes(count * SCALAR_BYTES[elementType]);
          return;
        }
        for (let index = 0; index < count; index += 1) skipValue(elementType, depth + 1);
        return;
      }
      throw new Error("unknown value type");
    };

    let architecture = "";
    let contextLength = null;
    for (let index = 0; index < MAX_METADATA_KV; index += 1) {
      if (pos >= stat.size) break;
      const key = readString();
      const type = readExact(4).readUInt32LE(0);
      const wantsScalar = key === "general.architecture" || key.endsWith(".context_length");
      if (wantsScalar && SCALAR_BYTES[type]) {
        const value = readBigScalar(type);
        if (key === "general.architecture" && typeof value === "string") {
          // architecture is a string in real files; keep this branch harmless.
          architecture = value;
        } else if (key.endsWith(".context_length") && Number.isFinite(Number(value)) && Number(value) > 0) {
          contextLength = Math.round(Number(value));
          if (key === `${architecture}.context_length` || !architecture) break;
        }
      } else if (wantsScalar && type === 8) {
        const value = readString();
        if (key === "general.architecture") architecture = value;
      } else {
        skipValue(type);
      }
    }
    return { architecture, contextLength };
  } catch (_) {
    return null;
  } finally {
    if (fd !== undefined) {
      try { fs.closeSync(fd); } catch (_) {}
    }
  }
}

function readGgufContextLength(filePath) {
  if (!filePath) return null;
  const header = readHeaderMetadata(filePath);
  if (!header) return null;
  return {
    architecture: header.architecture || "",
    contextLength: header.contextLength,
    maxContext: header.contextLength,
  };
}

module.exports = { readGgufContextLength };
