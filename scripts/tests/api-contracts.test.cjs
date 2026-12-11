/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.resolve(__dirname, "..", "..");
const read = (relativePath) => fs.readFileSync(path.join(root, relativePath), "utf8");

test("terminal control payloads are handled before command validation", () => {
  const server = read("scripts/server/serve.cjs");
  const start = server.indexOf('if (req.url === "/api/terminal" && req.method === "POST")');
  assert.ok(start > -1, "terminal endpoint must exist");

  const handler = server.slice(start, start + 2500);
  const startBranch = handler.indexOf("if (body.start)");
  const stopBranch = handler.indexOf("if (body.stop)");
  const emptyCommand = handler.indexOf('error: "Empty command."');

  assert.ok(startBranch > -1 && stopBranch > -1 && emptyCommand > -1);
  assert.ok(
    startBranch < emptyCommand,
    "POST /api/terminal {start:true} must not be rejected as an empty command",
  );
  assert.ok(
    stopBranch < emptyCommand,
    "POST /api/terminal {stop:true} must not be rejected as an empty command",
  );
});

test("backup endpoints are registered", () => {
  const server = read("scripts/server/serve.cjs");
  assert.match(server, /\/api\/backup\/info/);
  assert.match(server, /\/api\/backup\/export/);
  assert.match(server, /\/api\/backup\/import/);
  assert.match(server, /require\("\.\/backup\.cjs"\)/);
});

test("parallel downloads cannot crash the server on a write error", () => {
  const server = read("scripts/server/serve.cjs");
  const start = server.indexOf("function startParallelItemDownload(");
  assert.ok(start > -1, "parallel downloader must exist");
  const end = server.indexOf("async function runParallelBatch(", start);
  assert.ok(end > start, "parallel downloader must end before runParallelBatch");
  const downloader = server.slice(start, end);

  // The file stream lives in the shared resumable helper now, so the server
  // must delegate to it and handle its rejection.
  assert.match(downloader, /downloadWithResume\(/, "the parallel downloader must use the shared helper");
  assert.doesNotMatch(downloader, /createWriteStream\(tempPath\)/, "one place owns the write stream");
  assert.match(downloader, /\.catch\(/, "a failed item must be caught, never an unhandled rejection");

  const helper = read("scripts/server/resumable-download.cjs");
  assert.match(helper, /pipeline\(response, out\)/, "pipeline closes the stream when the response or the disk fails");
  assert.match(helper, /createWriteStream\(partPath/, "the helper writes the partial file");
});

test("the app is wrapped in the error boundary", () => {
  const main = read("app/frontend/src/main.jsx");
  assert.match(main, /ErrorBoundary/);
  assert.match(main, /<ErrorBoundary>[\s\S]*<App \/>[\s\S]*<\/ErrorBoundary>/);
});
