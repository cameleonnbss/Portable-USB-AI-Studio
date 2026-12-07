"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const connectors = require("../server/connectors.cjs");

function fakeFetch(handler) {
  const calls = [];
  const fetchImpl = async (url, init = {}) => {
    calls.push({ url, init });
    const result = await handler(url, init);
    return {
      ok: result.status >= 200 && result.status < 300,
      status: result.status,
      text: async () => (typeof result.body === "string" ? result.body : JSON.stringify(result.body ?? "")),
      json: async () => result.body,
    };
  };
  fetchImpl.calls = calls;
  return fetchImpl;
}

test("validates required fields", () => {
  assert.equal(connectors.validateConnector("nope", {}).ok, false);
  assert.equal(connectors.validateConnector("github", {}).ok, false);
  assert.equal(connectors.validateConnector("github", { token: "t" }).ok, true);
  assert.equal(connectors.validateConnector("telegram", { botToken: "t", chatId: "1" }).ok, true);
});

test("secrets are masked, never echoed", () => {
  const masked = connectors.maskConfig({ token: "ghp_secretvalue", repo: "me/project" });
  assert.match(masked.token, /^••••/);
  assert.doesNotMatch(masked.token, /ghp_secret/);
  assert.equal(masked.repo, "me/project");
});

test("telegram send hits the bot API", async () => {
  const fetchImpl = fakeFetch(() => ({ status: 200, body: { ok: true, result: { message_id: 42 } } }));
  const result = await connectors.executeConnector(
    { type: "telegram", config: { botToken: "123:abc", chatId: "99" } },
    "send",
    { text: "hello" },
    { fetchImpl },
  );
  assert.equal(result.messageId, 42);
  assert.match(fetchImpl.calls[0].url, /bot123:abc\/sendMessage/);
  const body = JSON.parse(fetchImpl.calls[0].init.body);
  assert.equal(body.chat_id, "99");
  assert.equal(body.text, "hello");
});

test("discord posts content to the webhook", async () => {
  const fetchImpl = fakeFetch(() => ({ status: 204, body: "" }));
  const result = await connectors.executeConnector({ type: "discord", config: { webhookUrl: "https://discord.test/hook" } }, "send", { text: "yo" }, { fetchImpl });
  assert.equal(result.ok, true);
  assert.equal(JSON.parse(fetchImpl.calls[0].init.body).content, "yo");
});

test("github lists issues with a bearer token", async () => {
  const fetchImpl = fakeFetch(() => ({ status: 200, body: [{ number: 3, title: "Bug", state: "open", html_url: "https://github.test/3" }] }));
  const result = await connectors.executeConnector({ type: "github", config: { token: "tok", repo: "me/project" } }, "issues", {}, { fetchImpl });
  assert.equal(result.issues[0].number, 3);
  assert.equal(fetchImpl.calls[0].init.headers.Authorization, "Bearer tok");
  assert.match(fetchImpl.calls[0].url, /repos\/me\/project\/issues/);
});

test("github create_issue posts and returns the number", async () => {
  const fetchImpl = fakeFetch(() => ({ status: 201, body: { number: 7, html_url: "https://github.test/7" } }));
  const result = await connectors.executeConnector({ type: "github", config: { token: "tok", repo: "me/project" } }, "create_issue", { body: { title: "New" } }, { fetchImpl });
  assert.equal(result.number, 7);
  assert.equal(JSON.parse(fetchImpl.calls[0].init.body).title, "New");
});

test("http connector only accepts http(s) and reports status", async () => {
  const fetchImpl = fakeFetch(() => ({ status: 200, body: { ok: 1 } }));
  const ok = await connectors.executeConnector({ type: "http", config: { baseUrl: "https://api.test/ping" } }, "get", {}, { fetchImpl });
  assert.equal(ok.ok, true);
  await assert.rejects(() => connectors.executeConnector({ type: "http", config: { baseUrl: "file:///etc/passwd" } }, "get", {}, { fetchImpl }), /http\(s\)/);
});

test("missing text is refused before any request", async () => {
  const fetchImpl = fakeFetch(() => ({ status: 200, body: {} }));
  await assert.rejects(() => connectors.executeConnector({ type: "telegram", config: { botToken: "t", chatId: "1" } }, "send", {}, { fetchImpl }), /Nothing to send/);
  assert.equal(fetchImpl.calls.length, 0);
});
