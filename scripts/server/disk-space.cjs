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

const DEFAULT_HEADROOM_BYTES = 64 * 1024 * 1024;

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
  DEFAULT_HEADROOM_BYTES,
  formatDiskBytes,
  planDownloadSpace,
  diskSpaceError,
};
