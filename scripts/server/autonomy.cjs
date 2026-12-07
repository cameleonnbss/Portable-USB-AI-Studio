/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * autonomy.cjs — long-horizon work without a person babysitting it.
 *
 * A single prompt is a task; a goal is a project. This planner decides, after
 * every round, whether the agent should continue, what the next instruction
 * should be, and when to stop — so the UI can keep a run going for N steps
 * without repeating itself or looping forever on a task it already finished.
 *
 * Pure: given the goal, the step number and the last answer, it returns a
 * decision. No timers, no model calls, no filesystem.
 */

"use strict";

const DONE_MARKERS = [
  /\btask complete\b/i,
  /\ball done\b/i,
  /\btermin[ée]\b/i,
  /^finish:/im,
  /\[done\]/i,
];

const DEFAULT_MAX_STEPS = 8;
const DEFAULT_MAX_MINUTES = 45;

function clampInt(value, min, max, fallback) {
  const number = Math.round(Number(value));
  if (!Number.isFinite(number)) return fallback;
  return Math.max(min, Math.min(max, number));
}

/** Has the agent already declared the goal complete? */
function looksFinished(text) {
  const value = String(text || "").trim();
  if (!value) return false;
  const tail = value.slice(-600);
  return DONE_MARKERS.some((pattern) => pattern.test(tail));
}

/** Same answer twice in a row means the agent is stuck, not progressing. */
function looksStalled(previousOutput, currentOutput) {
  const clean = (value) => String(value || "").replace(/\s+/g, " ").trim().toLowerCase().slice(0, 4000);
  const a = clean(previousOutput);
  const b = clean(currentOutput);
  return Boolean(a) && a === b;
}

/**
 * Decide the next round.
 * @param {{goal:string, step?:number, maxSteps?:number, elapsedMinutes?:number,
 *          maxMinutes?:number, lastOutput?:string, previousOutput?:string,
 *          completedSteps?:string[]}} state
 * @returns {{continue:boolean, prompt:string, reason:string, step:number, remaining:number}}
 */
function nextStep(state = {}) {
  const goal = String(state.goal || "").trim();
  const step = clampInt(state.step, 0, 500, 0);
  const maxSteps = clampInt(state.maxSteps, 1, 100, DEFAULT_MAX_STEPS);
  const maxMinutes = clampInt(state.maxMinutes, 1, 1440, DEFAULT_MAX_MINUTES);
  const elapsed = Math.max(0, Number(state.elapsedMinutes) || 0);
  const lastOutput = String(state.lastOutput || "");

  if (!goal) {
    return { continue: false, prompt: "", reason: "No goal was given.", step, remaining: Math.max(0, maxSteps - step) };
  }
  if (step >= maxSteps) {
    return { continue: false, prompt: "", reason: `Reached the ${maxSteps}-step budget.`, step, remaining: 0 };
  }
  if (elapsed >= maxMinutes) {
    return { continue: false, prompt: "", reason: `Reached the ${maxMinutes}-minute budget.`, step, remaining: maxSteps - step };
  }
  if (looksFinished(lastOutput)) {
    return { continue: false, prompt: "", reason: "The agent reported the goal complete.", step, remaining: maxSteps - step };
  }
  if (looksStalled(state.previousOutput, lastOutput)) {
    return {
      continue: false,
      prompt: "",
      reason: "The last two answers were identical — stopping instead of looping.",
      step,
      remaining: maxSteps - step,
    };
  }

  const completed = Array.isArray(state.completedSteps) ? state.completedSteps.slice(-6) : [];
  const lines = [
    `CONTINUATION ${step + 1}/${maxSteps} — goal: ${goal}`,
    "Do not restart the task and do not repeat work that is already done.",
  ];
  if (completed.length) lines.push(`Already done: ${completed.join("; ")}.`);
  if (lastOutput) {
    lines.push(`Where you are now:\n${lastOutput.slice(-1500)}`);
  }
  lines.push(
    "Pick the next concrete step that moves the goal forward, do it with your tools, verify it, and end with a one-line progress note.",
    "If the goal is already complete, reply exactly: TASK COMPLETE — <what was achieved>.",
  );

  return {
    continue: true,
    prompt: lines.join("\n\n"),
    reason: `Step ${step + 1} of ${maxSteps}, ${Math.round(Math.max(0, maxMinutes - elapsed))} min left.`,
    step: step + 1,
    remaining: Math.max(0, maxSteps - step - 1),
  };
}

function summaryForRun({ goal, steps = [], stoppedReason = "" } = {}) {
  const list = Array.isArray(steps) ? steps : [];
  const notes = list.map((entry, index) => `- ${index + 1}. ${String(entry.summary || entry.output || "").replace(/\s+/g, " ").slice(0, 200)}`);
  return [
    `Autonomous run — ${goal || "(no goal)"}`,
    `Rounds: ${list.length}${stoppedReason ? ` · stopped: ${stoppedReason}` : ""}`,
    ...notes,
  ].join("\n");
}

function estimateMinutesPerStep(steps = 0) {
  // A coding round with tool calls typically lands between one and three minutes.
  return Math.max(1, Math.round(Number(steps) * 2));
}

module.exports = {
  DEFAULT_MAX_STEPS,
  DEFAULT_MAX_MINUTES,
  looksFinished,
  looksStalled,
  nextStep,
  summaryForRun,
  estimateMinutesPerStep,
};
