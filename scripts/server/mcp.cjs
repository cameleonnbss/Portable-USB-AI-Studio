/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * Model Context Protocol client (JSON-RPC 2.0).
 *
 * The coach and the coding agent can talk to real MCP servers: local processes
 * over stdio (newline-delimited JSON) or remote servers over Streamable HTTP
 * (JSON or SSE responses). Nothing here depends on an SDK, so it works inside
 * the packaged single-file executable and the tests can drive a mock server.
 */

"use strict";

const { spawn } = require("child_process");
const http = require("http");
const https = require("https");

const PROTOCOL_VERSION = "2025-06-18";
const CLIENT_INFO = { name: "portable-ai-studio", version: "1.0.0" };
const DEFAULT_TIMEOUT_MS = 20000;
const MAX_TOOL_PAGES = 8;

let sequence = 0;
function nextId() {
  sequence += 1;
  return sequence;
}

function errorFrom(payload, fallback) {
  const err = payload && payload.error;
  const message = err && typeof err.message === "string" ? err.message : fallback;
  const wrapped = new Error(message || "MCP request failed.");
  if (err && err.code != null) wrapped.code = err.code;
  if (err && err.data !== undefined) wrapped.data = err.data;
  return wrapped;
}

/** Flatten a tools/call result into readable text plus the raw content blocks. */
function flattenToolResult(result) {
  const content = Array.isArray(result && result.content) ? result.content : [];
  const parts = [];
  for (const block of content) {
    if (!block || typeof block !== "object") continue;
    if (block.type === "text" && typeof block.text === "string") parts.push(block.text);
    else if (block.type === "image") parts.push(`[image ${block.mimeType || "unknown"}]`);
    else if (block.type === "resource" && block.resource) {
      parts.push(typeof block.resource.text === "string" ? block.resource.text : `[resource ${block.resource.uri || ""}]`);
    } else if (typeof block.text === "string") parts.push(block.text);
    else parts.push(`[${block.type || "content"}]`);
  }
  return {
    text: parts.join("\n").trim() || "(empty MCP result)",
    isError: Boolean(result && result.isError),
    structured: result && result.structuredContent !== undefined ? result.structuredContent : null,
  };
}

/** Parse an SSE body into the JSON-RPC message that answers `id`. */
function pickFromSse(text, id) {
  const events = String(text || "").split(/\r?\n\r?\n/);
  let last = null;
  for (const event of events) {
    const dataLines = event
      .split(/\r?\n/)
      .filter((line) => line.startsWith("data:"))
      .map((line) => line.slice(5).replace(/^\s/, ""));
    if (!dataLines.length) continue;
    let payload;
    try { payload = JSON.parse(dataLines.join("\n")); } catch (_) { continue; }
    if (payload && payload.id === id) return payload;
    if (payload && payload.id == null) continue;
    last = payload;
  }
  return last;
}

class StdioTransport {
  constructor(config = {}) {
    this.command = String(config.command || "").trim();
    const args = Array.isArray(config.args) ? config.args.map(String) : [];
    this.args = args;
    this.cwd = config.cwd || undefined;
    this.env = config.env && typeof config.env === "object" ? config.env : {};
    this.child = null;
    this.buffer = "";
    this.pending = new Map();
    this.stderr = "";
    this.closed = false;
  }

  start() {
    if (!this.command) throw new Error("MCP stdio server needs a command.");
    this.child = spawn(this.command, this.args, {
      cwd: this.cwd,
      env: { ...process.env, ...this.env },
      stdio: ["pipe", "pipe", "pipe"],
      windowsHide: true,
    });
    this.child.stdout.on("data", (chunk) => this.onData(chunk));
    this.child.stderr.on("data", (chunk) => {
      this.stderr = `${this.stderr}${chunk.toString("utf8")}`.slice(-4000);
    });
    this.child.on("error", (err) => this.failAll(new Error(`Could not start the MCP server: ${err.message}`)));
    this.child.on("close", (code) => {
      this.closed = true;
      if (this.pending.size) this.failAll(new Error(`The MCP server exited (code ${code}).${this.stderr ? ` ${this.stderr.trim().slice(-400)}` : ""}`));
    });
  }

  onData(chunk) {
    this.buffer += chunk.toString("utf8");
    let newline = this.buffer.indexOf("\n");
    while (newline !== -1) {
      const line = this.buffer.slice(0, newline).trim();
      this.buffer = this.buffer.slice(newline + 1);
      if (line) this.onMessage(line);
      newline = this.buffer.indexOf("\n");
    }
    if (this.buffer.length > 4 * 1024 * 1024) this.buffer = "";
  }

  onMessage(line) {
    let payload;
    try { payload = JSON.parse(line); } catch (_) { return; }
    if (!payload || typeof payload !== "object") return;
    if (payload.id != null && this.pending.has(payload.id)) {
      const entry = this.pending.get(payload.id);
      this.pending.delete(payload.id);
      clearTimeout(entry.timer);
      if (payload.error) entry.reject(errorFrom(payload, "MCP request failed."));
      else entry.resolve(payload.result);
      return;
    }
    // A server may ask the client something (ping, roots). Answer politely.
    if (payload.id != null && typeof payload.method === "string") {
      const result = payload.method === "ping" ? {} : { content: [] };
      this.write({ jsonrpc: "2.0", id: payload.id, result });
    }
  }

  write(message) {
    if (!this.child || this.closed || !this.child.stdin.writable) {
      throw new Error("The MCP server is not running.");
    }
    this.child.stdin.write(`${JSON.stringify(message)}\n`);
  }

  failAll(err) {
    for (const [, entry] of this.pending) {
      clearTimeout(entry.timer);
      entry.reject(err);
    }
    this.pending.clear();
  }

  request(method, params, timeoutMs = DEFAULT_TIMEOUT_MS) {
    const id = nextId();
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`The MCP server did not answer ${method} within ${Math.round(timeoutMs / 1000)}s.`));
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      try {
        this.write({ jsonrpc: "2.0", id, method, params });
      } catch (err) {
        clearTimeout(timer);
        this.pending.delete(id);
        reject(err);
      }
    });
  }

  notify(method, params) {
    try { this.write({ jsonrpc: "2.0", method, params }); } catch (_) {}
  }

  close() {
    this.closed = true;
    this.failAll(new Error("The MCP connection was closed."));
    if (this.child) {
      try {
        if (process.platform === "win32") this.child.kill();
        else this.child.kill("SIGTERM");
      } catch (_) {}
      this.child = null;
    }
  }
}

function postJson(url, headers, body, timeoutMs) {
  return new Promise((resolve, reject) => {
    let parsed;
    try { parsed = new URL(url); } catch (_) { return reject(new Error("Invalid MCP server URL.")); }
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return reject(new Error("MCP servers must use an http(s) URL."));
    }
    const mod = parsed.protocol === "https:" ? https : http;
    const req = mod.request(parsed, {
      method: "POST",
      timeout: timeoutMs,
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        ...headers,
      },
    }, (res) => {
      const chunks = [];
      res.on("data", (chunk) => chunks.push(chunk));
      res.on("end", () => resolve({
        status: res.statusCode,
        headers: res.headers,
        text: Buffer.concat(chunks).toString("utf8"),
      }));
      res.on("error", reject);
    });
    req.on("timeout", () => req.destroy(new Error("The MCP server timed out.")));
    req.on("error", reject);
    req.end(body);
  });
}

class HttpTransport {
  constructor(config = {}) {
    this.url = String(config.url || "").trim();
    this.headers = {
      ...(config.headers && typeof config.headers === "object" ? config.headers : {}),
      ...(config.token ? { authorization: `Bearer ${config.token}` } : {}),
    };
    this.sessionId = "";
  }

  async request(method, params, timeoutMs = DEFAULT_TIMEOUT_MS) {
    const id = nextId();
    const headers = { ...this.headers };
    if (this.sessionId) headers["mcp-session-id"] = this.sessionId;
    const res = await postJson(this.url, headers, JSON.stringify({ jsonrpc: "2.0", id, method, params }), timeoutMs);
    const session = res.headers["mcp-session-id"];
    if (session) this.sessionId = String(Array.isArray(session) ? session[0] : session);
    if (res.status === 202 || res.status === 204) return null;
    const type = String(res.headers["content-type"] || "");
    let payload = null;
    if (type.includes("text/event-stream")) payload = pickFromSse(res.text, id);
    else {
      try { payload = JSON.parse(res.text); } catch (_) { payload = null; }
    }
    if (!payload) {
      if (res.status >= 400) {
        throw new Error(`The MCP server answered HTTP ${res.status}${res.text ? `: ${res.text.slice(0, 200)}` : ""}.`);
      }
      return null;
    }
    if (payload.error) throw errorFrom(payload, `MCP ${method} failed.`);
    if (res.status >= 400) throw new Error(`The MCP server answered HTTP ${res.status}.`);
    return payload.result;
  }

  notify(method, params) {
    // Notifications are fire-and-forget; a rejected promise must not crash us.
    const id = null;
    this.request(method, params).catch(() => {});
    return id;
  }

  close() {
    this.sessionId = "";
  }
}

class McpClient {
  constructor(config = {}) {
    this.transportType = config.transport === "http" ? "http" : "stdio";
    this.transport = this.transportType === "http" ? new HttpTransport(config) : new StdioTransport(config);
    this.serverInfo = null;
    this.capabilities = null;
    this.protocolVersion = "";
    this.tools = [];
    this.connected = false;
    this.timeoutMs = Number(config.timeoutMs) > 0 ? Number(config.timeoutMs) : DEFAULT_TIMEOUT_MS;
  }

  async connect() {
    if (this.transportType === "stdio") this.transport.start();
    const result = await this.transport.request("initialize", {
      protocolVersion: PROTOCOL_VERSION,
      capabilities: { roots: { listChanged: false } },
      clientInfo: CLIENT_INFO,
    }, this.timeoutMs);
    this.serverInfo = (result && result.serverInfo) || { name: "mcp-server" };
    this.capabilities = (result && result.capabilities) || {};
    this.protocolVersion = String((result && result.protocolVersion) || PROTOCOL_VERSION);
    this.transport.notify("notifications/initialized", {});
    this.connected = true;
    return this.describe();
  }

  describe() {
    return {
      connected: this.connected,
      server: this.serverInfo,
      protocolVersion: this.protocolVersion,
      capabilities: this.capabilities,
    };
  }

  async listTools() {
    const tools = [];
    let cursor = null;
    for (let page = 0; page < MAX_TOOL_PAGES; page += 1) {
      const result = await this.transport.request("tools/list", cursor ? { cursor } : {}, this.timeoutMs);
      const batch = Array.isArray(result && result.tools) ? result.tools : [];
      for (const tool of batch) {
        if (!tool || typeof tool.name !== "string" || !tool.name) continue;
        tools.push({
          name: tool.name,
          title: tool.title || tool.annotations?.title || "",
          description: String(tool.description || "").trim(),
          inputSchema: tool.inputSchema && typeof tool.inputSchema === "object" ? tool.inputSchema : { type: "object", properties: {} },
        });
      }
      cursor = result && result.nextCursor ? String(result.nextCursor) : null;
      if (!cursor) break;
    }
    this.tools = tools;
    return tools;
  }

  async callTool(name, args = {}) {
    if (!this.connected) throw new Error("This MCP server is not connected.");
    const result = await this.transport.request("tools/call", {
      name: String(name || ""),
      arguments: args && typeof args === "object" ? args : {},
    }, Math.max(this.timeoutMs, 60000));
    return { ...flattenToolResult(result), raw: result };
  }

  close() {
    this.connected = false;
    try { this.transport.close(); } catch (_) {}
  }
}

/** Normalise one server entry from the UI/settings file. */
function normalizeServerConfig(input = {}) {
  const transport = input.transport === "http" ? "http" : "stdio";
  const name = String(input.name || "").trim() || (transport === "http" ? "Remote MCP" : "Local MCP");
  const config = {
    transport,
    name,
    command: String(input.command || "").trim(),
    args: Array.isArray(input.args)
      ? input.args.map(String)
      : String(input.args || "").split(/\s+/).filter(Boolean),
    url: String(input.url || "").trim(),
    token: typeof input.token === "string" ? input.token : "",
    cwd: typeof input.cwd === "string" ? input.cwd : "",
    timeoutMs: Number(input.timeoutMs) > 0 ? Math.min(120000, Number(input.timeoutMs)) : DEFAULT_TIMEOUT_MS,
  };
  if (transport === "stdio" && !config.command) throw new Error("A stdio MCP server needs a command, e.g. npx.");
  if (transport === "http") {
    if (!config.url) throw new Error("A remote MCP server needs a URL.");
    let url;
    try { url = new URL(config.url); } catch (_) { throw new Error("That MCP server URL is not valid."); }
    if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error("MCP URLs must start with http:// or https://.");
  }
  return config;
}

module.exports = {
  PROTOCOL_VERSION,
  CLIENT_INFO,
  DEFAULT_TIMEOUT_MS,
  McpClient,
  StdioTransport,
  HttpTransport,
  normalizeServerConfig,
  flattenToolResult,
  pickFromSse,
};
