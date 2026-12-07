/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

const assert = require("node:assert/strict");
const http = require("node:http");
const path = require("node:path");
const test = require("node:test");

const mcp = require("../server/mcp.cjs");

const FIXTURE = path.join(__dirname, "fixtures", "mcp-stdio-server.cjs");

function startHttpMcpServer() {
  return new Promise((resolve) => {
    const seen = [];
    const server = http.createServer((req, res) => {
      const chunks = [];
      req.on("data", (chunk) => chunks.push(chunk));
      req.on("end", () => {
        let message = {};
        try { message = JSON.parse(Buffer.concat(chunks).toString("utf8")); } catch (_) {}
        seen.push({ method: message.method, session: req.headers["mcp-session-id"] || "" });

        if (message.method === "initialize") {
          res.writeHead(200, { "content-type": "application/json", "mcp-session-id": "session-42" });
          return res.end(JSON.stringify({
            jsonrpc: "2.0",
            id: message.id,
            result: { protocolVersion: "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "mock-http" } },
          }));
        }
        if (message.method === "notifications/initialized") {
          res.writeHead(202);
          return res.end();
        }
        if (message.method === "tools/list") {
          res.writeHead(200, { "content-type": "text/event-stream" });
          return res.end(`event: message\ndata: ${JSON.stringify({
            jsonrpc: "2.0",
            id: message.id,
            result: { tools: [{ name: "add", description: "Add two numbers", inputSchema: { type: "object", properties: { a: { type: "number" }, b: { type: "number" } } } }] },
          })}\n\n`);
        }
        if (message.method === "tools/call") {
          const args = message.params.arguments || {};
          res.writeHead(200, { "content-type": "application/json" });
          return res.end(JSON.stringify({
            jsonrpc: "2.0",
            id: message.id,
            result: { content: [{ type: "text", text: String(Number(args.a) + Number(args.b)) }] },
          }));
        }
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ jsonrpc: "2.0", id: message.id, result: {} }));
      });
    });
    server.listen(0, "127.0.0.1", () => {
      resolve({ server, port: server.address().port, seen });
    });
  });
}

test("http MCP client connects, lists tools from SSE and calls a tool", async () => {
  const { server, port, seen } = await startHttpMcpServer();
  const client = new mcp.McpClient({ transport: "http", url: `http://127.0.0.1:${port}/mcp` });
  try {
    const info = await client.connect();
    assert.equal(info.server.name, "mock-http");
    assert.equal(info.protocolVersion, "2025-06-18");

    const tools = await client.listTools();
    assert.equal(tools.length, 1);
    assert.equal(tools[0].name, "add");
    assert.equal(tools[0].inputSchema.properties.a.type, "number");

    const result = await client.callTool("add", { a: 2, b: 3 });
    assert.equal(result.text, "5");
    assert.equal(result.isError, false);

    const listCall = seen.find((entry) => entry.method === "tools/list");
    assert.equal(listCall.session, "session-42", "the session id must be sent back on later calls");
  } finally {
    client.close();
    await new Promise((resolve) => server.close(resolve));
  }
});

test("stdio MCP client speaks newline JSON-RPC with a real child process", async () => {
  const client = new mcp.McpClient({ transport: "stdio", command: process.execPath, args: [FIXTURE] });
  try {
    const info = await client.connect();
    assert.equal(info.server.name, "mock-stdio");
    const tools = await client.listTools();
    assert.deepEqual(tools.map((tool) => tool.name), ["echo"]);
    const result = await client.callTool("echo", { text: "bonjour" });
    assert.equal(result.text, "echo:bonjour");
  } finally {
    client.close();
  }
});

test("a stopped stdio server rejects pending requests instead of hanging", async () => {
  const client = new mcp.McpClient({ transport: "stdio", command: process.execPath, args: ["-e", "process.exit(1)"] });
  await assert.rejects(() => client.connect(), /exited|Could not start|not running/i);
  client.close();
});

test("MCP server configs are validated before saving", () => {
  assert.throws(() => mcp.normalizeServerConfig({ transport: "stdio", command: "" }), /needs a command/);
  assert.throws(() => mcp.normalizeServerConfig({ transport: "http" }), /needs a URL/);
  assert.throws(() => mcp.normalizeServerConfig({ transport: "http", url: "ftp://example.com" }), /http/);

  const httpConfig = mcp.normalizeServerConfig({ transport: "http", url: "https://example.com/mcp", name: "Remote" });
  assert.equal(httpConfig.transport, "http");
  assert.equal(httpConfig.name, "Remote");

  const stdioConfig = mcp.normalizeServerConfig({ transport: "stdio", command: "npx", args: "-y some-mcp-server" });
  assert.deepEqual(stdioConfig.args, ["-y", "some-mcp-server"]);
});

test("tool results are flattened, including errors and structured content", () => {
  assert.equal(mcp.flattenToolResult({ content: [{ type: "text", text: "hi" }] }).text, "hi");
  const failed = mcp.flattenToolResult({ isError: true, content: [{ type: "text", text: "nope" }] });
  assert.equal(failed.text, "nope");
  assert.equal(failed.isError, true);
  const structured = mcp.flattenToolResult({ content: [], structuredContent: { ok: 1 } });
  assert.deepEqual(structured.structured, { ok: 1 });
  assert.match(structured.text, /empty/);
});

test("SSE payloads select the response matching the request id", () => {
  const body = [
    "event: message",
    'data: {"jsonrpc":"2.0","method":"notifications/message","params":{}}',
    "",
    "event: message",
    'data: {"jsonrpc":"2.0","id":7,"result":{"ok":true}}',
    "",
  ].join("\n");
  const picked = mcp.pickFromSse(body, 7);
  assert.deepEqual(picked.result, { ok: true });
});
