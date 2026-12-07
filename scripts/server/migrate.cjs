/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

// migrate.cjs — move a studio (or just its data) to another USB stick.
//
// A USB-first app gets used on several sticks, and the painful part is never the
// program: it is the settings, conversations, generated media, coach state and
// the 40 GB of model weights. This module copies exactly those folders into a
// destination drive, preserving the studio's layout so the new stick works as
// soon as the program is copied onto it.
//
// Rules that keep it safe:
//   • the source is never modified or deleted — this is a copy, not a move;
//   • the destination can never be inside the source (that would recurse);
//   • every write is checked to stay inside the destination;
//   • a manifest is written last, and verification re-walks the destination;
//   • a cancelled copy is reported as partial, never as complete.

"use strict";

const fs = require("fs");
const path = require("path");

const MIGRATION_VERSION = 1;
const MANIFEST_NAME = "studio-migration.json";
const MAX_FILES = 200000;
const PROGRESS_EVERY_FILES = 25;
const PROGRESS_EVERY_MS = 400;

// Folders copied by scope. `dir` is relative to the studio root and is recreated
// with the same relative path on the destination.
const AREAS = [
  { scope: "data", key: "config", dir: "app/config", label: "Settings, plugins, model history & permissions" },
  { scope: "data", key: "chatHistory", dir: "app/chat-history", label: "Conversations" },
  { scope: "data", key: "coach", dir: "app/coach", label: "Coach plans, check-ins & memory" },
  { scope: "data", key: "outputs", dir: "app/outputs", label: "Generated images & metadata" },
  { scope: "data", key: "videos", dir: "app/videos", label: "Generated videos" },
  { scope: "data", key: "music", dir: "app/music", label: "Music Studio tracks" },
  { scope: "data", key: "transcriptions", dir: "app/transcriptions", label: "Speech transcriptions" },
  { scope: "data", key: "ttsOutputs", dir: "app/tts-outputs", label: "Text-to-speech audio" },
  { scope: "data", key: "agent", dir: "app/agent", label: "Code Agent transcripts" },
  { scope: "skills", key: "skills", dir: "skills", label: "Built-in skill playbooks & custom skills" },
  { scope: "models", key: "imageModels", dir: "app/models", label: "Image & diffusion models" },
  { scope: "models", key: "textModels", dir: "app/llm-models", label: "Text (GGUF) models" },
  { scope: "models", key: "speechModels", dir: "app/speech-models", label: "Speech recognition models" },
  { scope: "models", key: "ttsModels", dir: "app/tts-models", label: "Text-to-speech voices" },
];

const SCOPES = ["data", "skills", "models"];

function round(value, digits = 1) {
  const factor = 10 ** digits;
  return Math.round((Number(value) || 0) * factor) / factor;
}

function isInside(parent, child) {
  const relative = path.relative(path.resolve(parent), path.resolve(child));
  return relative === "" || (!relative.startsWith("..") && !path.isAbsolute(relative));
}

/**
 * Walk a directory without following symlinks. Returns files and their sizes.
 * A missing directory is not an error: many studios never created it.
 */
function inspectTree(root) {
  const result = { exists: false, files: 0, bytes: 0, dirs: 0, sample: [], errors: [] };
  const absolute = path.resolve(String(root || ""));
  let stat;
  try {
    stat = fs.statSync(absolute);
  } catch (_) {
    return result;
  }
  if (!stat.isDirectory()) return result;
  result.exists = true;

  const stack = [absolute];
  while (stack.length) {
    const current = stack.pop();
    let entries;
    try {
      entries = fs.readdirSync(current, { withFileTypes: true });
    } catch (err) {
      result.errors.push(`${current}: ${err.message}`);
      continue;
    }
    for (const entry of entries) {
      const full = path.join(current, entry.name);
      if (entry.isSymbolicLink()) continue;
      if (entry.isDirectory()) {
        result.dirs += 1;
        stack.push(full);
        continue;
      }
      if (!entry.isFile()) continue;
      let fileStat;
      try {
        fileStat = fs.statSync(full);
      } catch (_) {
        continue;
      }
      result.files += 1;
      result.bytes += fileStat.size;
      if (result.sample.length < 5) {
        result.sample.push(path.relative(absolute, full));
      }
      if (result.files > MAX_FILES) {
        result.errors.push("File limit reached; the copy would be truncated.");
        return result;
      }
    }
  }
  return result;
}

function inspectAreas(root, scopes = ["data", "skills"]) {
  const wanted = new Set((scopes || []).filter((scope) => SCOPES.includes(scope)));
  return AREAS.filter((area) => wanted.has(area.scope)).map((area) => {
    const tree = inspectTree(path.join(root, area.dir));
    return {
      key: area.key,
      scope: area.scope,
      dir: area.dir,
      label: area.label,
      exists: tree.exists,
      files: tree.files,
      bytes: tree.bytes,
      sizeGb: round(tree.bytes / (1024 ** 3), 2),
      error: tree.errors[0] || "",
    };
  });
}

function freeBytes(target) {
  try {
    // statfs is available on every platform Node supports since 18.15.
    const stats = fs.statfsSync(target);
    return Number(stats.bavail) * Number(stats.bsize);
  } catch (_) {
    return null;
  }
}

/**
 * Build (but do not run) a migration. Throws a readable error when the target is
 * unusable, so the UI can show the reason before copying anything.
 */
function planMigration({ root, target, scopes = ["data", "skills"], now = () => Date.now() } = {}) {
  const source = path.resolve(String(root || ""));
  const targetPath = path.resolve(String(target || ""));
  if (!target) throw new Error("Choose a destination folder (for example E:\\Studio or /media/usb/Studio).");
  if (targetPath === source) throw new Error("The destination is the current studio folder. Pick another drive.");
  if (isInside(source, targetPath)) throw new Error("The destination cannot be inside the studio folder — that would copy the copy.");
  if (isInside(targetPath, source)) throw new Error("The destination contains the studio folder. Pick a folder on another drive.");

  let targetExists = false;
  try {
    targetExists = fs.statSync(targetPath).isDirectory();
  } catch (_) {
    targetExists = false;
  }
  if (!targetExists) {
    const parent = path.dirname(targetPath);
    try {
      if (!fs.statSync(parent).isDirectory()) throw new Error("not a directory");
    } catch (_) {
      throw new Error(`The destination folder does not exist and its parent (${parent}) is missing too.`);
    }
  } else {
    try {
      fs.accessSync(targetPath, fs.constants.W_OK);
    } catch (_) {
      throw new Error("The destination folder is not writable. Check the drive's permissions.");
    }
  }

  const areas = inspectAreas(source, scopes).filter((area) => area.exists);
  if (!areas.length) throw new Error("Nothing to copy: none of the selected folders exist yet.");
  const bytes = areas.reduce((sum, area) => sum + area.bytes, 0);
  const files = areas.reduce((sum, area) => sum + area.files, 0);
  const free = freeBytes(targetExists ? targetPath : path.dirname(targetPath));
  const required = Math.round(bytes * 1.02) + 8 * 1024 * 1024;
  const existingManifest = readManifest(targetPath);
  const occupied = targetExists && existingManifest;

  return {
    source,
    target: targetPath,
    targetExists,
    createTarget: !targetExists,
    scopes,
    areas,
    files,
    bytes,
    sizeGb: round(bytes / (1024 ** 3), 2),
    freeBytes: free,
    requiredBytes: required,
    enoughSpace: free === null ? null : free >= required,
    willOverwrite: Boolean(occupied),
    previousMigration: occupied ? { finishedAt: existingManifest.finishedAt || null, files: existingManifest.files || 0 } : null,
    warnings: [
      ...(free === null ? ["Free space on the destination could not be read."] : []),
      ...(free !== null && free < required ? ["Not enough free space on the destination."] : []),
      ...(occupied ? ["The destination already holds a studio backup; files with the same name will be replaced."] : []),
    ],
  };
}

function readManifest(target) {
  try {
    return JSON.parse(fs.readFileSync(path.join(target, MANIFEST_NAME), "utf8"));
  } catch (_) {
    return null;
  }
}

function* walkFiles(root) {
  const stack = [root];
  while (stack.length) {
    const current = stack.pop();
    let entries;
    try {
      entries = fs.readdirSync(current, { withFileTypes: true });
    } catch (_) {
      continue;
    }
    for (const entry of entries) {
      const full = path.join(current, entry.name);
      if (entry.isSymbolicLink()) continue;
      if (entry.isDirectory()) stack.push(full);
      else if (entry.isFile()) yield full;
    }
  }
}

/**
 * Copy the planned folders. `onProgress` receives a snapshot at most every
 * 400 ms / 25 files; `shouldCancel` is polled between files.
 */
async function runMigration(plan, { onProgress = () => {}, shouldCancel = () => false, now = () => Date.now() } = {}) {
  const startedAt = now();
  const startedIso = new Date(startedAt).toISOString();
  const targetRoot = path.resolve(plan.target);
  const sourceRoot = path.resolve(plan.source);

  if (!plan.targetExists) fs.mkdirSync(targetRoot, { recursive: true });

  const progress = {
    active: true,
    phase: "Preparing",
    files: 0,
    bytes: 0,
    totalFiles: plan.files,
    totalBytes: plan.bytes,
    current: "",
    percent: 0,
    startedAt: startedIso,
    error: "",
    cancelled: false,
  };
  let lastEmit = 0;
  const emit = (force = false) => {
    const timestamp = now();
    if (!force && timestamp - lastEmit < PROGRESS_EVERY_MS) return;
    lastEmit = timestamp;
    progress.percent = progress.totalBytes > 0
      ? Math.min(100, Math.round((progress.bytes / progress.totalBytes) * 100))
      : (progress.totalFiles > 0 ? Math.min(100, Math.round((progress.files / progress.totalFiles) * 100)) : 0);
    onProgress({ ...progress });
  };

  const copied = [];
  const failures = [];
  let cancelled = false;

  try {
    for (const area of plan.areas) {
      if (cancelled) break;
      progress.phase = `Copying ${area.label}`;
      emit(true);
      const sourceDir = path.join(sourceRoot, area.dir);
      for (const file of walkFiles(sourceDir)) {
        if (shouldCancel()) { cancelled = true; break; }
        const relative = path.relative(sourceDir, file);
        const destination = path.join(targetRoot, area.dir, relative);
        if (!isInside(targetRoot, destination)) {
          failures.push(`${file}: refused (outside destination)`);
          continue;
        }
        let size = 0;
        try {
          size = fs.statSync(file).size;
          fs.mkdirSync(path.dirname(destination), { recursive: true });
          fs.copyFileSync(file, destination);
          // copyFileSync does not preserve the mtime; keep it so the gallery
          // sorts the same way on the new stick.
          const stat = fs.statSync(file);
          try { fs.utimesSync(destination, stat.atime, stat.mtime); } catch (_) {}
        } catch (err) {
          failures.push(`${path.relative(sourceRoot, file)}: ${err.message}`);
          continue;
        }
        progress.files += 1;
        progress.bytes += size;
        progress.current = path.relative(sourceRoot, file);
        emit(progress.files % PROGRESS_EVERY_FILES === 0);
      }
      if (cancelled) break;
      copied.push({ key: area.key, dir: area.dir, files: area.files, bytes: area.bytes });
    }
  } catch (err) {
    progress.error = err.message || String(err);
  }

  progress.active = false;
  progress.cancelled = cancelled;
  progress.phase = cancelled ? "Cancelled" : (progress.error ? "Failed" : "Finished");
  const finishedAt = new Date(now()).toISOString();
  const summary = {
    version: MIGRATION_VERSION,
    finishedAt,
    startedAt: startedIso,
    durationMs: now() - startedAt,
    source: sourceRoot,
    target: targetRoot,
    scopes: plan.scopes,
    files: progress.files,
    bytes: progress.bytes,
    totalFiles: plan.totalFiles,
    totalBytes: plan.totalBytes,
    areas: copied,
    failures: failures.slice(0, 200),
    failureCount: failures.length,
    cancelled,
    complete: !cancelled && !progress.error && failures.length === 0,
  };
  try {
    fs.writeFileSync(path.join(targetRoot, MANIFEST_NAME), `${JSON.stringify(summary, null, 2)}\n`, "utf8");
  } catch (err) {
    summary.manifestError = err.message;
  }
  progress.percent = cancelled ? progress.percent : 100;
  // The final progress event carries the summary, so a client polling status
  // never sees "inactive" for a moment without a result attached.
  progress.summary = summary;
  emit(true);
  return { summary, progress };
}

/**
 * Re-walk the destination and compare it with the manifest. Used by the UI's
 * "Verify" button, and after a copy, so "complete" is never just a claim.
 */
function verifyMigration(target) {
  const manifest = readManifest(target);
  if (!manifest) return { ok: false, verified: false, error: "No migration manifest found in this folder." };
  let files = 0;
  let bytes = 0;
  for (const area of manifest.areas || []) {
    const tree = inspectTree(path.join(target, area.dir));
    files += tree.files;
    bytes += tree.bytes;
  }
  const matches = files >= (manifest.files || 0) && bytes >= (manifest.bytes || 0) * 0.995;
  return {
    ok: matches,
    verified: matches,
    expected: { files: manifest.files || 0, bytes: manifest.bytes || 0 },
    found: { files, bytes, sizeGb: round(bytes / (1024 ** 3), 2) },
    finishedAt: manifest.finishedAt || null,
    complete: manifest.complete === true,
    error: matches ? "" : "The destination is missing files listed in the migration manifest.",
  };
}

module.exports = {
  MIGRATION_VERSION,
  MANIFEST_NAME,
  AREAS,
  SCOPES,
  inspectTree,
  inspectAreas,
  planMigration,
  runMigration,
  verifyMigration,
  readManifest,
  isInside,
};
