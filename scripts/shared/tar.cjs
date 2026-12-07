/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

// Minimal, dependency-free tar (ustar) + gzip reader/writer.
//
// It is used by two features that must work inside the single executable:
//   • `scripts/build-release.cjs` writes the portable `.tar.gz` bundle;
//   • `scripts/server/updater.cjs` reads the same bundle to stage an update.
//
// Extraction is deliberately conservative: paths must stay inside the target
// folder (no absolute paths, drive letters, `..` segments), only regular files
// and folders are restored, and total size/file counts are capped so a
// malicious archive cannot fill the disk.

const fs = require("fs");
const path = require("path");
const zlib = require("zlib");

const BLOCK_SIZE = 512;
const MAX_NAME_BYTES = 100;
const MAX_PREFIX_BYTES = 155;

function octal(value, length) {
  const text = Math.max(0, Math.floor(Number(value) || 0)).toString(8);
  return `${text.padStart(length - 1, "0")}\0`;
}

function splitName(name) {
  if (Buffer.byteLength(name) <= MAX_NAME_BYTES) return { prefix: "", base: name };
  const parts = name.split("/");
  const base = parts.pop();
  let prefix = parts.join("/");
  while (Buffer.byteLength(prefix) > MAX_PREFIX_BYTES && parts.length > 1) {
    parts.shift();
    prefix = parts.join("/");
  }
  if (Buffer.byteLength(base) > MAX_NAME_BYTES || Buffer.byteLength(prefix) > MAX_PREFIX_BYTES) {
    throw new Error(`tar entry name is too long: ${name}`);
  }
  return { prefix, base };
}

function checksum(header) {
  let sum = 0;
  for (const byte of header) sum += byte;
  return sum;
}

// The stored checksum is computed with its own 8-byte field replaced by
// spaces, so verification has to do the same.
function headerChecksum(header) {
  let sum = 0;
  for (let index = 0; index < BLOCK_SIZE; index += 1) {
    sum += index >= 148 && index < 156 ? 32 : header[index];
  }
  return sum;
}

function createHeader({ name, size = 0, mode = 0o644, type = "file", mtime = Math.floor(Date.now() / 1000) }) {
  const { prefix, base } = splitName(name);
  const header = Buffer.alloc(BLOCK_SIZE, 0);
  header.write(base, 0, MAX_NAME_BYTES, "utf8");
  header.write(octal(mode, 8), 100, 8, "ascii");
  header.write(octal(0, 8), 108, 8, "ascii");
  header.write(octal(0, 8), 116, 8, "ascii");
  header.write(octal(size, 12), 124, 12, "ascii");
  header.write(octal(mtime, 12), 136, 12, "ascii");
  header.write("        ", 148, 8, "ascii"); // checksum is computed with spaces here
  header.write(type === "dir" ? "5" : "0", 156, 1, "ascii");
  header.write("ustar\0", 257, 6, "ascii");
  header.write("00", 263, 2, "ascii");
  if (prefix) header.write(prefix, 345, MAX_PREFIX_BYTES, "utf8");
  header.write(octal(checksum(header), 8), 148, 8, "ascii");
  return header;
}

function padToBlock(buffer) {
  const remainder = buffer.length % BLOCK_SIZE;
  if (remainder === 0) return Buffer.alloc(0);
  return Buffer.alloc(BLOCK_SIZE - remainder, 0);
}

function normalizeName(name) {
  return String(name || "")
    .replace(/\\/g, "/")
    .replace(/^\.\/+/, "")
    .replace(/\/{2,}/g, "/");
}

// entries: [{ path, data?, type?, mode?, mtime?, linkname? }]
function createTar(entries = []) {
  const chunks = [];
  for (const entry of entries) {
    const name = normalizeName(entry.path);
    if (!name) continue;
    const isDir = entry.type === "dir" || name.endsWith("/");
    const data = entry.data === undefined ? Buffer.alloc(0) : Buffer.isBuffer(entry.data) ? entry.data : Buffer.from(String(entry.data));
    const headerName = isDir && !name.endsWith("/") ? `${name}/` : name;
    chunks.push(
      createHeader({
        name: headerName,
        size: isDir ? 0 : data.length,
        mode: entry.mode || (isDir ? 0o755 : 0o644),
        type: isDir ? "dir" : "file",
        mtime: entry.mtime,
      }),
    );
    if (!isDir && data.length) {
      chunks.push(data);
      chunks.push(padToBlock(data));
    }
  }
  chunks.push(Buffer.alloc(BLOCK_SIZE * 2, 0));
  return Buffer.concat(chunks);
}

function readOctal(buffer) {
  const text = buffer.toString("ascii").replace(/\0.*$/, "").trim();
  if (!text) return 0;
  const value = parseInt(text, 8);
  return Number.isFinite(value) ? value : 0;
}

function isZeroBlock(block) {
  for (const byte of block) if (byte !== 0) return false;
  return true;
}

// Reads the archive index without touching the disk.
function listTar(buffer) {
  const entries = [];
  let offset = 0;
  while (offset + BLOCK_SIZE <= buffer.length) {
    const header = buffer.subarray(offset, offset + BLOCK_SIZE);
    if (isZeroBlock(header)) break;
    const base = header.subarray(0, MAX_NAME_BYTES).toString("utf8").replace(/\0.*$/, "");
    const prefix = header.subarray(345, 345 + MAX_PREFIX_BYTES).toString("utf8").replace(/\0.*$/, "");
    const name = normalizeName(prefix ? `${prefix}/${base}` : base);
    const size = readOctal(header.subarray(124, 136));
    const type = String.fromCharCode(header[156]) || "0";
    const mode = readOctal(header.subarray(100, 108));
    offset += BLOCK_SIZE;
    if (type === "0" || type === "\0") {
      entries.push({ path: name.replace(/\/$/, ""), size, type: "file", mode });
      offset += Math.ceil(size / BLOCK_SIZE) * BLOCK_SIZE;
    } else if (type === "5") {
      entries.push({ path: name.replace(/\/$/, ""), size: 0, type: "dir", mode });
    } else {
      // Long names, pax headers and links are not part of our archives.
      entries.push({ path: name, size, type: "other", mode });
      if (type !== "x" && type !== "g") offset += Math.ceil(size / BLOCK_SIZE) * BLOCK_SIZE;
    }
  }
  return entries;
}

function safeRelativePath(name, { allowRoot = false } = {}) {
  const cleaned = normalizeName(name);
  if (!cleaned) return null;
  if (cleaned.startsWith("/")) return null;
  if (/^[a-zA-Z]:/.test(cleaned)) return null;
  const parts = cleaned.split("/").filter((part) => part && part !== ".");
  if (parts.some((part) => part === "..")) return null;
  if (!parts.length) return allowRoot ? "" : null;
  return parts.join("/");
}

// Extracts into `root`. Returns the restored entries.
function extractTar(buffer, { root, maxFiles = 4000, maxBytes = 256 * 1024 * 1024, filter = null } = {}) {
  if (!root) throw new Error("extractTar needs a target folder");
  const targetRoot = path.resolve(root);
  const restored = [];
  let totalBytes = 0;
  let offset = 0;

  while (offset + BLOCK_SIZE <= buffer.length) {
    const header = buffer.subarray(offset, offset + BLOCK_SIZE);
    if (isZeroBlock(header)) break;
    const base = header.subarray(0, MAX_NAME_BYTES).toString("utf8").replace(/\0.*$/, "");
    const prefix = header.subarray(345, 345 + MAX_PREFIX_BYTES).toString("utf8").replace(/\0.*$/, "");
    const rawName = prefix ? `${prefix}/${base}` : base;
    const size = readOctal(header.subarray(124, 136));
    const type = String.fromCharCode(header[156]) || "0";
    const mode = readOctal(header.subarray(100, 108));
    const storedChecksum = readOctal(header.subarray(148, 156));
    offset += BLOCK_SIZE;

    if (type === "0" || type === "\0" || type === "5") {
      const relative = safeRelativePath(rawName);
      if (!relative) throw new Error(`unsafe archive path: ${rawName}`);
      if (!filter || filter(relative, type === "5" ? "dir" : "file")) {
        const destination = path.resolve(targetRoot, relative);
        if (destination !== targetRoot && !destination.startsWith(targetRoot + path.sep)) {
          throw new Error(`archive path escapes the target folder: ${rawName}`);
        }
        if (type === "5") {
          fs.mkdirSync(destination, { recursive: true });
          restored.push({ path: relative, type: "dir", size: 0 });
        } else {
          if (restored.filter((entry) => entry.type === "file").length >= maxFiles) {
            throw new Error(`archive has too many files (limit ${maxFiles})`);
          }
          totalBytes += size;
          if (totalBytes > maxBytes) {
            throw new Error(`archive is too large (limit ${Math.round(maxBytes / 1024 / 1024)} MB)`);
          }
          const data = buffer.subarray(offset, offset + size);
          if (data.length !== size) throw new Error(`truncated archive entry: ${rawName}`);
          const computed = headerChecksum(header);
          if (storedChecksum && computed !== storedChecksum) {
            throw new Error(`corrupted archive header for ${rawName}`);
          }
          fs.mkdirSync(path.dirname(destination), { recursive: true });
          fs.writeFileSync(destination, data);
          if (mode) {
            try { fs.chmodSync(destination, mode & 0o777); } catch (_) {}
          }
          restored.push({ path: relative, type: "file", size });
          offset += Math.ceil(size / BLOCK_SIZE) * BLOCK_SIZE;
        }
      } else {
        offset += Math.ceil(size / BLOCK_SIZE) * BLOCK_SIZE;
      }
    } else {
      offset += Math.ceil(size / BLOCK_SIZE) * BLOCK_SIZE;
    }
  }
  return restored;
}

function packTarGz(entries = [], { level = 9 } = {}) {
  return zlib.gzipSync(createTar(entries), { level });
}

function unpackTarGz(buffer, options = {}) {
  return extractTar(zlib.gunzipSync(buffer), options);
}

function listTarGz(buffer) {
  return listTar(zlib.gunzipSync(buffer));
}

module.exports = {
  BLOCK_SIZE,
  createTar,
  extractTar,
  listTar,
  packTarGz,
  unpackTarGz,
  listTarGz,
  safeRelativePath,
};
