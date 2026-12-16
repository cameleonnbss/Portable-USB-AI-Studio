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
const { pathToFileURL } = require("node:url");

const FRONTEND = path.join(__dirname, "..", "..", "app", "frontend", "src");

async function metrics() {
  return import(pathToFileURL(path.join(FRONTEND, "utils", "generationMetrics.mjs")).href);
}

test("streaming stats show the rate and first-token time while text arrives", async () => {
  const { buildStreamingStats, formatDurationMs, formatGenerationTime, validFirstTokenMs } = await metrics();
  const stats = buildStreamingStats({
    tokens: 12,
    firstTokenMs: 420,
    elapsedSeconds: 2,
    decodeSeconds: 1,
  });
  assert.equal(stats.status, "streaming");
  assert.equal(stats.tokens, 12);
  assert.equal(stats.firstTokenMs, 420);
  assert.equal(stats.tokensPerSecond, 12);
  assert.equal(stats.seconds, 2);
  assert.equal(formatDurationMs(stats.firstTokenMs), "420 ms");
  assert.equal(formatDurationMs(1250), "1.25 s");
  assert.equal(formatGenerationTime(2), "2.00 s");
  assert.equal(formatGenerationTime(0.42), "420 ms");
  assert.equal(validFirstTokenMs(undefined), null);
  assert.equal(validFirstTokenMs(-3), null);
  assert.equal(validFirstTokenMs("350"), 350);
});

test("a finished answer keeps the server first-token time and decode rate", async () => {
  const { finalizeGenerationStats } = await metrics();
  const stats = finalizeGenerationStats({
    serverStats: {
      status: "complete",
      tokens: 40,
      seconds: 3,
      tokensPerSecond: 18.5,
      firstTokenMs: 240,
      finishReason: "stop",
    },
    fallbackTokens: 39,
    fallbackFirstTokenMs: 500,
    elapsedSeconds: 4,
  });
  assert.equal(stats.status, "complete");
  assert.equal(stats.tokens, 40);
  assert.equal(stats.firstTokenMs, 240, "the real server measurement wins over the local poll");
  assert.equal(stats.tokensPerSecond, 18.5, "the decode rate is not replaced by total time");
  assert.equal(stats.seconds, 3);
  assert.equal(stats.truncated, false);

  const local = finalizeGenerationStats({
    serverStats: { tokens: 20, status: "stopped" },
    fallbackFirstTokenMs: 300,
    elapsedSeconds: 2,
  });
  assert.equal(local.status, "stopped");
  assert.equal(local.firstTokenMs, 300);
  assert.equal(local.tokensPerSecond, 10);
});

test("the chat interface displays first-token time, rate and keeps Stop reliable", () => {
  const chat = fs.readFileSync(path.join(FRONTEND, "components", "TextChat.jsx"), "utf8");
  const api = fs.readFileSync(path.join(FRONTEND, "services", "api.js"), "utf8");
  assert.match(chat, /tr\("First token"\)/, "the message stats show the first-token time");
  assert.match(chat, /tok\/s/, "the message stats show the decode rate");
  assert.match(chat, /firstTokenMs/, "the message stores the first-token time");
  assert.match(chat, /finalizeGenerationStats\(/, "finished messages keep the server measurements");
  assert.match(api, /keepalive: true/, "Stop still reaches the server when the tab closes");
});

test("a returning tab restores finished and stopped answers with their state", async () => {
  const chat = fs.readFileSync(path.join(FRONTEND, "components", "TextChat.jsx"), "utf8");
  const catalogUrl = pathToFileURL(path.join(FRONTEND, "i18n", "catalog.mjs")).href;
  const { phraseFor } = await import(catalogUrl);
  assert.equal(phraseFor("fr", "Completed"), "Terminée");
  assert.equal(phraseFor("fr", "Stopped"), "Arrêtée");
  assert.match(chat, /tr\("Completed"\)/, "a finished answer says so");
  assert.match(chat, /tr\("Stopped"\)/, "a stopped answer says so in the chosen language");
  assert.match(chat, /\["starting", "running", "done", "cancelled"\]\.includes\(job\.status\)/, "a stopped server job is checked on return");
  assert.match(chat, /job\.status === "cancelled"/, "a stopped server job is restored");
  assert.match(chat, /serverStats: \{\s*\.\.\.\(job\.generationStats \|\| \{\}\), status: "stopped" \}/, "the restored answer keeps the stopped state");
});
