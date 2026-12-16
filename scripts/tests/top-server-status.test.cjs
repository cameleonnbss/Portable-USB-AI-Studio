/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * The top bar shows the local model server state, its port and its model, and
 * gives one button to stop it and one to start it again.
 */

"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.resolve(__dirname, "..", "..");
const read = (...parts) => fs.readFileSync(path.join(root, ...parts), "utf8");

test("the top bar shows the local server state, port and loaded model", () => {
  const bar = read("app", "frontend", "src", "components", "TopStatusBar.jsx");
  assert.match(bar, /llmStatus = null/);
  assert.match(bar, /llmStatus\?\.port/);
  assert.match(bar, /llmStatus\?\.model/);
  assert.match(bar, /tr\("Local server"\)/);
  assert.match(bar, /tr\("Running"\)/);
  assert.match(bar, /tr\("Server stopped"\)/);
  assert.match(bar, /local-server-port/);
  assert.match(bar, /local-server-state/);
});

test("the top bar stops and starts the local model server by hand", () => {
  const bar = read("app", "frontend", "src", "components", "TopStatusBar.jsx");
  const app = read("app", "frontend", "src", "App.jsx");
  assert.match(bar, /onClick=\{onStopLlm\}/);
  assert.match(bar, /onClick=\{onStartLlm\}/);
  assert.match(bar, /tr\("Stop the local model server"\)/);
  assert.match(bar, /tr\("Start the local model server"\)/);
  assert.match(app, /await stopLlm\(\)/);
  assert.match(app, /await startLlm\(model, llmStatus\.settings \|\| \{\}\)/);
  assert.match(app, /llmStatus=\{llmStatus\}/);
  assert.match(app, /onStopLlm=\{handleStopLlm\}/);
  assert.match(app, /onStartLlm=\{handleStartLlm\}/);
});

test("the local server strip wraps to its own phone row", () => {
  const css = read("app", "frontend", "src", "App.css");
  const mobile = read("app", "frontend", "src", "mobile.css");
  assert.match(css, /\.local-server-action/);
  assert.match(css, /\.local-server-state\.ready/);
  assert.match(mobile, /\.local-server-info\s*\{[\s\S]*?order: 3/);
  assert.match(mobile, /\.local-server-action span\s*\{\s*display: none/);
});

test("the tablet top bar hides secondary labels instead of overflowing", () => {
  const mobile = read("app", "frontend", "src", "mobile.css");
  const block = mobile.match(/@media \(min-width: 821px\) and \(max-width: 1180px\) \{[\s\S]*?\n\}/)?.[0] || "";
  assert.match(block, /\.local-server-title/);
  assert.match(block, /\.telemetry-chip\s*\{[\s\S]*?display: none/);
  assert.match(block, /\.local-server-info\s*\{[\s\S]*?overflow: hidden/);
  assert.match(block, /\.local-server-action span\s*\{[\s\S]*?display: none/);
});
