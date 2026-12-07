/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");

const coach = require("../server/coach.cjs");

const ROOT = path.resolve(__dirname, "..", "..");
const BUILTIN_SKILLS = path.join(ROOT, "skills", "coach");
const MONDAY = new Date(2026, 11, 7, 9, 0, 0); // 2026-12-07, a Monday.
const WEDNESDAY = new Date(2026, 11, 9, 9, 0, 0);

function tempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "studio-coach-test-"));
}

function withPlan(overrides = {}) {
  const manager = coach.createCoachManager({ dataDir: tempDir(), now: () => MONDAY.getTime() });
  manager.createPlan({ focus: "strength", weeks: 6, daysPerWeek: 3, minutesPerSession: 45, startDate: "2026-12-07", ...overrides });
  return manager;
}

function startHttpMcpServer() {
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
        if (message.method === "initialize") return reply({ result: { protocolVersion: "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "calendar" } } });
        if (message.method === "notifications/initialized") { res.writeHead(202); return res.end(); }
        if (message.method === "tools/list") {
          return reply({ result: { tools: [{ name: "list_events", description: "List calendar events", inputSchema: { type: "object", properties: { day: { type: "string" } } } }] } });
        }
        if (message.method === "tools/call") {
          return reply({ result: { content: [{ type: "text", text: `events for ${message.params.arguments.day}: 2` }] } });
        }
        return reply({ result: {} });
      });
    });
    server.listen(0, "127.0.0.1", () => resolve({ server, port: server.address().port }));
  });
}

/* ------------------------------------------------------------------ dates */

test("date helpers use local calendar days and Monday weeks", () => {
  assert.equal(coach.dayKey(MONDAY), "2026-12-07");
  assert.equal(coach.dayKey(coach.addDays(MONDAY, 5)), "2026-12-12");
  assert.equal(coach.dayKey(coach.startOfWeek(WEDNESDAY)), "2026-12-07");
  assert.equal(coach.dayKey(coach.startOfWeek(new Date(2026, 11, 13, 18))), "2026-12-07");
  assert.equal(coach.diffDays("2026-12-07", "2026-12-14"), 7);
  assert.equal(coach.parseDayKey("nope"), null);
});

/* ---------------------------------------------------------------- profile */

test("profile normalisation clamps values and keeps the right goal", () => {
  const profile = coach.normalizeProfile({
    name: "  Sam  ",
    focus: "endurance",
    daysPerWeek: 99,
    minutesPerSession: 2,
    level: "wizard",
    preferences: "morning, home gym",
    goal: "Run a 10k",
  });
  assert.equal(profile.name, "Sam");
  assert.equal(profile.focus, "endurance");
  assert.equal(profile.daysPerWeek, 7);
  assert.equal(profile.minutesPerSession, 10);
  assert.equal(profile.level, "beginner");
  assert.deepEqual(profile.preferences, ["morning", "home gym"]);

  const kept = coach.normalizeProfile({ focus: "not-a-focus" }, profile);
  assert.equal(kept.focus, "endurance");
});

/* ------------------------------------------------------------------- plan */

test("a generated plan is periodized, dated and includes a weekly review", () => {
  const profile = coach.normalizeProfile({ focus: "strength", daysPerWeek: 3, minutesPerSession: 45 });
  const plan = coach.generatePlan(profile, { startDate: "2026-12-07" }, MONDAY.getTime());

  assert.equal(plan.weeks, 6);
  assert.equal(plan.startsOn, "2026-12-07");
  assert.equal(plan.weekData.length, 6);
  assert.equal(plan.weekData[0].sessions.length, 4, "3 sessions + weekly review");
  assert.equal(plan.weekData[0].sessions.filter((session) => session.type === "review").length, 1);
  assert.equal(plan.weekData[5].phase, "Deload");
  assert.equal(plan.weekData[0].phase, "Foundation");
  assert.ok(plan.weekData[2].phase === "Build" || plan.weekData[2].phase === "Peak");

  const first = plan.weekData[0].sessions[0];
  assert.equal(coach.planSessionDate(plan, 1, first.day), "2026-12-07");
  assert.match(first.detail, /Progression:/);
  assert.ok(first.minutes >= 10 && first.minutes <= 180);
});

test("every goal template produces a usable plan", () => {
  for (const key of coach.FOCUS_KEYS) {
    const profile = coach.normalizeProfile({ focus: key, daysPerWeek: 4, minutesPerSession: 30 });
    const plan = coach.generatePlan(profile, { weeks: 4, startDate: "2026-12-07" }, MONDAY.getTime());
    assert.equal(plan.focus, key);
    assert.equal(plan.weekData.length, 4);
    assert.equal(plan.weekData[0].sessions.length, 5);
    assert.ok(plan.weekData[0].sessions.every((session) => session.title && session.detail));
  }
});

test("plan options override the profile without changing it", () => {
  const profile = coach.normalizeProfile({ focus: "strength", daysPerWeek: 3 });
  const plan = coach.generatePlan(profile, { focus: "learning", weeks: 12, daysPerWeek: 2, minutesPerSession: 90, startDate: "2026-12-07" }, MONDAY.getTime());
  assert.equal(plan.focus, "learning");
  assert.equal(plan.weeks, 12);
  assert.equal(plan.daysPerWeek, 2);
  assert.equal(profile.focus, "strength");
});

/* ---------------------------------------------------------------- metrics */

test("check-in scoring rewards energy, mood and sleep", () => {
  const good = coach.scoreCheckin({ mood: 5, energy: 5, sleepHours: 8.5, stress: 1 });
  const bad = coach.scoreCheckin({ mood: 1, energy: 1, sleepHours: 4, stress: 5 });
  assert.ok(good > bad);
  assert.ok(good <= 100 && bad >= 0);

  const normalized = coach.normalizeCheckin({ mood: 9, energy: -2, sleepHours: 30, stress: "x", note: "  hi  " }, MONDAY.getTime());
  assert.equal(normalized.date, "2026-12-07");
  assert.equal(normalized.mood, 5);
  assert.equal(normalized.energy, 1);
  assert.equal(normalized.sleepHours, 14);
  assert.equal(normalized.note, "hi");
});

test("stats compute adherence, streak, readiness and the next action", () => {
  const manager = coach.createCoachManager({ dataDir: tempDir(), now: () => WEDNESDAY.getTime() });
  manager.createPlan({ focus: "strength", weeks: 6, daysPerWeek: 3, minutesPerSession: 45, startDate: "2026-12-07" });

  let stats = manager.snapshot().stats;
  assert.equal(stats.planWeek, 1);
  assert.equal(stats.dueSessions, 2, "Monday and Wednesday are due");
  assert.equal(stats.adherence, 0);
  assert.equal(stats.nextAction.kind, "session");
  assert.equal(stats.streak, 0);

  manager.markSession({ sessionId: "next", status: "done", rpe: 7 });
  manager.logCheckin({ mood: 4, energy: 4, sleepHours: 8, stress: 2 });

  stats = manager.snapshot().stats;
  assert.equal(stats.doneSessions, 1);
  assert.equal(stats.adherence, 50);
  assert.equal(stats.streak, 1);
  assert.ok(stats.readiness >= 70);
  assert.equal(stats.checkedInToday, true);
  assert.equal(stats.nextAction.kind, "review", "today's session is logged, so the coach asks to close the loop");

  manager.markSession({ sessionId: "next", status: "skipped" });
  stats = manager.snapshot().stats;
  assert.equal(stats.doneSessions, 1);
  assert.equal(stats.adherence, 50);
});

test("a low check-in turns today's session into a recovery day", () => {
  const manager = coach.createCoachManager({ dataDir: tempDir(), now: () => MONDAY.getTime() });
  manager.createPlan({ focus: "strength", weeks: 6, daysPerWeek: 3, startDate: "2026-12-07" });
  manager.logCheckin({ mood: 1, energy: 1, sleepHours: 4, stress: 5 });
  const stats = manager.snapshot().stats;
  assert.ok(stats.readiness < 40);
  assert.equal(stats.nextAction.kind, "recover");
  assert.match(stats.nextAction.title, /Downshift/);
});

test("without a plan the coach asks for setup, and rest days still plan ahead", () => {
  const manager = coach.createCoachManager({ dataDir: tempDir(), now: () => MONDAY.getTime() });
  let stats = manager.snapshot().stats;
  assert.equal(stats.hasPlan, false);
  assert.equal(stats.nextAction.kind, "setup");

  manager.createPlan({ focus: "strength", weeks: 4, daysPerWeek: 3 });
  manager.markSession({ sessionId: "next", status: "done" });
  const rest = coach.createCoachManager({ dataDir: tempDir(), now: () => new Date(2026, 11, 8, 9).getTime() });
  rest.createPlan({ focus: "strength", weeks: 4, daysPerWeek: 3, startDate: "2026-12-07" });
  const restStats = rest.snapshot().stats;
  assert.equal(restStats.nextAction.kind, "rest");
  assert.match(restStats.nextAction.detail, /Wed|2026-12-09/);
});

test("habits are toggled per day and feed the habit rate", () => {
  const manager = coach.createCoachManager({ dataDir: tempDir(), now: () => MONDAY.getTime() });
  const { habit } = manager.addHabit({ title: "Stretch 2 minutes", cue: "after coffee", target: 7 });
  manager.toggleHabit(habit.id);
  let snapshot = manager.snapshot();
  assert.equal(Object.keys(snapshot.habits[0].log).length, 1);
  assert.equal(snapshot.stats.habitRate, 14, "1 rep out of a 7-day target");

  manager.toggleHabit(habit.id);
  snapshot = manager.snapshot();
  assert.equal(Object.keys(snapshot.habits[0].log).length, 0);

  manager.removeHabit(habit.id);
  assert.equal(manager.snapshot().habits.length, 0);
});

test("insights and the weekly review reflect the live numbers", () => {
  const manager = withPlan();
  manager.logCheckin({ mood: 2, energy: 2, sleepHours: 5, stress: 4 });
  const snapshot = manager.snapshot();
  assert.ok(snapshot.insights.length > 0);
  assert.ok(snapshot.insights.some((insight) => insight.tone === "warn" || insight.tone === "info"));
  assert.match(snapshot.weeklyReview, /Week 1 review/);
  assert.match(snapshot.weeklyReview, /One adjustment/);
});

/* ---------------------------------------------------------------- memory */

test("memories dedupe, keep a kind and can be removed", () => {
  const manager = coach.createCoachManager({ dataDir: tempDir(), now: () => MONDAY.getTime() });
  const first = manager.addMemory({ text: "Trains at 6am", kind: "preference" });
  const again = manager.addMemory({ text: "trains at 6am" });
  assert.equal(again.duplicate, true);
  assert.equal(manager.snapshot().memories.length, 1);
  assert.equal(first.memory.kind, "preference");

  manager.removeMemory(first.memory.id);
  assert.equal(manager.snapshot().memories.length, 0);
});

/* ---------------------------------------------------------------- skills */

test("built-in skills parse, load and can be toggled", () => {
  const skills = coach.loadSkills([{ dir: BUILTIN_SKILLS, source: "builtin" }]);
  assert.ok(skills.length >= 10);
  const habit = skills.find((skill) => skill.key === "habit-design");
  assert.ok(habit, "habit-design skill must load");
  assert.match(habit.body, /two-minute/i);
  assert.match(habit.description, /behaviour/i);
  assert.ok(habit.tags.includes("habits"));

  const parsed = coach.parseSkillFile("---\nname: test-skill\ntitle: Test skill\ndescription: Short\n---\n\nBody here.\n");
  assert.equal(parsed.key, "test-skill");
  assert.equal(parsed.title, "Test skill");
  assert.equal(parsed.body, "Body here.");

  const manager = coach.createCoachManager({ dataDir: tempDir(), now: () => MONDAY.getTime() });
  const before = manager.snapshot().skills.find((skill) => skill.key === "grow-model");
  assert.equal(before.enabled, true);
  manager.setSkill("grow-model", false);
  assert.equal(manager.snapshot().skills.find((skill) => skill.key === "grow-model").enabled, false);
});

test("custom skills are written to disk and built-ins cannot be deleted", () => {
  const manager = coach.createCoachManager({ dataDir: tempDir(), now: () => MONDAY.getTime() });
  const { created } = manager.createSkill({
    title: "Race week",
    description: "Taper for race week",
    body: "Cut volume by 40% and keep two short sharpener sessions.",
    tags: ["race", "taper"],
  });
  const snapshot = manager.snapshot();
  const custom = snapshot.skills.find((skill) => skill.key === created.key);
  assert.ok(custom);
  assert.equal(custom.source, "custom");
  assert.match(custom.body, /Cut volume/);

  manager.removeSkill(created.key);
  assert.equal(manager.snapshot().skills.some((skill) => skill.key === created.key), false);
  assert.throws(() => manager.removeSkill("grow-model"), /Built-in skills cannot be deleted/);
});

/* ---------------------------------------------------------------- prompt */

test("the system prompt carries the profile, plan, metrics, memory and skills", () => {
  const manager = withPlan({ focus: "strength" });
  manager.updateProfile({ name: "Alex", goal: "Squat bodyweight" });
  manager.logCheckin({ mood: 4, energy: 4, sleepHours: 8, stress: 2 });
  manager.addMemory({ text: "Hates burpees", kind: "preference" });

  const snapshot = manager.snapshot();
  const prompt = coach.buildCoachPrompt(manager.getState(), snapshot.stats, {
    skills: snapshot.skills.filter((skill) => skill.enabled),
  });
  assert.match(prompt, /Alex/);
  assert.match(prompt, /Squat bodyweight/);
  assert.match(prompt, /Strength & muscle/);
  assert.match(prompt, /Hates burpees/);
  assert.match(prompt, /Habit design/);
  assert.match(prompt, /save_memory/);
  assert.ok(prompt.length < 16000);
});

/* ---------------------------------------------------------- offline coach */

test("the offline coach answers in the language of the message", () => {
  const manager = withPlan();
  manager.logCheckin({ mood: 3, energy: 3, sleepHours: 7, stress: 3 });
  const stats = manager.snapshot().stats;

  const french = coach.offlineReply(manager.getState(), stats, "je suis fatigué aujourd'hui");
  assert.match(french, /récupération|fraîcheur/i);
  assert.match(french, /sommeil|coucher|nuits/i);

  const english = coach.offlineReply(manager.getState(), stats, "how is my progress?");
  assert.match(english, /Scoreboard/);
  assert.match(english, /adherence/i);

  const setup = coach.createCoachManager({ dataDir: tempDir(), now: () => MONDAY.getTime() });
  const asked = coach.offlineReply(setup.getState(), setup.snapshot().stats, "hello");
  assert.match(asked, /working toward|train/i);
});

test("the offline coach stops and refers when a red flag appears", () => {
  const manager = coach.createCoachManager({ dataDir: tempDir(), now: () => MONDAY.getTime() });
  const reply = coach.offlineReply(manager.getState(), manager.snapshot().stats, "I had chest pain during the session, I fainted");
  assert.match(reply, /medical|professional/i);
});

/* ---------------------------------------------------------------- manager */

test("the chat loop runs tools, then answers, and persists across a restart", async () => {
  const dataDir = tempDir();
  const replies = [
    '```tool\n{"tool":"save_memory","input":{"text":"Trains at 6am","kind":"preference"}}\n```',
    "Noted — you train at 6am. I'll keep morning sessions.",
  ];
  const chat = async () => replies.shift() || "Done.";
  const manager = coach.createCoachManager({ dataDir, chat, now: () => MONDAY.getTime() });

  const snapshot = await manager.sendMessage("I always train at 6am");
  assert.equal(snapshot.status, "idle");
  assert.ok(snapshot.memories.some((memory) => /6am/.test(memory.text)));
  const last = snapshot.messages[snapshot.messages.length - 1];
  assert.equal(last.role, "coach");
  assert.match(last.text, /Noted/);
  assert.equal(last.tools.length, 1);
  assert.equal(last.tools[0].tool, "save_memory");

  const reloaded = coach.createCoachManager({ dataDir, now: () => MONDAY.getTime() });
  assert.ok(reloaded.snapshot().memories.some((memory) => /6am/.test(memory.text)));
  assert.ok(reloaded.snapshot().messages.length >= 3);
});

test("a model failure falls back to the offline coach instead of a dead end", async () => {
  const manager = coach.createCoachManager({
    dataDir: tempDir(),
    chat: async () => { throw new Error("No local text model is loaded."); },
    now: () => MONDAY.getTime(),
  });
  manager.createPlan({ focus: "strength", weeks: 4, daysPerWeek: 3, startDate: "2026-12-07" });
  const snapshot = await manager.sendMessage("what should I do today?");
  const last = snapshot.messages[snapshot.messages.length - 1];
  assert.equal(last.role, "coach");
  assert.equal(last.offline, true);
  assert.match(last.text, /Today|Lower body/i);
  assert.equal(snapshot.status, "idle");
});

test("MCP servers connect, expose tools to the coach and can be called", async () => {
  const { server, port } = await startHttpMcpServer();
  const manager = coach.createCoachManager({ dataDir: tempDir(), now: () => MONDAY.getTime() });
  try {
    const added = manager.addMcpServer({ name: "Calendar", transport: "http", url: `http://127.0.0.1:${port}/mcp` });
    assert.equal(added.server.status, "disconnected");
    assert.equal(added.server.token, undefined, "tokens are never echoed in the public server");

    const connected = await manager.connectMcp(added.server.id);
    assert.equal(connected.status, "connected");
    assert.deepEqual(connected.tools.map((tool) => tool.name), ["list_events"]);

    const snapshot = manager.snapshot();
    const catalogTool = snapshot.tools.find((tool) => tool.name === `mcp__${added.server.id}__list_events`);
    assert.ok(catalogTool, "MCP tools must appear in the coach tool catalog");
    assert.equal(catalogTool.source, "mcp");

    const result = await manager.callMcpTool(added.server.id, "list_events", { day: "monday" });
    assert.match(result.text, /events for monday/);

    manager.disconnectMcp(added.server.id);
    assert.equal(manager.snapshot().mcp[0].status, "disconnected");
  } finally {
    manager.destroy();
    await new Promise((resolve) => server.close(resolve));
  }
});

test("the coach can call a connected MCP tool from its own tool loop", async () => {
  const { server, port } = await startHttpMcpServer();
  const manager = coach.createCoachManager({ dataDir: tempDir(), now: () => MONDAY.getTime() });
  try {
    const { server: added } = manager.addMcpServer({ name: "Calendar", transport: "http", url: `http://127.0.0.1:${port}/mcp` });
    await manager.connectMcp(added.id);
    const replies = [
      `\`\`\`tool\n{"tool":"mcp__${added.id}__list_events","input":{"day":"tuesday"}}\n\`\`\``,
      "You have two events on Tuesday; I kept the session at 18:00.",
    ];
    const chat = async () => replies.shift();
    const withChat = coach.createCoachManager({ dataDir: tempDir(), chat, now: () => MONDAY.getTime() });
    // Re-add the same server on the chat manager (separate manager, same mock).
    const { server: chatServer } = withChat.addMcpServer({ name: "Calendar", transport: "http", url: `http://127.0.0.1:${port}/mcp` });
    await withChat.connectMcp(chatServer.id);
    replies[0] = `\`\`\`tool\n{"tool":"mcp__${chatServer.id}__list_events","input":{"day":"tuesday"}}\n\`\`\``;
    const snapshot = await withChat.sendMessage("Can you check my Tuesday calendar?");
    const last = snapshot.messages[snapshot.messages.length - 1];
    assert.match(last.text, /two events on Tuesday/);
    assert.equal(last.tools.length, 1);
    assert.match(last.tools[0].label, /Calendar/);
    withChat.destroy();
  } finally {
    manager.destroy();
    await new Promise((resolve) => server.close(resolve));
  }
});

test("stopping a message is reported and the session returns to idle", async () => {
  let resolveChat;
  const chat = () => new Promise((resolve) => { resolveChat = resolve; });
  const manager = coach.createCoachManager({ dataDir: tempDir(), chat, now: () => MONDAY.getTime() });
  const promise = manager.sendMessage("hello");
  assert.equal(manager.snapshot().status, "thinking");
  manager.stop();
  resolveChat("Hi.");
  await promise;
  assert.equal(manager.snapshot().status, "idle");
});
