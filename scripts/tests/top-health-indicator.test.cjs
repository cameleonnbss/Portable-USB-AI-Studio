/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * The top bar health chip tells how fast the local server answers, how much
 * memory is readable, and shows a clear red light when the model is unloaded
 * or when the server no longer answers.
 */

"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.resolve(__dirname, "..", "..");
const read = (...parts) => fs.readFileSync(path.join(root, ...parts), "utf8");

test("the health check measures the server response time", () => {
  const api = read("app", "frontend", "src", "services", "api.js");
  const start = api.indexOf("export async function getHealth()");
  const end = api.indexOf("\nexport async function getDiagnostics", start);
  const fn = api.slice(start, end);
  assert.ok(start >= 0 && end > start);
  assert.match(fn, /performance\.now/);
  assert.match(fn, /latencyMs: elapsedMs\(\)/);
  assert.match(fn, /checkedAt: Date\.now\(\)/);
  assert.match(fn, /reachable: true/);
  assert.match(fn, /latencyMs: null/);
  assert.match(fn, /reachable: false/);
});

test("the top bar shows latency, readable memory and a red light for both failures", () => {
  const bar = read("app", "frontend", "src", "components", "TopStatusBar.jsx");
  const app = read("app", "frontend", "src", "App.jsx");
  const css = read("app", "frontend", "src", "App.css");
  assert.match(bar, /health = null/);
  assert.match(bar, /serverOffline = false/);
  assert.match(bar, /health-chip/);
  assert.match(bar, /health-dot/);
  assert.match(bar, /healthLevel/);
  assert.match(bar, /serverOffline \|\| health\?\.reachable === false/, "a silent server turns the light red");
  assert.match(bar, /!llmReady/, "an unloaded model turns the light red");
  assert.match(bar, /tr\("Server not responding"\)/);
  assert.match(bar, /tr\("Model unloaded"\)/);
  assert.match(bar, /tr\("Healthy"\)/);
  assert.match(bar, /health\?\.latencyMs/);
  assert.match(bar, /telemetry\?\.ram_used_gb/);
  assert.match(bar, /tr\("Response time"\)/);
  assert.match(bar, /tr\("Memory used"\)/);
  assert.match(app, /setHealth\(report\)/, "the polling loop refreshes the health chip");
  assert.match(app, /health=\{health\}/);
  assert.match(app, /serverOffline=\{serverOffline\}/);
  assert.match(css, /\.health-chip\.red[\s\S]*?--md-sys-color-error/);
  assert.match(css, /\.health-dot\.red[\s\S]*?--md-sys-color-error/);
  const mobile = read("app", "frontend", "src", "mobile.css");
  assert.match(mobile, /\.top-status-bar \.telemetry-chip\.health-chip[\s\S]*?display: inline-flex !important/);
});

test("the health labels are French in the French interface", async () => {
  const { phraseFor } = await import("../../app/frontend/src/i18n/catalog.mjs");
  assert.equal(phraseFor("fr", "Model unloaded"), "Modèle déchargé");
  assert.equal(phraseFor("fr", "Server not responding"), "Serveur muet");
  assert.equal(phraseFor("fr", "Response time"), "Temps de réponse");
  assert.equal(phraseFor("fr", "Memory used"), "Mémoire utilisée");
  assert.equal(phraseFor("fr", "No answer"), "Aucune réponse");
  assert.equal(phraseFor("en", "Model unloaded"), "Model unloaded");
});
