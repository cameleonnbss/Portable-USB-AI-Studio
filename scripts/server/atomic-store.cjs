/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * Crash-safe JSON storage for a USB key.
 *
 * A write goes to a temporary file, is flushed with fsync, then renamed over
 * the real file. The rename is atomic on NTFS, exFAT and ext4, so a removed
 * stick or a kill in the middle of a save leaves either the old file or the new
 * one, never half of each. The previous good version stays in `<file>.bak`, so
 * a file damaged by an older build or by a bad unplug can be replaced by the
 * last readable copy. A file that cannot be repaired is moved into
 * `<folder>/corrupt/` and reported; the reader never throws.
 */

"use strict";

const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

function tempPathFor(file) {
  return `${file}.tmp-${process.pid}-${crypto.randomBytes(4).toString("hex")}`;
}

function fsyncDirectory(dir) {
  // Windows cannot open a directory for fsync. On Linux and macOS this makes
  // the rename itself durable, so the new name survives a power cut too.
  let fd = null;
  try {
    fd = fs.openSync(dir, "r");
    fs.fsyncSync(fd);
  } catch (_) {
    // Unsupported platform or filesystem: the file data is already flushed.
  } finally {
    if (fd !== null) {
      try { fs.closeSync(fd); } catch (_) {}
    }
  }
}

function fsyncFile(file) {
  let fd = null;
  try {
    fd = fs.openSync(file, "r+");
    fs.fsyncSync(fd);
  } catch (_) {
    // A read-only or remote filesystem may refuse this. The rename still works.
  } finally {
    if (fd !== null) {
      try { fs.closeSync(fd); } catch (_) {}
    }
  }
}

/**
 * Write one file so a reader sees the old content or the new content only.
 * The backup is a copy of the previous content, renamed into place the same way.
 */
function writeFileAtomic(file, data, { backup = true, mode = 0o600 } = {}) {
  const dir = path.dirname(file);
  fs.mkdirSync(dir, { recursive: true });
  const temp = tempPathFor(file);
  const fd = fs.openSync(temp, "w", mode);
  try {
    fs.writeFileSync(fd, data, "utf8");
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }

  let hasBackup = false;
  if (backup && fs.existsSync(file)) {
    const backupTemp = tempPathFor(`${file}.bak`);
    try {
      fs.copyFileSync(file, backupTemp);
      fsyncFile(backupTemp);
      fs.renameSync(backupTemp, `${file}.bak`);
      hasBackup = true;
    } catch (_) {
      try { fs.unlinkSync(backupTemp); } catch (_) {}
    }
  }

  try {
    fs.renameSync(temp, file);
  } catch (err) {
    try { fs.unlinkSync(temp); } catch (_) {}
    throw err;
  }
  fsyncDirectory(dir);
  return { file, bytes: Buffer.byteLength(data, "utf8"), backup: hasBackup };
}

function writeJsonAtomic(file, value, options = {}) {
  return writeFileAtomic(file, `${JSON.stringify(value, null, 2)}\n`, options);
}

function parseFile(file) {
  const raw = fs.readFileSync(file, "utf8");
  return { raw, data: JSON.parse(raw) };
}

function quarantineFile(file, dir) {
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const base = path.basename(file).replace(/\.json$/i, "");
  const targetDir = path.join(dir, "corrupt");
  fs.mkdirSync(targetDir, { recursive: true });
  let target = path.join(targetDir, `${base}.damaged-${stamp}.json`);
  let counter = 1;
  while (fs.existsSync(target)) {
    target = path.join(targetDir, `${base}.damaged-${stamp}-${counter}.json`);
    counter += 1;
  }
  fs.renameSync(file, target);
  return target;
}

function recoveryCandidates(file) {
  const dir = path.dirname(file);
  const base = path.basename(file);
  const candidates = [];
  const backup = `${file}.bak`;
  if (fs.existsSync(backup)) candidates.push({ file: backup, source: "backup" });
  let names = [];
  try { names = fs.readdirSync(dir); } catch (_) { return candidates; }
  const temps = names
    .filter((name) => name.startsWith(`${base}.tmp-`))
    .map((name) => {
      const full = path.join(dir, name);
      try {
        return { file: full, source: "temporary file", mtime: fs.statSync(full).mtimeMs };
      } catch (_) {
        return null;
      }
    })
    .filter(Boolean)
    .sort((left, right) => right.mtime - left.mtime);
  candidates.push(...temps);
  return candidates;
}

/**
 * Read one JSON file, repair it from its backup when possible, and never throw
 * for a damaged file. Returns:
 *   { ok, data, source: "file"|"backup"|"temporary file"|null, recovered,
 *     missing, quarantinedAs, error }
 */
function readJsonRecovering(file) {
  if (!fs.existsSync(file)) {
    return { ok: false, missing: true, data: null, source: null, recovered: false, quarantinedAs: "", error: "" };
  }

  let firstError = "";
  try {
    return { ok: true, data: parseFile(file).data, source: "file", recovered: false, missing: false, quarantinedAs: "", error: "" };
  } catch (err) {
    firstError = err && err.message ? err.message : String(err);
  }

  // A damaged file is only replaced when a readable copy exists. The damaged
  // bytes are always kept in corrupt/, so nothing the user wrote is thrown away.
  for (const candidate of recoveryCandidates(file)) {
    try {
      const parsed = parseFile(candidate.file);
      let quarantinedAs = "";
      try { quarantinedAs = quarantineFile(file, path.dirname(file)); } catch (_) {}
      try {
        writeFileAtomic(file, parsed.raw, { backup: false });
      } catch (_) {
        // The readable copy still exists in corrupt/ or as .bak; the caller
        // gets the data either way.
      }
      return {
        ok: true,
        data: parsed.data,
        source: candidate.source,
        recovered: true,
        missing: false,
        quarantinedAs,
        error: `The saved file was damaged (${firstError}). The studio restored it from its ${candidate.source}.`,
      };
    } catch (_) {
      // Try the next candidate.
    }
  }

  let quarantinedAs = "";
  try { quarantinedAs = quarantineFile(file, path.dirname(file)); } catch (_) {}
  return {
    ok: false,
    data: null,
    source: null,
    recovered: false,
    missing: false,
    quarantinedAs,
    error: quarantinedAs
      ? `The saved file was damaged (${firstError}). It was moved to ${path.relative(path.dirname(path.dirname(file)), quarantinedAs)} and the studio kept running; no readable copy was available.`
      : `The saved file was damaged (${firstError}) and could not be moved aside. The studio ignored it and kept running.`,
  };
}

/**
 * Check every `*.json` file of one folder. Good files are untouched, damaged
 * ones are repaired from their backup or moved to corrupt/.
 */
function auditJsonFolder(dir) {
  let names = [];
  try {
    names = fs.readdirSync(dir, { withFileTypes: true })
      .filter((entry) => entry.isFile() && entry.name.toLowerCase().endsWith(".json"))
      .map((entry) => entry.name)
      .sort();
  } catch (_) {
    return { ok: true, checked: 0, healthy: 0, repaired: [], broken: [], message: "" };
  }

  const repaired = [];
  const broken = [];
  let healthy = 0;
  for (const name of names) {
    const file = path.join(dir, name);
    const result = readJsonRecovering(file);
    if (result.ok && !result.recovered) {
      healthy += 1;
    } else if (result.ok) {
      repaired.push({ file: name, source: result.source, quarantinedAs: result.quarantinedAs, error: result.error });
    } else if (!result.missing) {
      broken.push({ file: name, quarantinedAs: result.quarantinedAs, error: result.error });
    }
  }

  const lines = [];
  if (repaired.length) {
    lines.push(`${repaired.length} saved file(s) were damaged and restored from a readable copy: ${repaired.map((item) => item.file).join(", ")}.`);
  }
  if (broken.length) {
    lines.push(`${broken.length} saved file(s) were unreadable and moved to corrupt/: ${broken.map((item) => item.file).join(", ")}. The other conversations are safe.`);
  }
  return {
    ok: broken.length === 0,
    checked: names.length,
    healthy,
    repaired,
    broken,
    message: lines.join(" "),
    checkedAt: new Date().toISOString(),
  };
}

module.exports = {
  auditJsonFolder,
  quarantineFile,
  readJsonRecovering,
  writeFileAtomic,
  writeJsonAtomic,
};
