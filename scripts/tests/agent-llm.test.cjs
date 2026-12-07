/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const llm = require("../server/agent-llm.cjs");

function tempFile() {
  return path.join(fs.mkdtempSync(path.join(os.tmpdir(), "studio-llm-")), "config", "agent-llm.json");
}

test("normalizeBaseUrl trims slashes and rejects non-http values", () => {
  assert.equal(llm.normalizeBaseUrl(" http://127.0.0.1:11434/v1/ "), "http://127.0.0.1:11434/v1");
  assert.equal(llm.normalizeBaseUrl(""), "");
  assert.throws(() => llm.normalizeBaseUrl("ftp://example.com"), /Only http\(s\)/);
  assert.throws(() => llm.normalizeBaseUrl("not a url"), /Invalid URL/);
});

test("saveConfig keeps the key unless replaced or cleared", () => {
  const file = tempFile();
  let config = llm.saveConfig(file, { baseUrl: "http://localhost:1234/v1/", model: " qwen ", apiKey: "sk-secret-1234" });
  assert.equal(config.baseUrl, "http://localhost:1234/v1");
  assert.equal(config.model, "qwen");
  assert.equal(config.apiKey, "sk-secret-1234");

  config = llm.saveConfig(file, { model: "llama" }, config);
  assert.equal(config.apiKey, "sk-secret-1234", "blank apiKey must keep the saved one");
  assert.equal(config.model, "llama");

  config = llm.saveConfig(file, { clearApiKey: true }, config);
  assert.equal(config.apiKey, "");

  const reread = llm.readConfig(file);
  assert.deepEqual(reread, { baseUrl: "http://localhost:1234/v1", model: "llama", apiKey: "" });
});

test("readConfig tolerates missing and corrupt files", () => {
  assert.deepEqual(llm.readConfig(path.join(os.tmpdir(), "nope", "agent.json")), { baseUrl: "", model: "", apiKey: "" });
  const file = tempFile();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, "{broken");
  assert.deepEqual(llm.readConfig(file), { baseUrl: "", model: "", apiKey: "" });
});

test("maskConfig never returns the api key", () => {
  const masked = llm.maskConfig({ baseUrl: "http://x/v1", model: "m", apiKey: "sk-abcdef" });
  assert.equal(masked.apiKeySet, true);
  assert.equal(masked.apiKeyHint, "••••cdef");
  assert.equal(JSON.stringify(masked).includes("sk-abcdef"), false);
});

test("resolveBackend prefers env, then settings, then the studio model", () => {
  const env = llm.resolveBackend({
    envUrl: "http://env:1/v1/",
    envModel: "env-model",
    envKey: "env-key",
    config: { baseUrl: "http://settings:2/v1", model: "settings-model" },
    localPort: 8080,
  });
  assert.equal(env.source, "external");
  assert.equal(env.origin, "env");
  assert.equal(env.url, "http://env:1/v1");
  assert.equal(env.model, "env-model");
  assert.equal(env.apiKey, "env-key");

  const settings = llm.resolveBackend({
    config: { baseUrl: "http://settings:2/v1", model: "settings-model" },
    localModel: "local.gguf",
    localPort: 8080,
  });
  assert.equal(settings.origin, "settings");
  assert.equal(settings.url, "http://settings:2/v1");

  const local = llm.resolveBackend({ localModel: "local.gguf", localPort: 8080 });
  assert.deepEqual(local, {
    source: "local", origin: "studio", url: "http://127.0.0.1:8080/v1", model: "local.gguf", apiKey: "",
  });
});

test("a studio model wins over a saved loopback server, a remote server still wins", () => {
  const studio = llm.resolveBackend({
    config: { baseUrl: "http://127.0.0.1:11434/v1", model: "qwen2.5-coder:7b" },
    localModel: "gemma-3-12b-abliterated.gguf",
    localReady: true,
    localPort: 8080,
  });
  assert.equal(studio.source, "local");
  assert.equal(studio.origin, "studio");
  assert.equal(studio.model, "gemma-3-12b-abliterated.gguf");
  assert.equal(studio.url, "http://127.0.0.1:8080/v1");
  assert.deepEqual(studio.skippedConfig, { baseUrl: "http://127.0.0.1:11434/v1", model: "qwen2.5-coder:7b" });

  const remote = llm.resolveBackend({
    config: { baseUrl: "http://192.168.1.20:11434/v1", model: "remote-model" },
    localModel: "local.gguf",
    localPort: 8080,
  });
  assert.equal(remote.origin, "settings");
  assert.equal(remote.model, "remote-model");
  assert.equal(remote.skippedConfig, undefined);

  // Nothing loaded in the studio: the saved loopback server is all we have.
  const noStudio = llm.resolveBackend({
    config: { baseUrl: "http://localhost:11434/v1", model: "qwen2.5-coder:7b" },
    localModel: "",
    localPort: 8080,
  });
  assert.equal(noStudio.origin, "settings");
  assert.equal(noStudio.model, "qwen2.5-coder:7b");
});
