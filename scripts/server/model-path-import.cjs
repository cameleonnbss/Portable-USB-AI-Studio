/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * Import a GGUF that is already on this disk. The file gets the same checks as
 * a download before anything is copied: real file, readable, .gguf extension,
 * GGUF header and enough free space. Copy keeps an independent file; link uses
 * a hard link so the same bytes are not stored twice.
 */

"use strict";

const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const GGUF_MAGIC = Buffer.from("GGUF", "ascii");
const LINK_HEADROOM_BYTES = 16 * 1024 * 1024;

function formatBytes(bytes) {
  const value = Math.max(0, Number(bytes) || 0);
  if (value <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const index = Math.min(units.length - 1, Math.floor(Math.log(value) / Math.log(1024)));
  return `${(value / (1024 ** index)).toFixed(index === 0 ? 0 : 1)} ${units[index]}`;
}

function pathError(message, code = "IMPORT_PATH_INVALID") {
  const error = new Error(message);
  error.code = code;
  return error;
}

function readMagic(filePath) {
  const fd = fs.openSync(filePath, "r");
  try {
    const buffer = Buffer.alloc(4);
    const read = fs.readSync(fd, buffer, 0, 4, 0);
    return read === 4 ? buffer : Buffer.alloc(0);
  } finally {
    fs.closeSync(fd);
  }
}

function inspectGguf(sourcePath) {
  const clean = String(sourcePath || "").replace(/\0/g, "").trim();
  if (!clean) throw pathError("Choose a GGUF file first.");
  const resolved = path.resolve(clean);
  let stats;
  try {
    stats = fs.statSync(resolved);
  } catch (_) {
    throw pathError("This file does not exist or cannot be read.", "IMPORT_PATH_MISSING");
  }
  if (!stats.isFile()) throw pathError("This path is not a file.", "IMPORT_PATH_NOT_FILE");
  if (!resolved.toLowerCase().endsWith(".gguf")) {
    throw pathError("The chosen file is not a .gguf model.", "IMPORT_PATH_EXTENSION");
  }
  try {
    fs.accessSync(resolved, fs.constants.R_OK);
  } catch (_) {
    throw pathError("This file cannot be read. Check its permissions.", "IMPORT_PATH_UNREADABLE");
  }
  if (stats.size < 8) throw pathError("This file is too small to be a GGUF model.", "IMPORT_PATH_TOO_SMALL");
  let magic;
  try {
    magic = readMagic(resolved);
  } catch (_) {
    throw pathError("This file cannot be read. Check its permissions.", "IMPORT_PATH_UNREADABLE");
  }
  if (!magic.equals(GGUF_MAGIC)) {
    throw pathError("This file is not a GGUF model: its header is missing.", "IMPORT_PATH_NOT_GGUF");
  }
  return {
    ok: true,
    sourcePath: resolved,
    filename: path.basename(resolved),
    sizeBytes: stats.size,
    size: formatBytes(stats.size),
    modifiedAt: stats.mtime instanceof Date ? stats.mtime.toISOString() : "",
  };
}

function planPathImport({ sourcePath, modelsFolder, mode = "copy", freeBytes = null } = {}) {
  if (!modelsFolder) throw pathError("The models folder is not available.", "MODELS_FOLDER_MISSING");
  if (!["copy", "link"].includes(mode)) throw pathError("Choose copy or link.", "IMPORT_MODE");
  const source = inspectGguf(sourcePath);
  const folder = path.resolve(modelsFolder);
  const destination = path.join(folder, source.filename);
  if (path.resolve(source.sourcePath) === path.resolve(destination)) {
    throw pathError("This model is already in the models folder.", "IMPORT_PATH_SAME_FILE");
  }
  let destinationExists = false;
  try { destinationExists = fs.statSync(destination).isFile(); } catch (_) {}
  if (destinationExists) {
    throw pathError(`A model named "${source.filename}" already exists. Delete it or rename the new file.`, "IMPORT_PATH_EXISTS");
  }
  const requiredFreeBytes = mode === "copy" ? source.sizeBytes + LINK_HEADROOM_BYTES : LINK_HEADROOM_BYTES;
  const free = freeBytes === null || freeBytes === undefined || !Number.isFinite(Number(freeBytes))
    ? null
    : Math.max(0, Number(freeBytes));
  if (free !== null && free < requiredFreeBytes) {
    throw pathError(
      `Not enough free space. The ${mode} needs ${formatBytes(requiredFreeBytes)}, but only ${formatBytes(free)} is free.`,
      "IMPORT_PATH_SPACE"
    );
  }
  return {
    ...source,
    mode,
    destination,
    requiredFreeBytes,
    freeBytes: free,
    free: free === null ? "unknown" : formatBytes(free),
    destinationExists: false,
  };
}

function sha256File(filePath) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash("sha256");
    const stream = fs.createReadStream(filePath);
    stream.on("data", (chunk) => hash.update(chunk));
    stream.on("error", reject);
    stream.on("end", () => resolve(hash.digest("hex")));
  });
}

async function hashSource(filePath) {
  try {
    return await sha256File(filePath);
  } catch (err) {
    if (err && ["EACCES", "EPERM", "ENOENT"].includes(err.code)) {
      throw pathError("This file cannot be read. Check its permissions.", "IMPORT_PATH_UNREADABLE");
    }
    throw err;
  }
}

async function importGgufFromPath({ sourcePath, modelsFolder, mode = "copy", freeBytes = null } = {}) {
  const plan = planPathImport({ sourcePath, modelsFolder, mode, freeBytes });
  const part = `${plan.destination}.part`;
  let destinationCreated = false;
  try {
    // Hash the source first, then hash the bytes that really reached the
    // models folder. A copy that changed in flight is refused and removed.
    const sourceSha256 = await hashSource(plan.sourcePath);
    if (mode === "copy") {
      await fs.promises.copyFile(plan.sourcePath, part, fs.constants.COPYFILE_EXCL);
      fs.renameSync(part, plan.destination);
      destinationCreated = true;
    } else {
      fs.linkSync(plan.sourcePath, plan.destination);
      destinationCreated = true;
    }
    const sha256 = await sha256File(plan.destination);
    if (sha256 !== sourceSha256) {
      throw pathError(
        "The file changed while it was imported. Its SHA-256 does not match the source. The import was cancelled.",
        "IMPORT_HASH_MISMATCH"
      );
    }
    const verifiedAt = new Date().toISOString();
    fs.writeFileSync(`${plan.destination}.sha256.json`, JSON.stringify({
      sha256,
      sizeBytes: plan.sizeBytes,
      source: mode === "link" ? "path-link" : "path-copy",
      sourcePath: plan.sourcePath,
      hashVerified: true,
      verifiedAt,
    }, null, 2));
    return {
      ok: true,
      mode,
      filename: plan.filename,
      sizeBytes: plan.sizeBytes,
      size: plan.size,
      sha256,
      sourceSha256,
      hashVerified: true,
      addedAt: verifiedAt,
      sourcePath: plan.sourcePath,
      linked: mode === "link",
      sourceKept: fs.existsSync(plan.sourcePath),
    };
  } catch (err) {
    try { fs.unlinkSync(part); } catch (_) {}
    try { if (destinationCreated) fs.unlinkSync(plan.destination); } catch (_) {}
    if (err.code === "EXDEV" && mode === "link") {
      throw pathError("A link needs the same disk as the models folder. Use copy instead.", "IMPORT_LINK_OTHER_DISK");
    }
    throw err;
  }
}

module.exports = {
  GGUF_MAGIC,
  LINK_HEADROOM_BYTES,
  formatBytes,
  inspectGguf,
  planPathImport,
  importGgufFromPath,
  sha256File,
};
