/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * gpu-cluster.cjs — use the other machines on your network.
 *
 * A laptop can drive a desktop with a 24 GB card, or two boxes can share the
 * work. Any llama.cpp server, LM Studio, Ollama (OpenAI-compatible) or vLLM
 * endpoint becomes a node: the studio probes it, lists its models, picks the
 * least busy one for a task and sends completions to it.
 *
 * Pure functions plus injectable fetch, so the protocol is tested offline.
 */

"use strict";

const DEFAULT_TIMEOUT_MS = 4000;

function normalizeBaseUrl(value) {
  const text = String(value || "").trim().replace(/\/+$/, "");
  if (!/^https?:\/\//i.test(text)) return "";
  return text;
}

function normalizeNode(input = {}) {
  const baseUrl = normalizeBaseUrl(input.baseUrl || input.url);
  if (!baseUrl) throw new Error("A node needs an http(s) base URL, e.g. http://192.168.1.30:8080.");
  const id = String(input.id || `node_${baseUrl.replace(/[^a-z0-9]+/gi, "").slice(-12)}`).slice(0, 60);
  return {
    id,
    name: String(input.name || new URL(baseUrl).hostname).slice(0, 60),
    baseUrl,
    model: String(input.model || "").trim(),
    apiKey: String(input.apiKey || ""),
    enabled: input.enabled !== false,
    kind: ["llamacpp", "ollama", "lmstudio", "vllm", "openai"].includes(input.kind) ? input.kind : "openai",
    addedAt: input.addedAt || new Date().toISOString(),
  };
}

function maskNode(node) {
  return { ...node, apiKey: node.apiKey ? "••••set" : "" };
}

function nodeHeaders(node) {
  return node.apiKey ? { Authorization: `Bearer ${node.apiKey}` } : {};
}

async function requestJson(fetchImpl, url, init = {}, timeoutMs = DEFAULT_TIMEOUT_MS) {
  const controller = typeof AbortController === "function" ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    const response = await fetchImpl(url, {
      ...init,
      headers: { "User-Agent": "Uncensored-AI-Studio", ...(init.headers || {}) },
      signal: controller ? controller.signal : undefined,
    });
    const text = await response.text();
    let data = text;
    try { data = text ? JSON.parse(text) : null; } catch (_) { data = text; }
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return data;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/** Probe /v1/models (OpenAI) and fall back to llama.cpp's /health. */
async function probeNode(node, { fetchImpl = globalThis.fetch, timeoutMs = DEFAULT_TIMEOUT_MS } = {}) {
  const started = Date.now();
  try {
    const data = await requestJson(fetchImpl, `${node.baseUrl}/v1/models`, { method: "GET", headers: nodeHeaders(node) }, timeoutMs);
    const models = Array.isArray(data?.data) ? data.data.map((entry) => entry.id).filter(Boolean) : [];
    return { id: node.id, online: true, latencyMs: Date.now() - started, models, gpu: data?.gpu || null };
  } catch (err) {
    try {
      await requestJson(fetchImpl, `${node.baseUrl}/health`, { method: "GET", headers: nodeHeaders(node) }, timeoutMs);
      return { id: node.id, online: true, latencyMs: Date.now() - started, models: node.model ? [node.model] : [], gpu: null };
    } catch (healthErr) {
      return { id: node.id, online: false, latencyMs: Date.now() - started, models: [], error: err.message || String(err) };
    }
  }
}

/** Prefer an online node that explicitly serves the requested model. */
function rankNodes(nodes, { task = "", load = {} } = {}) {
  const wanted = String(task || "").toLowerCase();
  return (nodes || [])
    .filter((node) => node.enabled !== false)
    .map((node) => {
      const model = String(node.model || "").toLowerCase();
      let score = 0;
      if (wanted && model && (model.includes(wanted) || wanted.includes(model))) score += 5;
      if (node.online !== false) score += 3;
      score -= (Number(load[node.id]) || 0) * 2;
      return { node, score };
    })
    .sort((a, b) => b.score - a.score)
    .map((entry) => entry.node);
}

/** OpenAI-compatible chat completion against one node. */
async function chatOnNode(node, messages, options = {}) {
  const fetchImpl = options.fetchImpl || globalThis.fetch;
  const payload = {
    model: options.model || node.model || "local-model",
    messages: Array.isArray(messages) ? messages : [{ role: "user", content: String(messages || "") }],
    temperature: Number.isFinite(options.temperature) ? options.temperature : 0.7,
    max_tokens: Math.max(1, Math.min(8192, Number(options.maxTokens) || 1024)),
    stream: false,
  };
  const started = Date.now();
  const data = await requestJson(fetchImpl, `${node.baseUrl}/v1/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...nodeHeaders(node) },
    body: JSON.stringify(payload),
  }, options.timeoutMs || 120000);
  const text = data?.choices?.[0]?.message?.content ?? data?.choices?.[0]?.text ?? "";
  return {
    node: node.name,
    model: data?.model || payload.model,
    text: String(text),
    usage: data?.usage || null,
    latencyMs: Date.now() - started,
  };
}

function clusterSummary(nodes, health = {}) {
  const list = Array.isArray(nodes) ? nodes : [];
  const online = list.filter((node) => health[node.id]?.online).length;
  return {
    nodes: list.length,
    online,
    totalModels: [...new Set(list.flatMap((node) => health[node.id]?.models || (node.model ? [node.model] : [])))].length,
  };
}

module.exports = {
  DEFAULT_TIMEOUT_MS,
  normalizeBaseUrl,
  normalizeNode,
  maskNode,
  probeNode,
  rankNodes,
  chatOnNode,
  clusterSummary,
};
