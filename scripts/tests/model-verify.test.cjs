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

const {
  sha256File,
  verifyModelFile,
  verifyModelAtLoad,
  readExpectedChecksum,
  writeExpectedChecksum,
  checksumSidecarPath,
} = require("../server/model-verify.cjs");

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

test("the first load records a checksum sidecar", async () => {
  const { dir, file } = writeTemp();
  try {
    const result = await verifyModelAtLoad(file);
    assert.equal(result.baselineCreated, true);
    assert.equal(result.sha256, SHA);
    assert.ok(fs.existsSync(checksumSidecarPath(file)));
    assert.deepEqual(readExpectedChecksum(file), {
      sha256: SHA,
      sizeBytes: BODY.length,
      source: "first-load",
      verifiedAt: readExpectedChecksum(file).verifiedAt,
    });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("a damaged model is refused at load with MODEL_CORRUPTED", async () => {
  const { dir, file } = writeTemp();
  try {
    writeExpectedChecksum(file, { sha256: SHA, sizeBytes: BODY.length, source: "download" });
    const damaged = Buffer.from(BODY);
    damaged[100] = damaged[100] ^ 0xff;
    fs.writeFileSync(file, damaged);

    await assert.rejects(
      verifyModelAtLoad(file),
      (err) => err.code === "MODEL_CORRUPTED"
        && err.statusCode === 409
        && /damaged/.test(err.message)
        && /Download it again/.test(err.message)
        && err.expectedSha256 === SHA
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("a model that changed size is also refused at load", async () => {
  const { dir, file } = writeTemp();
  try {
    writeExpectedChecksum(file, { sha256: SHA, sizeBytes: BODY.length + 8, source: "download" });
    await assert.rejects(
      verifyModelAtLoad(file),
      (err) => err.code === "MODEL_CORRUPTED" && /damaged/.test(err.message)
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
