/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * connectors.cjs — the studio's outbound links to the services people actually
 * use: GitHub, Telegram, Discord and any HTTP endpoint or webhook.
 *
 * A connector is a named set of fields plus the actions it supports. Secrets are
 * stored on the stick and never echoed back to the browser. Execution takes an
 * injectable fetch, so every action is testable without network access.
 */

"use strict";

const CONNECTOR_TYPES = [
  {
    id: "github",
    label: "GitHub",
    description: "Read a repository, list or open issues, post a comment — with a personal access token.",
    fields: [
      { key: "token", label: "Personal access token", secret: true, required: true, hint: "repo + issues scope" },
      { key: "repo", label: "Default repository", required: false, hint: "owner/name" },
    ],
    actions: [
      { id: "repo", label: "Repository info" },
      { id: "issues", label: "List issues" },
      { id: "create_issue", label: "Open an issue" },
      { id: "comment", label: "Comment on an issue" },
    ],
  },
  {
    id: "telegram",
    label: "Telegram",
    description: "Send a message to a chat, group or channel through a bot.",
    fields: [
      { key: "botToken", label: "Bot token", secret: true, required: true },
      { key: "chatId", label: "Chat id", required: true, hint: "e.g. 123456789 or @mychannel" },
    ],
    actions: [{ id: "send", label: "Send message" }],
  },
  {
    id: "discord",
    label: "Discord",
    description: "Post into a channel through a webhook URL.",
    fields: [{ key: "webhookUrl", label: "Webhook URL", secret: true, required: true }],
    actions: [{ id: "send", label: "Send message" }],
  },
  {
    id: "http",
    label: "HTTP / webhook",
    description: "Call any endpoint, with an optional bearer token.",
    fields: [
      { key: "baseUrl", label: "URL", required: true },
      { key: "token", label: "Bearer token", secret: true, required: false },
    ],
    actions: [
      { id: "get", label: "GET" },
      { id: "post", label: "POST JSON" },
    ],
  },
];

const SECRET_FIELDS = new Set(["token", "botToken", "webhookUrl", "apiKey"]);

function findConnectorType(id) {
  return CONNECTOR_TYPES.find((type) => type.id === String(id || "").toLowerCase()) || null;
}

function validateConnector(typeId, config = {}) {
  const type = findConnectorType(typeId);
  if (!type) return { ok: false, error: `Unknown connector type "${typeId}".` };
  const missing = type.fields.filter((field) => field.required && !String(config[field.key] || "").trim());
  if (missing.length) {
    return { ok: false, error: `Missing required field(s): ${missing.map((field) => field.label).join(", ")}.` };
  }
  return { ok: true, type };
}

function maskValue(value) {
  const text = String(value || "");
  if (!text) return "";
  if (text.length <= 6) return "••••";
  return `••••${text.slice(-4)}`;
}

/** Never send a secret back; say whether it is set instead. */
function maskConfig(config = {}) {
  const out = {};
  for (const [key, value] of Object.entries(config)) {
    out[key] = SECRET_FIELDS.has(key) && value ? maskValue(value) : value;
  }
  return out;
}

function connectorSummary(resource) {
  return {
    id: resource.id,
    type: resource.type,
    name: resource.name,
    config: maskConfig(resource.config || {}),
    configured: Object.entries(resource.config || {}).every(([key, value]) => !SECRET_FIELDS.has(key) || Boolean(value)),
  };
}

function authHeaders(token) {
  return token ? { Authorization: `Bearer ${token}` } : {};
}

/**
 * Execute one connector action.
 * @param {{type:string, config:object}} connector
 * @param {string} action
 * @param {object} payload
 * @param {{fetchImpl?:Function}} options
 */
async function executeConnector(connector, action, payload = {}, options = {}) {
  const fetchImpl = options.fetchImpl || globalThis.fetch;
  if (typeof fetchImpl !== "function") throw new Error("No fetch implementation is available.");
  const type = findConnectorType(connector?.type);
  if (!type) throw new Error("Unknown connector type.");
  const config = connector.config || {};
  const request = async (url, init = {}) => {
    const response = await fetchImpl(url, { ...init, headers: { "User-Agent": "Uncensored-AI-Studio", ...(init.headers || {}) } });
    const text = await response.text();
    let data = text;
    try { data = text ? JSON.parse(text) : null; } catch (_) { data = text; }
    return { ok: response.ok, status: response.status, data, text: typeof data === "string" ? data : "" };
  };

  if (type.id === "telegram") {
    if (action !== "send") throw new Error(`Telegram does not support "${action}".`);
    const text = String(payload.text || payload.message || "").trim();
    if (!text) throw new Error("Nothing to send.");
    const chatId = String(payload.chatId || config.chatId || "");
    const result = await request(`https://api.telegram.org/bot${config.botToken}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text: text.slice(0, 4000), disable_web_page_preview: true }),
    });
    if (!result.ok) throw new Error(`Telegram refused the message (HTTP ${result.status}).`);
    return { ok: true, provider: "telegram", chatId, messageId: result.data?.result?.message_id || null };
  }

  if (type.id === "discord") {
    if (action !== "send") throw new Error(`Discord does not support "${action}".`);
    const text = String(payload.text || payload.message || "").trim();
    if (!text) throw new Error("Nothing to send.");
    const result = await request(config.webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content: text.slice(0, 1900) }),
    });
    if (!result.ok) throw new Error(`Discord refused the message (HTTP ${result.status}).`);
    return { ok: true, provider: "discord" };
  }

  if (type.id === "github") {
    const repo = String(payload.repo || config.repo || "").trim();
    if (!repo) throw new Error("A repository (owner/name) is required.");
    const base = `https://api.github.com/repos/${repo}`;
    const headers = { Authorization: `Bearer ${config.token}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" };
    if (action === "repo") {
      const result = await request(base, { headers });
      if (!result.ok) throw new Error(`GitHub said HTTP ${result.status}.`);
      return { ok: true, repo, fullName: result.data.full_name, stars: result.data.stargazers_count, openIssues: result.data.open_issues_count, defaultBranch: result.data.default_branch };
    }
    if (action === "issues") {
      const state = payload.state === "closed" ? "closed" : "open";
      const result = await request(`${base}/issues?state=${state}&per_page=${Math.min(50, Number(payload.limit) || 10)}`, { headers });
      if (!result.ok) throw new Error(`GitHub said HTTP ${result.status}.`);
      return {
        ok: true,
        repo,
        issues: (Array.isArray(result.data) ? result.data : []).map((issue) => ({ number: issue.number, title: issue.title, state: issue.state, url: issue.html_url })),
      };
    }
    const body = { ...(payload.body || {}) };
    if (action === "create_issue") {
      if (!body.title) throw new Error("An issue needs a title.");
      const result = await request(`${base}/issues`, { method: "POST", headers: { ...headers, "Content-Type": "application/json" }, body: JSON.stringify({ title: body.title, body: body.body || "" }) });
      if (!result.ok) throw new Error(`GitHub said HTTP ${result.status}.`);
      return { ok: true, number: result.data.number, url: result.data.html_url };
    }
    if (action === "comment") {
      const number = Number(body.issue || body.number || 0);
      if (!number || !body.body) throw new Error("A comment needs an issue number and a body.");
      const result = await request(`${base}/issues/${number}/comments`, { method: "POST", headers: { ...headers, "Content-Type": "application/json" }, body: JSON.stringify({ body: body.body }) });
      if (!result.ok) throw new Error(`GitHub said HTTP ${result.status}.`);
      return { ok: true, url: result.data.html_url };
    }
    throw new Error(`GitHub does not support "${action}".`);
  }

  if (type.id === "http") {
    const url = String(payload.url || config.baseUrl || "");
    if (!/^https?:\/\//i.test(url)) throw new Error("Only http(s) URLs can be called.");
    const method = action === "get" ? "GET" : "POST";
    const result = await request(url, {
      method,
      headers: { "Content-Type": "application/json", ...authHeaders(config.token) },
      body: method === "POST" ? JSON.stringify(payload.body || payload.data || {}) : undefined,
    });
    return { ok: result.ok, status: result.status, data: result.data };
  }

  throw new Error(`Unsupported connector "${type.id}".`);
}

module.exports = {
  CONNECTOR_TYPES,
  SECRET_FIELDS,
  findConnectorType,
  validateConnector,
  maskConfig,
  connectorSummary,
  executeConnector,
};
