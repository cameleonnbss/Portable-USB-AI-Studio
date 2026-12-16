/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..", "..");
const DIALOG = fs.readFileSync(path.join(root, "app", "frontend", "src", "components", "ModelCompareDialog.jsx"), "utf8");
const API = fs.readFileSync(path.join(root, "app", "frontend", "src", "services", "api.js"), "utf8");
const CSS = fs.readFileSync(path.join(root, "app", "frontend", "src", "App.css"), "utf8");
const SERVE = fs.readFileSync(path.join(root, "scripts", "server", "serve.cjs"), "utf8");

test("the compare dialog starts a live job and polls both sides while they stream", () => {
  assert.match(API, /export async function startCompareJob\(/, "the API starts a comparison job");
  assert.match(API, /export async function getCompareJob\(/, "the API polls a comparison job");
  assert.match(API, /export async function cancelCompareJob\(/, "the API can stop a comparison");
  assert.match(DIALOG, /startCompareJob\(\{ modelA, modelB, question \}\)/, "the dialog starts the pair in one request");
  assert.match(DIALOG, /getCompareJob\(id\)/, "the dialog polls the running job");
  assert.match(DIALOG, /setTimeout\(\(\) => \{ pollJob\(id\); \}, 300\)/, "polls keep the columns live");
  assert.match(DIALOG, /chat-compare-status/, "each column shows its live status");
  assert.match(DIALOG, /item\.tokensPerSecond \? `\$\{Number\(item\.tokensPerSecond\)\.toFixed\(1\)\} tok\/s`/, "each side shows its live rate");
  assert.match(DIALOG, /job\.results\.map\(/, "both answers are rendered side by side");
  assert.match(DIALOG, /onClick=\{stopComparison\}/, "a running comparison can be stopped");
  assert.match(DIALOG, /cancelCompareJob\(job\.id\)/, "stop asks the server to cancel both streams");
  assert.match(DIALOG, /The same question goes to both models at the same time/, "the copy explains the parallel run");
  assert.match(CSS, /\.chat-compare-text\.is-streaming/, "the streaming column is styled");
  assert.match(CSS, /\.chat-compare-status/, "the live status is styled");
});

test("the server runs two llama-server processes side by side and exposes a polling job", () => {
  assert.match(SERVE, /async function launchCompareServer\(/, "one server is spawned per model");
  assert.match(SERVE, /Promise\.all\(\[[\s\S]*?launch\("A"[\s\S]*?launch\("B"/, "both models start together");
  assert.match(SERVE, /__port: serverInfo\.port/, "each stream goes to its own port");
  assert.match(SERVE, /side\.tokensPerSecond = Math\.round\(\(side\.tokens \/ decodeSeconds\) \* 100\) \/ 100/, "the live rate is computed from the stream");
  assert.match(SERVE, /requestPath === "\/api\/llm\/compare\/start"/, "the start route exists");
  assert.match(SERVE, /\/api\\\/llm\\\/compare\\\/jobs\\\/\(\[A-Za-z0-9_\]\+\)/, "the polling route exists");
  assert.match(SERVE, /function cancelCompareJob\(/, "a comparison can be cancelled");
  assert.match(SERVE, /await restorePrevious\(\);/, "the previous model is restored after the pair");
});
