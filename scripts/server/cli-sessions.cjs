/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * cli-sessions.cjs — an interactive session per coding agent.
 *
 * The Agents tab ran agents as one-shot prompts and captured their output. That
 * is not a terminal: an agent like Claude Code or OpenCode wants a TTY, expects
 * keystrokes and keeps running. This manager spawns the agent (under `script`
 * on macOS/Linux so it gets a real pseudo-terminal), buffers its output, and
 * lets the UI poll new bytes and write input back.
 *
 * The spawn function and platform are injectable, so the manager is tested
 * without any agent installed.
 */

"use strict";

const { EventEmitter } = require("events");

const MAX_OUTPUT_CHARS = 400000;
const MAX_SESSIONS = 8;

function shellQuote(value) {
  return `'${String(value).replace(/'/g, `'\\''`)}'`;
}

function createCliSessionManager(options = {}) {
  const spawnImpl = typeof options.spawn === "function" ? options.spawn : require("child_process").spawn;
  const platform = options.platform || process.platform;
  const now = typeof options.now === "function" ? options.now : () => Date.now();
  const hasScript = typeof options.hasScript === "boolean" ? options.hasScript : false;
  const maxOutput = Math.max(20000, Number(options.maxOutput) || MAX_OUTPUT_CHARS);
  const sessions = new Map();
  let seq = 0;

  function publicView(session) {
    return {
      id: session.id,
      label: session.label,
      agentId: session.agentId,
      command: session.command,
      args: [...session.args],
      cwd: session.cwd,
      status: session.status,
      exitCode: session.exitCode,
      startedAt: session.startedAt,
      endedAt: session.endedAt,
      pty: session.pty,
      bytes: session.output.length,
      error: session.error || "",
    };
  }

  function append(session, chunk) {
    session.output += chunk;
    if (session.output.length > maxOutput) {
      const drop = session.output.length - maxOutput;
      session.output = session.output.slice(drop);
      // Keep the cursor meaningful after trimming.
      session.cursor = Math.max(0, session.cursor - drop);
    }
  }

  function start(spec = {}) {
    const command = String(spec.command || "").trim();
    if (!command) throw new Error("A command is required to start an agent session.");
    if (sessions.size >= MAX_SESSIONS) {
      // Drop the oldest finished session instead of refusing forever.
      const finished = [...sessions.values()].find((session) => session.status !== "running");
      if (finished) sessions.delete(finished.id);
      else throw new Error(`Too many agent terminals open (${MAX_SESSIONS}). Close one first.`);
    }

    const args = Array.isArray(spec.args) ? spec.args.map(String) : [];
    const cwd = spec.cwd || process.cwd();
    const id = `cli_${now()}_${++seq}`;
    // A pseudo-terminal is what makes full-screen agent TUIs render. `script`
    // ships with macOS and util-linux; on Windows we fall back to pipes.
    const usePty = platform !== "win32" && hasScript && spec.pty !== false;
    const child = usePty
      ? spawnImpl("script", ["-qfc", [command, ...args].map(shellQuote).join(" "), "/dev/null"], {
          cwd,
          env: { ...process.env, ...(spec.env || {}), TERM: process.env.TERM || "xterm-256color" },
          stdio: ["pipe", "pipe", "pipe"],
          windowsHide: true,
        })
      : spawnImpl(command, args, {
          cwd,
          env: { ...process.env, ...(spec.env || {}) },
          stdio: ["pipe", "pipe", "pipe"],
          windowsHide: true,
          shell: platform === "win32",
        });

    const session = {
      id,
      label: spec.label || spec.agentId || command,
      agentId: spec.agentId || "",
      command,
      args,
      cwd,
      pty: usePty,
      status: "running",
      exitCode: null,
      error: "",
      output: "",
      cursor: 0,
      startedAt: new Date(now()).toISOString(),
      endedAt: null,
      child,
    };
    sessions.set(id, session);

    const onData = (data) => append(session, data.toString());
    if (child.stdout && child.stdout.on) child.stdout.on("data", onData);
    if (child.stderr && child.stderr.on) child.stderr.on("data", onData);
    if (child.on) {
      child.on("error", (err) => {
        session.status = "failed";
        session.error = err?.message || String(err);
        session.endedAt = new Date(now()).toISOString();
        append(session, `\n[error] ${session.error}\n`);
      });
      child.on("exit", (code, signal) => {
        if (session.status === "killed") {
          session.exitCode = code;
        } else {
          session.status = code === 0 ? "exited" : "failed";
          session.exitCode = code;
          if (code !== 0 && !session.error) session.error = signal ? `Exited on ${signal}` : `Exited with code ${code}`;
        }
        session.endedAt = new Date(now()).toISOString();
      });
    }

    return publicView(session);
  }

  function get(id) {
    return sessions.get(String(id || "")) || null;
  }

  function poll(id, { offset } = {}) {
    const session = get(id);
    if (!session) throw new Error("Unknown agent session.");
    const from = Number.isFinite(Number(offset)) && Number(offset) >= 0 ? Math.min(Number(offset), session.output.length) : session.cursor;
    // A cursor that fell behind a trim gets the tail instead of nothing.
    const startAt = from < session.cursor - maxOutput ? session.cursor : from;
    const chunk = session.output.slice(startAt);
    session.cursor = session.output.length;
    return {
      ...publicView(session),
      chunk,
      cursor: session.output.length,
      hasMore: chunk.length > 0,
    };
  }

  function write(id, data) {
    const session = get(id);
    if (!session) throw new Error("Unknown agent session.");
    if (session.status !== "running") throw new Error("This agent session has already ended.");
    if (!session.child || !session.child.stdin || session.child.stdin.destroyed) {
      throw new Error("This agent does not read terminal input.");
    }
    session.child.stdin.write(String(data ?? ""));
    return { ok: true, id: session.id };
  }

  function resize() {
    // No PTY resize support without a native module; kept as an API so the UI
    // can call it without branching.
    return { ok: false, reason: "Resize is not supported by the pipe-based terminal." };
  }

  function kill(id) {
    const session = get(id);
    if (!session) return false;
    session.status = "killed";
    try {
      session.child?.kill?.("SIGTERM");
    } catch (_) {}
    setTimeout(() => {
      try { session.child?.kill?.("SIGKILL"); } catch (_) {}
    }, 2000).unref?.();
    session.endedAt = new Date(now()).toISOString();
    return true;
  }

  function list() {
    return [...sessions.values()]
      .sort((a, b) => String(b.startedAt).localeCompare(String(a.startedAt)))
      .map(publicView);
  }

  function remove(id) {
    const session = get(id);
    if (!session) return false;
    if (session.status === "running") kill(id);
    sessions.delete(session.id);
    return true;
  }

  function stopAll() {
    for (const session of sessions.values()) {
      if (session.status === "running") kill(session.id);
    }
  }

  return { start, get, poll, write, resize, kill, list, remove, stopAll, shellQuote };
}

/** A spawn double for tests: a process-like object with stdin/stdout emitters. */
function createFakeSpawn() {
  const calls = [];
  const spawn = (command, args, options) => {
    const child = new EventEmitter();
    child.stdout = new EventEmitter();
    child.stderr = new EventEmitter();
    child.stdin = {
      destroyed: false,
      written: [],
      write(value) { this.written.push(value); return true; },
    };
    child.pid = 4242 + calls.length;
    child.kill = () => { child.killedWith = "SIGTERM"; };
    calls.push({ command, args, options, child });
    return child;
  };
  spawn.calls = calls;
  return spawn;
}

module.exports = {
  createCliSessionManager,
  createFakeSpawn,
  shellQuote,
  MAX_OUTPUT_CHARS,
  MAX_SESSIONS,
};
