/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * `studio agent` — drive the built-in Code Agent from a terminal.
 *
 * The agent itself lives in the running studio (it needs the loaded GGUF
 * model), so this command talks to `/api/agent/*` on the local port. It is also
 * importable with an injected client so the tests can exercise the whole flow
 * without a server.
 */

"use strict";

const http = require("http");
const readline = require("readline");

const POLL_MS = 1000;
const DEFAULT_TIMEOUT_SEC = 600;

function createClient(port) {
  const request = (method, pathname, body) => new Promise((resolve, reject) => {
    const payload = body === undefined ? null : JSON.stringify(body);
    const req = http.request({
      host: "127.0.0.1",
      port,
      path: pathname,
      method,
      timeout: 30000,
      headers: payload ? { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(payload) } : {},
    }, (response) => {
      let text = "";
      response.setEncoding("utf8");
      response.on("data", (chunk) => { text += chunk; });
      response.on("end", () => {
        let data = null;
        try { data = text ? JSON.parse(text) : null; } catch (_) {
          return reject(new Error(`The studio answered something that is not JSON (HTTP ${response.statusCode}).`));
        }
        if (data && data.ok === false) return reject(new Error(data.error || `HTTP ${response.statusCode}`));
        resolve(data);
      });
    });
    req.on("timeout", () => req.destroy(new Error("The studio did not answer in time.")));
    req.on("error", reject);
    if (payload) req.write(payload);
    req.end();
  });

  return {
    get: (pathname) => request("GET", pathname),
    post: (pathname, body) => request("POST", pathname, body || {}),
  };
}

function stripToolBlocks(text) {
  return String(text || "")
    .replace(/```(?:tool|json)[\s\S]*?```/gi, "")
    .replace(/^\s*\{[\s\S]*"tool"[\s\S]*\}\s*$/m, "")
    .trim();
}

function formatStep(step) {
  const mark = step.ok === false ? "!" : "✓";
  const firstLine = String(step.result || "").split("\n").find((line) => line.trim()) || "";
  const detail = firstLine.length > 90 ? `${firstLine.slice(0, 87)}…` : firstLine;
  return `[${step.index + 1}] ${step.tool} ${mark} ${step.ms}ms${detail ? ` — ${detail}` : ""}`;
}

function latestAnswer(messages) {
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index];
    if (message.role === "assistant") {
      const visible = stripToolBlocks(message.text);
      if (visible) return visible;
    }
  }
  return "";
}

/**
 * Run one task through an agent session and stream its tool steps.
 * `client` is { get, post }; `sleep` and `now` are injectable for tests.
 */
/**
 * Minimal readline prompt used by `studio agent --review`. Kept here so the
 * command stays testable with an injected ask() function.
 */
function createPrompt({ input = process.stdin, output = process.stdout } = {}) {
  const rl = readline.createInterface({ input, output });
  return {
    ask(pending) {
      return new Promise((resolve) => {
        output.write(`\n${pending.tool}:\n${pending.preview || ""}\n`);
        rl.question("Apply this change? [y]es / [n]o / [a]lways / [q]uit: ", (answer) => resolve(String(answer || "").trim()));
      });
    },
    close() {
      try { rl.close(); } catch (_) {}
    },
  };
}

function friendlyError(err, port) {
  const message = err?.message || String(err);
  if (/unknown api endpoint/i.test(message)) {
    const where = port ? ` on port ${port}` : "";
    return `The studio${where} does not expose the Code Agent routes (it predates 1.7). Update it with \`studio update apply\` or point --port at a current studio.`;
  }
  return message;
}

async function runAgentTask({ client, task, workspace = "", allowCommands = false, sessionId = "", timeoutSec = DEFAULT_TIMEOUT_SEC, stdout = process.stdout, stderr = process.stderr, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), now = () => Date.now(), json = false, port = 0, yes = false, review = false, ask = null }) {
  let info;
  try {
    info = await client.get("/api/agent/tools");
  } catch (err) {
    stderr.write(`Could not reach the studio: ${friendlyError(err, port)}\n`);
    return 1;
  }
  if (!info?.llm?.ready) {
    stderr.write("No text model is loaded. Open the studio, load a GGUF model in Model Manager, then retry.\n");
    return 1;
  }

  let session;
  try {
    if (sessionId) {
      const existing = await client.get(`/api/agent/sessions/${encodeURIComponent(sessionId)}`);
      session = existing.session;
    } else {
      const created = await client.post("/api/agent/sessions", { workspace, autoApprove: allowCommands, requireApproval: review === true });
      session = created.session;
    }
  } catch (err) {
    stderr.write(`Could not open an agent session: ${err.message}\n`);
    return 1;
  }

  if (!json) {
    stdout.write(`Workspace: ${session.workspace}\n`);
    stdout.write(`Model    : ${info.llm.model || "local model"}\n`);
    stdout.write(`Session  : ${session.id}\n\n`);
  }

  try {
    const started = await client.post(`/api/agent/sessions/${encodeURIComponent(session.id)}/message`, { message: task });
    session = started.session;
  } catch (err) {
    stderr.write(`The agent could not start: ${err.message}\n`);
    return 1;
  }

  const deadline = now() + Math.max(10, timeoutSec) * 1000;
  let printed = 0;
  let timedOut = false;

  while (session.status === "running" || session.status === "stopping" || session.status === "awaiting") {
    for (const step of session.steps.slice(printed)) {
      if (!json) stdout.write(`${formatStep(step)}\n`);
      printed += 1;
    }

    // A reviewed session pauses on a write or command. `--yes` accepts it;
    // otherwise show the diff and let the person decide in the UI.
    if (session.status === "awaiting" && session.pending) {
      if (!yes) {
        if (typeof ask === "function") {
          const answer = String(await ask(session.pending) || "").trim().toLowerCase();
          if (answer.startsWith("q")) {
            try { await client.post(`/api/agent/sessions/${encodeURIComponent(session.id)}/stop`); } catch (_) {}
            stderr.write("Stopped; the change was not applied.\n");
            return 1;
          }
          const allow = answer.startsWith("a");
          const approve = allow || answer.startsWith("y");
          try {
            const decided = await client.post(`/api/agent/sessions/${encodeURIComponent(session.id)}/approve`, { approved: approve, allowSession: allow });
            session = decided.session;
            continue;
          } catch (err) {
            stderr.write(`Could not ${approve ? "approve" : "reject"} the pending change: ${friendlyError(err, port)}\n`);
            return 1;
          }
        }
        stdout.write(`\nApproval needed: ${session.pending.tool}\n${session.pending.preview || ""}\n`);
        stderr.write(`This session reviews changes. Approve it in the Code Agent panel, rerun with --yes, or run interactively with --review (session ${session.id}).\n`);
        return 1;
      }
      try {
        const approved = await client.post(`/api/agent/sessions/${encodeURIComponent(session.id)}/approve`, { approved: true });
        session = approved.session;
        continue;
      } catch (err) {
        stderr.write(`Could not approve the pending change: ${friendlyError(err, port)}\n`);
        return 1;
      }
    }

    if (now() >= deadline) { timedOut = true; break; }
    await sleep(POLL_MS);
    try {
      const polled = await client.get(`/api/agent/sessions/${encodeURIComponent(session.id)}`);
      session = polled.session;
    } catch (err) {
      stderr.write(`Lost contact with the studio: ${err.message}\n`);
      return 1;
    }
  }

  for (const step of session.steps.slice(printed)) {
    if (!json) stdout.write(`${formatStep(step)}\n`);
    printed += 1;
  }

  if (timedOut) {
    try { await client.post(`/api/agent/sessions/${encodeURIComponent(session.id)}/stop`); } catch (_) {}
    stderr.write(`Timed out after ${timeoutSec}s. The agent was asked to stop.\n`);
    return 1;
  }

  if (json) {
    stdout.write(`${JSON.stringify(session, null, 2)}\n`);
  } else {
    const answer = latestAnswer(session.messages || []);
    if (answer) stdout.write(`\n${answer}\n`);
    const calls = session.steps?.length || 0;
    if (session.status === "error") {
      stderr.write(`\nThe agent failed: ${session.error || "unknown error"}\n`);
      return 1;
    }
    stdout.write(`\n${session.status === "stopped" ? "Stopped" : "Done"} — ${calls} tool call${calls === 1 ? "" : "s"}.\n`);
  }

  return session.status === "error" ? 1 : 0;
}

async function runAgentCommand({ flags = {}, positionals = [], client, stdout = process.stdout, stderr = process.stderr, sleep, now } = {}) {
  if (flags.list) {
    let data;
    try {
      data = await client.get("/api/agent/sessions");
    } catch (err) {
      stderr.write(`Could not list agent sessions: ${friendlyError(err, flags.port)}\n`);
      return 1;
    }
    const sessions = data?.sessions || [];
    if (!sessions.length) {
      stdout.write("No agent sessions yet.\n");
      return 0;
    }
    for (const session of sessions) {
      stdout.write(`${session.id}  ${session.status.padEnd(7)}  ${session.toolCalls} calls  ${session.workspace}\n`);
    }
    return 0;
  }

  const task = positionals.join(" ").trim() || String(flags.task || "").trim();
  if (!task) {
    stderr.write("Usage: studio agent [--workspace DIR] [--allow-commands] \"what to do\"\n");
    return 2;
  }

  return runAgentTask({
    client,
    task,
    workspace: flags.workspace ? String(flags.workspace) : "",
    allowCommands: flags["allow-commands"] === true || flags["allow-commands"] === "true",
    sessionId: flags.session ? String(flags.session) : "",
    timeoutSec: Number(flags.timeout) || DEFAULT_TIMEOUT_SEC,
    json: flags.json === true || flags.json === "true",
    yes: flags.yes === true || flags.yes === "true",
    review: flags.review === true || flags.review === "true",
    ask: typeof flags.ask === "function" ? flags.ask : null,
    stdout,
    stderr,
    sleep,
    now,
    port: Number(flags.port) || 0,
  });
}

module.exports = {
  POLL_MS,
  DEFAULT_TIMEOUT_SEC,
  createClient,
  createPrompt,
  stripToolBlocks,
  formatStep,
  latestAnswer,
  friendlyError,
  runAgentTask,
  runAgentCommand,
};
