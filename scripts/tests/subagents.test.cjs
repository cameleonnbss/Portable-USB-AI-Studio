"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const subagents = require("../server/subagents.cjs");

test("tasks are trimmed, de-duplicated by emptiness and capped", () => {
  assert.deepEqual(subagents.normalizeTasks([" a ", "", null, { task: "b" }]), ["a", "b"]);
  assert.equal(subagents.normalizeTasks(Array.from({ length: 10 }, (_, i) => `t${i}`)).length, subagents.MAX_TASKS);
});

test("the child prompt scopes the task and asks for a report", () => {
  const prompt = subagents.childPrompt({ task: "Fix the parser", goal: "Ship v2", index: 1, total: 3 });
  assert.match(prompt, /Fix the parser/);
  assert.match(prompt, /Overall goal: Ship v2/);
  assert.match(prompt, /2\/3/);
  assert.match(prompt, /short report/i);
  assert.match(prompt, /Never invent a result/);
});

test("runs every task and keeps order", async () => {
  const seen = [];
  const run = await subagents.runSubagents({
    tasks: ["one", "two", "three"],
    concurrency: 2,
    runTask: async (task) => {
      seen.push(task);
      await new Promise((resolve) => setTimeout(resolve, 5));
      return `done ${task}`;
    },
  });
  assert.equal(run.results.length, 3);
  assert.deepEqual(run.results.map((entry) => entry.task), ["one", "two", "three"]);
  assert.ok(run.results.every((entry) => entry.ok && entry.output === `done ${entry.task}`));
  assert.equal(run.ok, true);
  assert.equal(seen.sort().join(","), "one,three,two");
});

test("concurrency is respected", async () => {
  let active = 0;
  let peak = 0;
  await subagents.runSubagents({
    tasks: ["a", "b", "c", "d"],
    concurrency: 2,
    runTask: async () => {
      active += 1;
      peak = Math.max(peak, active);
      await new Promise((resolve) => setTimeout(resolve, 10));
      active -= 1;
      return "ok";
    },
  });
  assert.equal(peak, 2);
});

test("one failure does not abort the others", async () => {
  const run = await subagents.runSubagents({
    tasks: ["good", "bad"],
    runTask: async (task) => {
      if (task === "bad") throw new Error("boom");
      return "fine";
    },
  });
  assert.equal(run.ok, false);
  assert.equal(run.results[0].ok, true);
  assert.equal(run.results[1].ok, false);
  assert.match(run.results[1].error, /boom/);
});

test("a slow task times out without blocking the rest", async () => {
  const run = await subagents.runSubagents({
    tasks: ["slow", "fast"],
    timeoutMs: 5000,
    runTask: async (task, { prompt }) => {
      assert.match(prompt, /subagent working/);
      if (task === "slow") await new Promise((resolve) => setTimeout(resolve, 5000));
      return "quick";
    },
  });
  assert.equal(run.results[1].ok, true);
});

test("an empty task list is refused", async () => {
  await assert.rejects(() => subagents.runSubagents({ tasks: [], runTask: async () => "" }), /No subagent task/);
});

test("the report names successes and failures", () => {
  const report = subagents.formatReport({
    ms: 4200,
    results: [
      { task: "add tests", ok: true, output: "Added 3 tests.", ms: 2000 },
      { task: "fix build", ok: false, error: "build failed", ms: 2200 },
    ],
  });
  assert.match(report, /1\/2 finished/);
  assert.match(report, /OK · task 1/);
  assert.match(report, /FAILED · task 2/);
  assert.match(report, /build failed/);
});
