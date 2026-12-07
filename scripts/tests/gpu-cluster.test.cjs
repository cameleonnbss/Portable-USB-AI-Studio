"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const cluster = require("../server/gpu-cluster.cjs");

function fakeFetch(handler) {
  const calls = [];
  const fetchImpl = async (url, init = {}) => {
    calls.push({ url, init });
    const result = await handler(url, init);
    return {
      ok: result.status >= 200 && result.status < 300,
      status: result.status,
      text: async () => JSON.stringify(result.body ?? {}),
    };
  };
  fetchImpl.calls = calls;
  return fetchImpl;
}

test("a node needs an http(s) URL", () => {
  assert.throws(() => cluster.normalizeNode({ baseUrl: "file:///etc" }), /http\(s\)/);
  assert.throws(() => cluster.normalizeNode({}), /http\(s\)/);
  const node = cluster.normalizeNode({ baseUrl: "http://192.168.1.30:8080/", name: "Big GPU" });
  assert.equal(node.baseUrl, "http://192.168.1.30:8080");
  assert.equal(node.name, "Big GPU");
  assert.equal(node.enabled, true);
});

test("the API key is masked on the way out", () => {
  const masked = cluster.maskNode({ id: "n", apiKey: "secret", baseUrl: "http://x" });
  assert.equal(masked.apiKey, "••••set");
  assert.equal(cluster.maskNode({ id: "n", apiKey: "" }).apiKey, "");
});

test("probe lists OpenAI models", async () => {
  const fetchImpl = fakeFetch(() => ({ status: 200, body: { data: [{ id: "qwen3-30b" }, { id: "llama-3" }] } }));
  const result = await cluster.probeNode({ id: "a", baseUrl: "http://gpu:8080", apiKey: "k" }, { fetchImpl });
  assert.equal(result.online, true);
  assert.deepEqual(result.models, ["qwen3-30b", "llama-3"]);
  assert.equal(fetchImpl.calls[0].url, "http://gpu:8080/v1/models");
  assert.equal(fetchImpl.calls[0].init.headers.Authorization, "Bearer k");
});

test("probe falls back to /health", async () => {
  const fetchImpl = fakeFetch((url) => (url.endsWith("/health") ? { status: 200, body: { status: "ok" } } : { status: 404, body: {} }));
  const result = await cluster.probeNode({ id: "b", baseUrl: "http://gpu:8081", model: "qwen" }, { fetchImpl });
  assert.equal(result.online, true);
  assert.deepEqual(result.models, ["qwen"]);
});

test("a dead node is reported offline with a reason", async () => {
  const fetchImpl = fakeFetch(() => ({ status: 502, body: {} }));
  const result = await cluster.probeNode({ id: "c", baseUrl: "http://gpu:8082" }, { fetchImpl });
  assert.equal(result.online, false);
  assert.ok(result.error);
});

test("ranking prefers the requested model, then the least busy node", () => {
  const nodes = [
    { id: "a", enabled: true, model: "llama-3", online: true },
    { id: "b", enabled: true, model: "qwen3-coder", online: true },
    { id: "c", enabled: false, model: "qwen3-coder", online: true },
  ];
  const ranked = cluster.rankNodes(nodes, { task: "qwen3-coder", load: { b: 2 } });
  assert.equal(ranked[0].id, "b");
  assert.equal(ranked.some((node) => node.id === "c"), false);
  // With b overloaded, the idle node wins even without the requested model.
  const busy = cluster.rankNodes(nodes, { task: "qwen3-coder", load: { b: 5 } });
  assert.equal(busy[0].id, "a");
});

test("chat posts an OpenAI completion and returns the text", async () => {
  const fetchImpl = fakeFetch(() => ({ status: 200, body: { model: "qwen", choices: [{ message: { content: "bonjour" } }], usage: { total_tokens: 12 } } }));
  const result = await cluster.chatOnNode({ id: "a", name: "Big GPU", baseUrl: "http://gpu:8080", model: "qwen" }, [{ role: "user", content: "salut" }], { fetchImpl });
  assert.equal(result.text, "bonjour");
  assert.equal(result.model, "qwen");
  assert.equal(result.node, "Big GPU");
  const body = JSON.parse(fetchImpl.calls[0].init.body);
  assert.equal(body.messages[0].content, "salut");
  assert.equal(body.stream, false);
});

test("summary counts online nodes and models", () => {
  const summary = cluster.clusterSummary(
    [{ id: "a" }, { id: "b" }],
    { a: { online: true, models: ["m1"] }, b: { online: false, models: [] } },
  );
  assert.equal(summary.nodes, 2);
  assert.equal(summary.online, 1);
  assert.equal(summary.totalModels, 1);
});
