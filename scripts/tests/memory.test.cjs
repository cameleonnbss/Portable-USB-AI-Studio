"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");

const memory = require("../server/memory.cjs");

function store() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "studio-memory-"));
  return path.join(dir, "notes.json");
}

test("adds, lists and deletes a note", () => {
  const file = store();
  const note = memory.addNote(file, { text: "The user ships to GitHub with a personal token.", tags: "github, workflow", importance: 4 });
  assert.match(note.id, /^note_/);
  assert.deepEqual(note.tags, ["github", "workflow"]);
  const listed = memory.listNotes(file);
  assert.equal(listed.length, 1);
  assert.equal(listed[0].title, "The user ships to GitHub with a personal token.");
  assert.equal(memory.deleteNote(file, note.id), true);
  assert.equal(memory.deleteNote(file, "missing"), false);
  assert.equal(memory.listNotes(file).length, 0);
});

test("adding the same text twice keeps one note", () => {
  const file = store();
  const first = memory.addNote(file, { text: "Prefers French answers." });
  const second = memory.addNote(file, { text: "Prefers French answers.", importance: 5 });
  assert.equal(memory.listNotes(file).length, 1);
  assert.equal(first.id, second.id);
  assert.equal(second.importance, 5);
});

test("empty notes are refused", () => {
  const file = store();
  assert.throws(() => memory.addNote(file, { text: "   " }), /needs text/);
});

test("search ranks the matching note first", () => {
  const file = store();
  memory.addNote(file, { text: "Video generation uses Wan 2.2 on the GPU." });
  memory.addNote(file, { text: "The USB stick is mounted as drive E:." });
  const hits = memory.searchNotes(file, "wan video");
  assert.equal(hits.length, 1);
  assert.match(hits[0].text, /Wan 2.2/);
  assert.ok(memory.scoreNote({ text: "wan", importance: 3 }, "wan") > 0);
  assert.equal(memory.scoreNote({ text: "wan", importance: 3 }, "telegram"), 0);
});

test("memory context stays inside its budget", () => {
  const file = store();
  for (let i = 0; i < 20; i++) memory.addNote(file, { text: `Note ${i} about plugins and connectors ${"x".repeat(200)}` });
  const context = memory.buildMemoryContext(file, "plugins", { limit: 20, maxChars: 600 });
  assert.ok(context.length <= 700, `context too long: ${context.length}`);
  assert.match(context, /MEMORY/);
  assert.equal(memory.buildMemoryContext(store(), "anything"), "");
});

test("stats expose tags", () => {
  const file = store();
  memory.addNote(file, { text: "one", tags: ["agent"] });
  memory.addNote(file, { text: "two", tags: ["agent", "video"] });
  const stats = memory.stats(file);
  assert.equal(stats.count, 2);
  assert.equal(stats.tags[0].tag, "agent");
  assert.equal(stats.tags[0].count, 2);
});
