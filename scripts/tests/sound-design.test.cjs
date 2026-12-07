/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const sound = require("../server/sound-design.cjs");

function peakOf(buffer) {
  let peak = 0;
  for (let offset = 44; offset + 1 < buffer.length; offset += 2) {
    peak = Math.max(peak, Math.abs(buffer.readInt16LE(offset)));
  }
  return peak;
}

test("the bank has a useful spread of effects", () => {
  const effects = sound.listSfx();
  assert.ok(effects.length >= 20);
  const ids = effects.map((effect) => effect.id);
  assert.equal(new Set(ids).size, ids.length, "ids must be unique");
  for (const id of ["whoosh", "impact", "rain", "laser", "ui-click", "explosion"]) {
    assert.ok(ids.includes(id), `missing ${id}`);
  }
  assert.ok(sound.findPreset("WHOOSH"));
  assert.equal(sound.findPreset("nope"), null);
});

test("every effect renders a non-silent WAV", () => {
  for (const preset of sound.listSfx()) {
    const result = sound.renderSfx(preset.id, { seed: 5, seconds: 0.3 });
    assert.equal(result.buffer.toString("ascii", 0, 4), "RIFF");
    assert.equal(result.buffer.readUInt16LE(22), 1, "mono");
    assert.equal(result.buffer.readUInt32LE(24), 44100);
    const frames = result.buffer.readUInt32LE(40) / 2;
    assert.equal(frames, Math.round(0.3 * 44100), `${preset.id} has the wrong length`);
    assert.ok(peakOf(result.buffer) > 500, `${preset.id} is silent`);
  }
});

test("unknown effects fail with the available list", () => {
  assert.throws(() => sound.renderSfx("nope"), /Unknown sound effect/);
  assert.throws(() => sound.renderSfx("nope"), /whoosh/);
});

test("gain scales the output and never clips", () => {
  const loud = sound.renderSfx("impact", { gain: 1 }).buffer;
  const quiet = sound.renderSfx("impact", { gain: 0.2 }).buffer;
  assert.ok(peakOf(loud) > peakOf(quiet) * 2);
  assert.ok(peakOf(loud) <= 32767);
  assert.equal(sound.renderSfx("impact", { gain: 99 }).buffer.readUInt16LE(22), 1);
});

test("the same seed is reproducible but a different seed is not", () => {
  const a = sound.renderSfx("rain", { seed: 1, seconds: 1 });
  const b = sound.renderSfx("rain", { seed: 1, seconds: 1 });
  const c = sound.renderSfx("rain", { seed: 2, seconds: 1 });
  assert.equal(a.buffer.equals(b.buffer), true);
  assert.equal(a.buffer.equals(c.buffer), false);
});

test("descriptions are human readable", () => {
  assert.match(sound.describePreset("whoosh"), /Whoosh/);
  assert.equal(sound.describePreset("nope"), "");
});
