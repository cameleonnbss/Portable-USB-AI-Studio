/*
 * Tests for the download preflight: the message must name the file size and the
 * free space, the 64 MB headroom must be counted, and an existing `.part` file
 * must reduce the requirement after a restart.
 */

"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const {
  DEFAULT_HEADROOM_BYTES,
  formatDiskBytes,
  planDownloadSpace,
  diskSpaceError,
} = require("../server/disk-space.cjs");

const MB = 1024 * 1024;
const GB = 1024 * MB;

test("1.2 GB needed on a 300 MB disk is refused with both numbers", () => {
  const fileBytes = 1288490189; // 1.2 GiB, rounded to a whole byte
  const plan = planDownloadSpace({
    fileBytes,
    freeBytes: 300 * MB,
    headroomBytes: DEFAULT_HEADROOM_BYTES,
  });
  assert.equal(plan.enough, false);
  assert.equal(plan.remainingBytes, fileBytes);
  assert.equal(plan.neededBytes, fileBytes + DEFAULT_HEADROOM_BYTES);

  const err = diskSpaceError("model.gguf", plan);
  assert.equal(err.code, "INSUFFICIENT_DISK_SPACE");
  assert.equal(err.statusCode, 507);
  assert.match(err.message, /1\.2 GB needed/);
  assert.match(err.message, /300\.0 MB is free/);
  assert.match(err.message, /64\.0 MB headroom/);
  assert.equal(err.details.freeBytes, 300 * MB);
  assert.equal(err.details.filename, "model.gguf");
});

test("the remaining bytes, not the whole file, are checked on resume", () => {
  const plan = planDownloadSpace({
    fileBytes: 2 * GB,
    existingBytes: 1.5 * GB,
    freeBytes: 600 * MB,
  });
  assert.equal(plan.remainingBytes, 0.5 * GB);
  assert.equal(plan.neededBytes, 0.5 * GB + DEFAULT_HEADROOM_BYTES);
  assert.equal(plan.enough, true);
});

test("exactly enough free space passes; one byte less fails", () => {
  const fileBytes = 512 * MB;
  const needed = fileBytes + DEFAULT_HEADROOM_BYTES;
  assert.equal(planDownloadSpace({ fileBytes, freeBytes: needed }).enough, true);
  assert.equal(planDownloadSpace({ fileBytes, freeBytes: needed - 1 }).enough, false);
});

test("an unknown free-space value does not block the download", () => {
  const plan = planDownloadSpace({ fileBytes: GB, freeBytes: 0 });
  assert.equal(plan.enough, true);
});

test("bytes are formatted for the user message", () => {
  assert.equal(formatDiskBytes(0), "0 B");
  assert.equal(formatDiskBytes(300 * MB), "300.0 MB");
  assert.equal(formatDiskBytes(1.2 * GB), "1.2 GB");
});
