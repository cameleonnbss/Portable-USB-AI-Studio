/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

"use strict";

const assert = require("node:assert/strict");
const http = require("node:http");
const test = require("node:test");

const metadata = require("../server/huggingface-metadata.cjs");

test("Hugging Face headers give the SHA-256 and the exact size", () => {
  const parsed = metadata.parseMetadataHeaders({
    "x-linked-etag": `"${"a".repeat(64)}"`,
    "x-linked-size": "2104932768",
    "content-length": "123",
  });
  assert.equal(parsed.sha256, "a".repeat(64));
  assert.equal(parsed.sizeBytes, 2104932768);

  const weak = metadata.parseMetadataHeaders({ etag: `W/"${"b".repeat(64)}"` }, { trustEtag: true });
  assert.equal(weak.sha256, "b".repeat(64));
  assert.equal(metadata.parseMetadataHeaders({ etag: "not-a-hash" }).sha256, "");
});

test("the HEAD request keeps the x-linked SHA across the redirect, not the CDN etag", async () => {
  const lfsSha = "c".repeat(64);
  const cdnEtag = "e".repeat(64);
  const server = http.createServer((req, res) => {
    if (req.url === "/start") {
      res.writeHead(302, {
        Location: "/file",
        "x-linked-etag": `"${lfsSha}"`,
        "x-linked-size": "4096",
      });
      res.end();
      return;
    }
    // The real CDN answers with a different 64-hex ETag. It is not the LFS
    // SHA-256, and must never replace the value from the redirect.
    res.writeHead(200, { etag: `"${cdnEtag}"`, "content-length": "4096" });
    res.end();
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = server.address().port;
  try {
    const result = await metadata.readKnownMetadata(`http://127.0.0.1:${port}/start`, { trustEtag: false });
    assert.equal(result.sha256, lfsSha);
    assert.equal(result.sizeBytes, 4096);
    assert.notEqual(result.sha256, cdnEtag);
    assert.equal(metadata.parseMetadataHeaders({ etag: `"${cdnEtag}"` }, { trustEtag: false }).sha256, "");
    assert.equal(metadata.isHuggingFaceUrl("https://huggingface.co/a/b/resolve/main/x.gguf"), true);
    assert.equal(metadata.isHuggingFaceUrl(`http://127.0.0.1:${port}/file`), false);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
