/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * Where the Code Agent gets its answers from.
 *
 * Precedence: environment variables (docker/CI friendly) > saved settings
 * (app/config/agent-llm.json) > the studio's own llama.cpp process.
 */

"use strict";

const fs = require("fs");
const path = require("path");

function normalizeBaseUrl(value) {
  const raw = String(value == null ? "" : value).trim();
  if (!raw) return "";
  let url;
  try {
    url = new URL(raw);
  } catch (_) {
    throw new Error("Invalid URL. Use something like http://127.0.0.1:11434/v1");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("Only http(s) addresses are supported.");
  }
  return raw.replace(/\/+$/, "");
}

function readConfig(file) {
  try {
    const data = JSON.parse(fs.readFileSync(file, "utf8"));
    return {
      baseUrl: normalizeBaseUrl(data.baseUrl || ""),
      model: typeof data.model === "string" ? data.model.trim() : "",
      apiKey: typeof data.apiKey === "string" ? data.apiKey : "",
    };
  } catch (_) {
    return { baseUrl: "", model: "", apiKey: "" };
  }
}

function maskConfig(config = {}) {
  const apiKey = typeof config.apiKey === "string" ? config.apiKey : "";
  return {
    baseUrl: config.baseUrl || "",
    model: config.model || "",
    apiKeySet: Boolean(apiKey),
    apiKeyHint: apiKey ? `••••${apiKey.slice(-4)}` : "",
  };
}

/**
 * Merge a settings patch over the current config and write it atomically.
 * An empty apiKey keeps the saved one; clearApiKey removes it.
 */
function saveConfig(file, patch = {}, current = {}) {
  const next = {
    baseUrl: normalizeBaseUrl(patch.baseUrl === undefined ? current.baseUrl : patch.baseUrl),
    model: String(patch.model === undefined ? (current.model || "") : patch.model).trim(),
    apiKey: patch.clearApiKey === true
      ? ""
      : (typeof patch.apiKey === "string" && patch.apiKey ? patch.apiKey : (current.apiKey || "")),
  };
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temp = `${file}.tmp`;
  fs.writeFileSync(temp, `${JSON.stringify(next, null, 2)}\n`, "utf8");
  fs.renameSync(temp, file);
  return next;
}

function isLoopbackUrl(value) {
  try {
    const host = new URL(String(value)).hostname.toLowerCase().replace(/^\[|\]$/g, "");
    return host === "localhost" || host === "127.0.0.1" || host === "::1" || host === "0.0.0.0";
  } catch (_) {
    return false;
  }
}

function studioBackend({ localModel, localPort, skippedConfig }) {
  return {
    source: "local",
    origin: "studio",
    url: `http://127.0.0.1:${localPort}/v1`,
    model: localModel || "local-model",
    apiKey: "",
    ...(skippedConfig ? { skippedConfig } : {}),
  };
}

/**
 * Where the agent talks to a model.
 *
 * env > remote server saved in the app > the model loaded in the studio >
 * loopback server saved in the app.
 *
 * A saved server on 127.0.0.1/localhost is an Ollama or LM Studio instance on
 * the same machine; when the studio has its own model loaded that one is what
 * the user sees on screen, so it wins and the saved loopback server is reported
 * as skipped. A server on another host is an explicit choice and always wins.
 */
function resolveBackend({ envUrl = "", envModel = "", envKey = "", config = {}, localModel = "", localReady = true, localPort }) {
  const envBase = normalizeBaseUrl(envUrl);
  if (envBase) {
    return { source: "external", origin: "env", url: envBase, model: envModel || "external-model", apiKey: envKey || "" };
  }
  const studioModel = String(localModel || "").trim();
  const studioLoaded = Boolean(studioModel) && localReady !== false;
  if (config && config.baseUrl) {
    const external = {
      source: "external",
      origin: "settings",
      url: normalizeBaseUrl(config.baseUrl),
      model: config.model || "external-model",
      apiKey: config.apiKey || "",
    };
    if (studioLoaded && isLoopbackUrl(external.url)) {
      return studioBackend({
        localModel: studioModel,
        localPort,
        skippedConfig: { baseUrl: external.url, model: external.model },
      });
    }
    return external;
  }
  return studioBackend({ localModel: studioModel, localPort });
}

module.exports = {
  normalizeBaseUrl,
  isLoopbackUrl,
  readConfig,
  maskConfig,
  saveConfig,
  resolveBackend,
};
