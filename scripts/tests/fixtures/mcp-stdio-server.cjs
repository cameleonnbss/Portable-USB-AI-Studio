#!/usr/bin/env node
/*
 * Minimal MCP stdio server for the client tests: initialize, tools/list and
 * tools/call over newline-delimited JSON-RPC, exactly like a real server.
 */

"use strict";

const readline = require("readline");

function send(payload) {
  process.stdout.write(`${JSON.stringify(payload)}\n`);
}

const rl = readline.createInterface({ input: process.stdin });
rl.on("line", (line) => {
  let message;
  try { message = JSON.parse(line); } catch (_) { return; }
  if (!message || typeof message !== "object") return;

  if (message.method === "initialize") {
    return send({
      jsonrpc: "2.0",
      id: message.id,
      result: {
        protocolVersion: "2025-06-18",
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: "mock-stdio", version: "1.0.0" },
      },
    });
  }
  if (message.method === "notifications/initialized") return;
  if (message.method === "tools/list") {
    return send({
      jsonrpc: "2.0",
      id: message.id,
      result: {
        tools: [{
          name: "echo",
          description: "Echo the text back",
          inputSchema: { type: "object", properties: { text: { type: "string" } } },
        }],
      },
    });
  }
  if (message.method === "tools/call") {
    const text = message.params && message.params.arguments ? message.params.arguments.text : "";
    return send({
      jsonrpc: "2.0",
      id: message.id,
      result: { content: [{ type: "text", text: `echo:${text}` }] },
    });
  }
  if (message.method === "ping") {
    return send({ jsonrpc: "2.0", id: message.id, result: {} });
  }
  if (message.id != null) {
    send({ jsonrpc: "2.0", id: message.id, result: {} });
  }
});

// Noise on stderr must not confuse the client.
process.stderr.write("mock stdio server ready\n");
