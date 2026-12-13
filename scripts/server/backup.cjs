/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

// backup.cjs — portable backup / restore for the studio workspace.
//
// Produces a plain gzip-compressed POSIX (ustar) tar archive with no external
// dependency, so a backup can be created and restored on any machine that can
// run the studio. Only lightweight workspace data is archived (settings,
// histories, generated media) — model weights and backend binaries are never
// included, because they are large and can be re-downloaded.

const fs = require("fs");
const path = require("path");
const zlib = require("zlib");

const BACKUP_FORMAT = "uncensored-ai-studio-backup";
const BACKUP_VERSION = 1;
const MANIFEST_NAME = "backup-manifest.json";

const BLOCK = 512;
const MAX_ENTRIES = 50000;
const MAX_FILE_BYTES = 512 * 1024 * 1024; // 512 MB per archived file
const MAX_TOTAL_BYTES = 2 * 1024 * 1024 * 1024; // 2 GB uncompressed
// The archive is built in memory, so an export is capped well below that.
const MAX_EXPORT_BYTES = 512 * 1024 * 1024;

// Workspace folders that may be archived / restored. `scopes` says which backup
// scope includes the area; `restore` says whether an archive may write to it.
const AREAS = [
  { key: "config", dir: "app/config", label: "Settings, plugins & model history", scopes: ["config", "workspace", "everything"], restore: true },
  { key: "chatHistory", dir: "app/chat-history", label: "Chat conversations", scopes: ["config", "workspace", "everything"], restore: true },
  { key: "outputs", dir: "app/outputs", label: "Generated images & metadata", scopes: ["workspace"], restore: true },
  { key: "transcriptions", dir: "app/transcriptions", label: "Speech transcriptions", scopes: ["workspace"], restore: true },
  { key: "ttsOutputs", dir: "app/tts-outputs", label: "Text-to-speech audio", scopes: ["workspace"], restore: true },
  { key: "videos", dir: "app/videos", label: "Generated videos", scopes: ["workspace"], restore: true },
];

const SCOPES = ["config", "workspace", "everything"];
const UI_SETTINGS_ENTRY = "app/config/ui-settings.json";

// The model files themselves stay on the stick, but the new copy must know
// what to download again. Only names, sizes and dates travel.
function listModels(projectRoot, dirs = ["app/llm-models", "app/models"]) {
  const models = [];
  for (const dir of dirs) {
    const root = path.join(projectRoot, dir);
    let dirents;
    try {
      dirents = fs.readdirSync(root, { withFileTypes: true });
    } catch (_) {
      continue;
    }
    for (const dirent of dirents) {
      if (!dirent.isFile() || dirent.name.startsWith(".")) continue;
      if (!/\.(gguf|safetensors|onnx|bin)$/i.test(dirent.name)) continue;
      try {
        const info = fs.statSync(path.join(root, dirent.name));
        models.push({
          name: dirent.name,
          folder: dir.startsWith("app/") ? dir.slice(4) : dir,
          sizeBytes: info.size,
          modifiedAt: info.mtime.toISOString(),
        });
      } catch (_) {}
    }
  }
  return models.sort((a, b) => a.folder.localeCompare(b.folder) || a.name.localeCompare(b.name));
}

// ── tar helpers ──────────────────────────────────────────────────────────────

function octal(value, width) {
  const text = Math.max(0, Math.floor(Number(value) || 0)).toString(8);
  return `${"0".repeat(Math.max(0, width - 1 - text.length))}${text}\0`;
}

function parseOctal(buffer) {
  const text = buffer.toString("ascii").replace(/\0.*$/, "").trim();
  if (!text) return 0;
  const value = parseInt(text, 8);
  return Number.isFinite(value) ? value : 0;
}

function writeString(buffer, value, offset, length) {
  const text = String(value || "");
  const bytes = Buffer.from(text, "utf8");
  bytes.copy(buffer, offset, 0, Math.min(bytes.length, length));
}

function readString(buffer, offset, length) {
  const slice = buffer.subarray(offset, offset + length);
  const end = slice.indexOf(0);
  return slice.subarray(0, end === -1 ? slice.length : end).toString("utf8");
}

function tarChecksum(header) {
  let sum = 0;
  for (let i = 0; i < BLOCK; i += 1) {
    sum += i >= 148 && i < 156 ? 32 : header[i];
  }
  return sum;
}

function splitTarPath(name) {
  if (Buffer.byteLength(name, "utf8") <= 100) return { name, prefix: "" };
  const parts = name.split("/");
  for (let i = parts.length - 1; i > 0; i -= 1) {
    const prefix = parts.slice(0, i).join("/");
    const rest = parts.slice(i).join("/");
    if (Buffer.byteLength(rest, "utf8") <= 100 && Buffer.byteLength(prefix, "utf8") <= 155) {
      return { name: rest, prefix };
    }
  }
  throw new Error(`Archive path is too long: ${name}`);
}

function createTar(entries) {
  const chunks = [];
  for (const entry of entries) {
    const data = Buffer.isBuffer(entry.data) ? entry.data : Buffer.from(entry.data || "");
    const { name, prefix } = splitTarPath(entry.name);
    const header = Buffer.alloc(BLOCK, 0);
    writeString(header, name, 0, 100);
    header.write(octal(entry.mode || 0o644, 8), 100, 8, "ascii");
    header.write(octal(0, 8), 108, 8, "ascii");
    header.write(octal(0, 8), 116, 8, "ascii");
    header.write(octal(data.length, 12), 124, 12, "ascii");
    header.write(octal(Math.floor((entry.mtime || Date.now()) / 1000), 12), 136, 12, "ascii");
    header.write("        ", 148, 8, "ascii");
    header.write(entry.type || "0", 156, 1, "ascii");
    writeString(header, "ustar\0", 257, 6);
    writeString(header, "00", 263, 2);
    writeString(header, "studio", 265, 32);
    writeString(header, "studio", 297, 32);
    if (prefix) writeString(header, prefix, 345, 155);
    const checksum = tarChecksum(header).toString(8).padStart(6, "0");
    header.write(`${checksum}\0 `, 148, 8, "ascii");
    chunks.push(header, data);
    const padding = (BLOCK - (data.length % BLOCK)) % BLOCK;
    if (padding > 0) chunks.push(Buffer.alloc(padding, 0));
  }
  chunks.push(Buffer.alloc(BLOCK * 2, 0));
  return Buffer.concat(chunks);
}

function readTar(buffer) {
  const entries = [];
  let offset = 0;
  while (offset + BLOCK <= buffer.length) {
    const header = buffer.subarray(offset, offset + BLOCK);
    if (header.every((byte) => byte === 0)) break;
    const expected = parseOctal(header.subarray(148, 156));
    if (expected !== tarChecksum(header)) {
      throw new Error("Backup archive is corrupted (tar checksum mismatch).");
    }
    const size = parseOctal(header.subarray(124, 136));
    if (size > MAX_FILE_BYTES) {
      throw new Error("Backup archive contains a file that is too large.");
    }
    const type = String.fromCharCode(header[156] || 48);
    const name = readString(header, 0, 100);
    const prefix = readString(header, 345, 155);
    const dataStart = offset + BLOCK;
    if (dataStart + size > buffer.length) {
      throw new Error("Backup archive is truncated.");
    }
    entries.push({
      name: prefix ? `${prefix}/${name}` : name,
      type,
      data: buffer.subarray(dataStart, dataStart + size),
    });
    offset = dataStart + size + ((BLOCK - (size % BLOCK)) % BLOCK);
    if (entries.length > MAX_ENTRIES) {
      throw new Error("Backup archive contains too many files.");
    }
  }
  return entries;
}

// ── workspace walking ────────────────────────────────────────────────────────

function toPosix(value) {
  return value.split(path.sep).join("/");
}

function isArchiveSafeFile(name) {
  if (!name || name.startsWith(".")) return false;
  if (/\.(tmp|part|download)$/i.test(name)) return false;
  if (/\.restore-tmp$/i.test(name)) return false;
  return true;
}

function walkDir(rootDir, relDir, files, stats) {
  let dirents;
  try {
    dirents = fs.readdirSync(path.join(rootDir, relDir), { withFileTypes: true });
  } catch (_) {
    return;
  }
  for (const dirent of dirents) {
    const relPath = `${relDir}/${dirent.name}`;
    if (dirent.isSymbolicLink()) continue;
    if (dirent.isDirectory()) {
      walkDir(rootDir, relPath, files, stats);
      continue;
    }
    if (!dirent.isFile() || !isArchiveSafeFile(dirent.name)) continue;
    let info;
    try {
      info = fs.statSync(path.join(rootDir, relPath));
    } catch (_) {
      continue;
    }
    if (info.size > MAX_FILE_BYTES) {
      stats.skipped.push({ path: toPosix(relPath), reason: "File is larger than 512 MB" });
      continue;
    }
    if (stats.totalBytes + info.size > MAX_TOTAL_BYTES) {
      stats.skipped.push({ path: toPosix(relPath), reason: "Backup is larger than 2 GB" });
      continue;
    }
    stats.totalBytes += info.size;
    files.push({ path: toPosix(relPath), size: info.size, mtime: info.mtimeMs });
  }
}

function areaBytes(projectRoot, area) {
  const files = [];
  const stats = { totalBytes: 0, skipped: [] };
  walkDir(projectRoot, area.dir, files, stats);
  return {
    key: area.key,
    dir: area.dir,
    label: area.label,
    fileCount: files.length,
    sizeBytes: stats.totalBytes,
  };
}

// ── public API ───────────────────────────────────────────────────────────────

function getBackupOverview(projectRoot, options = {}) {
  const availableAreas = Array.isArray(options.areas) ? options.areas : AREAS;
  const configOnly = availableAreas.filter((area) => area.scopes.includes("config"));
  const workspace = availableAreas.filter((area) => area.scopes.includes("workspace"));
  const summarize = (areas) => {
    const details = areas.map((area) => areaBytes(projectRoot, area));
    return {
      fileCount: details.reduce((sum, item) => sum + item.fileCount, 0),
      sizeBytes: details.reduce((sum, item) => sum + item.sizeBytes, 0),
      areas: details,
    };
  };
  const everything = availableAreas.filter((area) => area.scopes.includes("everything"));
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    scopes: [
      { id: "everything", label: "Everything for a new copy", description: "Conversations, settings, interface preferences and the model list in one file. Model weights are listed, not included.", ...summarize([...everything]), modelCount: listModels(projectRoot, options.modelDirs).length },
      { id: "config", label: "Settings only", description: "Settings, plugins, model history and chat conversations.", ...summarize(configOnly) },
      { id: "workspace", label: "Settings + generated media", description: "Adds images, transcriptions, TTS audio and videos. Model weights are never included.", ...summarize(workspace) },
    ],
  };
}

function createBackup(projectRoot, options = {}) {
  const scope = SCOPES.includes(options.scope) ? options.scope : "config";
  const availableAreas = Array.isArray(options.areas) ? options.areas : AREAS;
  const areas = availableAreas.filter((area) => area.scopes.includes(scope));
  const collected = [];
  const stats = { totalBytes: 0, skipped: [] };
  const uiSettings = options.uiSettings && typeof options.uiSettings === "object" ? options.uiSettings : null;
  for (const area of areas) {
    walkDir(projectRoot, area.dir, collected, stats);
  }
  // A live settings snapshot replaces the older copy on the stick.
  const files = uiSettings ? collected.filter((file) => file.path !== UI_SETTINGS_ENTRY) : collected;
  if (stats.totalBytes > MAX_EXPORT_BYTES) {
    throw new Error(
      `This backup would be ${Math.round(stats.totalBytes / (1024 * 1024))} MB, over the ${Math.round(MAX_EXPORT_BYTES / (1024 * 1024))} MB export limit. Use the settings-only backup, or move some generated media out of app/outputs and app/videos first.`,
    );
  }
  files.sort((a, b) => a.path.localeCompare(b.path));

  const manifest = {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    scope,
    createdAt: new Date(options.now || Date.now()).toISOString(),
    app: "Uncensored AI Studio",
    host: { platform: process.platform, arch: process.arch, node: process.version },
    areas: areas.map((area) => area.key),
    fileCount: files.length + (uiSettings ? 1 : 0),
    totalBytes: stats.totalBytes + (uiSettings ? Buffer.byteLength(JSON.stringify(uiSettings), "utf8") : 0),
    skipped: stats.skipped,
    models: scope === "everything" ? listModels(projectRoot, options.modelDirs) : [],
    uiSettingsIncluded: Boolean(uiSettings),
  };

  const entries = [{ name: MANIFEST_NAME, data: Buffer.from(JSON.stringify(manifest, null, 2), "utf8"), mode: 0o600 }];
  if (uiSettings) {
    entries.push({
      name: UI_SETTINGS_ENTRY,
      data: Buffer.from(JSON.stringify(uiSettings, null, 2), "utf8"),
      mode: 0o600,
    });
  }
  for (const file of files) {
    try {
      const data = fs.readFileSync(path.join(projectRoot, file.path));
      entries.push({ name: file.path, data, mtime: file.mtime });
    } catch (_) {
      manifest.skipped.push({ path: file.path, reason: "Could not be read" });
    }
  }

  const archive = zlib.gzipSync(createTar(entries), { level: 9 });
  const stamp = manifest.createdAt.replace(/[:.]/g, "-").replace("T", "_").slice(0, 19);
  return {
    buffer: archive,
    manifest,
    filename: `ai-studio-backup-${scope}-${stamp}.tar.gz`,
    fileCount: manifest.fileCount,
    totalBytes: manifest.totalBytes,
    archiveBytes: archive.length,
  };
}

function normalizeEntryPath(name) {
  const normalized = path.posix.normalize(String(name || "").replace(/\\/g, "/"));
  if (!normalized || normalized === "." || normalized.startsWith("/") || normalized.startsWith("../") || normalized.includes("\0")) {
    return null;
  }
  if (normalized.split("/").includes("..")) return null;
  return normalized;
}

function restoreAreaFor(entryPath, areas = AREAS) {
  return areas.find((area) => area.restore && entryPath.startsWith(`${area.dir}/`)) || null;
}

function parseArchive(input) {
  const raw = Buffer.isBuffer(input) ? input : Buffer.from(input || []);
  if (raw.length === 0) throw new Error("Backup file is empty.");
  const isGzip = raw.length > 2 && raw[0] === 0x1f && raw[1] === 0x8b;
  let tarBuffer;
  try {
    tarBuffer = isGzip ? zlib.gunzipSync(raw, { maxOutputLength: MAX_TOTAL_BYTES }) : raw;
  } catch (_) {
    throw new Error("Backup archive is corrupted or incomplete. Download or copy the backup file again.");
  }
  const entries = readTar(tarBuffer);
  const manifestEntry = entries.find((entry) => entry.name === MANIFEST_NAME);
  if (!manifestEntry) {
    throw new Error("This file is not an AI Studio backup (missing manifest).");
  }
  let manifest;
  try {
    manifest = JSON.parse(manifestEntry.data.toString("utf8"));
  } catch (_) {
    throw new Error("Backup manifest is not valid JSON.");
  }
  if (manifest.format !== BACKUP_FORMAT) {
    throw new Error("This file is not an AI Studio backup.");
  }
  if (Number(manifest.version) > BACKUP_VERSION) {
    throw new Error("This backup was created by a newer version of the studio.");
  }
  return { entries, manifest };
}

function inspectBackup(input, options = {}) {
  const areas = Array.isArray(options.areas) ? options.areas : AREAS;
  const { entries, manifest } = parseArchive(input);
  const files = [];
  const ignored = [];
  let totalBytes = 0;
  for (const entry of entries) {
    if (entry.name === MANIFEST_NAME) continue;
    const entryPath = normalizeEntryPath(entry.name);
    const area = entryPath ? restoreAreaFor(entryPath, areas) : null;
    if (!entryPath || !area || (entry.type !== "0" && entry.type !== "\0")) {
      ignored.push(entry.name);
      continue;
    }
    totalBytes += entry.data.length;
    files.push({ path: entryPath, area: area.key, sizeBytes: entry.data.length });
  }
  return {
    manifest,
    files,
    ignored,
    fileCount: files.length,
    totalBytes,
    areas: [...new Set(files.map((file) => file.area))],
    models: Array.isArray(manifest.models) ? manifest.models : [],
    uiSettingsIncluded: files.some((file) => file.path === UI_SETTINGS_ENTRY),
  };
}

function restoreBackup(projectRoot, input, options = {}) {
  const dryRun = options.dryRun === true;
  const areas = Array.isArray(options.areas) ? options.areas : AREAS;
  const { entries, manifest } = parseArchive(input);
  const restored = [];
  const ignored = [];
  let skippedBytes = 0;
  let restoredUiSettings = null;
  const uiEntry = entries.find((entry) => normalizeEntryPath(entry.name) === UI_SETTINGS_ENTRY);
  if (uiEntry) {
    try {
      restoredUiSettings = JSON.parse(uiEntry.data.toString("utf8"));
    } catch (_) {
      restoredUiSettings = null;
    }
  }

  if (!dryRun) {
    for (const area of areas) {
      if (!area.restore) continue;
      try { fs.mkdirSync(path.join(projectRoot, area.dir), { recursive: true }); } catch (_) {}
    }
  }

  for (const entry of entries) {
    if (entry.name === MANIFEST_NAME) continue;
    const entryPath = normalizeEntryPath(entry.name);
    const area = entryPath ? restoreAreaFor(entryPath, areas) : null;
    if (!entryPath || !area || (entry.type !== "0" && entry.type !== "\0")) {
      ignored.push(entry.name);
      continue;
    }
    const absolute = path.resolve(projectRoot, entryPath);
    const areaRoot = path.resolve(projectRoot, area.dir);
    if (!absolute.startsWith(areaRoot + path.sep)) {
      ignored.push(entry.name);
      continue;
    }
    if (dryRun) {
      restored.push({ path: entryPath, area: area.key, sizeBytes: entry.data.length });
      continue;
    }
    try {
      fs.mkdirSync(path.dirname(absolute), { recursive: true });
      const temp = `${absolute}.restore-tmp`;
      fs.writeFileSync(temp, entry.data);
      fs.renameSync(temp, absolute);
      restored.push({ path: entryPath, area: area.key, sizeBytes: entry.data.length });
    } catch (err) {
      skippedBytes += entry.data.length;
      ignored.push(`${entry.name} (${err.message})`);
    }
  }

  return {
    ok: true,
    dryRun,
    restoredCount: restored.length,
    restoredBytes: restored.reduce((sum, file) => sum + file.sizeBytes, 0),
    skippedCount: ignored.length,
    skippedBytes,
    areas: [...new Set(restored.map((file) => file.area))],
    uiSettings: restoredUiSettings,
    models: Array.isArray(manifest.models) ? manifest.models : [],
    manifest,
  };
}

module.exports = {
  BACKUP_FORMAT,
  BACKUP_VERSION,
  AREAS,
  SCOPES,
  createBackup,
  listModels,
  restoreBackup,
  inspectBackup,
  getBackupOverview,
  // exported for tests
  createTar,
  readTar,
};
