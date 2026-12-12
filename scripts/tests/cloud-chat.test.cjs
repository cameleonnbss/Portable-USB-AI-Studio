/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

"use strict";

const assert = require("node:assert/strict");
const http = require("node:http");
const test = require("node:test");
const cloud = require("../server/cloud-chat.cjs");

function startFakeProvider() {
  const server = http.createServer((req, res) => {
    if (req.url === "/v1/chat/completions") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({
        model: "test-model",
        choices: [{ message: { role: "assistant", content: "OK" } }],
        usage: { prompt_tokens: 2, completion_tokens: 1, total_tokens: 3 },
      }));
      return;
    }
    if (req.url === "/bad/chat/completions") {
      res.writeHead(401, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: { message: "Incorrect API key provided: sk-secret" } }));
      return;
    }
    if (req.url === "/missing/chat/completions") {
      res.writeHead(404, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: { message: "model not found" } }));
      return;
    }
    if (req.url === "/html/chat/completions") {
      res.writeHead(200, { "Content-Type": "text/html" });
      res.end("<html><body>Welcome to nginx</body></html>");
      return;
    }
    if (req.url === "/empty/chat/completions") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ choices: [{ message: { role: "assistant", content: "" } }] }));
      return;
    }
    if (req.url === "/slow/chat/completions") {
      setTimeout(() => {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ choices: [{ message: { content: "late" } }] }));
      }, 300);
      return;
    }
    res.writeHead(500, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: { message: "unexpected path" } }));
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve({
      server,
      port: server.address().port,
      close: () => new Promise((done) => server.close(done)),
    }));
  });
}

function config(baseUrl = "http://127.0.0.1:1/v1", key = "sk-secret") {
  return { provider: "custom", baseUrl, model: "test-model", apiKey: key };
}

test("a valid endpoint answers and reports latency", async (t) => {
  const fake = await startFakeProvider();
  t.after(() => fake.close());
  const result = await cloud.testConnection(config(`http://127.0.0.1:${fake.port}/v1`));
  assert.equal(result.ok, true);
  assert.equal(result.sample, "OK");
  assert.ok(result.latencyMs >= 0);
  assert.equal(result.model, "test-model");
});

test("chat returns the text and the usage", async (t) => {
  const fake = await startFakeProvider();
  t.after(() => fake.close());
  const result = await cloud.chat(config(`http://127.0.0.1:${fake.port}/v1`), [
    { role: "system", content: "Be short." },
    { role: "user", content: "Hello" },
  ]);
  assert.equal(result.content, "OK");
  assert.equal(result.usage.total_tokens, 3);
});

test("a bad key is named clearly and never echoed", async (t) => {
  const fake = await startFakeProvider();
  t.after(() => fake.close());
  await assert.rejects(
    () => cloud.testConnection(config(`http://127.0.0.1:${fake.port}/bad`)),
    (error) => {
      assert.match(error.message, /API key was refused.*401/);
      assert.doesNotMatch(error.message, /sk-secret/);
      return true;
    },
  );
});

test("a wrong path is named clearly", async (t) => {
  const fake = await startFakeProvider();
  t.after(() => fake.close());
  await assert.rejects(
    () => cloud.testConnection(config(`http://127.0.0.1:${fake.port}/missing`)),
    /URL or the model was not found.*404/,
  );
});

test("an HTML answer is not accepted as an API response", async (t) => {
  const fake = await startFakeProvider();
  t.after(() => fake.close());
  await assert.rejects(
    () => cloud.chat(config(`http://127.0.0.1:${fake.port}/html`), [{ role: "user", content: "Hello" }]),
    /not an API response/,
  );
});

test("an empty answer is refused", async (t) => {
  const fake = await startFakeProvider();
  t.after(() => fake.close());
  await assert.rejects(
    () => cloud.chat(config(`http://127.0.0.1:${fake.port}/empty`), [{ role: "user", content: "Hello" }]),
    /reply had no text/,
  );
});

test("a slow server times out with a plain message", async (t) => {
  const fake = await startFakeProvider();
  t.after(() => fake.close());
  await assert.rejects(
    () => cloud.chat(config(`http://127.0.0.1:${fake.port}/slow`), [{ role: "user", content: "Hello" }], { timeoutMs: 50 }),
    /did not answer within 25 seconds/,
  );
});

test("an unreachable server is named clearly", async () => {
  await assert.rejects(
    () => cloud.testConnection(config("http://127.0.0.1:1/v1")),
    /refused the connection|Cannot reach/,
  );
});

test("URL and model validation happen before any request", () => {
  assert.throws(() => cloud.resolveConfig({ provider: "custom", baseUrl: "not-a-url", model: "m", apiKey: "k" }), /not valid/);
  assert.throws(() => cloud.resolveConfig({ provider: "custom", baseUrl: "ftp://example.com", model: "m", apiKey: "k" }), /http/);
  assert.throws(() => cloud.resolveConfig({ provider: "custom", baseUrl: "https://user:pass@example.com", model: "m", apiKey: "k" }), /user name or password/);
  assert.throws(() => cloud.resolveConfig({ provider: "openai", model: "gpt-4o-mini" }), /API key/);
  assert.throws(() => cloud.resolveConfig({ provider: "custom", baseUrl: "https://example.com/v1", apiKey: "k" }), /model name/);
});

test("the base URL is normalized and the chat path is not doubled", () => {
  assert.equal(cloud.normalizeBaseUrl("https://api.openai.com/v1/", "openai"), "https://api.openai.com/v1");
  assert.equal(cloud.normalizeBaseUrl("https://api.openai.com/v1/chat/completions", "openai"), "https://api.openai.com/v1");
});
