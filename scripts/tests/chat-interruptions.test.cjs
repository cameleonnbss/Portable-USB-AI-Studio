/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const {
  lastCompleteSentence,
  markInterruptedConversations,
} = require("../server/chat-interruptions.cjs");

const NOW = Date.parse("2026-12-13T12:00:00.000Z");

test("text is cut at the last full sentence", () => {
  assert.equal(lastCompleteSentence("One. Two! Three"), "One. Two!");
  assert.equal(lastCompleteSentence("Une phrase entière. Puis une cou"), "Une phrase entière.");
  assert.equal(lastCompleteSentence("« Vraiment ? » Oui"), "« Vraiment ?");
  assert.equal(lastCompleteSentence("no end yet"), "no end yet");
  assert.equal(lastCompleteSentence(""), "");
});

test("a saved streaming answer becomes interrupted on restart", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "studio-interrupt-"));
  try {
    const write = (id, messages) => fs.writeFileSync(
      path.join(dir, `${id}.json`),
      JSON.stringify({ id, title: id, messages }, null, 2)
    );
    write("chat_cut", [
      { role: "user", content: "Tell a story" },
      { role: "assistant", content: "Once upon a time. The", generationStats: { status: "streaming", tokens: 5 } },
    ]);
    write("chat_done", [
      { role: "user", content: "Hi" },
      { role: "assistant", content: "Hello.", generationStats: { status: "complete", tokens: 2 } },
    ]);

    const result = markInterruptedConversations(dir, { now: NOW });
    assert.equal(result.count, 1);
    assert.deepEqual(result.conversations, ["chat_cut"]);
    const cut = JSON.parse(fs.readFileSync(path.join(dir, "chat_cut.json"), "utf8"));
    assert.equal(cut.messages[1].generationStats.status, "interrupted");
    assert.equal(cut.messages[1].interrupted, true);
    assert.equal(cut.messages[1].content, "Once upon a time. The");
    assert.equal(cut.messages[1].interruptedAt, "2026-12-13T12:00:00.000Z");

    const done = JSON.parse(fs.readFileSync(path.join(dir, "chat_done.json"), "utf8"));
    assert.equal(done.messages[1].generationStats.status, "complete");
    assert.equal(markInterruptedConversations(dir, { now: NOW }).count, 0, "a second start changes nothing");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("a broken file is left alone", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "studio-interrupt-"));
  try {
    fs.writeFileSync(path.join(dir, "broken.json"), "{not json", "utf8");
    assert.equal(markInterruptedConversations(dir).count, 0);
    assert.equal(fs.readFileSync(path.join(dir, "broken.json"), "utf8"), "{not json");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
