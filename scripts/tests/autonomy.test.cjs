"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const autonomy = require("../server/autonomy.cjs");

test("continues while the goal is open", () => {
  const decision = autonomy.nextStep({ goal: "Ship v1.22", step: 0, maxSteps: 4, lastOutput: "Added the memory store." });
  assert.equal(decision.continue, true);
  assert.match(decision.prompt, /CONTINUATION 1\/4/);
  assert.match(decision.prompt, /Added the memory store/);
  assert.equal(decision.step, 1);
  assert.equal(decision.remaining, 3);
});

test("stops on an explicit completion marker", () => {
  assert.equal(autonomy.looksFinished("TASK COMPLETE — everything is pushed."), true);
  const decision = autonomy.nextStep({ goal: "g", step: 2, maxSteps: 8, lastOutput: "TASK COMPLETE — done." });
  assert.equal(decision.continue, false);
  assert.match(decision.reason, /complete/);
});

test("stops at the step and time budgets", () => {
  assert.equal(autonomy.nextStep({ goal: "g", step: 5, maxSteps: 5 }).continue, false);
  const timedOut = autonomy.nextStep({ goal: "g", step: 1, elapsedMinutes: 46, maxMinutes: 45 });
  assert.equal(timedOut.continue, false);
  assert.match(timedOut.reason, /minute/);
});

test("identical answers stop the loop instead of repeating", () => {
  assert.equal(autonomy.looksStalled("same answer", "same   answer"), true);
  const decision = autonomy.nextStep({ goal: "g", step: 1, lastOutput: "ok", previousOutput: "ok" });
  assert.equal(decision.continue, false);
  assert.match(decision.reason, /identical/);
});

test("no goal means no run", () => {
  const decision = autonomy.nextStep({});
  assert.equal(decision.continue, false);
  assert.match(decision.reason, /No goal/);
});

test("clamps hostile limits", () => {
  const decision = autonomy.nextStep({ goal: "g", step: -4, maxSteps: 9999, maxMinutes: -1 });
  assert.equal(decision.continue, true);
  assert.ok(decision.step >= 1);
});

test("summary lists each round", () => {
  const summary = autonomy.summaryForRun({ goal: "Demo", steps: [{ summary: "First" }, { summary: "Second" }], stoppedReason: "budget" });
  assert.match(summary, /Demo/);
  assert.match(summary, /1\. First/);
  assert.match(summary, /stopped: budget/);
});
