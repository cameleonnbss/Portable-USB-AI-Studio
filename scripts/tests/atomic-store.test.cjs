/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * A USB key can be unplugged in the middle of a save. These tests damage the
 * file on purpose, then check that the next start reads a conversation,
 * repairs it from the previous copy, or moves it aside with a clear message.
 */

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");

const {
  auditJsonFolder,
  readJsonRecovering,
  writeJsonAtomic,
} = require("../server/atomic-store.cjs");

function tempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "studio-atomic-"));
}

function conversation(text) {
  return {
    id: "chat_1",
    title: "Unplugged",
    messages: [
      { role: "user", content: "hello" },
      { role: "assistant", content: text },
    ],
    timestamp: 1,
  };
}

test("an interrupted save keeps the previous conversation readable after a restart", () => {
  const dir = tempDir();
  const file = path.join(dir, "chat_1.json");
  writeJsonAtomic(file, conversation("first answer"));
  writeJsonAtomic(file, conversation("second answer"));

  // The stick is pulled while the third save is being written. The old writer
  // left half of the JSON in the real file; the new writer never does.
  const third = JSON.stringify(conversation("third answer"), null, 2);
  fs.writeFileSync(file, third.slice(0, Math.floor(third.length / 2)), "utf8");

  // Next start: the file is damaged, the .bak copy is readable.
  const read = readJsonRecovering(file);
  assert.equal(read.ok, true, "a damaged conversation must still be readable");
  assert.equal(read.recovered, true);
  assert.equal(read.source, "backup");
  assert.equal(read.data.messages[1].content, "first answer", "the last complete save comes back");

  // The repaired file is valid again, so a second start has nothing to do.
  const again = readJsonRecovering(file);
  assert.equal(again.ok, true);
  assert.equal(again.recovered, false);
  assert.equal(again.data.messages[1].content, "first answer");

  // The damaged bytes are kept for a human, not thrown away.
  const corrupt = fs.readdirSync(path.join(dir, "corrupt"));
  assert.equal(corrupt.length, 1);
  const kept = fs.readFileSync(path.join(dir, "corrupt", corrupt[0]), "utf8");
  assert.ok(third.slice(0, 20).startsWith(kept.slice(0, 20)), "the damaged copy keeps its original bytes");
});

test("a damaged file with no readable copy is moved aside and reported", () => {
  const dir = tempDir();
  const file = path.join(dir, "chat_broken.json");
  const good = path.join(dir, "chat_good.json");
  fs.writeFileSync(file, "{ this is not json", "utf8");
  writeJsonAtomic(good, conversation("safe answer"));

  const report = auditJsonFolder(dir);
  assert.equal(report.ok, false, "the audit must say that one file is lost");
  assert.equal(report.checked, 2);
  assert.equal(report.healthy, 1);
  assert.equal(report.broken.length, 1);
  assert.match(report.broken[0].error, /damaged/i);
  assert.match(report.message, /corrupt\//);
  assert.equal(fs.existsSync(file), false, "the unreadable file no longer sits in the chat list");
  const corrupt = fs.readdirSync(path.join(dir, "corrupt"));
  assert.equal(corrupt.length, 1);

  // The healthy conversation is untouched and the folder can still be listed.
  assert.equal(readJsonRecovering(good).data.messages[1].content, "safe answer");
});

test("a save cut between flush and rename is recovered from its temporary file", () => {
  const dir = tempDir();
  const file = path.join(dir, "chat_2.json");
  const pending = JSON.stringify(conversation("flushed but not renamed"), null, 2);
  fs.writeFileSync(`${file}.tmp-4242-deadbeef`, pending, "utf8");
  fs.writeFileSync(file, '{"id":"chat_2","messages":[', "utf8");

  const read = readJsonRecovering(file);
  assert.equal(read.ok, true);
  assert.equal(read.source, "temporary file");
  assert.equal(read.data.messages[1].content, "flushed but not renamed");
  assert.equal(JSON.parse(fs.readFileSync(file, "utf8")).messages[1].content, "flushed but not renamed");
});

test("a normal save leaves one valid file, one backup, and no temporary file", () => {
  const dir = tempDir();
  const file = path.join(dir, "chat_3.json");
  writeJsonAtomic(file, conversation("old"));
  writeJsonAtomic(file, conversation("new"));

  const names = fs.readdirSync(dir).sort();
  assert.deepEqual(names, ["chat_3.json", "chat_3.json.bak"]);
  assert.equal(JSON.parse(fs.readFileSync(file, "utf8")).messages[1].content, "new");
  assert.equal(JSON.parse(fs.readFileSync(`${file}.bak`, "utf8")).messages[1].content, "old");
});
