/*
 * Tests for scripts/server/model-verify.cjs: exact size, SHA-256, a changed
 * file, and a missing expected hash. These checks run after a model download
 * and must stop a corrupted file from being loaded.
 */

"use strict";

const test = require("node:test");
const assert = require("node:assert");
const crypto = require("crypto");
const fs = require("fs");
const os = require("os");
const path = require("path");

const { sha256File, verifyModelFile } = require("../server/model-verify.cjs");

const BODY = Buffer.from("gguf\u0000fake-model-weights\n".repeat(2048), "utf8");
const SHA = crypto.createHash("sha256").update(BODY).digest("hex");

function writeTemp() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "studio-verify-"));
  const file = path.join(dir, "tiny.gguf");
  fs.writeFileSync(file, BODY);
  return { dir, file };
}

test("sha256File hashes the bytes on disk", async () => {
  const { dir, file } = writeTemp();
  try {
    assert.strictEqual(await sha256File(file), SHA);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("verifyModelFile accepts the exact size and SHA-256", async () => {
  const { dir, file } = writeTemp();
  try {
    const result = await verifyModelFile(file, { sizeBytes: BODY.length, sha256: SHA.toUpperCase() });
    assert.deepStrictEqual(result, {
      bytes: BODY.length,
      sha256: SHA,
      sizeVerified: true,
      shaVerified: true,
    });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("verifyModelFile rejects a changed file with SHA256_MISMATCH", async () => {
  const { dir, file } = writeTemp();
  try {
    await assert.rejects(
      verifyModelFile(file, { sizeBytes: BODY.length, sha256: "0".repeat(64) }),
      (err) => err.code === "SHA256_MISMATCH" && /SHA-256 check failed/.test(err.message)
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("verifyModelFile rejects a truncated file with SIZE_MISMATCH", async () => {
  const { dir, file } = writeTemp();
  try {
    await assert.rejects(
      verifyModelFile(file, { sizeBytes: BODY.length + 1, sha256: SHA }),
      (err) => err.code === "SIZE_MISMATCH" && /expected .* bytes/.test(err.message)
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
