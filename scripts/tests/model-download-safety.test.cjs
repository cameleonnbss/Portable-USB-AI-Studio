/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * A model file must pass its known size and SHA-256 before it becomes usable.
 * The disk preflight must reject a download before the first byte is written.
 */

"use strict";

const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");

const { verifyModelFile } = require("../server/model-verify.cjs");
const { planDownloadSpace, diskSpaceError } = require("../server/disk-space.cjs");

test("a truncated model is refused by its size", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "studio-verify-"));
  try {
    const full = Buffer.from("GGUF model bytes that should be complete");
    const file = path.join(dir, "truncated.gguf");
    fs.writeFileSync(file, full.subarray(0, 12));
    await assert.rejects(
      () => verifyModelFile(file, { sizeBytes: full.length, sha256: crypto.createHash("sha256").update(full).digest("hex") }),
      (err) => err.code === "SIZE_MISMATCH" && /expected/.test(err.message),
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("a healthy model passes its known size and SHA-256 and records the hash", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "studio-verify-"));
  try {
    const body = crypto.randomBytes(4096);
    const sha = crypto.createHash("sha256").update(body).digest("hex");
    const file = path.join(dir, "healthy.gguf");
    fs.writeFileSync(file, body);
    const result = await verifyModelFile(file, { sizeBytes: body.length, sha256: sha });
    assert.equal(result.sizeVerified, true);
    assert.equal(result.shaVerified, true);
    assert.equal(result.sha256, sha);
    assert.equal(result.bytes, body.length);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("a corrupt model with the wrong SHA-256 is refused and names the mismatch", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "studio-verify-"));
  try {
    const file = path.join(dir, "corrupt.gguf");
    fs.writeFileSync(file, "this is not the expected model");
    await assert.rejects(
      () => verifyModelFile(file, { sha256: "a".repeat(64) }),
      (err) => err.code === "SHA256_MISMATCH" && /expected/.test(err.message),
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("insufficient disk space is refused before the download, with a clear error", () => {
  const plan = planDownloadSpace({ fileBytes: 4 * 1024 ** 3, freeBytes: 1024 ** 3 });
  assert.equal(plan.enough, false);
  assert.ok(plan.neededBytes > plan.freeBytes);
  const err = diskSpaceError("too-big.gguf", plan);
  assert.equal(err.code, "INSUFFICIENT_DISK_SPACE");
  assert.equal(err.statusCode, 507);
  assert.match(err.message, /Not enough disk space/);
  assert.match(err.message, /too-big\.gguf/);
});
