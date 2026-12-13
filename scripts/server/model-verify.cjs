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

module.exports = { sha256File, verifyModelFile };
