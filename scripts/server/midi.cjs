/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

// Minimal Standard MIDI File writer for Music Studio tracks.
//
// We only need format 0 (one track) so a generated sketch can be opened in a
// DAW or a phone MIDI player: the chord pads plus a root bass line. Everything
// is written by hand to keep the studio dependency-free.

"use strict";

const PPQ = 480;
const BAR_TICKS = PPQ * 4;

const NOTE_OFFSETS = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };

/** "A3" → 57, "C#4" → 61, "Bb2" → 46. Returns null for anything else. */
function noteNameToMidi(name) {
  const match = /^([A-Ga-g])([#b]?)(-?\d+)$/.exec(String(name || "").trim());
  if (!match) return null;
  const base = NOTE_OFFSETS[match[1].toLowerCase()];
  const accidental = match[2] === "#" ? 1 : match[2] === "b" ? -1 : 0;
  const octave = Number(match[3]);
  const midi = base + accidental + (octave + 1) * 12;
  return midi >= 0 && midi <= 127 ? midi : null;
}

function variableLength(value) {
  let buffer = value & 0x7f;
  const bytes = [];
  while ((value >>= 7)) {
    buffer <<= 8;
    buffer |= (value & 0x7f) | 0x80;
  }
  for (;;) {
    bytes.push(buffer & 0xff);
    if (buffer & 0x80) buffer >>= 8;
    else break;
  }
  return bytes;
}

function metaEvent(type, payload) {
  return [0xff, type, ...variableLength(payload.length), ...payload];
}

function textEvent(type, text) {
  return metaEvent(type, Array.from(Buffer.from(String(text), "utf8")));
}

function noteEvent(status, note, velocity) {
  return [status, note & 0x7f, velocity & 0x7f];
}

/**
 * Build a type-0 MIDI file from a chord progression.
 *
 * @param {object} options
 * @param {Array<{bar?:number, degree?:number, notes:string[]}>} options.chords
 * @param {number} [options.tempo] beats per minute
 * @param {string} [options.title] track name
 * @param {number} [options.bars] fallback bar count when chords are missing
 * @returns {Buffer}
 */
function chordsToMidi({ chords = [], tempo = 100, title = "AI Studio", bars = 0 } = {}) {
  const bpm = Math.max(30, Math.min(300, Number(tempo) || 100));
  const barCount = Math.max(chords.length, Math.max(0, Math.min(256, Number(bars) || 0)));

  const events = [];
  const pushAt = (tick, bytes) => events.push({ tick, bytes });

  pushAt(0, textEvent(0x03, title));
  pushAt(0, metaEvent(0x58, [4, 2, 24, 8])); // 4/4, 24 clocks, 8 32nds
  const microseconds = Math.round(60000000 / bpm);
  pushAt(0, metaEvent(0x51, [(microseconds >> 16) & 0xff, (microseconds >> 8) & 0xff, microseconds & 0xff]));

  chords.forEach((chord, index) => {
    const start = index * BAR_TICKS;
    const notes = Array.isArray(chord?.notes) ? chord.notes : [];
    const midiNotes = notes.map(noteNameToMidi).filter((note) => note !== null);
    const root = midiNotes[0] ?? 60;
    const bass = Math.max(0, root - 12);

    // Bass hits on beats 1 and 3, leaving the last half of the bar open.
    for (const beat of [0, 2]) {
      pushAt(start + beat * PPQ, noteEvent(0x90, bass, 92));
      pushAt(start + beat * PPQ + 380, noteEvent(0x80, bass, 0));
    }
    // Pads sustain the whole bar.
    for (const note of midiNotes) {
      pushAt(start, noteEvent(0x90, note, 68));
      pushAt(start + BAR_TICKS - 40, noteEvent(0x80, note, 0));
    }
    // A small sparkle on the top note keeps the file from looking empty.
    if (midiNotes.length >= 3) {
      const top = Math.min(127, midiNotes[midiNotes.length - 1] + 12);
      pushAt(start + 2 * PPQ, noteEvent(0x90, top, 58));
      pushAt(start + 2 * PPQ + 220, noteEvent(0x80, top, 0));
    }
  });

  // Stable order: by tick, note-offs before note-ons at the same tick.
  events.sort((a, b) => a.tick - b.tick || (a.bytes[0] === 0x80 ? 0 : 1) - (b.bytes[0] === 0x80 ? 0 : 1));

  const track = [];
  let cursor = 0;
  for (const event of events) {
    const delta = Math.max(0, event.tick - cursor);
    cursor += delta;
    track.push(...variableLength(delta), ...event.bytes);
  }
  const endTick = Math.max(barCount * BAR_TICKS, cursor);
  track.push(...variableLength(endTick - cursor), 0xff, 0x2f, 0x00);

  const header = Buffer.alloc(14);
  header.write("MThd", 0, "ascii");
  header.writeUInt32BE(6, 4);
  header.writeUInt16BE(0, 8); // format 0
  header.writeUInt16BE(1, 10); // one track
  header.writeUInt16BE(PPQ, 12);

  const trackHeader = Buffer.alloc(8);
  trackHeader.write("MTrk", 0, "ascii");
  trackHeader.writeUInt32BE(track.length, 4);

  return Buffer.concat([header, trackHeader, Buffer.from(track)]);
}

module.exports = {
  PPQ,
  BAR_TICKS,
  noteNameToMidi,
  chordsToMidi,
};
