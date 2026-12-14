/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * Disk preflight checks for model downloads. The numbers are computed before
 * the first byte is written, and the same rule is checked again when the server
 * reports the real Content-Length. A download must never fill the USB key and
 * leave the studio unable to save a conversation or a setting.
 */

"use strict";

const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");

const DEFAULT_HEADROOM_BYTES = 64 * 1024 * 1024;
// A USB key needs room for the next conversation, backup and setting, not only
// for the model that is downloading. Below 2 GB the studio warns; below
// 512 MB it says the key is almost full.
const LOW_SPACE_BYTES = 2 * 1024 ** 3;
const CRITICAL_SPACE_BYTES = 512 * 1024 * 1024;

// pkg 5.8.1 embeds Node 18.5, which does not have fs.statfsSync (added in
// 18.15). The executable must still show free space, so fall back to `df` on
// Linux/macOS and DriveInfo on Windows. The answer is cached for five seconds:
// Settings and the download preflight can call it in the same second.
const SPACE_CACHE_MS = 5000;
const spaceCache = new Map();

function posixDiskSpace(target) {
  // POSIX -P gives a stable 6-column layout: filesystem, 1024-blocks, used,
  // available, capacity, mount point.
  const result = spawnSync("df", ["-Pk", target], { encoding: "utf8", timeout: 5000 });
  if (result.status !== 0 || !result.stdout) return null;
  const lines = result.stdout.trim().split(/\r?\n/);
  const columns = (lines[lines.length - 1] || "").trim().split(/\s+/);
  if (columns.length < 4) return null;
  const total = Number(columns[1]) * 1024;
  const free = Number(columns[3]) * 1024;
  if (!Number.isFinite(total) || !Number.isFinite(free) || total <= 0 || free < 0) return null;
  return { free, total };
}

function windowsDiskSpace(target) {
  const drive = path.parse(path.resolve(target)).root.replace(/'/g, "''");
  const script = `$d = New-Object System.IO.DriveInfo('${drive}'); Write-Output ($d.AvailableFreeSpace.ToString() + '|' + $d.TotalSize.ToString())`;
  const result = spawnSync("powershell", ["-NoProfile", "-NonInteractive", "-Command", script], {
    encoding: "utf8",
    timeout: 8000,
    windowsHide: true,
  });
  if (result.status !== 0 || !result.stdout) return null;
  const [free, total] = result.stdout.trim().split("|").map(Number);
  if (!Number.isFinite(free) || !Number.isFinite(total) || total <= 0 || free < 0) return null;
  return { free, total };
}

/** Free and total bytes, or null when the platform cannot answer. */
function systemDiskSpace(target, { fresh = false } = {}) {
  const key = String(target || ".");
  const cached = spaceCache.get(key);
  if (!fresh && cached && Date.now() - cached.at < SPACE_CACHE_MS) return cached.value;
  let value = null;
  try {
    if (typeof fs.statfsSync === "function") {
      const stats = fs.statfsSync(target);
      const total = Number(stats.blocks) * Number(stats.bsize);
      const free = Number(stats.bavail) * Number(stats.bsize);
      if (Number.isFinite(total) && total > 0 && Number.isFinite(free) && free >= 0) value = { free, total };
    } else {
      value = process.platform === "win32" ? windowsDiskSpace(target) : posixDiskSpace(target);
    }
  } catch (_) {
    value = null;
  }
  spaceCache.set(key, { at: Date.now(), value });
  return value;
}

/** What Settings and the install report show: free, total and used bytes. */
function diskSpaceFor(target) {
  const space = systemDiskSpace(target);
  if (!space) return { freeBytes: null, totalBytes: null, usedBytes: null };
  return {
    freeBytes: Math.max(0, space.free),
    totalBytes: Math.max(0, space.total),
    usedBytes: Math.max(0, space.total - space.free),
  };
}

function formatDiskBytes(bytes) {
  const value = Math.max(0, Number(bytes) || 0);
  if (value <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const index = Math.min(units.length - 1, Math.floor(Math.log(value) / Math.log(1024)));
  return `${(value / (1024 ** index)).toFixed(index === 0 ? 0 : 1)} ${units[index]}`;
}

/**
 * Compare the remaining file bytes plus headroom with the free space.
 * `fileBytes` is the complete file size; `existingBytes` is the `.part` size.
 */
function planDownloadSpace({
  fileBytes,
  existingBytes = 0,
  freeBytes,
  headroomBytes = DEFAULT_HEADROOM_BYTES,
}) {
  const total = Math.max(0, Number(fileBytes) || 0);
  const existing = Math.max(0, Number(existingBytes) || 0);
  const headroom = Math.max(0, Number(headroomBytes) || 0);
  const free = Math.max(0, Number(freeBytes) || 0);
  const remainingBytes = Math.max(0, total - existing);
  const neededBytes = remainingBytes + headroom;
  return {
    fileBytes: total,
    existingBytes: existing,
    remainingBytes,
    headroomBytes: headroom,
    neededBytes,
    freeBytes: free,
    // A failed statfs (free=0) must not block downloads. The onHeaders check
    // runs again if the platform can report free space.
    enough: free <= 0 ? true : free >= neededBytes,
  };
}

/**
 * What Settings shows for the stick: free bytes, used share, and one warning
 * sentence when the key is low. Values are injected so a test can prove each
 * level without filling a real disk.
 */
function buildStorageReport({
  freeBytes = null,
  totalBytes = null,
  lowBytes = LOW_SPACE_BYTES,
  criticalBytes = CRITICAL_SPACE_BYTES,
} = {}) {
  const free = Number.isFinite(Number(freeBytes)) && freeBytes !== null ? Math.max(0, Number(freeBytes)) : null;
  const total = Number.isFinite(Number(totalBytes)) && totalBytes !== null ? Math.max(0, Number(totalBytes)) : null;
  if (free === null) {
    return {
      ok: false,
      level: "unknown",
      freeBytes: null,
      totalBytes: total,
      usedBytes: null,
      freePercent: null,
      warning: "The studio cannot read the free space of this drive right now. Check that the USB key is connected before you download a model.",
      lowBytes,
      criticalBytes,
    };
  }
  const used = total !== null ? Math.max(0, total - free) : null;
  const freePercent = total && total > 0 ? Math.round((free / total) * 1000) / 10 : null;
  let level = "ok";
  let warning = "";
  if (free <= criticalBytes) {
    level = "critical";
    warning = `The USB key is almost full: only ${formatDiskBytes(free)} left. Conversations and settings save to this key. Free space now, or the next save can fail.`;
  } else if (free <= lowBytes) {
    level = "low";
    warning = `Only ${formatDiskBytes(free)} left on the USB key. A new model may not fit. Delete an unused model in Model Manager before you download another one.`;
  }
  return {
    ok: true,
    level,
    freeBytes: free,
    totalBytes: total,
    usedBytes: used,
    freePercent,
    warning,
    lowBytes,
    criticalBytes,
  };
}

function diskSpaceError(filename, plan) {
  const name = String(filename || "this model");
  const err = new Error(
    `Not enough disk space for ${name}: ${formatDiskBytes(plan.remainingBytes)} needed, ` +
    `but only ${formatDiskBytes(plan.freeBytes)} is free. ` +
    `Free at least ${formatDiskBytes(plan.neededBytes)} ` +
    `(file plus ${formatDiskBytes(plan.headroomBytes)} headroom). ` +
    `Delete unused models in Model Manager, choose a smaller model, or free space on the USB key, then try again.`
  );
  err.code = "INSUFFICIENT_DISK_SPACE";
  err.statusCode = 507;
  err.details = {
    filename: name,
    neededBytes: plan.remainingBytes,
    requiredBytes: plan.neededBytes,
    freeBytes: plan.freeBytes,
    headroomBytes: plan.headroomBytes,
  };
  return err;
}

module.exports = {
  CRITICAL_SPACE_BYTES,
  DEFAULT_HEADROOM_BYTES,
  LOW_SPACE_BYTES,
  buildStorageReport,
  diskSpaceFor,
  formatDiskBytes,
  planDownloadSpace,
  diskSpaceError,
  systemDiskSpace,
};
