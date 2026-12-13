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
  const state = { aborted: 0, lastBody: null };
  const server = http.createServer((req, res) => {
    if (req.url === "/settings/chat/completions") {
      let raw = "";
      req.on("data", (chunk) => { raw += chunk; });
      req.on("end", () => {
        state.lastBody = JSON.parse(raw);
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ choices: [{ message: { role: "assistant", content: "SETTINGS-OK" } }] }));
      });
      return;
    }
    if (req.url === "/stream-settings/chat/completions") {
      let raw = "";
      req.on("data", (chunk) => { raw += chunk; });
      req.on("end", () => {
        state.lastBody = JSON.parse(raw);
        res.writeHead(200, { "Content-Type": "text/event-stream" });
        res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: "STREAM-SETTINGS-OK" } }] })}\n\n`);
        res.write("data: [DONE]\n\n");
        res.end();
      });
      return;
    }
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
    if (req.url === "/stream/chat/completions") {
      res.writeHead(200, { "Content-Type": "text/event-stream" });
      const pieces = ["Hello", " from", " the stream"];
      pieces.forEach((piece, index) => {
        setTimeout(() => {
          if (!res.writableEnded) {
            res.write(`data: ${JSON.stringify({ model: "stream-model", choices: [{ delta: { content: piece } }] })}\n\n`);
            if (index === pieces.length - 1) {
              res.write(`data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: "stop" }], usage: { completion_tokens: 5 } })}\n\n`);
              res.write("data: [DONE]\n\n");
              res.end();
            }
          }
        }, 40 * (index + 1));
      });
      return;
    }
    if (req.url === "/plain/chat/completions") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ model: "plain-model", choices: [{ message: { content: "One block" } }] }));
      return;
    }
    if (req.url === "/stream-error/chat/completions") {
      res.writeHead(200, { "Content-Type": "text/event-stream" });
      res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: "Partial" } }] })}\n\n`);
      setTimeout(() => {
        res.write(`data: ${JSON.stringify({ error: { message: "quota exceeded" } })}\n\n`);
        res.end();
      }, 40);
      return;
    }
    if (req.url === "/stream-cut/chat/completions") {
      res.writeHead(200, { "Content-Type": "text/event-stream" });
      res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: "Cut off" } }] })}\n\n`);
      setTimeout(() => res.destroy(), 40);
      return;
    }
    if (req.url === "/stream-empty/chat/completions") {
      res.writeHead(200, { "Content-Type": "text/event-stream" });
      res.end("data: [DONE]\n\n");
      return;
    }
    if (req.url === "/stream-401/chat/completions") {
      res.writeHead(401, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: { message: "bad key" } }));
      return;
    }
    if (req.url === "/stream-abort/chat/completions") {
      res.writeHead(200, { "Content-Type": "text/event-stream" });
      let count = 0;
      const timer = setInterval(() => {
        count += 1;
        if (!res.writableEnded) {
          res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: ` part${count}` } }] })}\n\n`);
        }
      }, 60);
      res.on("close", () => {
        clearInterval(timer);
        state.aborted += 1;
      });
      return;
    }
    res.writeHead(500, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: { message: "unexpected path" } }));
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve({
      server,
      port: server.address().port,
      state,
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

test("per-conversation settings reach the provider and local model choice does not", async (t) => {
  const fake = await startFakeProvider();
  t.after(() => fake.close());
  const result = await cloud.chat(
    config(`http://127.0.0.1:${fake.port}/settings`),
    [
      { role: "system", content: "Your name is Nova." },
      { role: "user", content: "What is your name?" },
    ],
    { maxTokens: 8192, temperature: 1.3 },
  );
  assert.equal(result.content, "SETTINGS-OK");
  assert.equal(fake.state.lastBody.messages[0].content, "Your name is Nova.");
  assert.equal(fake.state.lastBody.max_tokens, 8192);
  assert.equal(fake.state.lastBody.temperature, 1.3);
  assert.equal("localModel" in fake.state.lastBody, false);
  assert.equal("chatSettings" in fake.state.lastBody, false);
});

test("the streaming path sends the same settings", async (t) => {
  const fake = await startFakeProvider();
  t.after(() => fake.close());
  const pieces = [];
  const result = await cloud.streamChat(
    config(`http://127.0.0.1:${fake.port}/stream-settings`),
    [
      { role: "system", content: "Your name is Nova." },
      { role: "user", content: "What is your name?" },
    ],
    { maxTokens: 256, temperature: 1.3, onEvent: (event) => { if (event.type === "delta") pieces.push(event.content); } },
  );
  assert.equal(result.content, "STREAM-SETTINGS-OK");
  assert.equal(pieces.join(""), "STREAM-SETTINGS-OK");
  assert.equal(fake.state.lastBody.max_tokens, 256);
  assert.equal(fake.state.lastBody.temperature, 1.3);
  assert.equal(fake.state.lastBody.messages[0].content, "Your name is Nova.");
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

test("a streamed answer arrives in several deltas", async (t) => {
  const fake = await startFakeProvider();
  t.after(() => fake.close());
  const events = [];
  const result = await cloud.streamChat(config(`http://127.0.0.1:${fake.port}/stream`), [
    { role: "user", content: "Hello" },
  ], { onEvent: (event) => events.push(event) });
  const deltas = events.filter((event) => event.type === "delta");
  assert.equal(deltas.length, 3);
  assert.equal(result.content, "Hello from the stream");
  assert.equal(deltas.map((event) => event.content).join(""), result.content);
  assert.equal(events.at(-1).type, "done");
  assert.equal(events.at(-1).usage.completion_tokens, 5);
});

test("a server without streaming is read as one delta", async (t) => {
  const fake = await startFakeProvider();
  t.after(() => fake.close());
  const events = [];
  const result = await cloud.streamChat(config(`http://127.0.0.1:${fake.port}/plain`), [
    { role: "user", content: "Hello" },
  ], { onEvent: (event) => events.push(event) });
  assert.equal(result.content, "One block");
  assert.deepEqual(events.filter((event) => event.type === "delta").map((event) => event.content), ["One block"]);
  assert.equal(events.at(-1).type, "done");
});

test("a 401 before the stream starts is named clearly", async (t) => {
  const fake = await startFakeProvider();
  t.after(() => fake.close());
  const events = [];
  await assert.rejects(
    () => cloud.streamChat(config(`http://127.0.0.1:${fake.port}/stream-401`), [{ role: "user", content: "Hi" }], { onEvent: (event) => events.push(event) }),
    (error) => {
      assert.match(error.message, /API key was refused.*401/);
      assert.equal(events.length, 0);
      return true;
    },
  );
});

test("an error in the stream keeps the deltas already sent", async (t) => {
  const fake = await startFakeProvider();
  t.after(() => fake.close());
  const events = [];
  await assert.rejects(
    () => cloud.streamChat(config(`http://127.0.0.1:${fake.port}/stream-error`), [{ role: "user", content: "Hi" }], { onEvent: (event) => events.push(event) }),
    /provider stopped the answer.*quota exceeded/,
  );
  assert.deepEqual(events.filter((event) => event.type === "delta").map((event) => event.content), ["Partial"]);
});

test("a network cut mid-stream keeps the text and says what happened", async (t) => {
  const fake = await startFakeProvider();
  t.after(() => fake.close());
  const events = [];
  await assert.rejects(
    () => cloud.streamChat(config(`http://127.0.0.1:${fake.port}/stream-cut`), [{ role: "user", content: "Hi" }], { onEvent: (event) => events.push(event) }),
    /connection stopped while the model was answering.*text above is kept/,
  );
  assert.deepEqual(events.filter((event) => event.type === "delta").map((event) => event.content), ["Cut off"]);
});

test("an empty stream is refused", async (t) => {
  const fake = await startFakeProvider();
  t.after(() => fake.close());
  await assert.rejects(
    () => cloud.streamChat(config(`http://127.0.0.1:${fake.port}/stream-empty`), [{ role: "user", content: "Hi" }], { onEvent: () => {} }),
    /empty answer/,
  );
});

test("stop aborts the provider request and keeps the text", async (t) => {
  const fake = await startFakeProvider();
  t.after(() => fake.close());
  const events = [];
  const controller = new AbortController();
  const pending = cloud.streamChat(config(`http://127.0.0.1:${fake.port}/stream-abort`), [
    { role: "user", content: "Hi" },
  ], {
    signal: controller.signal,
    onEvent: (event) => {
      events.push(event);
      if (event.type === "delta") controller.abort();
    },
  });
  await assert.rejects(pending, (error) => error.name === "AbortError");
  await new Promise((done) => setTimeout(done, 120));
  assert.ok(events.some((event) => event.type === "delta"));
  assert.equal(fake.state.aborted, 1);
});
