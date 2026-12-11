/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * Tests for the global activity list: every source state becomes one row, and
 * the tracker reports a finished job exactly once.
 */

"use strict";

const test = require("node:test");
const assert = require("node:assert");

const {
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
} = require("../server/activity.cjs");

test("a running download becomes one row with its speed and resume offset", () => {
  const item = fromDownload({
    active: true,
    filename: "Qwen3-8B-Q4_K_M.gguf",
    progress: 42,
    speed: "8.4 MB/s",
    eta: 120,
    resumedFrom: 1024 * 1024 * 512,
    error: null,
  });
  assert.equal(item.id, "download:Qwen3-8B-Q4_K_M.gguf");
  assert.equal(item.kind, "download");
  assert.equal(item.status, "running");
  assert.equal(item.progress, 42);
  assert.equal(item.tab, "models");
  assert.match(item.detail, /8\.4 MB\/s/);
  assert.match(item.detail, /resumed at 512 MB/);
});

test("a failed, cancelled or finished download is reported honestly", () => {
  const failed = fromDownload({ active: false, filename: "a.gguf", progress: 30, error: "HTTP 404" });
  assert.equal(failed.status, "failed");
  assert.equal(failed.error, "HTTP 404");
  const cancelled = fromDownload({ active: false, filename: "b.gguf", progress: 0, error: "Download cancelled" });
  assert.equal(cancelled.status, "cancelled");
  const done = fromDownload({ active: false, filename: "c.gguf", progress: 100, error: null });
  assert.equal(done.status, "done");
  assert.equal(done.detail, "Downloaded");
  assert.equal(fromDownload({ active: false, filename: "", progress: 0, error: null }), null);
});

test("a batch item can be queued, running or done", () => {
  const queued = fromBatchItem({ filename: "q.gguf", active: false, progress: 0, error: null });
  assert.equal(queued.status, "queued");
  assert.match(queued.detail, /free slot/);
  const running = fromBatchItem({ filename: "r.gguf", active: true, progress: 12, speed: "2.0 MB/s", eta: 9 });
  assert.equal(running.status, "running");
  assert.equal(running.progress, 12);
  const done = fromBatchItem({ filename: "d.gguf", active: false, progress: 100, error: null });
  assert.equal(done.status, "done");
});

test("backend installs carry their phase and tab", () => {
  const item = fromBackend({ kind: "text", status: "running", phase: "Downloading llama.cpp…", progress: 40 });
  assert.equal(item.id, "install:text");
  assert.equal(item.kind, "install");
  assert.equal(item.tab, "install");
  assert.match(item.title, /llama\.cpp/);
  assert.equal(item.progress, 40);
  assert.equal(fromBackend({ kind: "text", status: "idle" }), null);
  assert.equal(fromBackend(null), null);
});

test("the video backend install is its own row", () => {
  const item = fromVideoBackend({ status: "failed", phase: "pip failed", error: "No space left", progress: 55 });
  assert.equal(item.id, "install:video");
  assert.equal(item.status, "failed");
  assert.equal(item.tab, "video");
  assert.equal(item.error, "No space left");
});

test("a video render shows the prompt, phase and progress", () => {
  const item = fromVideoTask({
    id: "video_1",
    status: "running",
    prompt: "a cat walking on the moon",
    phase: "Drawing frame 12/48 (Space)…",
    progress: 25,
    model: "Motion renderer (offline)",
  });
  assert.equal(item.id, "video:video_1");
  assert.equal(item.kind, "video");
  assert.equal(item.tab, "video");
  assert.equal(item.title, "a cat walking on the moon");
  assert.equal(item.progress, 25);
  const done = fromVideoTask({ id: "video_2", status: "succeeded", prompt: "x", progress: 100 });
  assert.equal(done.status, "done");
  const failed = fromVideoTask({ id: "video_3", status: "timeout", prompt: "x", error: "timed out" });
  assert.equal(failed.status, "failed");
});

test("a video model download is a download row on the Video tab", () => {
  const item = fromVideoModel({
    id: "wan-2.1-1.3b",
    label: "Wan 2.1 1.3B",
    status: "running",
    progress: 33,
    filesDone: 2,
    filesTotal: 6,
    phase: "model.safetensors",
  });
  assert.equal(item.id, "video-model:wan-2.1-1.3b");
  assert.equal(item.kind, "download");
  assert.equal(item.tab, "video");
  assert.match(item.title, /Wan 2\.1 1\.3B/);
  assert.equal(item.progress, 33);
});

test("the USB copy is only listed while it runs or has a result", () => {
  assert.equal(fromMigration({ active: false, phase: "idle", percent: 0 }), null);
  const running = fromMigration({ active: true, phase: "Copying models", percent: 44 });
  assert.equal(running.status, "running");
  assert.equal(running.tab, "control");
  const cancelled = fromMigration({ active: false, phase: "Cancelled", percent: 10, summary: { cancelled: true } });
  assert.equal(cancelled.status, "cancelled");
  const done = fromMigration({ active: false, phase: "Finished", percent: 100, summary: { complete: true } });
  assert.equal(done.status, "done");
});

test("collectActivity merges every source and prefers the running row", () => {
  const items = collectActivity({
    download: { active: true, filename: "same.gguf", progress: 10, speed: "1 MB/s" },
    batch: { items: [{ filename: "same.gguf", active: false, progress: 100, error: null }, { filename: "other.gguf", active: true, progress: 5 }] },
    backend: { kind: "speech", status: "running", phase: "Downloading", progress: 20 },
    videoBackend: null,
    videoTasks: [{ id: "v1", status: "running", prompt: "clip", progress: 50 }],
    videoModels: [{ id: "m1", label: "Model", status: "running", progress: 1 }],
    migration: { active: true, phase: "Copying", percent: 3 },
  });
  const ids = items.map((item) => item.id).sort();
  assert.deepEqual(ids, ["download:other.gguf", "download:same.gguf", "install:speech", "migration", "video-model:m1", "video:v1"]);
  assert.equal(items.find((item) => item.id === "download:same.gguf").status, "running");
});

test("the tracker reports a finished job once and keeps it in recent", () => {
  let now = 1000;
  const tracker = new ActivityTracker({ now: () => now });
  const running = { id: "download:a.gguf", kind: "download", title: "a.gguf", status: "running", progress: 50, tab: "models", detail: "2 MB/s" };
  const first = tracker.update([running]);
  assert.equal(first.active.length, 1);
  assert.equal(first.recent.length, 0);

  now += 2000;
  const done = { ...running, status: "done", progress: 100, detail: "Downloaded" };
  const second = tracker.update([done]);
  assert.equal(second.active.length, 0);
  assert.equal(second.recent.length, 1);
  assert.equal(second.recent[0].status, "done");
  assert.ok(second.recent[0].finishedAt);

  now += 2000;
  const third = tracker.update([done]);
  assert.equal(third.recent.length, 1, "a repeated poll must not duplicate the alert");
});

test("the tracker keeps failures and cancellations, and reports a vanished job as done", () => {
  let now = 5000;
  const tracker = new ActivityTracker({ now: () => now });
  tracker.update([
    { id: "video:v1", kind: "video", title: "clip", status: "running", progress: 20, tab: "video" },
    { id: "install:text", kind: "install", title: "llama", status: "running", progress: 10, tab: "install" },
  ]);
  now += 1000;
  const result = tracker.update([
    { id: "video:v1", kind: "video", title: "clip", status: "failed", error: "boom", tab: "video" },
  ]);
  assert.equal(result.recent.length, 2);
  assert.equal(result.recent.find((item) => item.id === "video:v1").status, "failed");
  const vanished = result.recent.find((item) => item.id === "install:text");
  assert.equal(vanished.status, "done");
  assert.match(vanished.detail, /Finished/);
});

test("recent entries are capped and old ones are pruned", () => {
  let now = 0;
  const tracker = new ActivityTracker({ maxRecent: 2, keepMs: 10000, now: () => now });
  for (let index = 0; index < 4; index += 1) {
    now += 100;
    tracker.update([{ id: `d${index}`, kind: "download", title: `d${index}`, status: "running", progress: 1, tab: "models" }]);
    now += 100;
    tracker.update([{ id: `d${index}`, kind: "download", title: `d${index}`, status: "done", progress: 100, tab: "models" }]);
  }
  assert.equal(tracker.recent.length, 2);
  now += 20000;
  const result = tracker.update([]);
  assert.equal(result.recent.length, 0);
});

test("formatBytes is readable and empty for unknown sizes", () => {
  assert.equal(formatBytes(0), "");
  assert.equal(formatBytes(512), "512 B");
  assert.equal(formatBytes(1024 * 1024 * 1.5), "1.5 MB");
  assert.equal(formatBytes(1024 * 1024 * 1024 * 12), "12 GB");
});
