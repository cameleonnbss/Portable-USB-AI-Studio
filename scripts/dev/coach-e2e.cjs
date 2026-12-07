/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * End-to-end check of Coach Studio: plan, session, check-in, habits, memory,
 * skills, offline chat and a real MCP server round-trip. Runs on a throwaway
 * studio root, like the music and plugins e2e checks.
 *
 *   node scripts/dev/coach-e2e.cjs
 */

"use strict";

const http = require("http");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawn } = require("child_process");

const PORT = Number(process.env.E2E_PORT || 3197);
const ROOT = fs.mkdtempSync(path.join(os.tmpdir(), "studio-coach-e2e-"));

let failures = 0;
function check(label, condition, detail = "") {
  console.log(`${condition ? "PASS" : "FAIL"}  ${label}${detail ? ` — ${detail}` : ""}`);
  if (!condition) failures += 1;
}

function request(method, pathname, payload) {
  return new Promise((resolve, reject) => {
    const body = payload === undefined ? null : JSON.stringify(payload);
    const req = http.request({
      host: "127.0.0.1",
      port: PORT,
      path: pathname,
      method,
      timeout: 30000,
      headers: body ? { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(body) } : {},
    }, (res) => {
      const chunks = [];
      res.on("data", (chunk) => chunks.push(chunk));
      res.on("end", () => {
        const raw = Buffer.concat(chunks);
        let data = null;
        try { data = JSON.parse(raw.toString("utf8")); } catch (_) {}
        resolve({ status: res.statusCode, data, raw, headers: res.headers });
      });
    });
    req.on("timeout", () => req.destroy(new Error("request timed out")));
    req.on("error", reject);
    if (body) req.write(body);
    req.end();
  });
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitForStudio() {
  const deadline = Date.now() + 25000;
  while (Date.now() < deadline) {
    try {
      const res = await request("GET", "/api/version");
      if (res.status === 200) return;
    } catch (_) {}
    await sleep(250);
  }
  throw new Error("the studio did not start");
}

function startMockMcpServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const chunks = [];
      req.on("data", (chunk) => chunks.push(chunk));
      req.on("end", () => {
        let message = {};
        try { message = JSON.parse(Buffer.concat(chunks).toString("utf8")); } catch (_) {}
        const reply = (payload) => {
          res.writeHead(200, { "content-type": "application/json" });
          res.end(JSON.stringify({ jsonrpc: "2.0", id: message.id, ...payload }));
        };
        if (message.method === "initialize") return reply({ result: { protocolVersion: "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "e2e-calendar" } } });
        if (message.method === "notifications/initialized") { res.writeHead(202); return res.end(); }
        if (message.method === "tools/list") {
          return reply({ result: { tools: [{ name: "list_events", description: "List events", inputSchema: { type: "object", properties: { day: { type: "string" } } } }] } });
        }
        if (message.method === "tools/call") {
          return reply({ result: { content: [{ type: "text", text: `3 events on ${message.params.arguments.day}` }] } });
        }
        return reply({ result: {} });
      });
    });
    server.listen(0, "127.0.0.1", () => resolve({ server, port: server.address().port }));
  });
}

async function main() {
  const studio = spawn(process.execPath, [path.join(__dirname, "..", "exe", "entry.cjs"), "serve"], {
    cwd: path.join(__dirname, "..", ".."),
    env: { ...process.env, PORT: String(PORT), STUDIO_NO_BROWSER: "1", STUDIO_ROOT: ROOT },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let log = "";
  studio.stdout.on("data", (chunk) => { log += chunk.toString(); });
  studio.stderr.on("data", (chunk) => { log += chunk.toString(); });

  let mock = null;
  try {
    await waitForStudio();
    check("studio boots with the coach API", true);

    const initial = await request("GET", "/api/coach");
    check("GET /api/coach answers", initial.status === 200 && initial.data?.ok === true, `HTTP ${initial.status}`);
    check("built-in skills are loaded", (initial.data?.skills || []).length >= 10, `${(initial.data?.skills || []).length} skills`);
    check("chat starts with a coach greeting", (initial.data?.messages || []).some((message) => message.role === "coach"));

    const planned = await request("POST", "/api/coach/plan", {
      focus: "strength",
      weeks: 4,
      daysPerWeek: 3,
      minutesPerSession: 30,
      startDate: "2026-12-07",
    });
    const plan = planned.data?.plan;
    check("plan is generated", planned.status === 200 && plan?.weeks === 4, plan?.title || "");
    check("plan has 3 sessions + review each week", plan?.weekData?.[0]?.sessions?.length === 4);
    check("plan ends with a deload", plan?.weekData?.[3]?.phase === "Deload");

    const session = await request("POST", "/api/coach/session", { sessionId: "next", status: "done", rpe: 7 });
    check("a session can be logged", session.status === 200 && session.data?.state?.stats?.doneSessions >= 1, `${session.data?.state?.stats?.doneSessions} done`);

    const checkin = await request("POST", "/api/coach/checkin", { mood: 4, energy: 4, sleepHours: 8, stress: 2 });
    check("check-in is saved and readiness rises", checkin.status === 200 && checkin.data?.state?.stats?.checkedInToday === true && checkin.data?.state?.stats?.readiness >= 70, `readiness ${checkin.data?.state?.stats?.readiness}`);

    const habit = await request("POST", "/api/coach/habits", { title: "Walk 10 minutes", cue: "after lunch", target: 7 });
    const habitId = habit.data?.habit?.id;
    check("a habit can be added", habit.status === 200 && Boolean(habitId));
    const toggled = await request("POST", `/api/coach/habits/${habitId}/toggle`, {});
    check("a habit can be logged", toggled.status === 200 && Object.values(toggled.data?.habit?.log || {}).filter(Boolean).length === 1);

    const memory = await request("POST", "/api/coach/memory", { text: "Prefers morning sessions", kind: "preference" });
    check("memory is stored", memory.status === 200 && memory.data?.state?.memories?.length === 1);

    const disabled = await request("POST", "/api/coach/skills", { key: "deep-work", enabled: false });
    const deepWork = disabled.data?.state?.skills?.find((skill) => skill.key === "deep-work");
    check("a skill can be disabled", disabled.status === 200 && deepWork?.enabled === false);
    await request("POST", "/api/coach/skills", { key: "deep-work", enabled: true });

    const custom = await request("POST", "/api/coach/skills/create", {
      title: "Race week",
      description: "Taper instructions",
      body: "Cut volume by 40% and keep two short sharpener sessions.",
    });
    check("a custom skill is written", custom.status === 200 && custom.data?.state?.skills?.some((skill) => skill.source === "custom"));
    const skillKey = custom.data?.created?.key;
    const removed = await request("DELETE", `/api/coach/skills/${skillKey}`);
    check("a custom skill is deleted", removed.status === 200 && !removed.data?.state?.skills?.some((skill) => skill.key === skillKey));

    mock = await startMockMcpServer();
    const added = await request("POST", "/api/coach/mcp", { name: "E2E Calendar", transport: "http", url: `http://127.0.0.1:${mock.port}/mcp` });
    const serverId = added.data?.server?.id;
    check("an MCP server is registered", added.status === 200 && Boolean(serverId));
    check("the token never leaves the server", added.data?.server?.token === undefined);

    const connected = await request("POST", `/api/coach/mcp/${serverId}/connect`);
    check("the MCP server connects and lists tools", connected.data?.server?.status === "connected" && connected.data?.server?.tools?.length === 1);
    const called = await request("POST", `/api/coach/mcp/${serverId}/call`, { tool: "list_events", arguments: { day: "monday" } });
    check("an MCP tool can be called", called.status === 200 && /3 events on monday/.test(called.data?.result?.text || ""), called.data?.result?.text || "");
    const catalog = await request("GET", "/api/coach");
    check("MCP tools reach the coach catalog", (catalog.data?.tools || []).some((tool) => tool.name === `mcp__${serverId}__list_events`));

    const sent = await request("POST", "/api/coach/messages", { message: "what should I do today?" });
    check("a message is accepted", sent.status === 202 && sent.data?.state?.status === "thinking");
    let transcript = sent.data?.state;
    const deadline = Date.now() + 15000;
    while (Date.now() < deadline) {
      await sleep(300);
      const polled = await request("GET", "/api/coach");
      transcript = polled.data;
      if (transcript?.status !== "thinking") break;
    }
    const last = (transcript?.messages || []).slice(-1)[0];
    check("the coach answers without a model", transcript?.status === "idle" && last?.role === "coach" && Boolean(last?.text), last?.offline ? "offline coach" : "model");
    check("the answer mentions today's plan", /today|lower body|session/i.test(last?.text || ""));

    const persisted = await request("GET", "/api/coach");
    check("state survives the round-trip", persisted.data?.memories?.length === 1 && persisted.data?.stats?.doneSessions >= 1);

    const unknownSkill = await request("POST", "/api/coach/skills", { key: "not-a-skill", enabled: false });
    check("unknown skills are rejected", unknownSkill.status === 404);
    const unknownServer = await request("POST", "/api/coach/mcp/mcp-nope/call", { tool: "x" });
    check("unknown MCP servers are rejected", unknownServer.status === 400 || unknownServer.status === 404);
    const version = await request("GET", "/api/version");
    check("the API reports the studio version", version.status === 200 && /^\d+\.\d+\.\d+$/.test(version.data?.version || ""), version.data?.version || "");
  } catch (err) {
    console.error("E2E crashed:", err.message);
    failures += 1;
  } finally {
    if (mock) mock.server.close();
    studio.kill();
    await sleep(200);
    if (failures) console.error("\n--- studio log tail ---\n" + log.slice(-3000));
    console.log(`\n${failures === 0 ? "All coach e2e checks passed." : `${failures} coach e2e check(s) failed.`}`);
    process.exit(failures === 0 ? 0 : 1);
  }
}

main();
