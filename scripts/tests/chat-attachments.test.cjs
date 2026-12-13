/*
 * Tests for scripts/../app/frontend/src/utils/chatAttachments.mjs: supported
 * file types, per-file and per-message limits, clean truncation, labelled
 * context, metadata without file bodies, and the pre-send token estimate.
 */

"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const attachmentsPromise = import("../../app/frontend/src/utils/chatAttachments.mjs");

test("accepts code/text and PDF files, rejects binaries", async () => {
  const {
    isSupportedTextFile,
    isPdfFile,
    isSupportedAttachmentFile,
  } = await attachmentsPromise;
  for (const name of ["notes.txt", "README.md", "data.json", "rows.csv", "main.py", "app.js", "main.c", "run.sh"]) {
    assert.equal(isSupportedTextFile(name), true, name);
  }
  assert.equal(isPdfFile("report.pdf", "application/pdf"), true);
  assert.equal(isSupportedAttachmentFile("report.pdf"), true);
  assert.equal(isSupportedAttachmentFile("photo.png", "image/png"), false);
  assert.equal(isSupportedAttachmentFile("archive.zip"), false);
});

test("enforces 5 files, 10 MB per file and 25 MB total", async () => {
  const { attachmentValidationError, ATTACHMENT_LIMITS } = await attachmentsPromise;
  const small = { name: "a.txt", type: "text/plain", size: 10 };
  assert.match(attachmentValidationError(small, []), /^$/);
  assert.match(
    attachmentValidationError({ name: "big.txt", type: "text/plain", size: ATTACHMENT_LIMITS.maxFileBytes + 1 }, []),
    /10\.0 MB per file/
  );
  assert.match(
    attachmentValidationError(small, Array.from({ length: 5 }, () => small)),
    /5 files per message/
  );
  assert.match(
    attachmentValidationError(
      { name: "b.txt", type: "text/plain", size: 1024 },
      [{ name: "a.txt", sizeBytes: ATTACHMENT_LIMITS.maxTotalBytes }]
    ),
    /25\.0 MB total limit/
  );
});

test("truncates at a clean boundary and marks the original size", async () => {
  const { truncateForContext } = await attachmentsPromise;
  const body = `${"A".repeat(60)}\n${"B".repeat(60)}\n${"C".repeat(60)}`;
  const result = truncateForContext(body, 100);
  assert.equal(result.truncated, true);
  assert.equal(result.originalChars, body.length);
  assert.ok(result.text.length <= 100);
  assert.ok(!result.text.endsWith("\n"));
});

test("builds labelled context and never stores the body in metadata", async () => {
  const { buildAttachmentContext, buildAttachmentMetadata } = await attachmentsPromise;
  const attachments = [{
    id: "a1",
    type: "document",
    name: "notes.md",
    mime: "text/markdown",
    sizeBytes: 123,
    content: "The answer is 42.",
  }];
  const context = buildAttachmentContext(attachments);
  assert.match(context.text, /BEGIN ATTACHED FILE/);
  assert.match(context.text, /File: notes\.md/);
  assert.match(context.text, /Type: text\/markdown/);
  assert.match(context.text, /The answer is 42\./);
  assert.match(context.text, /END ATTACHED FILE/);
  assert.equal(context.truncated, false);

  const metadata = buildAttachmentMetadata(attachments, context.truncatedNames);
  assert.deepEqual(metadata[0], {
    id: "a1",
    name: "notes.md",
    type: "document",
    mime: "text/markdown",
    sizeBytes: 123,
    truncated: false,
  });
  assert.equal("content" in metadata[0], false);
  assert.equal(JSON.stringify(metadata).includes("The answer is 42"), false);
});

test("keeps the truncated label when the client already capped a file", async () => {
  const { buildAttachmentContext, buildAttachmentMetadata } = await attachmentsPromise;
  const attachments = [{
    type: "document",
    name: "long.txt",
    mime: "text/plain",
    sizeBytes: 67512,
    content: "A".repeat(39900),
    truncated: true,
    originalChars: 67512,
  }];
  const context = buildAttachmentContext(attachments);
  assert.match(context.text, /Truncated: yes/);
  assert.match(context.text, /67,512 characters/);
  const metadata = buildAttachmentMetadata(attachments, context.truncatedNames);
  assert.equal(metadata[0].truncated, true);
});

test("moves a later file to truncated when the total context cap is reached", async () => {
  const { buildAttachmentContext, buildAttachmentMetadata } = await attachmentsPromise;
  const attachments = [
    { type: "document", name: "one.txt", content: "A".repeat(1000), sizeBytes: 1000, mime: "text/plain" },
    { type: "document", name: "two.txt", content: "B".repeat(1000), sizeBytes: 1000, mime: "text/plain" },
  ];
  const context = buildAttachmentContext(attachments, 1200);
  assert.equal(context.truncated, true);
  assert.equal(context.truncatedNames.has("two.txt"), true);
  const metadata = buildAttachmentMetadata(attachments, context.truncatedNames);
  assert.equal(metadata[1].truncated, true);
});

test("pre-send token estimate includes draft, files, history and system prompt", async () => {
  const { estimateTokens, estimateDraftTokens } = await attachmentsPromise;
  const draft = "Explain this file.";
  const context = "x".repeat(400);
  const total = estimateDraftTokens({
    draft,
    attachmentContext: context,
    messages: [{ role: "user", content: "Hello" }],
    systemPrompt: "You are helpful.",
  });
  assert.ok(total >= estimateTokens(draft) + estimateTokens(context));
  assert.ok(total > 100);
});
