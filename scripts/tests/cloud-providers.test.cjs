/*
 * Provider-shape checks. No commercial key is required: this server returns
 * the exact JSON bodies and stream endings that OpenAI, Groq and Mistral send
 * for a bad key, a rate limit, a cut stream and an empty answer.
 */

"use strict";

const assert = require("node:assert/strict");
const http = require("node:http");
const test = require("node:test");
const cloud = require("../server/cloud-chat.cjs");

const BODIES = {
  openai: {
    401: {
      error: {
        message: "Incorrect API key provided: sk-test-secret.",
        type: "invalid_request_error",
        param: null,
        code: "invalid_api_key",
      },
    },
    429: {
      error: {
        message: "Rate limit reached for requests.",
        type: "requests",
        param: null,
        code: "rate_limit_exceeded",
      },
    },
  },
  groq: {
    401: {
      error: {
        message: "Invalid API Key",
        type: "invalid_request_error",
        code: "invalid_api_key",
      },
    },
    429: {
      error: {
        message: "Rate limit reached for model `llama-3.3-70b-versatile` on tokens per minute (TPM).",
        type: "tokens",
        code: "rate_limit_exceeded",
      },
    },
  },
  mistral: {
    401: { detail: "Invalid API Key" },
    429: {
      object: "error",
      message: "Rate limit exceeded",
      type: "rate_limited",
      param: null,
      code: "1300",
      raw_status_code: 429,
    },
  },
};

function startProvider() {
  const server = http.createServer((req, res) => {
    const match = String(req.url || "").match(/^\/sim\/(openai|groq|mistral)\/(401|429|cut|empty)\/chat\/completions$/);
    if (!match) {
      res.writeHead(404, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: { message: "not found" } }));
      return;
    }
    const [, provider, scenario] = match;
    if (scenario === "401" || scenario === "429") {
      res.writeHead(Number(scenario), { "Content-Type": "application/json" });
      res.end(JSON.stringify(BODIES[provider][scenario]));
      return;
    }
    res.writeHead(200, { "Content-Type": "text/event-stream" });
    if (scenario === "cut") {
      res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: "Partial answer" } }] })}\n\n`);
      setTimeout(() => res.destroy(), 30);
      return;
    }
    res.end("data: [DONE]\n\n");
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve({
      server,
      port: server.address().port,
      close: () => new Promise((done) => server.close(done)),
    }));
  });
}

function config(port, provider, scenario) {
  return {
    provider,
    baseUrl: `http://127.0.0.1:${port}/sim/${provider}/${scenario}`,
    model: "test-model",
    apiKey: "sk-test-secret",
  };
}

for (const provider of ["openai", "groq", "mistral"]) {
  test(`${provider}: a bad key gives one clear message and no secret`, async (t) => {
    const fake = await startProvider();
    t.after(() => fake.close());
    await assert.rejects(
      () => cloud.chat(config(fake.port, provider, "401"), [{ role: "user", content: "Hello" }]),
      (error) => {
        assert.equal(error.providerStatus, 401);
        assert.match(error.message, /API key was refused \(HTTP 401\)/);
        assert.doesNotMatch(error.message, /sk-test-secret/);
        return true;
      },
    );
  });

  test(`${provider}: a rate limit gives one clear message`, async (t) => {
    const fake = await startProvider();
    t.after(() => fake.close());
    await assert.rejects(
      () => cloud.chat(config(fake.port, provider, "429"), [{ role: "user", content: "Hello" }]),
      (error) => {
        assert.equal(error.providerStatus, 429);
        assert.match(error.message, /provider is limiting requests \(HTTP 429\)/);
        assert.doesNotMatch(error.message, /sk-test-secret/);
        return true;
      },
    );
  });

  test(`${provider}: a cut stream keeps the text and names the cut`, async (t) => {
    const fake = await startProvider();
    t.after(() => fake.close());
    const pieces = [];
    await assert.rejects(
      () => cloud.streamChat(
        config(fake.port, provider, "cut"),
        [{ role: "user", content: "Hello" }],
        { onEvent: (event) => { if (event.type === "delta") pieces.push(event.content); } },
      ),
      /connection stopped while the model was answering.*text above is kept/,
    );
    assert.deepEqual(pieces, ["Partial answer"]);
  });

  test(`${provider}: an empty stream is refused with a clear message`, async (t) => {
    const fake = await startProvider();
    t.after(() => fake.close());
    await assert.rejects(
      () => cloud.streamChat(config(fake.port, provider, "empty"), [{ role: "user", content: "Hello" }], { onEvent: () => {} }),
      /empty answer/,
    );
  });
}
