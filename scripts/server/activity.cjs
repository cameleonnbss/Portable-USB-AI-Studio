/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * One list of the long jobs the studio is running: model downloads, video
 * renders, backend installs and the USB copy. The screens each keep their own
 * state; this module turns those states into one shape the top bar can poll,
 * and remembers the jobs that just finished so the UI can say so.
 *
 * It is transport-free: serve.cjs passes the live state objects in, the module
 * returns plain JSON.
 */

"use strict";

const KIND_LABELS = {
  download: "Download",
  video: "Video",
  install: "Install",
  migration: "Copy",
};

const BACKEND_LABELS = {
  text: "the text backend (llama.cpp)",
  speech: "the speech backend (whisper.cpp)",
  tts: "the voice runtime (Kokoro)",
  image: "the image backend",
};

function clampProgress(value) {
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0) return null;
  return Math.max(0, Math.min(100, Math.round(number)));
}

function clean(value, max = 120) {
  const text = String(value || "").replace(/\s+/g, " ").trim();
  if (text.length <= max) return text;
  return `${text.slice(0, max - 1)}…`;
}

function formatBytes(bytes) {
  const number = Number(bytes);
  if (!Number.isFinite(number) || number <= 0) return "";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let value = number;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value.toFixed(value >= 10 || unit === 0 ? 0 : 1)} ${units[unit]}`;
}

function makeItem({ id, kind, title, detail, progress, status, tab, error, startedAt, finishedAt }) {
  return {
    id,
    kind,
    kindLabel: KIND_LABELS[kind] || "Job",
    title: clean(title, 90),
    detail: clean(detail, 140),
    progress: clampProgress(progress),
    status,
    tab,
    error: clean(error, 220),
    startedAt: startedAt || "",
    finishedAt: finishedAt || "",
  };
}

function isCancelled(text) {
  return /cancel/i.test(String(text || ""));
}

/** The single model download (image, text, speech, TTS). */
function fromDownload(state) {
  if (!state || !state.filename) return null;
  // The idle state has no filename and no progress; ignore it.
  if (!state.active && !state.error && Number(state.progress) !== 100) return null;
  const cancelled = isCancelled(state.error);
  const status = state.active ? "running" : cancelled ? "cancelled" : state.error ? "failed" : "done";
  const detail = state.active
    ? [
        state.retrying > 0 ? `Reconnecting (${state.retrying}/${state.retryMax || 3})` : state.speed,
        state.eta > 0 ? `ETA ${state.eta}s` : "",
        state.resumedFrom > 0 ? `resumed at ${formatBytes(state.resumedFrom)}` : "",
      ].filter(Boolean).join(" • ")
    : state.error || "Downloaded";
  return makeItem({
    id: `download:${state.filename}`,
    kind: "download",
    title: state.filename,
    detail,
    progress: state.progress,
    status,
    tab: "models",
    error: state.error,
    startedAt: state.startedAt,
    finishedAt: state.finishedAt,
  });
}

/** One file of the parallel batch download. */
function fromBatchItem(item) {
  if (!item || !item.filename) return null;
  const cancelled = isCancelled(item.error);
  const status = item.active
    ? "running"
    : cancelled
      ? "cancelled"
      : item.error
        ? "failed"
        : Number(item.progress) === 100
          ? "done"
          : "queued";
  const detail = item.active
    ? [item.speed, item.eta > 0 ? `ETA ${item.eta}s` : "", item.resumedFrom > 0 ? `resumed at ${formatBytes(item.resumedFrom)}` : ""].filter(Boolean).join(" • ")
    : item.error || (status === "queued" ? "Waiting for a free slot" : "Downloaded");
  return makeItem({
    id: `download:${item.filename}`,
    kind: "download",
    title: item.filename,
    detail,
    progress: item.progress,
    status,
    tab: "models",
    error: item.error,
    startedAt: item.startedAt,
    finishedAt: item.finishedAt,
  });
}

/** llama.cpp, whisper.cpp, Kokoro or the image backend. */
function fromBackend(state) {
  if (!state || !state.kind || !state.status || state.status === "idle") return null;
  const status = state.status === "running"
    ? "running"
    : state.status === "done"
      ? "done"
      : state.status === "cancelled"
        ? "cancelled"
        : "failed";
  return makeItem({
    id: `install:${state.kind}`,
    kind: "install",
    title: `Install ${BACKEND_LABELS[state.kind] || state.kind}`,
    detail: state.error || state.phase,
    progress: state.progress,
    status,
    tab: "install",
    error: state.error,
    startedAt: state.startedAt,
    finishedAt: state.finishedAt,
  });
}

/** The Python environment for local video models. */
function fromVideoBackend(state) {
  if (!state || !state.status) return null;
  const status = state.status === "running"
    ? "running"
    : state.status === "done"
      ? "done"
      : state.status === "cancelled"
        ? "cancelled"
        : "failed";
  return makeItem({
    id: "install:video",
    kind: "install",
    title: "Install the video backend",
    detail: state.error || state.phase,
    progress: state.progress,
    status,
    tab: "video",
    error: state.error,
    startedAt: state.startedAt,
    finishedAt: state.finishedAt,
  });
}

/** A hosted or local video render. */
function fromVideoTask(task) {
  if (!task || !task.id) return null;
  const status = task.status === "starting" || task.status === "running"
    ? "running"
    : task.status === "succeeded"
      ? "done"
      : task.status === "cancelled"
        ? "cancelled"
        : "failed";
  const title = task.prompt ? clean(task.prompt, 70) : task.model || "Video";
  return makeItem({
    id: `video:${task.id}`,
    kind: "video",
    title,
    detail: task.error || task.phase || task.model,
    progress: task.progress,
    status,
    tab: "video",
    error: task.error,
    startedAt: task.startedAt,
  });
}

/** A local video model whose weights are downloading. */
function fromVideoModel(state) {
  if (!state || !state.id) return null;
  const status = state.status === "running"
    ? "running"
    : state.status === "done"
      ? "done"
      : state.status === "cancelled"
        ? "cancelled"
        : "failed";
  const files = state.filesTotal > 0 ? `${state.filesDone}/${state.filesTotal} files` : "";
  return makeItem({
    id: `video-model:${state.id}`,
    kind: "download",
    title: `Download ${state.label || state.id}`,
    detail: state.error || state.phase || files,
    progress: state.progress,
    status,
    tab: "video",
    error: state.error,
    startedAt: state.startedAt,
    finishedAt: state.finishedAt,
  });
}

/** The USB-to-USB copy. */
function fromMigration(job) {
  if (!job) return null;
  if (!job.active && !job.summary) return null;
  const cancelled = Boolean(job.summary?.cancelled);
  const status = job.active ? "running" : cancelled ? "cancelled" : "done";
  return makeItem({
    id: "migration",
    kind: "migration",
    title: "Copy the studio to another drive",
    detail: job.error || job.phase,
    progress: job.percent,
    status,
    tab: "control",
    error: job.error,
    startedAt: job.startedAt,
  });
}

/**
 * Turn the live states into one list. A file can be described twice (the
 * single download state and a batch item); the running row wins.
 */
function collectActivity(sources = {}) {
  const items = [];
  const push = (item) => { if (item) items.push(item); };
  push(fromDownload(sources.download));
  for (const item of sources.batch?.items || []) push(fromBatchItem(item));
  push(fromBackend(sources.backend));
  push(fromVideoBackend(sources.videoBackend));
  for (const task of sources.videoTasks || []) push(fromVideoTask(task));
  for (const model of sources.videoModels || []) push(fromVideoModel(model));
  push(fromMigration(sources.migration));

  const byId = new Map();
  for (const item of items) {
    const previous = byId.get(item.id);
    if (!previous || (previous.status !== "running" && item.status === "running")) byId.set(item.id, item);
  }
  return [...byId.values()];
}

/**
 * Keeps the running jobs and the last few results. A job that was running and
 * is now done, failed or gone becomes one "recent" entry, which is what the
 * top bar turns into an alert.
 */
class ActivityTracker {
  constructor({ maxRecent = 8, keepMs = 30 * 60 * 1000, now = () => Date.now() } = {}) {
    this.maxRecent = maxRecent;
    this.keepMs = keepMs;
    this.now = now;
    this.running = new Map();
    this.recent = [];
  }

  pushRecent(item) {
    this.recent = [item, ...this.recent.filter((entry) => entry.id !== item.id)];
  }

  update(items = []) {
    const now = this.now();
    const active = [];
    const present = new Set(items.map((item) => item.id));

    for (const item of items) {
      if (item.status === "running" || item.status === "queued") {
        active.push(item);
        const previous = this.running.get(item.id);
        this.running.set(item.id, {
          ...item,
          startedAt: item.startedAt || previous?.startedAt || new Date(now).toISOString(),
        });
        continue;
      }
      const previous = this.running.get(item.id);
      if (previous) {
        this.running.delete(item.id);
        this.pushRecent({
          ...item,
          startedAt: item.startedAt || previous.startedAt,
          finishedAt: item.finishedAt || new Date(now).toISOString(),
        });
        continue;
      }
      // A short job can start and finish between two polls. Keep it if it is
      // fresh, so a fast render still raises an alert.
      if (this.recent.some((entry) => entry.id === item.id)) continue;
      const finishedAt = Date.parse(item.finishedAt || "");
      const startedAt = Date.parse(item.startedAt || "");
      const fresh = (Number.isFinite(finishedAt) && now - finishedAt < 2 * 60 * 1000)
        || (!Number.isFinite(finishedAt) && Number.isFinite(startedAt) && now - startedAt < 2 * 60 * 1000);
      if (fresh) {
        this.pushRecent({ ...item, finishedAt: item.finishedAt || new Date(now).toISOString() });
      }
    }

    // A job that vanished from its source (a video task is deleted after a
    // while) still finished: report it as done instead of losing it.
    for (const [id, previous] of [...this.running]) {
      if (present.has(id)) continue;
      this.running.delete(id);
      this.pushRecent({
        ...previous,
        status: "done",
        detail: previous.detail || "Finished",
        finishedAt: new Date(now).toISOString(),
      });
    }

    this.recent = this.recent
      .filter((entry) => now - Date.parse(entry.finishedAt) < this.keepMs)
      .slice(0, this.maxRecent);

    return { active, recent: this.recent };
  }
}

module.exports = {
  ActivityTracker,
  collectActivity,
  fromDownload,
  fromBatchItem,
  fromBackend,
  fromVideoBackend,
  fromVideoTask,
  fromVideoModel,
  fromMigration,
  formatBytes,
};
