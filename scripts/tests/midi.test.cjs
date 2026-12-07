/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const midi = require("../server/midi.cjs");

/** Tiny Standard MIDI File reader, enough to inspect what we wrote. */
function parseMidi(buffer) {
  assert.equal(buffer.slice(0, 4).toString("ascii"), "MThd");
  const header = {
    length: buffer.readUInt32BE(4),
    format: buffer.readUInt16BE(8),
    tracks: buffer.readUInt16BE(10),
    division: buffer.readUInt16BE(12),
  };
  assert.equal(buffer.slice(14, 18).toString("ascii"), "MTrk");
  const trackLength = buffer.readUInt32BE(18);
  assert.equal(trackLength, buffer.length - 22, "track length matches the payload");

  let pos = 22;
  let tick = 0;
  const events = [];
  const readVar = () => {
    let value = 0;
    let byte;
    do {
      byte = buffer[pos++];
      value = (value << 7) | (byte & 0x7f);
    } while (byte & 0x80);
    return value;
  };
  while (pos < buffer.length) {
    const delta = readVar();
    tick += delta;
    const status = buffer[pos++];
    if (status === 0xff) {
      const type = buffer[pos++];
      const length = readVar();
      const data = buffer.slice(pos, pos + length);
      pos += length;
      events.push({ tick, kind: "meta", meta: type, data });
      if (type === 0x2f) break;
    } else if ((status & 0xf0) === 0x90 || (status & 0xf0) === 0x80) {
      const note = buffer[pos++];
      const velocity = buffer[pos++];
      events.push({ tick, kind: velocity > 0 && (status & 0xf0) === 0x90 ? "on" : "off", note, velocity });
    } else {
      const value = buffer[pos++];
      events.push({ tick, kind: "other", status, value });
    }
  }
  return { header, events, endTick: tick };
}

const CHORDS = [
  { bar: 1, degree: 0, notes: ["A3", "C4", "E4"] },
  { bar: 2, degree: 5, notes: ["F4", "A4", "C5"] },
];

test("MIDI header describes a single type-0 track at 480 PPQ", () => {
  const { header } = parseMidi(midi.chordsToMidi({ chords: CHORDS, tempo: 120, bars: 2 }));
  assert.equal(header.length, 6);
  assert.equal(header.format, 0);
  assert.equal(header.tracks, 1);
  assert.equal(header.division, 480);
});

test("tempo, time signature and track name are written", () => {
  const { events } = parseMidi(midi.chordsToMidi({ chords: CHORDS, tempo: 120, title: "Test sketch", bars: 2 }));
  const tempo = events.find((event) => event.kind === "meta" && event.meta === 0x51);
  assert.deepEqual(Array.from(tempo.data), [0x07, 0xa1, 0x20]); // 500000 µs = 120 BPM
  const signature = events.find((event) => event.kind === "meta" && event.meta === 0x58);
  assert.deepEqual(Array.from(signature.data), [4, 2, 24, 8]);
  const name = events.find((event) => event.kind === "meta" && event.meta === 0x03);
  assert.equal(name.data.toString("utf8"), "Test sketch");
});

test("chords become pad notes and a root bass line", () => {
  const { events } = parseMidi(midi.chordsToMidi({ chords: CHORDS, tempo: 120, bars: 2 }));
  const ons = events.filter((event) => event.kind === "on");
  const offs = events.filter((event) => event.kind === "off");
  assert.equal(ons.length, 12, "6 note-ons per bar (2 bass, 3 pads, 1 sparkle)");
  assert.equal(offs.length, ons.length, "every note is released");
  assert.deepEqual(
    [...new Set(ons.map((event) => event.note))].sort((a, b) => a - b),
    [45, 53, 57, 60, 64, 65, 69, 72, 76, 84],
    "A3/C4/E4 and F4/A4/C5, their octave sparkles, A2 and F3 basses",
  );
  const bass = ons.filter((event) => event.note === 45 || event.note === 53);
  assert.equal(bass.length, 4, "two bass hits per bar");
  assert.deepEqual(bass.map((event) => event.tick), [0, 960, 1920, 2880]);
});

test("bars without chords still advance the timeline", () => {
  const { endTick } = parseMidi(midi.chordsToMidi({ chords: CHORDS.slice(0, 1), tempo: 100, bars: 4 }));
  assert.equal(endTick, 4 * 1920);
});

test("an empty progression is still a valid file", () => {
  const { header, events, endTick } = parseMidi(midi.chordsToMidi({ chords: [], bars: 0 }));
  assert.equal(header.tracks, 1);
  assert.equal(events.filter((event) => event.kind === "on").length, 0);
  assert.equal(events[events.length - 1].meta, 0x2f);
  assert.equal(endTick, 0);
});

test("note names parse and silly values are clamped", () => {
  assert.equal(midi.noteNameToMidi("C4"), 60);
  assert.equal(midi.noteNameToMidi("A4"), 69);
  assert.equal(midi.noteNameToMidi("C#4"), 61);
  assert.equal(midi.noteNameToMidi("Bb2"), 46);
  assert.equal(midi.noteNameToMidi("H9"), null);
  assert.equal(midi.noteNameToMidi(""), null);
  const fast = parseMidi(midi.chordsToMidi({ chords: [], tempo: 1000 }));
  const tempo = fast.events.find((event) => event.kind === "meta" && event.meta === 0x51);
  const bpm = Math.round(60000000 / ((tempo.data[0] << 16) | (tempo.data[1] << 8) | tempo.data[2]));
  assert.equal(bpm, 300);
});
