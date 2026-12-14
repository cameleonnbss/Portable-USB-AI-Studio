/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const { addedAtFromStats, deletionRecovery } = require("../server/model-inventory.cjs");

test("a verified import date wins over the file clock", () => {
  const stats = { birthtime: new Date("2026-12-01T10:00:00.000Z"), mtime: new Date("2026-12-02T10:00:00.000Z") };
  assert.equal(addedAtFromStats(stats, "2026-12-14T12:00:00.000Z"), "2026-12-14T12:00:00.000Z");
});

test("a copied file keeps its real date and never invents one", () => {
  const stats = { birthtime: new Date(0), mtime: new Date("2026-12-10T09:30:00.000Z") };
  assert.equal(addedAtFromStats(stats), "2026-12-10T09:30:00.000Z");
  assert.equal(addedAtFromStats({ birthtime: new Date(0), mtime: new Date(0) }), "");
});

test("the recovered space is the deleted file size, with a safe fallback", () => {
  assert.equal(deletionRecovery({ sizeBytes: 1234567 }, 99), 1234567);
  assert.equal(deletionRecovery({}, 5000), 5000);
  assert.equal(deletionRecovery(null, -3), 0);
});
