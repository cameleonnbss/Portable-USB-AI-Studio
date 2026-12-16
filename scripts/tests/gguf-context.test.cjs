/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");

const { readGgufContextLength } = require("../server/gguf-metadata.cjs");

function ggufString(value) {
  const bytes = Buffer.from(value, "utf8");
  const length = Buffer.alloc(8);
  length.writeBigUInt64LE(BigInt(bytes.length), 0);
  return Buffer.concat([length, bytes]);
}

function kvString(key, value) {
  const type = Buffer.alloc(4);
  type.writeUInt32LE(8, 0);
  return Buffer.concat([ggufString(key), type, ggufString(value)]);
}

function kvUint32(key, value) {
  const type = Buffer.alloc(4);
  type.writeUInt32LE(4, 0);
  const data = Buffer.alloc(4);
  data.writeUInt32LE(value, 0);
  return Buffer.concat([ggufString(key), type, data]);
}

function kvArray(key, values) {
  const type = Buffer.alloc(4);
  type.writeUInt32LE(9, 0);
  const elementType = Buffer.alloc(4);
  elementType.writeUInt32LE(4, 0);
  const count = Buffer.alloc(8);
  count.writeBigUInt64LE(BigInt(values.length), 0);
  const data = Buffer.alloc(values.length * 4);
  values.forEach((value, index) => data.writeUInt32LE(value, index * 4));
  return Buffer.concat([ggufString(key), type, elementType, count, data]);
}

function buildGguf({ version = 3, metadata = [] } = {}) {
  const header = Buffer.alloc(24);
  header.write("GGUF", 0, "ascii");
  header.writeUInt32LE(version, 4);
  if (version === 1) {
    header.writeUInt32LE(0, 8);
    header.writeUInt32LE(metadata.length, 12);
    return Buffer.concat([header.subarray(0, 16), ...metadata]);
  }
  header.writeBigUInt64LE(0n, 8);
  header.writeBigUInt64LE(BigInt(metadata.length), 16);
  return Buffer.concat([header, ...metadata]);
}

function writeTemp(buffer) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "studio-gguf-"));
  const file = path.join(dir, "model.gguf");
  fs.writeFileSync(file, buffer);
  return { dir, file };
}

test("reads architecture and context length from GGUF v2 and v3", () => {
  for (const version of [2, 3]) {
    const { dir, file } = writeTemp(buildGguf({
      version,
      metadata: [
        kvString("general.architecture", "llama"),
        kvArray("tokenizer.ggml.scores", [1, 2, 3, 4]),
        kvUint32("llama.context_length", 8192),
      ],
    }));
    try {
      assert.deepEqual(readGgufContextLength(file), {
        architecture: "llama",
        contextLength: 8192,
        maxContext: 8192,
      });
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

test("reads a v1 header with 32-bit counts", () => {
  const { dir, file } = writeTemp(buildGguf({
    version: 1,
    metadata: [
      kvString("general.architecture", "qwen2"),
      kvUint32("qwen2.context_length", 32768),
    ],
  }));
  try {
    assert.equal(readGgufContextLength(file).maxContext, 32768);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("a missing or invalid file returns null instead of throwing", () => {
  assert.equal(readGgufContextLength("/does/not/exist.gguf"), null);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "studio-gguf-bad-"));
  const bad = path.join(dir, "bad.gguf");
  fs.writeFileSync(bad, "not a model at all");
  try {
    assert.equal(readGgufContextLength(bad), null);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("a model without context metadata reports no maximum", () => {
  const { dir, file } = writeTemp(buildGguf({
    version: 3,
    metadata: [kvString("general.architecture", "llama")],
  }));
  try {
    assert.deepEqual(readGgufContextLength(file), {
      architecture: "llama",
      contextLength: null,
      maxContext: null,
    });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
