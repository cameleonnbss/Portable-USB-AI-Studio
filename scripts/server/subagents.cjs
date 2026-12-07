/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * subagents.cjs — the main agent can hand work to child agents.
 *
 * A single conversation serialises everything: while one task runs, nothing else
 * moves. This scheduler runs independent tasks as separate agent sessions, in
 * parallel within a small concurrency limit, each with its own timeout, then
 * folds their reports back into one result for the parent.
 *
 * The runner is injected (`runTask`), so scheduling, timeouts and reporting are
 * testable without an LLM or a filesystem.
 */

"use strict";

const DEFAULT_CONCURRENCY = 2;
const MAX_TASKS = 4;
const DEFAULT_TIMEOUT_MS = 240000;

function normalizeTasks(tasks) {
  const list = Array.isArray(tasks) ? tasks : [tasks];
  return list
    .map((task) => (typeof task === "string" ? task : task?.task || task?.prompt || ""))
    .map((task) => String(task).trim())
    .filter(Boolean)
    .slice(0, MAX_TASKS);
}

/** The instruction each child receives: scoped, autonomous, and reporting back. */
function childPrompt({ task, goal = "", index = 0, total = 1 } = {}) {
  const lines = [
    "You are a subagent working for a parent agent. You have the full tool set.",
    goal ? `Overall goal: ${goal}` : "",
    `Your task (${index + 1}/${total}): ${task}`,
    "",
    "Rules:",
    "- Do this task only; do not start other work.",
    "- Read before editing, keep edits focused, verify what you changed.",
    "- Reply with a short report: what you changed, files touched, what you verified, and anything the parent must know.",
    "- If the task cannot be done, say exactly what blocked it. Never invent a result.",
  ];
  return lines.filter(Boolean).join("\n");
}

function withTimeout(promise, ms, onTimeout) {
  let timer = null;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      try { if (typeof onTimeout === "function") onTimeout(); } catch (_) {}
      reject(new Error(`Subagent timed out after ${Math.round(ms / 1000)}s.`));
    }, ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

/**
 * Run every task through `runTask`, at most `concurrency` at a time.
 * A failing or timed-out task never aborts the others.
 */
async function runSubagents({ tasks, runTask, goal = "", concurrency = DEFAULT_CONCURRENCY, timeoutMs = DEFAULT_TIMEOUT_MS } = {}) {
  const list = normalizeTasks(tasks);
  if (list.length === 0) throw new Error("No subagent task was given.");
  if (typeof runTask !== "function") throw new Error("runSubagents needs a runTask function.");

  const limit = Math.max(1, Math.min(MAX_TASKS, Number(concurrency) || DEFAULT_CONCURRENCY));
  const started = Date.now();
  const results = new Array(list.length);
  let cursor = 0;

  const worker = async () => {
    while (cursor < list.length) {
      const index = cursor++;
      const task = list[index];
      const taskStarted = Date.now();
      try {
        const output = await withTimeout(
          Promise.resolve(runTask(task, { index, total: list.length, prompt: childPrompt({ task, goal, index, total: list.length }) })),
          Math.max(5000, Number(timeoutMs) || DEFAULT_TIMEOUT_MS),
        );
        results[index] = { task, ok: true, output: String(output ?? ""), ms: Date.now() - taskStarted };
      } catch (err) {
        results[index] = { task, ok: false, error: err.message || String(err), ms: Date.now() - taskStarted };
      }
    }
  };

  await Promise.all(Array.from({ length: Math.min(limit, list.length) }, worker));
  return { goal, results, ms: Date.now() - started, ok: results.every((entry) => entry.ok) };
}

/** One compact block the parent agent can read without the full transcripts. */
function formatReport(run) {
  const results = Array.isArray(run?.results) ? run.results : [];
  const done = results.filter((entry) => entry.ok).length;
  const lines = [
    `SUBAGENTS — ${done}/${results.length} finished in ${Math.round((run?.ms || 0) / 1000)}s.`,
  ];
  for (const [index, entry] of results.entries()) {
    lines.push("", `${entry.ok ? "OK" : "FAILED"} · task ${index + 1} · ${Math.round(entry.ms / 1000)}s`);
    lines.push(`Task: ${entry.task}`);
    if (entry.ok) {
      lines.push(String(entry.output || "(no report)").slice(0, 2000));
    } else {
      lines.push(`Error: ${entry.error}`);
    }
  }
  return lines.join("\n");
}

module.exports = {
  DEFAULT_CONCURRENCY,
  MAX_TASKS,
  DEFAULT_TIMEOUT_MS,
  normalizeTasks,
  childPrompt,
  runSubagents,
  formatReport,
};
