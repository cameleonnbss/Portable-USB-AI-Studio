/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * auto-backup.cjs — one backup per day, the newest three kept.
 *
 * The automatic backup covers settings and conversations, not model weights or
 * generated media: it must stay small enough to run every day on a USB key.
 * Old automatic backups are deleted after each new one, so the folder never
 * grows past three files.
 */

const fs = require("fs");
const path = require("path");

const AUTO_BACKUP_DIR = path.join("app", "backups", "auto");
const AUTO_BACKUP_PREFIX = "ai-studio-auto-";
const AUTO_BACKUP_KEEP = 3;
const AUTO_BACKUP_SUFFIX = ".tar.gz";
const DAY_MS = 24 * 60 * 60 * 1000;

function backupDir(projectRoot) {
  return path.join(projectRoot, AUTO_BACKUP_DIR);
}

function dayStamp(date) {
  return new Date(date).toISOString().slice(0, 10);
}

function fileForDay(date) {
  return `${AUTO_BACKUP_PREFIX}${dayStamp(date)}${AUTO_BACKUP_SUFFIX}`;
}

function listAutoBackups(projectRoot) {
  const dir = backupDir(projectRoot);
  let names;
  try {
    names = fs.readdirSync(dir);
  } catch (_) {
    return [];
  }
  return names
    .filter((name) => name.startsWith(AUTO_BACKUP_PREFIX) && name.endsWith(AUTO_BACKUP_SUFFIX))
    .sort()
    .reverse()
    .map((name) => {
      const info = fs.statSync(path.join(dir, name));
      return {
        filename: name,
        day: name.slice(AUTO_BACKUP_PREFIX.length, -AUTO_BACKUP_SUFFIX.length),
        sizeBytes: info.size,
        createdAt: info.mtime.toISOString(),
      };
    });
}

function pruneAutoBackups(projectRoot, keep = AUTO_BACKUP_KEEP) {
  const files = listAutoBackups(projectRoot);
  const removed = [];
  for (const file of files.slice(keep)) {
    try {
      fs.unlinkSync(path.join(backupDir(projectRoot), file.filename));
      removed.push(file.filename);
    } catch (_) {}
  }
  return removed;
}

/**
 * Create today's backup unless it already exists, then keep the newest three
 * days. Safe to call on every start and every hour.
 *
 * @param {string} projectRoot
 * @param {object} options
 * @param {Date|number|string} [options.now]
 * @param {Array} [options.areas] backup areas (profile folders)
 * @param {string[]} [options.modelDirs]
 * @param {object} [options.uiSettings]
 * @param {Function} [options.createBackup] injected for tests
 */
function runDailyBackup(projectRoot, options = {}) {
  const { createBackup } = require("./backup.cjs");
  const live = typeof options.getOptions === "function"
    ? { ...options, ...options.getOptions() }
    : options;
  const now = live.now ? new Date(live.now) : new Date();
  const dir = backupDir(projectRoot);
  const filename = fileForDay(now);
  const target = path.join(dir, filename);
  fs.mkdirSync(dir, { recursive: true });

  if (fs.existsSync(target)) {
    return {
      created: false,
      filename,
      day: dayStamp(now),
      removed: [],
      kept: listAutoBackups(projectRoot),
    };
  }

  const build = typeof live.createBackup === "function" ? live.createBackup : createBackup;
  const archive = build(projectRoot, {
    scope: "config",
    areas: live.areas,
    modelDirs: live.modelDirs,
    uiSettings: live.uiSettings,
    now,
  });
  const temp = `${target}.tmp`;
  fs.writeFileSync(temp, archive.buffer);
  fs.renameSync(temp, target);

  const removed = pruneAutoBackups(projectRoot, live.keep || AUTO_BACKUP_KEEP);
  return {
    created: true,
    filename,
    day: dayStamp(now),
    fileCount: archive.fileCount,
    archiveBytes: archive.archiveBytes,
    removed,
    kept: listAutoBackups(projectRoot),
  };
}

/**
 * Run once after start, then check every hour. Each check is cheap: an
 * existing file for today is not rewritten. Timers never keep the process
 * alive on their own.
 */
function startDailyBackup(projectRoot, options = {}) {
  const run = () => {
    try {
      const result = runDailyBackup(projectRoot, options);
      if (result.created) {
        console.log(`  [backup] Daily backup written: ${result.filename} (${result.fileCount} file(s), kept ${result.kept.length}).`);
      }
      if (result.removed.length) {
        console.log(`  [backup] Removed old automatic backup(s): ${result.removed.join(", ")}`);
      }
      return result;
    } catch (err) {
      console.error("  [backup] Automatic backup failed:", err.message || err);
      return null;
    }
  };
  const timer = setTimeout(run, Math.max(0, Number(options.initialDelayMs) || 4000));
  timer.unref?.();
  const interval = setInterval(run, DAY_MS / 24);
  interval.unref?.();
  return { timer, interval, run };
}

/** Put one automatic backup back. The filename is checked against the exact
 * pattern and must already be in app/backups/auto, so a request can never read
 * another folder on the disk. */
function restoreAutoBackup(projectRoot, filename, options = {}) {
  const { restoreBackup } = require("./backup.cjs");
  const safe = path.basename(String(filename || ""));
  if (!new RegExp(`^${AUTO_BACKUP_PREFIX}\\d{4}-\\d{2}-\\d{2}\\.tar\\.gz$`).test(safe)) {
    throw new Error("Choose an automatic backup from the list.");
  }
  const file = path.join(backupDir(projectRoot), safe);
  if (!fs.existsSync(file)) throw new Error("That automatic backup no longer exists.");
  return {
    filename: safe,
    ...restoreBackup(projectRoot, fs.readFileSync(file), {
      areas: options.areas,
      dryRun: options.dryRun === true,
    }),
  };
}

function getAutoBackupStatus(projectRoot) {
  return {
    enabled: true,
    folder: AUTO_BACKUP_DIR.split(path.sep).join("/"),
    keep: AUTO_BACKUP_KEEP,
    backups: listAutoBackups(projectRoot),
  };
}

module.exports = {
  AUTO_BACKUP_DIR,
  AUTO_BACKUP_PREFIX,
  AUTO_BACKUP_KEEP,
  AUTO_BACKUP_SUFFIX,
  dayStamp,
  fileForDay,
  listAutoBackups,
  pruneAutoBackups,
  runDailyBackup,
  startDailyBackup,
  restoreAutoBackup,
  getAutoBackupStatus,
};
