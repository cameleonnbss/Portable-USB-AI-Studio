/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * Minimal client for OpenAI-compatible chat APIs. It powers the first-run
 * "test the connection" button and the cloud chat path. Keys are never stored
 * or logged here: the caller passes them in and they stay in the request.
 */

"use strict";

const DEFAULT_TIMEOUT_MS = 25000;

const PROVIDERS = {
  openai: { label: "OpenAI", baseUrl: "https://api.openai.com/v1", model: "gpt-4o-mini" },
  openrouter: { label: "OpenRouter", baseUrl: "https://openrouter.ai/api/v1", model: "openai/gpt-4o-mini" },
  groq: { label: "Groq", baseUrl: "https://api.groq.com/openai/v1", model: "llama-3.3-70b-versatile" },
  mistral: { label: "Mistral", baseUrl: "https://api.mistral.ai/v1", model: "mistral-small-latest" },
  custom: { label: "Custom OpenAI-compatible server", baseUrl: "", model: "" },
};

class CloudError extends Error {
  constructor(message, { kind = "config", httpStatus = 400, providerStatus = 0 } = {}) {
    super(message);
    this.name = "CloudError";
    this.kind = kind;
    this.httpStatus = httpStatus;
    this.providerStatus = providerStatus;
  }
}

function sanitize(value, secret) {
  const text = String(value || "");
  return secret ? text.split(secret).join("***") : text;
}

function providerPreset(provider) {
  const id = String(provider || "openai").trim().toLowerCase();
  const preset = PROVIDERS[id] || PROVIDERS.openai;
  return { id: PROVIDERS[id] ? id : "openai", ...preset };
}

function normalizeBaseUrl(value, provider) {
  const preset = providerPreset(provider);
  const raw = String(value || "").trim() || preset.baseUrl;
  if (!raw) {
    throw new CloudError("Enter the server URL, for example https://api.openai.com/v1.", { kind: "config" });
  }
  let url;
  try {
    url = new URL(raw);
  } catch (_) {
    throw new CloudError("The server URL is not valid. Use a full address such as https://api.openai.com/v1.", { kind: "config" });
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new CloudError("The server URL must start with http:// or https://.", { kind: "config" });
  }
  if (url.username || url.password) {
    throw new CloudError("Do not put a user name or password in the URL. Use the API key field.", { kind: "config" });
  }
  url.search = "";
  url.hash = "";
  let pathname = url.pathname.replace(/\/+$/, "");
  if (pathname.endsWith("/chat/completions")) pathname = pathname.slice(0, -"/chat/completions".length);
  url.pathname = pathname || "/";
  return url.toString().replace(/\/$/, "");
}

function resolveConfig(input = {}) {
  const preset = providerPreset(input.provider);
  const baseUrl = normalizeBaseUrl(input.baseUrl, preset.id);
  const model = String(input.model || preset.model || "").trim();
  if (!model) throw new CloudError("Enter the model name. The provider page shows the exact name.", { kind: "config" });
  const apiKey = String(input.apiKey || "").trim();
  if (!apiKey) throw new CloudError("Enter the API key. Keys are listed on the provider's website.", { kind: "auth", httpStatus: 401 });
  return { provider: preset.id, baseUrl, model, apiKey };
}

function cleanDetail(text) {
  return String(text || "")
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 300);
}

async function readErrorBody(response) {
  let text = "";
  try {
    text = (await response.text()).slice(0, 4000);
  } catch (_) {}
  let detail = "";
  try {
    const data = JSON.parse(text);
    detail = data?.error?.message || data?.message || (typeof data?.error === "string" ? data.error : "");
  } catch (_) {
    detail = text;
  }
  return cleanDetail(detail);
}

function httpMessage(status, detail, apiKey) {
  const safeDetail = sanitize(detail, apiKey);
  if (status === 401 || status === 403) {
    return `The API key was refused (HTTP ${status}). Check the key and that it belongs to this provider.`;
  }
  if (status === 404) {
    return "The server URL or the model was not found (HTTP 404). Check the URL (it should end in /v1) and the model name.";
  }
  if (status === 429) {
    return "The provider is limiting requests (HTTP 429). Wait a minute, then try again.";
  }
  if (status >= 500) {
    return `The provider has a server error (HTTP ${status}). Try again later.`;
  }
  if (safeDetail) {
    return `The provider refused the request (HTTP ${status}): ${safeDetail}`;
  }
  return `The provider refused the request (HTTP ${status}). Check the URL, the model and the key.`;
}

function networkMessage(error, apiKey) {
  const code = error?.cause?.code || error?.code || "";
  if (error?.name === "AbortError" || code === "ABORT_ERR") {
    return "The server did not answer within 25 seconds. Check the URL and the network.";
  }
  if (code === "ENOTFOUND" || code === "EAI_AGAIN") {
    return "Cannot find the server. Check the URL and the internet connection.";
  }
  if (code === "ECONNREFUSED") {
    return "The server refused the connection. Check the URL and the port number.";
  }
  if (code === "ECONNRESET" || code === "ETIMEDOUT") {
    return "The connection stopped before an answer. Check the network and try again.";
  }
  if (String(code).includes("CERT") || String(code).includes("SSL")) {
    return "The server certificate is not valid. Check the URL.";
  }
  const message = sanitize(error?.message || "", apiKey);
  return `Cannot reach the server. Check the URL and the network.${message ? ` (${message})` : ""}`;
}

function historyMessages(messages, apiKey) {
  if (!Array.isArray(messages) || messages.length === 0) {
    throw new CloudError("There is no message to send.", { kind: "config" });
  }
  return messages.slice(-40).map((message) => {
    if (!message || !["system", "user", "assistant"].includes(message.role)) {
      throw new CloudError("A message has an invalid role.", { kind: "config" });
    }
    const content = typeof message.content === "string" ? message.content : "";
    if (!content.trim()) throw new CloudError("A message is empty.", { kind: "config" });
    return { role: message.role, content: content.slice(0, 32000) };
  });
}

async function requestChat(config, messages, options = {}) {
  const {
    maxTokens = 512,
    temperature = 0.7,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    fetchImpl = globalThis.fetch,
  } = options;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.max(50, timeoutMs));
  const body = JSON.stringify({
    model: config.model,
    messages,
    max_tokens: Math.max(1, Math.min(4096, Number(maxTokens) || 512)),
    temperature: Math.max(0, Math.min(2, Number(temperature) || 0)),
    stream: false,
  });

  let response;
  try {
    response = await fetchImpl(`${config.baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${config.apiKey}`,
        "HTTP-Referer": "http://localhost",
        "X-Title": "Uncensored AI Studio",
      },
      body,
      signal: controller.signal,
      redirect: "error",
    });
  } catch (error) {
    throw new CloudError(networkMessage(error, config.apiKey), { kind: "network", httpStatus: 502 });
  } finally {
    clearTimeout(timer);
  }

  if (!response.ok) {
    const detail = await readErrorBody(response);
    throw new CloudError(httpMessage(response.status, detail, config.apiKey), {
      kind: "provider",
      httpStatus: 502,
      providerStatus: response.status,
    });
  }

  let text;
  try {
    text = (await response.text()).slice(0, 2_000_000);
  } catch (error) {
    throw new CloudError(networkMessage(error, config.apiKey), { kind: "network", httpStatus: 502 });
  }

  let data;
  try {
    data = JSON.parse(text);
  } catch (_) {
    throw new CloudError(
      "The server answered with something that is not an API response. Check the URL: it must point to an OpenAI-compatible /v1 endpoint.",
      { kind: "response", httpStatus: 502 },
    );
  }

  const content = data?.choices?.[0]?.message?.content;
  if (typeof content !== "string" || !content.trim()) {
    throw new CloudError(
      "The server answered, but the reply had no text. Check the model name and that it is a chat model.",
      { kind: "response", httpStatus: 502 },
    );
  }

  return {
    content: content.trim(),
    usage: data?.usage || null,
    model: data?.model || config.model,
    provider: config.provider,
  };
}

/**
 * Send a very short prompt and prove that the provider returns a chat answer.
 * Returns latency and a sample, or throws a CloudError with a plain message.
 */
async function testConnection(input, options = {}) {
  const config = resolveConfig(input);
  const startedAt = Date.now();
  const result = await requestChat(config, [{ role: "user", content: "Reply with the single word OK." }], {
    maxTokens: 8,
    temperature: 0,
    ...options,
  });
  return {
    ok: true,
    latencyMs: Date.now() - startedAt,
    sample: result.content.slice(0, 120),
    model: result.model,
    provider: result.provider,
  };
}

async function chat(input, messages, options = {}) {
  const config = resolveConfig(input);
  const safeMessages = historyMessages(messages, config.apiKey);
  return requestChat(config, safeMessages, options);
}

module.exports = {
  PROVIDERS,
  CloudError,
  providerPreset,
  normalizeBaseUrl,
  resolveConfig,
  testConnection,
  chat,
};
