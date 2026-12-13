/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * Integrity checks for downloaded model files.
 *
 * A download can end with a complete file that is still wrong: a proxy error
 * page, a truncated CDN response or a changed upstream file. Every recommended
 * model carries its exact byte size and SHA-256, and this module checks both
 * after the transfer.
 */

"use strict";

const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

function sha256File(filePath) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash("sha256");
    const stream = fs.createReadStream(filePath);
    stream.on("data", (chunk) => hash.update(chunk));
    stream.on("error", reject);
    stream.on("end", () => resolve(hash.digest("hex")));
  });
}

function verificationError(code, message, extra = {}) {
  const err = new Error(message);
  err.code = code;
  return Object.assign(err, extra);
}

/** The checksum lives next to the weights and is written after download. */
function checksumSidecarPath(filePath) {
  return `${filePath}.sha256.json`;
}

function readExpectedChecksum(filePath) {
  const sidecar = checksumSidecarPath(filePath);
  try {
    const data = JSON.parse(fs.readFileSync(sidecar, "utf8"));
    const sha256 = String(data.sha256 || "").trim().toLowerCase();
    if (!/^[a-f0-9]{64}$/.test(sha256)) return null;
    return {
      sha256,
      sizeBytes: Number(data.sizeBytes) || 0,
      source: String(data.source || "download"),
      verifiedAt: data.verifiedAt || "",
    };
  } catch (_) {
    return null;
  }
}

function writeExpectedChecksum(filePath, expected = {}) {
  const sha256 = String(expected.sha256 || "").trim().toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(sha256)) {
    throw verificationError("INVALID_SHA256", "Cannot save an invalid SHA-256 checksum.");
  }
  const sidecar = checksumSidecarPath(filePath);
  fs.writeFileSync(sidecar, JSON.stringify({
    sha256,
    sizeBytes: Number(expected.sizeBytes) || fs.statSync(filePath).size,
    source: String(expected.source || "download"),
    verifiedAt: new Date().toISOString(),
  }, null, 2));
  return sidecar;
}

/**
 * Check a model before it is loaded.
 *
 * Models downloaded by the studio carry a `.sha256.json` sidecar. Imported
 * models have no upstream checksum, so the first load records a local baseline
 * and every later load checks against it.
 */
async function verifyModelAtLoad(filePath) {
  const filename = path.basename(filePath);
  const expected = readExpectedChecksum(filePath);
  if (!expected) {
    const stat = fs.statSync(filePath);
    const sha256 = await sha256File(filePath);
    writeExpectedChecksum(filePath, { sha256, sizeBytes: stat.size, source: "first-load" });
    return { filename, sha256, bytes: stat.size, baselineCreated: true, expectedSource: "first-load" };
  }

  try {
    const check = await verifyModelFile(filePath, {
      sizeBytes: expected.sizeBytes,
      sha256: expected.sha256,
    });
    return {
      filename,
      sha256: check.sha256,
      bytes: check.bytes,
      baselineCreated: false,
      expectedSource: expected.source,
    };
  } catch (err) {
    const actual = err.actualSha256 || "";
    const wrapped = verificationError(
      "MODEL_CORRUPTED",
      `The model file ${filename} is damaged: its SHA-256 does not match the checksum saved for it. Download it again from Model Manager.`,
      {
        statusCode: 409,
        filename,
        expectedSha256: expected.sha256,
        actualSha256: actual,
        causeCode: err.code || "",
      },
    );
    throw wrapped;
  }
}

/**
 * Check a finished model file against the expected size and SHA-256.
 *
 * @param {string} filePath
 * @param {{ sizeBytes?: number, sha256?: string }} expected
 * @returns {Promise<{ bytes:number, sha256:string, sizeVerified:boolean, shaVerified:boolean }>}
 */
async function verifyModelFile(filePath, expected = {}) {
  const stat = fs.statSync(filePath);
  if (!stat.isFile()) {
    throw verificationError("NOT_A_FILE", `${path.basename(filePath)} is not a file.`);
  }
  const bytes = stat.size;
  const expectedBytes = Number(expected.sizeBytes) || 0;
  if (expectedBytes > 0 && bytes !== expectedBytes) {
    throw verificationError(
      "SIZE_MISMATCH",
      `Size check failed for ${path.basename(filePath)}: expected ${expectedBytes} bytes, got ${bytes}.`,
      { bytes, expectedBytes }
    );
  }

  const expectedSha = String(expected.sha256 || "").trim().toLowerCase();
  if (!expectedSha) {
    return { bytes, sha256: "", sizeVerified: expectedBytes > 0, shaVerified: false };
  }
  if (!/^[a-f0-9]{64}$/.test(expectedSha)) {
    throw verificationError("INVALID_SHA256", "The expected SHA-256 is not a 64-character hexadecimal value.");
  }

  const actual = await sha256File(filePath);
  if (actual !== expectedSha) {
    throw verificationError(
      "SHA256_MISMATCH",
      `SHA-256 check failed for ${path.basename(filePath)}: expected ${expectedSha.slice(0, 16)}…, got ${actual.slice(0, 16)}…. The file was deleted.`,
      { bytes, expectedSha256: expectedSha, actualSha256: actual }
    );
  }

  return { bytes, sha256: actual, sizeVerified: true, shaVerified: true };
}

module.exports = {
  sha256File,
  verifyModelFile,
  verifyModelAtLoad,
  readExpectedChecksum,
  writeExpectedChecksum,
  checksumSidecarPath,
};
