/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * One studio per USB key.
 *
 * Two servers on the same folder would write the same chats, settings and
 * models at the same time. The second start must say so and stop. The lock
 * holds the machine name, the process id and a heartbeat. A lock whose
 * heartbeat stopped (unplugged stick, crashed machine) is taken over, so a
 * normal restart never asks the user to delete a file.
 */

"use strict";

const fs = require("fs");
const os = require("os");
const path = require("path");

const LOCK_RELATIVE = path.join("app", ".studio.lock");
const HEARTBEAT_MS = 15 * 1000;
const STALE_MS = 60 * 1000;

/**
 * The lock lives in the folder whose data it protects. The default profile uses
 * `<root>/app/.studio.lock`; an isolated profile uses its own folder, because
 * two profiles on one stick do not write the same conversations.
 */
function lockPathFor(root, lockDir = "") {
  return lockDir ? path.join(lockDir, ".studio.lock") : path.join(root, LOCK_RELATIVE);
}

function readLock(root, lockDir = "") {
  const file = lockPathFor(root, lockDir);
  try {
    const holder = JSON.parse(fs.readFileSync(file, "utf8"));
    return { file, holder, mtimeMs: fs.statSync(file).mtimeMs, error: "" };
  } catch (err) {
    return { file, holder: null, mtimeMs: 0, error: err && err.message ? err.message : String(err) };
  }
}

function processAlive(pid) {
  const value = Number(pid);
  if (!Number.isInteger(value) || value <= 0) return false;
  try {
    process.kill(value, 0);
    return true;
  } catch (err) {
    // EPERM means the process exists but belongs to someone else.
    return err && err.code === "EPERM";
  }
}

function holderAgeMs(holder, mtimeMs, now) {
  const heartbeat = Number(holder && (holder.heartbeatAtMs || Date.parse(holder.heartbeatAt)));
  const last = Number.isFinite(heartbeat) && heartbeat > 0 ? heartbeat : mtimeMs;
  return Math.max(0, now - last);
}

function isHolderActive(holder, mtimeMs, { hostname, now, staleMs }) {
  if (!holder || typeof holder !== "object") return false;
  // On this machine the process table is the truth: a killed studio is gone at
  // once, so a restart after a crash or an unplug needs no waiting.
  if (holder.hostname === hostname) return processAlive(holder.pid);
  // Another machine: only the heartbeat can tell. A fresh lock is respected,
  // even when this machine cannot see the other process.
  return holderAgeMs(holder, mtimeMs, now) < staleMs;
}

function describeLock(holder) {
  if (!holder) return "an unknown studio process";
  const since = holder.startedAt || "just now";
  const host = holder.hostname || "this machine";
  const port = holder.port ? `, serving http://localhost:${holder.port}` : "";
  return `PID ${holder.pid || "?"} on ${host} (started ${since}${port})`;
}

/**
 * Take the lock for this data root.
 * @returns {{ok: boolean, tookOver: boolean, previous: object|null,
 *   holder: object|null, path: string, message: string}}
 */
function acquireStudioLock(root, options = {}) {
  const lockDir = options.lockDir || "";
  const file = lockPathFor(root, lockDir);
  const pid = Number(options.pid) || process.pid;
  const hostname = options.hostname || os.hostname();
  const now = Number(options.now) || Date.now();
  const staleMs = Number(options.staleMs) || STALE_MS;
  const record = {
    pid,
    hostname,
    version: String(options.version || ""),
    port: Number(options.port) || 0,
    startedAt: new Date(now).toISOString(),
    heartbeatAt: new Date(now).toISOString(),
    heartbeatAtMs: now,
  };
  const body = `${JSON.stringify(record, null, 2)}\n`;
  let tookOverFrom = null;

  fs.mkdirSync(path.dirname(file), { recursive: true });

  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      fs.writeFileSync(file, body, { encoding: "utf8", flag: "wx", mode: 0o644 });
      registerCleanup(root, pid, lockDir);
      return { ok: true, tookOver: Boolean(tookOverFrom), previous: tookOverFrom, holder: record, path: file, message: "" };
    } catch (err) {
      if (!err || err.code !== "EEXIST") throw err;
      const current = readLock(root, lockDir);
      if (current.holder && Number(current.holder.pid) === pid) {
        touchStudioLock(root, { pid, now, lockDir });
        return { ok: true, tookOver: false, previous: null, holder: current.holder, path: file, message: "" };
      }
      if (isHolderActive(current.holder, current.mtimeMs, { hostname, now, staleMs })) {
        const holder = current.holder || { pid: 0, hostname: "", startedAt: "" };
        return {
          ok: false,
          tookOver: false,
          previous: null,
          holder,
          path: file,
          message: `Another Portable AI Studio is already running on this key: ${describeLock(holder)}. This copy stopped so it cannot overwrite the first copy's conversations and settings. Close the other window, then start this one again.`,
        };
      }
      // Stale lock: remove it and try once more.
      try {
        fs.unlinkSync(file);
      } catch (unlinkError) {
        if (unlinkError && unlinkError.code !== "ENOENT") throw unlinkError;
      }
      // Loop and write again. Keep the old record for the log message.
      tookOverFrom = current.holder || null;
    }
  }

  return {
    ok: false,
    tookOver: false,
    previous: null,
    holder: readLock(root, lockDir).holder,
    path: file,
    message: "The studio key lock changed while this copy was starting. Start the studio again.",
  };
}

function touchStudioLock(root, { pid = process.pid, now = Date.now(), lockDir = "" } = {}) {
  const file = lockPathFor(root, lockDir);
  const current = readLock(root, lockDir);
  if (!current.holder || Number(current.holder.pid) !== Number(pid)) return false;
  const next = { ...current.holder, heartbeatAt: new Date(now).toISOString(), heartbeatAtMs: now };
  const temp = `${file}.tmp-${process.pid}`;
  try {
    fs.writeFileSync(temp, `${JSON.stringify(next, null, 2)}\n`, "utf8");
    fs.renameSync(temp, file);
    return true;
  } catch (_) {
    try { fs.unlinkSync(temp); } catch (_) {}
    return false;
  }
}

function releaseStudioLock(root, { pid = process.pid, lockDir = "" } = {}) {
  const file = lockPathFor(root, lockDir);
  const current = readLock(root, lockDir);
  if (current.holder && Number(current.holder.pid) !== Number(pid)) return false;
  try {
    fs.unlinkSync(file);
    return true;
  } catch (_) {
    return false;
  }
}

const cleanups = new Map();

function registerCleanup(root, pid, lockDir = "") {
  const key = path.resolve(lockPathFor(root, lockDir));
  if (cleanups.has(key)) return;
  cleanups.set(key, pid);
  process.once("exit", () => { releaseStudioLock(root, { pid, lockDir }); });
}

function startLockHeartbeat(root, { pid = process.pid, intervalMs = HEARTBEAT_MS, lockDir = "" } = {}) {
  const timer = setInterval(() => { touchStudioLock(root, { pid, lockDir }); }, intervalMs);
  if (typeof timer.unref === "function") timer.unref();
  return timer;
}

module.exports = {
  HEARTBEAT_MS,
  LOCK_RELATIVE,
  STALE_MS,
  acquireStudioLock,
  describeLock,
  isHolderActive,
  lockPathFor,
  readLock,
  releaseStudioLock,
  startLockHeartbeat,
  touchStudioLock,
};
