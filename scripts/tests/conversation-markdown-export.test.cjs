/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");

const {
  buildConversationMarkdown,
  saveAllConversationsExport,
  saveConversationExport,
} = require("../server/chat-export.cjs");

function storedZipEntries(buffer) {
  const entries = [];
  let offset = 0;
  while (offset + 30 <= buffer.length && buffer.readUInt32LE(offset) === 0x04034b50) {
    const size = buffer.readUInt32LE(offset + 18);
    const nameLength = buffer.readUInt16LE(offset + 26);
    const extraLength = buffer.readUInt16LE(offset + 28);
    const name = buffer.toString("utf8", offset + 30, offset + 30 + nameLength);
    const start = offset + 30 + nameLength + extraLength;
    entries.push({ name, content: buffer.toString("utf8", start, start + size) });
    offset = start + size;
  }
  return entries;
}

test("Markdown keeps title, date, model, role labels and the message order", () => {
  const markdown = buildConversationMarkdown({
    title: "Release notes",
    model: "qwen2.5-0.5b.gguf",
    timestamp: "2026-12-14T09:30:00Z",
    messages: [
      { role: "user", content: "First question" },
      { role: "assistant", content: "First answer", model: "qwen2.5-0.5b.gguf" },
    ],
  }, { exportedAt: new Date("2026-12-14T10:00:00Z") });

  assert.match(markdown, /^# Release notes$/m);
  assert.match(markdown, /\*\*Date:\*\* 2026-12-14T09:30:00\.000Z/);
  assert.match(markdown, /\*\*Model used:\*\* qwen2\.5-0\.5b\.gguf/);
  assert.match(markdown, /\*\*Messages:\*\* 2/);
  assert.ok(markdown.indexOf("## User") < markdown.indexOf("## Assistant"), "messages stay in order");
  assert.match(markdown, /First question/);
  assert.match(markdown, /First answer/);
});

test("a fenced code block comes back byte-for-byte after writing the .md file", () => {
  const code = "```js\nfunction answer() {\n\n  return 42;\n}\n```";
  const text = `Before the code.\n\n${code}\n\nAfter the code.`;
  const markdown = buildConversationMarkdown({
    title: "Code",
    messages: [{ role: "assistant", content: text }],
  }, { exportedAt: new Date("2026-12-14T10:00:00Z") });

  assert.ok(markdown.includes(code), "the fenced block is unchanged, including its empty line");
  const body = markdown.split("## Assistant")[1].split("## ")[0];
  assert.ok(body.includes(text), "the full message body relives without loss");

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "studio-md-"));
  const saved = saveConversationExport(dir, {
    title: "Code",
    messages: [{ role: "assistant", content: text }],
  }, "md", { exportedAt: new Date("2026-12-14T10:00:00Z") });
  const onDisk = fs.readFileSync(saved.path, "utf8");
  assert.equal(onDisk, saved.content);
  assert.ok(onDisk.includes(code));
  fs.rmSync(dir, { recursive: true, force: true });
});

test("all conversations export into one folder and one ZIP with intact code", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "studio-all-md-"));
  const code = "```py\nprint('a')\n\nprint('b')\n```";
  const result = saveAllConversationsExport(dir, [
    { id: "a", title: "First", model: "model-a.gguf", messages: [{ role: "assistant", content: code }] },
    { id: "b", title: "Second", model: "model-b.gguf", messages: [{ role: "user", content: "Hello" }] },
  ], { exportedAt: new Date("2026-12-14T10:00:00Z") });

  assert.equal(result.count, 2);
  assert.equal(fs.existsSync(result.folder), true);
  assert.equal(fs.readdirSync(result.folder).filter((name) => name.endsWith(".md")).length, 2);
  const zip = fs.readFileSync(result.zipPath);
  const entries = storedZipEntries(zip);
  assert.equal(entries.length, 2);
  assert.deepEqual(entries.map((entry) => entry.name), result.files);
  assert.ok(entries.some((entry) => entry.content.includes(code)), "the ZIP keeps the code block intact");
  assert.ok(entries.some((entry) => entry.content.includes("**Model used:** model-b.gguf")));
  fs.rmSync(dir, { recursive: true, force: true });
});

test("Markdown is complete: message dates, attachments, thinking, sources and errors", () => {
  const code = "```sql\nSELECT 1;\n\n\nSELECT 2;\n```";
  const markdown = buildConversationMarkdown({
    title: "Full report",
    timestamp: "2026-12-14T09:30:00Z",
    messages: [
      {
        role: "user",
        timestamp: "2026-12-14T09:31:00Z",
        content: [{ type: "text", text: "Read this file" }, { type: "image_url", image_url: { url: "data:image/png;base64,xx" } }],
        attachments: [{ name: "atlas-notes.md", pages: 3, truncated: true }],
      },
      {
        role: "assistant",
        timestamp: "2026-12-14T09:32:00Z",
        model: "qwen.gguf",
        content: `Result:\n\n${code}`,
        reasoning: "First look, then answer.",
        webSources: [
          { title: "Docs [v2]", url: "https://example.com/docs" },
          { title: "Unsafe", url: "javascript:alert(1)" },
        ],
      },
      { role: "assistant", timestamp: "2026-12-14T09:33:00Z", content: "Partial", error: "Model stopped" },
    ],
  }, { exportedAt: new Date("2026-12-14T10:00:00Z") });

  assert.match(markdown, /_Date: 2026-12-14T09:31:00\.000Z_/);
  assert.match(markdown, /_Date: 2026-12-14T09:32:00\.000Z_/);
  assert.match(markdown, /_Date: 2026-12-14T09:33:00\.000Z_/);
  assert.match(markdown, /\*\*Attachments:\*\*\n\n- atlas-notes\.md \(3 pages\) \[truncated\]/);
  assert.match(markdown, /Read this file\n\n\[Attached image\]/);
  assert.match(markdown, /<details>\n<summary>Thinking<\/summary>\n\nFirst look, then answer\./);
  assert.ok(markdown.includes(code), "blank lines inside the code block are intact");
  assert.match(markdown, /### Sources\n\n- \[Docs \\\[v2\\\]\]\(https:\/\/example\.com\/docs\)\n- Unsafe/);
  assert.doesNotMatch(markdown, /javascript:/);
  assert.match(markdown, /Partial\n\n_Error: Model stopped_/);
});
