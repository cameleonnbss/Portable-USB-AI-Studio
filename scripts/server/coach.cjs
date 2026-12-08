/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * Coach Studio engine.
 *
 * A real coaching agent: periodized plans per goal, daily check-ins, habits,
 * long-term memory, Markdown skill playbooks, live metrics (readiness, momentum,
 * streaks) and an MCP-backed tool loop. When no model is loaded the deterministic
 * coach still answers and still keeps the plan — the studio is never a dead end.
 */

"use strict";

const fs = require("fs");
const path = require("path");
const { parseToolCall } = require("./agent.cjs");
const { McpClient, normalizeServerConfig } = require("./mcp.cjs");

const MAX_STEPS = 6;
const MAX_MESSAGES = 240;
const MAX_MEMORIES = 200;
const MAX_PLANS = 12;
const MAX_SKILL_CHARS = 1200;
const MAX_SKILL_TOTAL = 6000;
const MAX_MCP_SERVERS = 12;

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const clip = (value, max = 4000) => {
  const text = String(value == null ? "" : value);
  return text.length <= max ? text : `${text.slice(0, max)}\n…[+${text.length - max} chars]`;
};

/* ------------------------------------------------------------------ *
 * Dates — everything is a local YYYY-MM-DD so a plan means the same
 * thing across timezones and survives DST.
 * ------------------------------------------------------------------ */

const pad = (value) => String(value).padStart(2, "0");

function dayKey(value = Date.now()) {
  const date = value instanceof Date ? value : new Date(value);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function parseDayKey(key) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(key || ""));
  if (!match) return null;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12, 0, 0, 0);
  return Number.isNaN(date.getTime()) ? null : date;
}

function addDays(value, days) {
  const date = value instanceof Date ? new Date(value.getTime()) : new Date(value);
  date.setDate(date.getDate() + Number(days || 0));
  return date;
}

/** Monday of the week containing `value`, at local noon. */
function startOfWeek(value = Date.now()) {
  const date = value instanceof Date ? new Date(value.getTime()) : new Date(value);
  date.setHours(12, 0, 0, 0);
  const offset = (date.getDay() + 6) % 7;
  return addDays(date, -offset);
}

function diffDays(fromKey, toKey) {
  const from = parseDayKey(fromKey);
  const to = parseDayKey(toKey);
  if (!from || !to) return 0;
  return Math.round((to.getTime() - from.getTime()) / 86400000);
}

/* ------------------------------------------------------------------ *
 * Goal templates. Each one is a real starting program, not a slogan.
 * ------------------------------------------------------------------ */

const FOCUSES = {
  strength: {
    label: "Strength & muscle",
    tagline: "Progressive overload with enough recovery to actually adapt.",
    metric: "Main lift load × reps @ RPE",
    sessions: [
      { key: "lower", title: "Lower body strength", type: "strength", minutes: 60, detail: "Squat or split squat 4×5 @ RPE 7, hinge 3×6, calves 3×12, carry 3×40 m. Rest 2–3 min on the main lift." },
      { key: "upper", title: "Upper body strength", type: "strength", minutes: 55, detail: "Press 4×5, row 4×6, overhead press 3×8, pull 3×8, arms 2×12. Stop each set with 2 reps in reserve." },
      { key: "full", title: "Full-body volume", type: "strength", minutes: 45, detail: "Goblet squat 3×10, push-ups 3×8–12, hinge 3×8, row 3×12, dead bug 3×8/side." },
      { key: "mobility", title: "Mobility & core", type: "mobility", minutes: 25, detail: "Hip flow 8 min, thoracic rotations 2×8/side, side plank 2×30 s/side, easy breathing 3 min." },
    ],
    progression: {
      Foundation: "add one clean rep per set, or 2.5 kg when every rep is crisp",
      Build: "add 2.5–5 kg on the main lift, keep the last set at RPE 8",
      Peak: "top set at RPE 9, then back off 10% for the remaining sets",
      Deload: "40% less volume, same movement quality — this is where you grow",
    },
    weeklyFocus: {
      Foundation: "Technique first: own the positions before chasing load.",
      Build: "Add a little each week. Small jumps compound.",
      Peak: "Hardest week. Sleep is part of the program.",
      Deload: "Absorb the work. Move well, leave fresh.",
    },
  },
  endurance: {
    label: "Endurance & cardio",
    tagline: "Build the engine with easy volume, then sharpen it.",
    metric: "Minutes in zone · perceived effort",
    sessions: [
      { key: "easy", title: "Aerobic base (Zone 2)", type: "cardio", minutes: 45, detail: "45 min easy — nose-breathing pace, ~60–70% max HR. You should be able to talk in full sentences." },
      { key: "intervals", title: "Intervals", type: "cardio", minutes: 40, detail: "10 min warm-up, 6×3 min hard / 2 min easy, 8 min cool-down. Hard means controlled, not sprinting." },
      { key: "long", title: "Long effort", type: "cardio", minutes: 75, detail: "75 min steady. Fuel every 40 min, keep the last 10 min genuinely easy." },
      { key: "reset", title: "Mobility & reset", type: "mobility", minutes: 25, detail: "Calves, hamstrings, hips: 2×60 s each. Breathing 3 min. Check your shoes and your route for next week." },
    ],
    progression: {
      Foundation: "add 5 easy minutes to the base session",
      Build: "add one interval (keep the same pace)",
      Peak: "add 10 min to the long effort, hold the same effort",
      Deload: "half the volume, all of it easy",
    },
    weeklyFocus: {
      Foundation: "Easy means easy. That is what makes hard possible.",
      Build: "One quality session, the rest conversational.",
      Peak: "Race-pace touches, full fueling, early nights.",
      Deload: "Short and light. Let the adaptations land.",
    },
  },
  fatloss: {
    label: "Fat loss & conditioning",
    tagline: "Keep muscle, build a rhythm, let the deficit be small.",
    metric: "Sessions completed · steps · protein anchors",
    sessions: [
      { key: "circuit", title: "Full-body circuit", type: "strength", minutes: 40, detail: "3 rounds: squat 12, push 10, hinge 12, row 12, carry 40 m. 60 s rest between rounds." },
      { key: "walk", title: "Brisk walk + core", type: "cardio", minutes: 45, detail: "40 min brisk walk (talk test), then plank 3×30 s and dead bug 3×8/side." },
      { key: "strength", title: "Strength day", type: "strength", minutes: 50, detail: "Two main lifts 4×6 @ RPE 7, then 3×10 accessories. Muscle is the engine of the deficit." },
      { key: "mobility", title: "Mobility & steps", type: "mobility", minutes: 25, detail: "Hips and shoulders 8 min, then an easy 15 min walk. Aim for 7–9k steps today." },
    ],
    progression: {
      Foundation: "add 500 steps a day and one round to the circuit",
      Build: "add 2.5 kg or 2 reps per exercise",
      Peak: "shorten rest to 45 s, keep form",
      Deload: "walk-only week, keep protein and sleep",
    },
    weeklyFocus: {
      Foundation: "Anchor three meals with protein. No crash diet.",
      Build: "Same deficit, better sessions.",
      Peak: "Protect sleep — hunger is louder when you are tired.",
      Deload: "Maintenance week. Consistency beats intensity.",
    },
  },
  mobility: {
    label: "Mobility & pain-free movement",
    tagline: "Own the end ranges, then make them strong.",
    metric: "Range quality · pain-free reps",
    sessions: [
      { key: "hips", title: "Hips & ankles", type: "mobility", minutes: 30, detail: "90/90 transitions 3×6/side, couch stretch 2×60 s/side, ankle rocks 2×10/side, deep squat hold 3×30 s." },
      { key: "spine", title: "Spine & shoulders", type: "mobility", minutes: 30, detail: "Cat-cow 2×10, thoracic rotation 2×8/side, wall slides 2×10, band pull-apart 2×15." },
      { key: "flow", title: "Full-body flow", type: "mobility", minutes: 35, detail: "Sun salutation ×5 slow, world's greatest stretch 2×5/side, bear crawl 3×10 m, breathing 3 min." },
      { key: "strength", title: "End-range strength", type: "strength", minutes: 25, detail: "Split squat 3×8, calf raise 3×12, dead bug 3×8/side, side plank 2×30 s/side." },
    ],
    progression: {
      Foundation: "add 10 s to each hold",
      Build: "add one rep per side, keep breathing",
      Peak: "reach the next range, then use it under light load",
      Deload: "gentle flow only, no stretching into pain",
    },
    weeklyFocus: {
      Foundation: "Pain-free range first. Sharp pain is a stop sign.",
      Build: "Range you cannot control is not yours yet.",
      Peak: "Load the new range — that is what keeps it.",
      Deload: "Move daily, gently.",
    },
  },
  learning: {
    label: "Learning & exams",
    tagline: "Spaced retrieval beats rereading, every single time.",
    metric: "Recall accuracy · cards reviewed",
    sessions: [
      { key: "deep", title: "Focused study block", type: "learning", minutes: 60, detail: "50 min deep work on one topic, phone in another room, then 10 min closed-book recall." },
      { key: "recall", title: "Active recall", type: "learning", minutes: 40, detail: "Close the book: write everything you remember, check it, fix the gaps, make 5 new cards." },
      { key: "apply", title: "Apply / build", type: "learning", minutes: 60, detail: "Solve 2 problems or build one small thing without notes. Write down exactly where you got stuck." },
      { key: "review", title: "Spaced review", type: "learning", minutes: 20, detail: "Review the week's cards, re-test the 5 hardest items, then stop — no cramming." },
    ],
    progression: {
      Foundation: "shorten the reading, lengthen the recall",
      Build: "add one application problem per session",
      Peak: "full timed simulation, then review errors only",
      Deload: "light review, sleep, no new material",
    },
    weeklyFocus: {
      Foundation: "Understand once, recall many times.",
      Build: "Practice at the edge of what you can do.",
      Peak: "Simulate the real thing under time pressure.",
      Deload: "Consolidate. Sleep is where it sticks.",
    },
  },
  focus: {
    label: "Focus & deep work",
    tagline: "One task, one block, one shutdown — attention is trainable.",
    metric: "Deep minutes · interruptions",
    sessions: [
      { key: "block1", title: "Deep work block", type: "focus", minutes: 90, detail: "90 min on a single task: one tab, notifications off, timer visible. Write the next action before you start." },
      { key: "block2", title: "Second deep block", type: "focus", minutes: 60, detail: "60 min on the same project. If you drift, note the distraction and return — no self-criticism." },
      { key: "shutdown", title: "Shutdown ritual", type: "focus", minutes: 15, detail: "Close loops, write tomorrow's top 3, plan the first 10 minutes, then stop working on purpose." },
      { key: "review", title: "Attention review", type: "focus", minutes: 20, detail: "List this week's distractions, remove one, and write one if-then rule for the worst offender." },
    ],
    progression: {
      Foundation: "add 10 min to the longest block",
      Build: "protect the block: same time, same place",
      Peak: "two blocks back-to-back with a real break",
      Deload: "one short block a day, no targets",
    },
    weeklyFocus: {
      Foundation: "Build the container before filling it.",
      Build: "Same time, same place, same first step.",
      Peak: "Deepest week — protect it ruthlessly.",
      Deload: "Recover attention with boring, easy work.",
    },
  },
  sleep: {
    label: "Sleep & recovery",
    tagline: "Anchor the rhythm, dim the evening, protect the morning.",
    metric: "Sleep hours · bedtime consistency",
    sessions: [
      { key: "winddown", title: "Wind-down routine", type: "recovery", minutes: 30, detail: "Screens off 60 min before bed: dim light, stretch, shower, same bedtime as yesterday." },
      { key: "light", title: "Morning light + movement", type: "recovery", minutes: 20, detail: "10–20 min daylight within an hour of waking, plus an easy walk. This sets tonight's sleep." },
      { key: "audit", title: "Caffeine & timing audit", type: "recovery", minutes: 15, detail: "Last caffeine before 14:00, last big meal 3 h before bed, write down what actually happened." },
      { key: "breathe", title: "Breathing / body scan", type: "recovery", minutes: 15, detail: "4-7-8 breathing ×8, then a body scan from feet to head. No goal except noticing." },
    ],
    progression: {
      Foundation: "fix the wake time, not the bedtime",
      Build: "same bedtime ±30 min for the whole week",
      Peak: "protect a full 8 h window, no exceptions",
      Deload: "keep the rhythm, drop the tracking",
    },
    weeklyFocus: {
      Foundation: "Wake time is the anchor. Everything hangs off it.",
      Build: "Consistency beats duration this week.",
      Peak: "Guard the window like a training session.",
      Deload: "Trust the routine, stop measuring.",
    },
  },
  habit: {
    label: "Habits & consistency",
    tagline: "Make it tiny, make it obvious, make it hard to skip.",
    metric: "Reps logged · streak",
    sessions: [
      { key: "tiny", title: "Tiny habit rep", type: "habit", minutes: 10, detail: "Do the 2-minute version. Same cue, same place, no negotiation. Showing up is the whole win." },
      { key: "stack", title: "Habit stack", type: "habit", minutes: 15, detail: "After <existing habit>, I will <new habit> for <2 min>. Write the sentence and run it today." },
      { key: "env", title: "Environment design", type: "habit", minutes: 15, detail: "Remove one friction, add one visible cue, and put the good default where your hand already goes." },
      { key: "review", title: "Habit review", type: "habit", minutes: 15, detail: "What worked? What got skipped? Shrink the skipped one by half and schedule it." },
    ],
    progression: {
      Foundation: "same cue, same time, every day",
      Build: "add 30 s or one rep — nothing more",
      Peak: "hold the streak through the busiest day",
      Deload: "keep the minimum viable rep",
    },
    weeklyFocus: {
      Foundation: "Identity first: you are someone who shows up.",
      Build: "Protect the chain, not the intensity.",
      Peak: "Busy week — shrink, do not skip.",
      Deload: "Two-minute version counts. Keep the cue alive.",
    },
  },
  mindfulness: {
    label: "Calm & mindfulness",
    tagline: "Short, regular, unglamorous practice that changes your baseline.",
    metric: "Minutes practiced · stress score",
    sessions: [
      { key: "space", title: "Breathing space", type: "mindfulness", minutes: 10, detail: "3-minute breathing space (notice, gather, expand), then sit quietly for 5 min. Nothing to achieve." },
      { key: "scan", title: "Body scan", type: "mindfulness", minutes: 20, detail: "20 min lying down, feet to head. Name sensations, no story, return when you drift." },
      { key: "walk", title: "Mindful walk", type: "mindfulness", minutes: 25, detail: "25 min walk without headphones. Name five sounds, five sights, the pace of your breath." },
      { key: "journal", title: "Reflection journal", type: "mindfulness", minutes: 15, detail: "Three lines: what happened, what I felt, what I need. Then close the notebook." },
    ],
    progression: {
      Foundation: "add 2 minutes to the daily sit",
      Build: "same time daily, no exceptions",
      Peak: "one longer sit (20 min) midweek",
      Deload: "3 minutes is enough",
    },
    weeklyFocus: {
      Foundation: "Show up, however briefly.",
      Build: "Notice the drift, return, repeat.",
      Peak: "Practice in the middle of the busy day.",
      Deload: "Lower the bar, keep the ritual.",
    },
  },
  general: {
    label: "General fitness",
    tagline: "Strength, movement and a rhythm you can keep.",
    metric: "Sessions completed · energy",
    sessions: [
      { key: "full", title: "Full-body session", type: "strength", minutes: 45, detail: "Squat 3×8, push 3×8, hinge 3×8, row 3×10, carry 3×40 m, core 3×30 s." },
      { key: "move", title: "Easy movement", type: "cardio", minutes: 30, detail: "30 min walk, bike or swim at conversational pace. Movement, not training." },
      { key: "strength", title: "Strength basics", type: "strength", minutes: 40, detail: "Two main lifts 4×6, then 2×12 accessories and 5 min mobility." },
      { key: "mobility", title: "Mobility & reset", type: "mobility", minutes: 20, detail: "Hips, spine, shoulders: 8 min. Breathing 3 min. Log how your body feels." },
    ],
    progression: {
      Foundation: "add one rep per set",
      Build: "add a little load or one round",
      Peak: "one harder session this week",
      Deload: "easy movement only",
    },
    weeklyFocus: {
      Foundation: "Build the habit of showing up.",
      Build: "A little more than last week.",
      Peak: "Push one session, keep the rest easy.",
      Deload: "Move gently, sleep well.",
    },
  },
};

const FOCUS_KEYS = Object.keys(FOCUSES);
const LEVELS = ["beginner", "intermediate", "advanced"];
const MEMORY_KINDS = ["fact", "preference", "constraint", "win", "blocker", "insight"];

const SCHEDULES = {
  1: [3],
  2: [2, 5],
  3: [1, 3, 5],
  4: [1, 2, 4, 6],
  5: [1, 2, 3, 5, 6],
  6: [1, 2, 3, 4, 5, 6],
  7: [1, 2, 3, 4, 5, 6, 7],
};

const DAY_NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function phaseFor(index, weeks) {
  if (weeks >= 4 && index === weeks) return "Deload";
  const ratio = index / weeks;
  if (ratio <= 0.34) return "Foundation";
  if (ratio <= 0.72) return "Build";
  return "Peak";
}

function defaultProfile() {
  return {
    name: "",
    focus: "general",
    goal: "",
    why: "",
    level: "beginner",
    daysPerWeek: 3,
    minutesPerSession: 45,
    startDate: dayKey(new Date()),
    preferences: [],
    constraints: "",
    units: "metric",
  };
}

function normalizeProfile(input = {}, base = defaultProfile()) {
  const next = { ...base };
  if (input.name !== undefined) next.name = String(input.name || "").trim().slice(0, 80);
  if (input.goal !== undefined) next.goal = String(input.goal || "").trim().slice(0, 300);
  if (input.why !== undefined) next.why = String(input.why || "").trim().slice(0, 600);
  if (input.constraints !== undefined) next.constraints = String(input.constraints || "").trim().slice(0, 600);
  if (input.focus !== undefined) next.focus = FOCUSES[input.focus] ? input.focus : next.focus;
  if (input.level !== undefined) next.level = LEVELS.includes(input.level) ? input.level : next.level;
  if (input.daysPerWeek !== undefined) next.daysPerWeek = clamp(Math.round(Number(input.daysPerWeek) || next.daysPerWeek), 1, 7);
  if (input.minutesPerSession !== undefined) next.minutesPerSession = clamp(Math.round(Number(input.minutesPerSession) || next.minutesPerSession), 10, 180);
  if (input.units !== undefined) next.units = input.units === "imperial" ? "imperial" : "metric";
  if (Array.isArray(input.preferences)) {
    next.preferences = input.preferences.map((item) => String(item).trim()).filter(Boolean).slice(0, 20);
  } else if (typeof input.preferences === "string") {
    next.preferences = input.preferences.split(",").map((item) => item.trim()).filter(Boolean).slice(0, 20);
  }
  if (input.startDate !== undefined) {
    const parsed = parseDayKey(input.startDate);
    if (parsed) next.startDate = dayKey(parsed);
  }
  return next;
}

/* ------------------------------------------------------------------ *
 * Plan generation
 * ------------------------------------------------------------------ */

function generatePlan(profile, options = {}, now = Date.now()) {
  const focusKey = FOCUSES[options.focus] ? options.focus : (FOCUSES[profile.focus] ? profile.focus : "general");
  const focus = FOCUSES[focusKey];
  const weeks = clamp(Math.round(Number(options.weeks) || 6), 2, 12);
  const daysPerWeek = clamp(Math.round(Number(options.daysPerWeek) || profile.daysPerWeek || 3), 1, 7);
  const minutes = clamp(Math.round(Number(options.minutesPerSession) || profile.minutesPerSession || 45), 10, 180);
  const anchor = options.startDate ? parseDayKey(options.startDate) : (parseDayKey(profile.startDate) || new Date(now));
  const startsOn = dayKey(startOfWeek(anchor || new Date(now)));
  const days = SCHEDULES[daysPerWeek] || SCHEDULES[3];
  const templates = focus.sessions;
  const baseline = Math.max(20, templates.reduce((sum, item) => sum + item.minutes, 0) / templates.length);
  const scale = (value) => clamp(Math.round((value * minutes) / baseline), 10, 180);

  const weekData = [];
  for (let index = 1; index <= weeks; index += 1) {
    const phase = phaseFor(index, weeks);
    const sessions = [];
    days.forEach((day, slot) => {
      const template = templates[slot % templates.length];
      sessions.push({
        id: `w${index}-d${day}-${template.key}`,
        week: index,
        day,
        title: template.title,
        detail: `${template.detail} Progression: ${focus.progression[phase]}.`,
        type: template.type,
        minutes: scale(template.minutes),
        doneAt: null,
        skippedAt: null,
        rpe: null,
        loggedMinutes: null,
      });
    });
    sessions.push({
      id: `w${index}-review`,
      week: index,
      day: 7,
      title: "Weekly review",
      detail: "3 wins, 1 friction, 1 adjustment. Log the check-in, then pick next week's single focus.",
      type: "review",
      minutes: 15,
      doneAt: null,
      skippedAt: null,
      rpe: null,
      loggedMinutes: null,
    });
    weekData.push({
      index,
      phase,
      theme: `${phase} — ${focus.weeklyFocus[phase]}`,
      sessions,
    });
  }

  return {
    id: `plan-${now.toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    title: `${focus.label} · ${weeks} weeks`,
    focus: focusKey,
    focusLabel: focus.label,
    tagline: focus.tagline,
    metric: focus.metric,
    weeks,
    daysPerWeek,
    minutesPerSession: minutes,
    startsOn,
    createdAt: new Date(now).toISOString(),
    source: options.source === "coach" ? "coach" : "user",
    status: "active",
    summary: `${weeks} weeks · ${daysPerWeek} session${daysPerWeek === 1 ? "" : "s"}/week · ${minutes} min`,
    weekData,
  };
}

function planSessionDate(plan, weekIndex, day) {
  return dayKey(addDays(parseDayKey(plan.startsOn), (weekIndex - 1) * 7 + (day - 1)));
}

/* ------------------------------------------------------------------ *
 * Check-ins, wellness and stats
 * ------------------------------------------------------------------ */

function scoreCheckin(input = {}) {
  const mood = clamp(Number(input.mood) || 3, 1, 5);
  const energy = clamp(Number(input.energy) || 3, 1, 5);
  const stress = clamp(Number(input.stress) || 3, 1, 5);
  const sleepHours = clamp(Number(input.sleepHours) || 7, 0, 14);
  const sleepScore = clamp(sleepHours / 8, 0, 1.1);
  return Math.round(clamp((energy / 5) * 40 + (mood / 5) * 25 + sleepScore * 20 + ((6 - stress) / 5) * 15, 0, 100));
}

function normalizeCheckin(input = {}, now = Date.now()) {
  const date = parseDayKey(input.date) ? dayKey(parseDayKey(input.date)) : dayKey(now);
  const numeric = (value, fallback, min, max) => {
    const parsed = Number(value);
    if (!Number.isFinite(parsed)) return fallback;
    return Math.round(clamp(parsed, min, max) * 10) / 10;
  };
  return {
    id: `checkin-${date.replace(/-/g, "")}-${Math.random().toString(36).slice(2, 6)}`,
    date,
    mood: Math.round(numeric(input.mood, 3, 1, 5)),
    energy: Math.round(numeric(input.energy, 3, 1, 5)),
    stress: Math.round(numeric(input.stress, 3, 1, 5)),
    sleepHours: numeric(input.sleepHours, 7, 0, 14),
    adherence: input.adherence === undefined || input.adherence === null || input.adherence === ""
      ? null
      : Math.round(numeric(input.adherence, 0, 0, 100)),
    note: String(input.note || "").trim().slice(0, 2000),
    ts: new Date(now).toISOString(),
  };
}

function activityDays(state) {
  const days = new Set();
  for (const checkin of state.checkins || []) days.add(checkin.date);
  for (const habit of state.habits || []) {
    for (const key of Object.keys(habit.log || {})) if (habit.log[key]) days.add(key);
  }
  const plan = (state.plans || []).find((item) => item.id === state.activePlanId);
  if (plan) {
    for (const week of plan.weekData || []) {
      for (const session of week.sessions || []) {
        if (session.doneAt) days.add(dayKey(session.doneAt));
      }
    }
  }
  return days;
}

function computeStreak(days, todayKey) {
  let cursor = parseDayKey(todayKey);
  if (!days.has(todayKey)) cursor = addDays(cursor, -1);
  let streak = 0;
  while (days.has(dayKey(cursor)) && streak < 3650) {
    streak += 1;
    cursor = addDays(cursor, -1);
  }
  return streak;
}

function bestStreak(days) {
  const sorted = [...days].sort();
  let best = 0;
  let run = 0;
  let previous = null;
  for (const key of sorted) {
    if (previous && diffDays(previous, key) === 1) run += 1;
    else run = 1;
    previous = key;
    if (run > best) best = run;
  }
  return best;
}

function computeStats(state, now = Date.now()) {
  const today = dayKey(now);
  const todayDate = parseDayKey(today);
  const plan = (state.plans || []).find((item) => item.id === state.activePlanId) || null;
  const checkins = [...(state.checkins || [])]
    .filter((item) => item && parseDayKey(item.date))
    .sort((a, b) => a.date.localeCompare(b.date));
  const recentCheckins = checkins.filter((item) => diffDays(item.date, today) <= 0).slice(-14);
  const latest = recentCheckins[recentCheckins.length - 1] || null;
  const recentCutoff = dayKey(addDays(todayDate, -3));
  const usableCheckin = latest && latest.date >= recentCutoff ? latest : null;

  const scheduled = [];
  if (plan) {
    for (const week of plan.weekData || []) {
      for (const session of week.sessions || []) {
        scheduled.push({
          ...session,
          week: week.index,
          phase: week.phase,
          theme: week.theme,
          date: planSessionDate(plan, week.index, session.day),
        });
      }
    }
  }

  const due = scheduled.filter((session) => session.date <= today && session.type !== "review");
  // Every completed session counts on the scoreboard, including one logged
  // ahead of its date; adherence still only looks at sessions that were due.
  const done = scheduled.filter((session) => session.doneAt && session.type !== "review");
  const doneOnTime = due.filter((session) => session.doneAt);
  const missed = due.filter((session) => !session.doneAt && !session.skippedAt && session.date < today);
  const adherence = due.length ? Math.round((doneOnTime.length / due.length) * 100) : 0;

  const weekStartKey = dayKey(startOfWeek(todayDate));
  const weekEndKey = dayKey(addDays(parseDayKey(weekStartKey), 6));
  const weekSessions = scheduled.filter((session) => session.date >= weekStartKey && session.date <= weekEndKey);
  const weekPlanned = weekSessions.filter((session) => session.type !== "review");
  const weekDone = weekSessions.filter((session) => session.doneAt);
  const todaySessions = scheduled.filter((session) => session.date === today);

  const habitRate = (() => {
    const active = (state.habits || []).filter((habit) => !habit.archived);
    if (!active.length) return null;
    const scores = active.map((habit) => {
      const target = clamp(Number(habit.target) || 7, 1, 7);
      let hits = 0;
      for (let offset = 0; offset < 7; offset += 1) {
        const key = dayKey(addDays(todayDate, -offset));
        if (habit.log && habit.log[key]) hits += 1;
      }
      return clamp(hits / target, 0, 1);
    });
    return Math.round((scores.reduce((sum, value) => sum + value, 0) / scores.length) * 100);
  })();

  const sleepAvg = recentCheckins.length
    ? Math.round((recentCheckins.reduce((sum, item) => sum + Number(item.sleepHours || 0), 0) / recentCheckins.length) * 10) / 10
    : null;
  const energyAvg = recentCheckins.length
    ? Math.round((recentCheckins.reduce((sum, item) => sum + Number(item.energy || 0), 0) / recentCheckins.length) * 10) / 10
    : null;
  const energyTrend = (() => {
    if (recentCheckins.length < 3) return 0;
    const tail = recentCheckins.slice(-2);
    const head = recentCheckins.slice(0, -2);
    const avg = (list) => list.reduce((sum, item) => sum + Number(item.energy || 0), 0) / list.length;
    return Math.round((avg(tail) - avg(head)) * 10) / 10;
  })();

  const readiness = usableCheckin
    ? scoreCheckin(usableCheckin)
    : plan ? 55 : 50;

  const momentum = Math.round(clamp(
    adherence * 0.45
    + (habitRate == null ? adherence * 0.25 : habitRate * 0.25)
    + readiness * 0.2
    + (energyTrend > 0 ? 100 : energyTrend < 0 ? 25 : 55) * 0.1,
    0, 100,
  ));

  const days = activityDays(state);
  const streak = computeStreak(days, today);
  const best = Math.max(bestStreak(days), streak);

  const nextSession = scheduled
    .filter((session) => session.type !== "review")
    .find((session) => !session.doneAt && !session.skippedAt && session.date >= today) || null;

  const pendingToday = todaySessions.filter((session) => !session.doneAt && !session.skippedAt);
  let nextAction;
  if (!plan) {
    nextAction = {
      kind: "setup",
      title: "Build your first plan",
      detail: "Pick a goal and a weekly rhythm. It takes 30 seconds and gives the coach something concrete to adjust.",
    };
  } else if (pendingToday.length && readiness < 40) {
    nextAction = {
      kind: "recover",
      title: `Downshift: ${pendingToday[0].title}`,
      detail: "Readiness is low. Do the warm-up plus half the volume, or swap in a 20–30 min easy walk. Showing up small still counts.",
      sessionId: pendingToday[0].id,
      minutes: pendingToday[0].minutes,
    };
  } else if (pendingToday.length) {
    nextAction = {
      kind: "session",
      title: pendingToday[0].title,
      detail: pendingToday[0].detail,
      sessionId: pendingToday[0].id,
      minutes: pendingToday[0].minutes,
    };
  } else if (todaySessions.some((session) => session.doneAt)) {
    nextAction = {
      kind: "review",
      title: "Session logged — close the loop",
      detail: "Log your check-in, stretch 5 minutes, and write one thing that felt strong. Then stop.",
    };
  } else {
    nextAction = {
      kind: "rest",
      title: nextSession ? `Rest day — next up: ${nextSession.title}` : "Rest day",
      detail: nextSession
        ? `Scheduled ${DAY_NAMES[nextSession.day - 1]} (${nextSession.date}). A 20 min walk and a normal bedtime is the whole job today.`
        : "An easy walk, water, and an early night. Recovery is training.",
    };
  }

  const heatmap = [];
  for (let offset = 55; offset >= 0; offset -= 1) {
    const key = dayKey(addDays(todayDate, -offset));
    let level = 0;
    if (days.has(key)) level = 1;
    if ((state.checkins || []).some((item) => item.date === key)) level = Math.max(level, 2);
    if (scheduled.some((session) => session.doneAt && dayKey(session.doneAt) === key)) level = 3;
    if (level === 3 && (state.checkins || []).some((item) => item.date === key)) level = 4;
    heatmap.push({ date: key, level });
  }

  const weekly = [];
  for (let index = 5; index >= 0; index -= 1) {
    const start = dayKey(addDays(parseDayKey(weekStartKey), -7 * index));
    const end = dayKey(addDays(parseDayKey(start), 6));
    const planned = scheduled.filter((session) => session.type !== "review" && session.date >= start && session.date <= end);
    const completed = planned.filter((session) => session.doneAt);
    weekly.push({
      weekStart: start,
      planned: planned.length,
      done: completed.length,
      rate: planned.length ? Math.round((completed.length / planned.length) * 100) : null,
    });
  }

  let planWeek = null;
  let planTotalWeeks = plan ? plan.weeks : null;
  if (plan) {
    const index = Math.floor(Math.max(0, diffDays(plan.startsOn, today)) / 7) + 1;
    planWeek = clamp(index, 1, plan.weeks);
  }

  return {
    today,
    hasPlan: Boolean(plan),
    planId: plan ? plan.id : null,
    planTitle: plan ? plan.title : "",
    planWeek,
    planTotalWeeks,
    dueSessions: due.length,
    doneSessions: done.length,
    missedSessions: missed.length,
    adherence,
    weekPlanned: weekPlanned.length,
    weekDone: weekDone.length,
    weekRate: weekPlanned.length ? Math.round((weekDone.length / weekPlanned.length) * 100) : 0,
    streak,
    bestStreak: best,
    momentum,
    readiness,
    readinessLabel: readiness >= 80 ? "Primed" : readiness >= 65 ? "Fresh" : readiness >= 50 ? "Steady" : readiness >= 35 ? "Tired" : "Run down",
    habitRate,
    sleepAvg,
    energyAvg,
    energyTrend,
    wellness: latest ? scoreCheckin(latest) : null,
    lastCheckinDate: latest ? latest.date : null,
    checkedInToday: Boolean(latest && latest.date === today),
    todaySessions: todaySessions.map((session) => ({
      id: session.id,
      title: session.title,
      type: session.type,
      minutes: session.minutes,
      doneAt: session.doneAt,
      skippedAt: session.skippedAt,
      detail: session.detail,
      week: session.week,
    })),
    nextSession: nextSession ? {
      id: nextSession.id,
      title: nextSession.title,
      date: nextSession.date,
      day: nextSession.day,
      week: nextSession.week,
      minutes: nextSession.minutes,
    } : null,
    nextAction,
    heatmap,
    weekly,
  };
}

function insightsFor(state, stats) {
  const insights = [];
  const add = (tone, text) => insights.push({ tone, text });
  if (!stats.hasPlan) add("info", "No active plan yet — build one and the coach gets a scoreboard to adjust.");
  if (stats.hasPlan && stats.dueSessions >= 3 && stats.adherence < 60) {
    add("warn", `Adherence is ${stats.adherence}%. Shrink the session, not the goal: half the volume still keeps the habit.`);
  }
  if (stats.readiness < 40) add("warn", `Readiness ${stats.readiness}/100 (${stats.readinessLabel}). Swap today's hard work for easy movement.`);
  if (stats.readiness >= 78) add("good", `Readiness ${stats.readiness}/100 — a good day to take the hardest set seriously.`);
  if (stats.sleepAvg != null && stats.sleepAvg < 6.5) add("warn", `Sleep is averaging ${stats.sleepAvg} h. That is the limit on progress right now.`);
  if (stats.energyTrend <= -0.4) add("warn", "Energy is trending down over the last check-ins — plan a lighter week before it becomes a missed week.");
  if (stats.energyTrend >= 0.4) add("good", "Energy is trending up. Nudge volume or load by one small step.");
  if (stats.streak >= 3) add("good", `${stats.streak}-day streak. Protect it with the two-minute version on busy days.`);
  if (stats.missedSessions >= 3) add("warn", `${stats.missedSessions} sessions slipped. Regenerate a lighter plan or move sessions to days you actually control.`);
  if (stats.habitRate != null && stats.habitRate < 50) add("info", `Habits are at ${stats.habitRate}% this week — make the smallest one impossible to skip.`);
  if (!stats.checkedInToday) add("info", "No check-in today: 30 seconds of data makes today's session smarter.");
  if (stats.hasPlan && stats.planWeek === stats.planTotalWeeks) add("info", "Last week of the block — plan the next one before motivation dips.");
  return insights.slice(0, 5);
}

function weeklyReview(state, stats) {
  const lines = [`### Week ${stats.planWeek || "—"} review`];
  lines.push(`**Scoreboard:** ${stats.doneSessions}/${stats.dueSessions} sessions · ${stats.adherence}% adherence · ${stats.streak}-day streak · momentum ${stats.momentum}/100.`);
  const wins = [];
  if (stats.weekDone > 0) wins.push(`${stats.weekDone} session${stats.weekDone === 1 ? "" : "s"} done this week`);
  if (stats.checkedInToday) wins.push("check-in logged today");
  if (stats.habitRate != null && stats.habitRate >= 60) wins.push(`habits at ${stats.habitRate}%`);
  if (stats.streak >= 3) wins.push(`${stats.streak} days in a row`);
  lines.push(`**Wins:** ${wins.length ? wins.join(", ") : "you showed up to look — that counts, now pick one small action"}.`);
  const friction = [];
  if (stats.missedSessions) friction.push(`${stats.missedSessions} session${stats.missedSessions === 1 ? "" : "s"} missed`);
  if (stats.sleepAvg != null && stats.sleepAvg < 6.5) friction.push(`sleep ${stats.sleepAvg} h`);
  if (stats.readiness < 45) friction.push("low readiness");
  if (stats.habitRate != null && stats.habitRate < 50) friction.push("habits slipping");
  lines.push(`**Friction:** ${friction.length ? friction.join(", ") : "nothing obvious — keep the current rhythm"}.`);
  const adjustment = stats.adherence < 60 && stats.dueSessions >= 3
    ? "Cut one session's volume in half and put it on the day you are most likely to keep."
    : stats.readiness < 45
      ? "Insert an easy day before the next hard session; keep the movement pattern."
      : stats.missedSessions >= 2
        ? "Move the missed session type to a morning slot — decision fatigue is the enemy."
        : "Add one small progression (a rep, 2.5 kg, or 5 easy minutes).";
  lines.push(`**One adjustment:** ${adjustment}`);
  const nextTheme = (() => {
    const plan = (state.plans || []).find((item) => item.id === state.activePlanId);
    if (!plan) return "Build a plan so next week has a shape.";
    const nextWeek = plan.weekData[Math.min(plan.weekData.length - 1, (stats.planWeek || 1))];
    return nextWeek ? nextWeek.theme : "Keep the rhythm.";
  })();
  lines.push(`**Next week:** ${nextTheme}`);
  return lines.join("\n");
}

/* ------------------------------------------------------------------ *
 * Skills — Markdown playbooks with frontmatter, like real agent skills.
 * ------------------------------------------------------------------ */

function slugifySkill(value) {
  return String(value || "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 41);
}

function parseSkillFile(text, options = {}) {
  const source = String(text || "");
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(source);
  const meta = {};
  let body = source;
  if (match) {
    body = source.slice(match[0].length);
    for (const line of match[1].split(/\r?\n/)) {
      const index = line.indexOf(":");
      if (index <= 0) continue;
      const key = line.slice(0, index).trim().toLowerCase();
      const value = line.slice(index + 1).trim().replace(/^["']|["']$/g, "");
      if (key) meta[key] = value;
    }
  }
  const fallbackKey = options.key || path.basename(path.dirname(options.path || "skill"), "");
  const key = slugifySkill(meta.name || meta.key || fallbackKey);
  if (!key) throw new Error("A skill needs a name in its frontmatter.");
  const title = String(meta.title || meta.label || key.replace(/-/g, " ")).trim();
  return {
    key,
    title: title.charAt(0).toUpperCase() + title.slice(1),
    description: String(meta.description || "").trim(),
    tags: String(meta.tags || "").split(",").map((tag) => tag.trim()).filter(Boolean),
    source: options.source || "builtin",
    path: options.path || "",
    body: body.trim(),
  };
}

function loadSkills(roots = []) {
  const found = new Map();
  for (const root of roots) {
    const dir = root && root.dir;
    const source = (root && root.source) || "builtin";
    if (!dir || !fs.existsSync(dir)) continue;
    let entries = [];
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch (_) { continue; }
    for (const entry of entries) {
      const target = path.join(dir, entry.name);
      const file = entry.isDirectory() ? path.join(target, "SKILL.md") : (/\.md$/i.test(entry.name) ? target : "");
      if (!file || !fs.existsSync(file)) continue;
      let skill;
      try {
        skill = parseSkillFile(fs.readFileSync(file, "utf8"), { path: file, source, key: entry.name.replace(/\.md$/i, "") });
      } catch (_) {
        continue;
      }
      if (!skill.body) continue;
      // The first root wins, so a user skill overrides a built-in with the same key.
      if (!found.has(skill.key)) found.set(skill.key, skill);
    }
  }
  return [...found.values()].sort((a, b) => a.title.localeCompare(b.title));
}

function writeSkillFile(dir, { key, title, description, tags = [], body }) {
  const slug = slugifySkill(key || title);
  if (!/^[a-z0-9][a-z0-9-]{2,40}$/.test(slug)) {
    throw new Error("Skill keys are 3–41 characters: lowercase letters, numbers and dashes.");
  }
  if (!String(body || "").trim()) throw new Error("A skill needs instructions.");
  const target = path.join(dir, slug);
  fs.mkdirSync(target, { recursive: true });
  const front = [
    "---",
    `name: ${slug}`,
    `title: ${String(title || slug).trim()}`,
    `description: ${String(description || "").trim()}`,
    `tags: ${(Array.isArray(tags) ? tags : []).join(", ")}`,
    "---",
    "",
    String(body).trim(),
    "",
  ].join("\n");
  fs.writeFileSync(path.join(target, "SKILL.md"), front, "utf8");
  return { key: slug, path: path.join(target, "SKILL.md") };
}

/* ------------------------------------------------------------------ *
 * Prompt building
 * ------------------------------------------------------------------ */

const COACH_TOOLS = [
  { name: "get_progress", help: "{} — adherence, streak, readiness, momentum and what to do today." },
  { name: "save_memory", help: '{text, kind?} — remember a durable fact, preference, constraint, win, blocker or insight.' },
  { name: "update_profile", help: "{name?, goal?, why?, level?, daysPerWeek?, minutesPerSession?, focus?, preferences?} — update what the coach knows." },
  { name: "create_plan", help: "{focus?, weeks?, daysPerWeek?, minutesPerSession?} — build and activate a periodized plan." },
  { name: "complete_session", help: '{sessionId? ("next" for the next due one), rpe?, minutes?, skipped?} — log a session.' },
  { name: "log_checkin", help: "{mood, energy, sleepHours, stress, note?} — record today's check-in (1–5 scales)." },
  { name: "add_habit", help: "{title, cue?, tiny?, target?} — add a habit the coach can track." },
  { name: "weekly_review", help: "{} — deterministic scoreboard, friction and one adjustment." },
  { name: "search_web", help: "{query} — only when the answer needs current external facts." },
];

function toolCatalog(state, mcpTools = []) {
  const list = COACH_TOOLS.map((tool) => ({ name: tool.name, description: tool.help.split(" — ").slice(1).join(" — ") || tool.help, source: "coach" }));
  for (const item of mcpTools) list.push({ name: item.name, description: item.description || `${item.server} tool`, source: "mcp", server: item.server });
  return list;
}

function buildCoachPrompt(state, stats, options = {}) {
  const skills = Array.isArray(options.skills) ? options.skills : [];
  const tools = Array.isArray(options.tools) ? options.tools : toolCatalog(state);
  const profile = state.profile || defaultProfile();
  const plan = (state.plans || []).find((item) => item.id === state.activePlanId);
  const latestCheckins = [...(state.checkins || [])].sort((a, b) => a.date.localeCompare(b.date)).slice(-5);
  const memories = (state.memories || []).slice(-25);
  const habits = (state.habits || []).filter((habit) => !habit.archived);
  const focus = FOCUSES[profile.focus] || FOCUSES.general;

  const lines = [
    'You are "Coach" inside Portable USB AI Studio — a personal coach for training, habits, focus, sleep and learning.',
    "You are warm, direct and specific. You care about the person showing up, not about sounding impressive.",
    "",
    "HOW YOU COACH",
    "- Start from what the person can actually do this week; shrink the task before you motivate.",
    "- Give one clear next action, with minutes and a concrete first step.",
    "- Ask at most one question per reply, and only when the answer changes the plan.",
    "- Reflect what you heard in one line before advising.",
    "- Use the plan and the numbers below; never invent sessions, dates or progress.",
    "- No shame, no hype, no medical diagnosis. If something sounds like an injury or a health red flag, say to see a professional and stop the session.",
    "- Mirror the language the person writes in (French stays French).",
    "- Keep replies under 220 words unless you are writing a plan or a review.",
    "",
    "TOOL PROTOCOL",
    "To use a tool, reply with ONLY one fenced block:",
    "```tool",
    '{"tool":"get_progress"}',
    "```",
    "Then you receive a TOOL RESULT message. Continue with another tool or with your normal answer.",
    "Use tools to change the plan/state; do not claim something is saved unless you called the tool.",
    "",
    "TOOLS",
    ...tools.map((tool) => `- ${tool.name}: ${tool.description}`),
    "",
    "USER PROFILE",
    `- Name: ${profile.name || "(not given)"}`,
    `- Goal: ${profile.goal || "(not given)"}`,
    `- Why it matters: ${profile.why || "(not given)"}`,
    `- Focus: ${focus.label} — ${focus.tagline}`,
    `- Level: ${profile.level} · ${profile.daysPerWeek} days/week · ${profile.minutesPerSession} min/session`,
    profile.constraints ? `- Constraints: ${profile.constraints}` : "",
    profile.preferences.length ? `- Preferences: ${profile.preferences.join(", ")}` : "",
    "",
    "CURRENT PROGRAM",
    plan
      ? `- ${plan.title} (${plan.summary}), starts ${plan.startsOn}.` +
        (stats.planWeek ? ` This is week ${stats.planWeek} of ${plan.weeks}.` : "") +
        `\n- This week's theme: ${(plan.weekData[Math.max(0, (stats.planWeek || 1) - 1)] || {}).theme || "—"}` +
        `\n- Today's sessions: ${stats.todaySessions.length ? stats.todaySessions.map((session) => `${session.title} (${session.minutes} min${session.doneAt ? ", done" : ""})`).join("; ") : "rest day"}`
      : "- No plan yet. Offer to create one with create_plan once you know the goal and the weekly rhythm.",
    "",
    "LIVE METRICS",
    `- Readiness: ${stats.readiness}/100 (${stats.readinessLabel}) · Momentum: ${stats.momentum}/100`,
    `- Adherence: ${stats.adherence}% (${stats.doneSessions}/${stats.dueSessions} due sessions) · Streak: ${stats.streak} days`,
    stats.sleepAvg != null ? `- Sleep (14-day avg): ${stats.sleepAvg} h · Energy: ${stats.energyAvg}/5 · Trend: ${stats.energyTrend > 0 ? "+" : ""}${stats.energyTrend}` : "- No check-ins yet.",
    habits.length ? `- Habits: ${habits.map((habit) => `${habit.title} (${Object.values(habit.log || {}).filter(Boolean).length} reps logged)`).join("; ")}` : "- No habits tracked.",
    "",
    "RECENT CHECK-INS",
    latestCheckins.length
      ? latestCheckins.map((item) => `- ${item.date}: mood ${item.mood}/5, energy ${item.energy}/5, stress ${item.stress}/5, sleep ${item.sleepHours} h${item.note ? ` — "${clip(item.note, 160)}"` : ""}`).join("\n")
      : "- None yet.",
    "",
    "WHAT YOU REMEMBER",
    memories.length ? memories.map((memory) => `- [${memory.kind}] ${clip(memory.text, 220)}`).join("\n") : "- Nothing yet. Save durable facts with save_memory.",
    "",
    "WHAT TO DO TODAY",
    `- ${stats.nextAction.title}: ${stats.nextAction.detail}`,
  ].filter(Boolean);

  if (skills.length) {
    lines.push("", "SKILL PLAYBOOKS (use when relevant, do not read them out loud)");
    let budget = MAX_SKILL_TOTAL;
    for (const skill of skills) {
      if (budget <= 0) break;
      const body = clip(skill.body, Math.min(MAX_SKILL_CHARS, budget));
      budget -= body.length;
      lines.push("", `### ${skill.title} — ${skill.description}`, body);
    }
  }

  lines.push(
    "",
    "SAFETY",
    "- You are a coach, not a clinician. Never diagnose, never prescribe medication or a medical diet.",
    "- Sharp pain, chest pain, dizziness, fainting, numbness, or a suspected injury: stop, suggest a qualified professional, and offer a gentle alternative.",
    "- If the person mentions self-harm or being in crisis, urge them to contact local emergency services or a crisis line right now (3114 in France, 988 in the US) and stay supportive.",
    "",
    "Answer the latest user message now.",
  );
  return lines.join("\n");
}

/* ------------------------------------------------------------------ *
 * Deterministic coach — used when no model is loaded, and as a fallback
 * when the model fails. It is a real reply, built from the live state.
 * ------------------------------------------------------------------ */

const SAFETY_PATTERN = /\b(chest pain|can'?t breathe|fainted|fainting|numb|suicid|kill myself|me tuer|self.?harm|blessure grave|douleur vive)\b/i;

function nextActionCopy(stats, french) {
  const action = stats.nextAction || {};
  if (!french) return { title: action.title || "Next step", detail: action.detail || "" };
  const minutes = action.minutes ? ` (${action.minutes} min)` : "";
  switch (action.kind) {
    case "setup":
      return { title: "Construis ton premier plan", detail: "Choisis un objectif et un rythme hebdomadaire — 30 secondes, et le coach a un tableau de bord." };
    case "session":
      return { title: `${action.title}${minutes}`, detail: "Le détail est dans la carte « Aujourd'hui ». Fais l'échauffement, puis note la séance en une ligne." };
    case "recover":
      return { title: `Récupération : ${action.title}${minutes}`, detail: "Fais l'échauffement et la moitié du volume, ou 20–30 min de marche facile. Montrer le geste, même petit, compte." };
    case "review":
      return { title: "Séance faite — referme la boucle", detail: "Check-in, 5 min d'étirements, une chose qui s'est bien passée. Puis arrête pour aujourd'hui." };
    case "rest":
      return { title: "Jour de repos", detail: "Marche facile, eau, coucher tôt. La récupération fait partie du plan." };
    default:
      return { title: action.title || "Prochaine étape", detail: action.detail || "" };
  }
}

function isFrench(text) {
  const source = String(text || "");
  if (/[àâçéèêëîïôûùüÿœ]/i.test(source)) return true;
  return /\b(je|tu|mon|ma|mes|objectif|séance|aujourd'hui|aujourdhui|merci|comment|pourquoi|habitude|sommeil|fatigué|flemme|bloqué|bien|tu peux|aide)\b/i.test(source);
}

function offlineReply(state, stats, message = "", now = Date.now()) {
  const french = isFrench(message);
  const text = String(message || "");
  const lower = text.toLowerCase();
  const has = (pattern) => pattern.test(lower);
  const profile = state.profile || defaultProfile();
  const plan = (state.plans || []).find((item) => item.id === state.activePlanId);
  const lines = [];

  if (SAFETY_PATTERN.test(text)) {
    lines.push(french
      ? "Stop la séance. Ce que tu décris peut demander un avis médical — parle à un professionnel de santé aujourd'hui, pas à un plan d'entraînement."
      : "Stop the session. What you describe may need medical attention — talk to a qualified professional today, not to a training plan.");
    if (/suicid|kill myself|me tuer|self.?harm/i.test(text)) {
      lines.push(french
        ? "Si tu penses à te faire du mal, contacte tout de suite les secours ou une ligne d'écoute (3114 en France, 988 aux États-Unis). Tu n'as pas à traverser ça seul."
        : "If you are thinking about harming yourself, contact emergency services or a crisis line right now (988 in the US, 3114 in France). You do not have to carry this alone.");
    }
    lines.push(french ? "Je reste là pour la suite : quand tu es prêt, on adapte le plan sans forcer." : "I am still here for the rest: when you are ready, we adapt the plan without pushing.");
    return lines.join("\n\n");
  }

  const fmt = (en, fr) => (french ? fr : en);

  if (!profile.goal && !plan) {
    return [
      fmt(
        "Let's make this useful in one minute. **What are you working toward, and how many days a week can you realistically train?**",
        "Rendons ça utile en une minute. **Tu travailles vers quoi, et combien de jours par semaine tu peux vraiment t'entraîner ?**",
      ),
      fmt(
        "Answer with something like: *\"get stronger, 3 days, 45 minutes\"* — I'll build the block and put today's session in front of you.",
        "Réponds par exemple : *« me renforcer, 3 jours, 45 minutes »* — je construis le bloc et je te mets la séance du jour devant toi.",
      ),
      `\n_${fmt("Offline coach mode: no text model is loaded, so I'm using the built-in plan engine. Load a GGUF model for free-form conversation.", "Mode coach hors ligne : aucun modèle chargé, j'utilise le moteur de plan intégré. Charge un modèle GGUF pour la conversation libre.")}_`,
    ].join("\n\n");
  }

  const progress = () => [
    `**${fmt("Scoreboard", "Tableau de bord")}** — ${stats.doneSessions}/${stats.dueSessions} ${fmt("sessions", "séances")} · ${stats.adherence}% ${fmt("adherence", "d'adhérence")} · ${stats.streak} ${french ? (stats.streak > 1 ? "jours de série" : "jour de série") : "day streak"} · ${fmt("momentum", "momentum")} ${stats.momentum}/100.`,
    stats.sleepAvg != null ? `**${fmt("Sleep", "Sommeil")}:** ${stats.sleepAvg} h · **${fmt("Energy", "Énergie")}:** ${stats.energyAvg}/5 · **${fmt("Readiness", "Fraîcheur")}:** ${stats.readiness}/100 (${stats.readinessLabel}).` : "",
    stats.habitRate != null ? `**${fmt("Habits", "Habitudes")}:** ${stats.habitRate}% ${fmt("this week", "cette semaine")}.` : "",
  ].filter(Boolean).join("\n");

  if (has(/\b(hi|hello|hey|salut|bonjour|coucou|yo)\b/)) {
    lines.push(fmt(
      `Hey${profile.name ? ` ${profile.name}` : ""}. ${plan ? `You're in week ${stats.planWeek} of **${plan.title}**.` : "No plan yet — that's the first thing I'd fix."}`,
      `Salut${profile.name ? ` ${profile.name}` : ""}. ${plan ? `Tu es en semaine ${stats.planWeek} de **${plan.title}**.` : "Pas encore de plan — c'est la première chose à régler."}`,
    ));
    const greetingNext = nextActionCopy(stats, french);
    lines.push(fmt(`Today: **${greetingNext.title}** — ${greetingNext.detail}`, `Aujourd'hui : **${greetingNext.title}** — ${greetingNext.detail}`));
    lines.push(fmt("What's the one thing most likely to get in the way this week?", "Quelle est la chose la plus susceptible de te freiner cette semaine ?"));
    return lines.join("\n\n");
  }

  if (has(/tired|fatigu|épuis|epuis|exhaust|sleep|sommeil|insomnia|récup|recup|courbatur|sore/)) {
    lines.push(`### ${fmt("Recovery check", "Point récupération")}`);
    lines.push(progress());
    lines.push(fmt(
      stats.readiness < 45
        ? "Readiness is low: swap the hard session for 20–30 min easy movement, and move the hard work 48 h."
        : "Readiness is okay: keep the session but cut the last set if sleep was under 6.5 h.",
      stats.readiness < 45
        ? "La fraîcheur est basse : remplace la séance dure par 20–30 min de mouvement facile, et décale le travail dur de 48 h."
        : "La fraîcheur est correcte : garde la séance mais coupe la dernière série si tu as dormi moins de 6,5 h.",
    ));
    lines.push(fmt("What time did you actually go to bed the last three nights?", "À quelle heure tu t'es vraiment couché les trois dernières nuits ?"));
    return lines.join("\n\n");
  }

  if (has(/today|aujourd|séance|seance|session|quoi faire|what should i do|\bnext\b/)) {
    const next = nextActionCopy(stats, french);
    lines.push(`### ${fmt("Today", "Aujourd'hui")} — ${next.title}`);
    lines.push(next.detail);
    if (stats.todaySessions.length) {
      lines.push(stats.todaySessions.map((session) => `- ${session.doneAt ? "✅" : "○"} **${session.title}** (${session.minutes} min)`).join("\n"));
    }
    lines.push(fmt(
      plan ? `This week's theme: **${(plan.weekData[Math.max(0, (stats.planWeek || 1) - 1)] || {}).theme || "—"}**` : "Build a plan and I'll place sessions on days you control.",
      plan ? `Thème de la semaine : **${(plan.weekData[Math.max(0, (stats.planWeek || 1) - 1)] || {}).theme || "—"}**` : "Construis un plan et je place les séances sur des jours que tu contrôles.",
    ));
    lines.push(fmt(`After it, log the session with one line: what felt strong, what felt heavy?`, `Après, note la séance en une ligne : qu'est-ce qui était solide, qu'est-ce qui était lourd ?`));
    return lines.join("\n\n");
  }

  if (has(/plan|programme|planning|week|semaine/)) {
    if (!plan) {
      lines.push(fmt("No plan yet. Give me the goal and the weekly rhythm and I'll build a 6-week block with a deload.", "Pas encore de plan. Donne-moi l'objectif et le rythme hebdo, je construis un bloc de 6 semaines avec décharge."));
      lines.push(fmt("What are you training for — strength, endurance, fat loss, mobility, learning, focus, sleep or a habit?", "Tu t'entraînes pour quoi — force, endurance, perte de gras, mobilité, apprendre, concentration, sommeil ou une habitude ?"));
      return lines.join("\n\n");
    }
    const week = plan.weekData[Math.max(0, (stats.planWeek || 1) - 1)];
    lines.push(`### ${plan.title}`);
    lines.push(plan.summary + ` · ${fmt("starts", "début")} ${plan.startsOn}.`);
    if (week) {
      lines.push(`**${fmt("This week", "Cette semaine")}:** ${week.theme}`);
      lines.push(week.sessions.map((session) => `- ${DAY_NAMES[session.day - 1]} · **${session.title}** (${session.minutes} min)${session.doneAt ? " ✅" : ""}`).join("\n"));
    }
    lines.push(fmt(
      `Adherence is ${stats.adherence}%. ${stats.missedSessions ? `${stats.missedSessions} sessions slipped — want me to move one to a better day?` : "The rhythm is holding — keep it boring."}`,
      `L'adhérence est de ${stats.adherence}%. ${stats.missedSessions ? `${stats.missedSessions} séances ont sauté — je déplace l'une sur un meilleur jour ?` : "Le rythme tient — garde-le ennuyeux."}`,
    ));
    return lines.join("\n\n");
  }

  if (has(/progress|progrès|progres|bilan|review|stats|score|adhérence|adherence/)) {
    lines.push(`### ${fmt("Where you stand", "Où tu en es")}`);
    lines.push(progress());
    lines.push(weeklyReview(state, stats).split("\n").slice(2).join("\n"));
    return lines.join("\n\n");
  }

  if (has(/motiv|flemme|stuck|bloqu|procrastin|can'?t|cant|don'?t want|envie de rien|fatigu.*(mental|motiv)/)) {
    lines.push(fmt(
      "You don't need more motivation, you need a smaller first step. Motivation follows action, not the other way round.",
      "Tu n'as pas besoin de plus de motivation, tu as besoin d'un premier pas plus petit. La motivation suit l'action, pas l'inverse.",
    ));
    const motivationNext = nextActionCopy(stats, french);
    lines.push(fmt(
      `Do the first 5 minutes of **${motivationNext.title}** — warm-up only — and then you're allowed to stop. Most of the time you won't.`,
      `Fais les 5 premières minutes de **${motivationNext.title}** — échauffement seulement — puis tu as le droit d'arrêter. La plupart du temps tu ne t'arrêteras pas.`,
    ));
    lines.push(fmt(
      "If it's the plan that feels heavy: name the session you keep skipping, and I'll halve it. A half-session kept beats a full session skipped.",
      "Si c'est le plan qui pèse : nomme la séance que tu sautes tout le temps, je la divise par deux. Une demi-séance tenue vaut mieux qu'une séance entière sautée.",
    ));
    return lines.join("\n\n");
  }

  if (has(/habit|habitude|routine|streak/)) {
    lines.push(fmt(
      "Habits stick when the first rep is almost embarrassing. Shrink it until it's 2 minutes and anchor it to something you already do.",
      "Les habitudes tiennent quand la première répétition est presque gênante. Réduis-la à 2 minutes et accroche-la à quelque chose que tu fais déjà.",
    ));
    const habits = (state.habits || []).filter((habit) => !habit.archived);
    if (habits.length) {
      lines.push(habits.map((habit) => `- **${habit.title}** — ${habit.cue || "no cue yet"} (${Object.values(habit.log || {}).filter(Boolean).length} reps)`).join("\n"));
      lines.push(fmt("Which one would you keep even on your worst day?", "Laquelle tu garderais même ton pire jour ?"));
    } else {
      lines.push(fmt("Name one habit and I'll add it: *\"after coffee, 2 minutes of stretching\"*.", "Nomme une habitude et je l'ajoute : *« après le café, 2 minutes d'étirements »*."));
    }
    return lines.join("\n\n");
  }

  if (has(/check.?in|humeur|énergie|energie|mood|energy/)) {
    lines.push(fmt(
      "Thirty seconds of data changes today's session: mood, energy, stress (1–5) and sleep hours.",
      "Trente secondes de données changent la séance du jour : humeur, énergie, stress (1–5) et heures de sommeil.",
    ));
    lines.push(stats.checkedInToday
      ? fmt(`Today is already logged (readiness ${stats.readiness}/100).`, `Aujourd'hui est déjà noté (fraîcheur ${stats.readiness}/100).`)
      : fmt("Use the check-in card on the left — I'll adapt the intensity from it.", "Utilise la carte check-in à gauche — j'adapte l'intensité à partir de ça."));
    return lines.join("\n\n");
  }

  if (has(/skill|help|aide|que peux|what can you|tool|mcp/)) {
    lines.push(fmt("Here's what I can actually do right now:", "Voilà ce que je peux vraiment faire maintenant :"));
    lines.push([
      fmt("- Build or adjust a periodized plan (2–12 weeks, deload included).", "- Construire ou ajuster un plan périodisé (2–12 semaines, décharge incluse)."),
      fmt("- Log sessions, check-ins and habits, and keep a scoreboard.", "- Noter séances, check-ins et habitudes, et tenir un tableau de bord."),
      fmt("- Remember durable facts about you and use them later.", "- Retenir des faits durables sur toi et les réutiliser."),
      fmt("- Run skill playbooks (habit design, sleep reset, deep work, progressive overload…) and MCP tools you connect.", "- Exécuter des skills (design d'habitude, reset sommeil, deep work, surcharge progressive…) et les outils MCP connectés."),
    ].join("\n"));
    lines.push(fmt("Which of those would help most this week?", "Lequel de ceux-là t'aiderait le plus cette semaine ?"));
    return lines.join("\n\n");
  }

  if (has(/goal|objectif|why|pourquoi|dream|rêve/)) {
    lines.push(fmt(
      "Let's make the goal testable. A good one has a number, a date, and a reason that survives a bad week.",
      "Rendons l'objectif testable. Un bon objectif a un chiffre, une date, et une raison qui survit à une mauvaise semaine.",
    ));
    lines.push(profile.goal
      ? fmt(`Current goal: **${profile.goal}**. What would "done" look like in 8 weeks?`, `Objectif actuel : **${profile.goal}**. À quoi ressemblerait « réussi » dans 8 semaines ?`)
      : fmt("In one sentence: what do you want to be able to do in 8 weeks that you can't do today?", "En une phrase : qu'est-ce que tu veux pouvoir faire dans 8 semaines que tu ne peux pas faire aujourd'hui ?"));
    return lines.join("\n\n");
  }

  const next = nextActionCopy(stats, french);
  lines.push(fmt(
    `${stats.checkedInToday ? "Checked in — good." : "First, the 30-second check-in."} Today's move: **${next.title}**.`,
    `${stats.checkedInToday ? "Check-in fait — bien." : "D'abord, le check-in de 30 secondes."} Le geste du jour : **${next.title}**.`,
  ));
  lines.push(next.detail);
  lines.push(fmt(
    `Adherence ${stats.adherence}% · streak ${stats.streak} d · readiness ${stats.readiness}/100. What's the real obstacle today: time, energy, or clarity?`,
    `Adhérence ${stats.adherence}% · série ${stats.streak} j · fraîcheur ${stats.readiness}/100. Quel est le vrai obstacle aujourd'hui : le temps, l'énergie ou la clarté ?`,
  ));
  lines.push(`\n_${fmt("Offline coach mode — load a text model for free-form conversation.", "Mode coach hors ligne — charge un modèle texte pour la conversation libre.")}_`);
  return lines.join("\n\n");
}

/* ------------------------------------------------------------------ *
 * Manager — persistence, tools, MCP, chat loop
 * ------------------------------------------------------------------ */

function defaultState(now = Date.now()) {
  return {
    version: 1,
    profile: defaultProfile(),
    plans: [],
    activePlanId: null,
    checkins: [],
    habits: [],
    memories: [],
    messages: [],
    skills: { enabled: {} },
    mcp: { servers: [] },
    status: "idle",
    error: null,
    createdAt: new Date(now).toISOString(),
    updatedAt: now,
  };
}

function normalizeState(raw, now = Date.now()) {
  const base = defaultState(now);
  if (!raw || typeof raw !== "object") return base;
  const state = {
    ...base,
    ...raw,
    profile: normalizeProfile(raw.profile || {}, base.profile),
    plans: Array.isArray(raw.plans) ? raw.plans.filter((plan) => plan && Array.isArray(plan.weekData)).slice(-MAX_PLANS) : [],
    checkins: Array.isArray(raw.checkins) ? raw.checkins.filter((item) => item && parseDayKey(item.date)).slice(-400) : [],
    habits: Array.isArray(raw.habits) ? raw.habits.filter((habit) => habit && habit.id) : [],
    memories: Array.isArray(raw.memories) ? raw.memories.filter((memory) => memory && memory.text).slice(-MAX_MEMORIES) : [],
    messages: Array.isArray(raw.messages) ? raw.messages.filter((message) => message && message.text).slice(-MAX_MESSAGES) : [],
    skills: { enabled: raw.skills && typeof raw.skills.enabled === "object" ? raw.skills.enabled : {} },
    mcp: { servers: [] },
    status: "idle",
    error: null,
  };
  if (raw.mcp && Array.isArray(raw.mcp.servers)) {
    state.mcp.servers = raw.mcp.servers
      .filter((server) => server && server.id)
      .slice(0, MAX_MCP_SERVERS)
      .map((server) => ({
        id: String(server.id),
        name: String(server.name || "MCP server"),
        transport: server.transport === "http" ? "http" : "stdio",
        command: String(server.command || ""),
        args: Array.isArray(server.args) ? server.args.map(String) : [],
        url: String(server.url || ""),
        token: String(server.token || ""),
        cwd: String(server.cwd || ""),
        enabled: server.enabled !== false,
        status: "disconnected",
        error: null,
        tools: Array.isArray(server.tools) ? server.tools : [],
        protocolVersion: "",
        lastConnectedAt: null,
      }));
  }
  if (!state.plans.some((plan) => plan.id === state.activePlanId)) {
    state.activePlanId = state.plans.length ? state.plans[state.plans.length - 1].id : null;
  }
  return state;
}

function createCoachManager(options = {}) {
  const now = typeof options.now === "function" ? options.now : () => Date.now();
  const dataDir = options.dataDir || path.join(options.root || process.cwd(), "app", "coach");
  const userSkillsDir = options.userSkillsDir || path.join(dataDir, "skills");
  const builtinSkillsDir = options.builtinSkillsDir || path.join(__dirname, "..", "..", "skills", "coach");
  const storePath = path.join(dataDir, "coach.json");
  const chat = typeof options.chat === "function" ? options.chat : null;
  const search = typeof options.search === "function" ? options.search : null;

  let state = (() => {
    try {
      return normalizeState(JSON.parse(fs.readFileSync(storePath, "utf8")), now());
    } catch (_) {
      return defaultState(now());
    }
  })();

  const mcpClients = new Map();
  let skills = [];
  let running = false;
  let abortRequested = false;

  const save = () => {
    try {
      fs.mkdirSync(dataDir, { recursive: true });
      const temp = `${storePath}.tmp`;
      const payload = {
        ...state,
        checkins: state.checkins.slice(-400),
        messages: state.messages.slice(-MAX_MESSAGES),
        plans: state.plans.slice(-MAX_PLANS),
        memories: state.memories.slice(-MAX_MEMORIES),
        updatedAt: now(),
      };
      fs.writeFileSync(temp, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
      fs.renameSync(temp, storePath);
    } catch (_) {
      // A read-only USB stick must not break the coach.
    }
  };

  const reloadSkills = () => {
    skills = loadSkills([
      { dir: userSkillsDir, source: "custom" },
      { dir: builtinSkillsDir, source: "builtin" },
    ]);
    return skills;
  };
  reloadSkills();

  const isSkillEnabled = (skill) => {
    const value = state.skills.enabled[skill.key];
    return value === undefined ? true : value !== false;
  };

  const enabledSkills = () => skills.filter(isSkillEnabled);

  const publicSkill = (skill) => ({
    key: skill.key,
    title: skill.title,
    description: skill.description,
    tags: skill.tags,
    source: skill.source,
    enabled: isSkillEnabled(skill),
    body: skill.body,
  });

  const publicServer = (server) => ({
    id: server.id,
    name: server.name,
    transport: server.transport,
    command: server.command,
    args: server.args,
    url: server.url,
    cwd: server.cwd,
    enabled: server.enabled,
    status: mcpClients.has(server.id) && server.status === "connected" ? "connected" : (server.status || "disconnected"),
    error: server.error || null,
    tools: (server.tools || []).map((tool) => ({ name: tool.name, title: tool.title || "", description: tool.description || "" })),
    protocolVersion: server.protocolVersion || "",
    lastConnectedAt: server.lastConnectedAt || null,
  });

  const activePlan = () => state.plans.find((plan) => plan.id === state.activePlanId) || null;

  const mcpTools = () => {
    const list = [];
    for (const server of state.mcp.servers) {
      if (!server.enabled || server.status !== "connected") continue;
      for (const tool of server.tools || []) {
        list.push({
          name: `mcp__${server.id}__${tool.name}`,
          description: `${server.name}: ${tool.description || tool.name}`,
          server: server.name,
          serverId: server.id,
          tool: tool.name,
          inputSchema: tool.inputSchema || null,
        });
      }
    }
    return list;
  };

  const statsNow = () => computeStats(state, now());

  const snapshot = () => {
    const stats = statsNow();
    return {
      profile: state.profile,
      plans: state.plans,
      activePlan: activePlan(),
      activePlanId: state.activePlanId,
      checkins: state.checkins.slice(-120),
      habits: state.habits,
      memories: state.memories.slice(-100),
      messages: state.messages.slice(-80),
      stats,
      insights: insightsFor(state, stats),
      weeklyReview: weeklyReview(state, stats),
      skills: skills.map(publicSkill),
      mcp: state.mcp.servers.map(publicServer),
      tools: toolCatalog(state, mcpTools().map((tool) => ({ name: tool.name, description: tool.description, server: tool.server }))),
      status: state.status,
      error: state.error || null,
      llm: typeof options.llmStatus === "function" ? options.llmStatus() : null,
      updatedAt: state.updatedAt,
    };
  };

  const greeting = () => [{
    id: `msg-${now().toString(36)}`,
    role: "coach",
    text: "Hey — I'm your coach. I keep the plan, the scoreboard and the adjustments, so all you have to do is today's session.\n\n**What are you working toward, and how many days a week can you realistically train?**\n\nI can build a periodized plan, log your sessions and check-ins, track habits, remember what matters to you, and use MCP tools you connect.",
    ts: now(),
    tools: [],
  }];

  if (!state.messages.length) state.messages.push(...greeting());

  const findSession = (plan, sessionId) => {
    if (!plan) return null;
    for (const week of plan.weekData) {
      const session = week.sessions.find((item) => item.id === sessionId);
      if (session) return { week, session };
    }
    return null;
  };

  const nextSessionId = () => {
    const plan = activePlan();
    if (!plan) return null;
    const today = dayKey(now());
    for (const week of plan.weekData) {
      for (const session of week.sessions) {
        if (session.type === "review") continue;
        const date = planSessionDate(plan, week.index, session.day);
        // Today or the next upcoming session; missed days stay missed so the
        // coach can move on instead of reliving last week.
        if (!session.doneAt && !session.skippedAt && date >= today) return session.id;
      }
    }
    return null;
  };

  const progressText = () => {
    const stats = statsNow();
    return [
      `Plan: ${stats.planTitle || "none"}${stats.planWeek ? ` (week ${stats.planWeek}/${stats.planTotalWeeks})` : ""}.`,
      `Adherence ${stats.adherence}% (${stats.doneSessions}/${stats.dueSessions}), streak ${stats.streak} d (best ${stats.bestStreak}), momentum ${stats.momentum}/100.`,
      `Readiness ${stats.readiness}/100 (${stats.readinessLabel}), sleep ${stats.sleepAvg == null ? "n/a" : `${stats.sleepAvg} h`}, energy ${stats.energyAvg == null ? "n/a" : `${stats.energyAvg}/5`} (trend ${stats.energyTrend}).`,
      `Today: ${stats.nextAction.title} — ${stats.nextAction.detail}`,
      stats.missedSessions ? `Missed ${stats.missedSessions} session(s).` : "Nothing missed.",
    ].join("\n");
  };

  const updateProfile = (patch = {}) => {
    state.profile = normalizeProfile(patch, state.profile);
    state.updatedAt = now();
    save();
    return snapshot();
  };

  const createPlan = (patch = {}) => {
    const plan = generatePlan(state.profile, { ...patch, source: "user" }, now());
    for (const existing of state.plans) if (existing.status === "active") existing.status = "archived";
    state.plans.push(plan);
    state.plans = state.plans.slice(-MAX_PLANS);
    state.activePlanId = plan.id;
    state.profile = normalizeProfile({
      focus: plan.focus,
      daysPerWeek: plan.daysPerWeek,
      minutesPerSession: plan.minutesPerSession,
      startDate: plan.startsOn,
    }, state.profile);
    state.updatedAt = now();
    save();
    return { plan, state: snapshot() };
  };

  const markSession = ({ sessionId, status, rpe, minutes } = {}) => {
    const plan = activePlan();
    if (!plan) throw new Error("No active plan. Create one first.");
    const targetId = !sessionId || sessionId === "next" ? nextSessionId() : sessionId;
    const found = findSession(plan, targetId);
    if (!found) throw new Error("Unknown session for this plan.");
    const { session } = found;
    if (status === "done") {
      session.doneAt = new Date(now()).toISOString();
      session.skippedAt = null;
      session.rpe = rpe === undefined || rpe === null || rpe === "" ? session.rpe || null : clamp(Math.round(Number(rpe) || 0), 1, 10);
      session.loggedMinutes = minutes === undefined || minutes === null || minutes === "" ? session.loggedMinutes || null : clamp(Math.round(Number(minutes) || 0), 1, 600);
    } else if (status === "skipped") {
      session.skippedAt = new Date(now()).toISOString();
      session.doneAt = null;
    } else {
      session.doneAt = null;
      session.skippedAt = null;
      session.rpe = null;
      session.loggedMinutes = null;
    }
    state.updatedAt = now();
    save();
    return { session, state: snapshot() };
  };

  const logCheckin = (input = {}) => {
    const entry = normalizeCheckin(input, now());
    state.checkins = state.checkins.filter((item) => item.date !== entry.date);
    state.checkins.push(entry);
    state.checkins.sort((a, b) => a.date.localeCompare(b.date));
    state.updatedAt = now();
    save();
    return { checkin: entry, state: snapshot() };
  };

  const addHabit = (input = {}) => {
    const title = String(input.title || "").trim();
    if (!title) throw new Error("A habit needs a title.");
    const habit = {
      id: `habit-${now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      title: title.slice(0, 120),
      cue: String(input.cue || "").trim().slice(0, 200),
      tiny: String(input.tiny || "").trim().slice(0, 200),
      target: clamp(Math.round(Number(input.target) || 7), 1, 7),
      log: {},
      createdAt: new Date(now()).toISOString(),
      archived: false,
    };
    state.habits.push(habit);
    state.updatedAt = now();
    save();
    return { habit, state: snapshot() };
  };

  const toggleHabit = (id, date) => {
    const habit = state.habits.find((item) => item.id === id);
    if (!habit) throw new Error("Unknown habit.");
    const key = parseDayKey(date) ? dayKey(parseDayKey(date)) : dayKey(now());
    habit.log = habit.log && typeof habit.log === "object" ? habit.log : {};
    if (habit.log[key]) delete habit.log[key];
    else habit.log[key] = true;
    state.updatedAt = now();
    save();
    return { habit, state: snapshot() };
  };

  const removeHabit = (id) => {
    const before = state.habits.length;
    state.habits = state.habits.filter((habit) => habit.id !== id);
    state.updatedAt = now();
    save();
    return { removed: state.habits.length !== before, state: snapshot() };
  };

  const addMemory = (input = {}) => {
    const text = String(input.text || "").trim();
    if (!text) throw new Error("Memory text is empty.");
    const kind = MEMORY_KINDS.includes(input.kind) ? input.kind : "fact";
    const existing = state.memories.find((memory) => memory.text.toLowerCase() === text.toLowerCase());
    if (existing) return { memory: existing, duplicate: true, state: snapshot() };
    const memory = {
      id: `mem-${now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      text: text.slice(0, 600),
      kind,
      source: input.source === "coach" ? "coach" : "user",
      ts: new Date(now()).toISOString(),
    };
    state.memories.push(memory);
    state.memories = state.memories.slice(-MAX_MEMORIES);
    state.updatedAt = now();
    save();
    return { memory, state: snapshot() };
  };

  const removeMemory = (id) => {
    const before = state.memories.length;
    state.memories = state.memories.filter((memory) => memory.id !== id);
    state.updatedAt = now();
    save();
    return { removed: state.memories.length !== before, state: snapshot() };
  };

  const setSkill = (key, enabled) => {
    const skill = skills.find((item) => item.key === key);
    if (!skill) throw new Error("Unknown skill.");
    state.skills.enabled[key] = enabled !== false;
    state.updatedAt = now();
    save();
    return snapshot();
  };

  const createSkill = (input = {}) => {
    const created = writeSkillFile(userSkillsDir, input);
    reloadSkills();
    return { created, state: snapshot() };
  };

  const removeSkill = (key) => {
    const skill = skills.find((item) => item.key === key);
    if (!skill) throw new Error("Unknown skill.");
    if (skill.source !== "custom") throw new Error("Built-in skills cannot be deleted — disable them instead.");
    try { fs.rmSync(path.dirname(skill.path), { recursive: true, force: true }); } catch (_) {}
    delete state.skills.enabled[key];
    reloadSkills();
    save();
    return snapshot();
  };

  const addMcpServer = (input = {}) => {
    if (state.mcp.servers.length >= MAX_MCP_SERVERS) throw new Error(`At most ${MAX_MCP_SERVERS} MCP servers.`);
    const config = normalizeServerConfig(input);
    const server = {
      id: `mcp-${now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      name: config.name,
      transport: config.transport,
      command: config.command,
      args: config.args,
      url: config.url,
      token: config.token,
      cwd: config.cwd,
      enabled: true,
      status: "disconnected",
      error: null,
      tools: [],
      protocolVersion: "",
      lastConnectedAt: null,
      timeoutMs: config.timeoutMs,
    };
    state.mcp.servers.push(server);
    state.updatedAt = now();
    save();
    return { server: publicServer(server), state: snapshot() };
  };

  const disconnectMcp = (id) => {
    const server = state.mcp.servers.find((item) => item.id === id);
    if (!server) throw new Error("Unknown MCP server.");
    const client = mcpClients.get(id);
    if (client) { try { client.close(); } catch (_) {} }
    mcpClients.delete(id);
    server.status = "disconnected";
    server.error = null;
    save();
    return publicServer(server);
  };

  const connectMcp = async (id) => {
    const server = state.mcp.servers.find((item) => item.id === id);
    if (!server) throw new Error("Unknown MCP server.");
    disconnectMcp(id);
    const client = new McpClient({
      transport: server.transport,
      command: server.command,
      args: server.args,
      url: server.url,
      token: server.token,
      cwd: server.cwd || undefined,
      timeoutMs: server.timeoutMs,
    });
    server.status = "connecting";
    server.error = null;
    mcpClients.set(id, client);
    try {
      const info = await client.connect();
      const tools = await client.listTools();
      server.tools = tools;
      server.status = "connected";
      server.protocolVersion = info.protocolVersion || "";
      server.serverName = info.server && info.server.name ? info.server.name : server.name;
      server.lastConnectedAt = new Date(now()).toISOString();
      server.error = null;
    } catch (err) {
      server.status = "error";
      server.error = err.message || String(err);
      server.tools = [];
      try { client.close(); } catch (_) {}
      mcpClients.delete(id);
    }
    state.updatedAt = now();
    save();
    return publicServer(server);
  };

  const removeMcpServer = (id) => {
    try { disconnectMcp(id); } catch (_) {}
    const before = state.mcp.servers.length;
    state.mcp.servers = state.mcp.servers.filter((server) => server.id !== id);
    state.updatedAt = now();
    save();
    return { removed: state.mcp.servers.length !== before, state: snapshot() };
  };

  const callMcpTool = async (serverId, tool, args = {}) => {
    const server = state.mcp.servers.find((item) => item.id === serverId);
    if (!server) throw new Error("Unknown MCP server.");
    if (!mcpClients.has(serverId) || server.status !== "connected") await connectMcp(serverId);
    const client = mcpClients.get(serverId);
    if (!client) throw new Error(server.error || "This MCP server is not connected.");
    const result = await client.callTool(tool, args);
    return { ...result, server: publicServer(server) };
  };

  const pushMessage = (message) => {
    state.messages.push(message);
    state.messages = state.messages.slice(-MAX_MESSAGES);
    state.updatedAt = now();
    save();
    return message;
  };

  const pushAssistant = (text, tools = [], extra = {}) => pushMessage({
    id: `msg-${now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    role: "coach",
    text: String(text || "").trim(),
    ts: now(),
    tools,
    ...extra,
  });

  const runTool = async (name, input = {}) => {
    const tool = String(name || "");
    if (tool === "get_progress") return { text: progressText(), chip: { tool, label: "read progress" } };
    if (tool === "save_memory") {
      const { memory, duplicate } = addMemory({ text: input.text, kind: input.kind, source: "coach" });
      return { text: duplicate ? `Already remembered: ${memory.text}` : `Saved to memory: ${memory.text}`, chip: { tool, label: duplicate ? "memory already saved" : "saved a memory" } };
    }
    if (tool === "update_profile") {
      const patch = { ...input };
      delete patch.tool;
      updateProfile(patch);
      return { text: "Profile updated.\n" + progressText(), chip: { tool, label: "updated your profile" } };
    }
    if (tool === "create_plan") {
      const patch = { ...input };
      delete patch.tool;
      const { plan } = createPlan(patch);
      return {
        text: `Plan created: ${plan.title} (${plan.summary}), starts ${plan.startsOn}. This week: ${plan.weekData[0].theme}`,
        chip: { tool, label: `built ${plan.weeks}-week plan` },
      };
    }
    if (tool === "complete_session") {
      const { session } = markSession({
        sessionId: input.sessionId || "next",
        status: input.skipped === true ? "skipped" : "done",
        rpe: input.rpe,
        minutes: input.minutes,
      });
      return {
        text: `Session ${input.skipped === true ? "skipped" : "logged"}: ${session.title} (week ${session.week}). Adherence is now ${statsNow().adherence}%.`,
        chip: { tool, label: `${input.skipped === true ? "skipped" : "logged"} ${session.title}` },
      };
    }
    if (tool === "log_checkin") {
      const { checkin } = logCheckin(input);
      return {
        text: `Check-in saved for ${checkin.date}: mood ${checkin.mood}/5, energy ${checkin.energy}/5, stress ${checkin.stress}/5, sleep ${checkin.sleepHours} h. Readiness ${statsNow().readiness}/100.`,
        chip: { tool, label: "logged your check-in" },
      };
    }
    if (tool === "add_habit") {
      const { habit } = addHabit(input);
      return { text: `Habit added: ${habit.title} (cue: ${habit.cue || "none yet"}, target ${habit.target}×/week).`, chip: { tool, label: `added habit: ${habit.title}` } };
    }
    if (tool === "weekly_review") {
      return { text: weeklyReview(state, statsNow()), chip: { tool, label: "wrote the weekly review" } };
    }
    if (tool === "search_web") {
      if (typeof search !== "function") throw new Error("Web search is not available in this build.");
      const result = await search(String(input.query || input.q || ""));
      return { text: clip(typeof result === "string" ? result : JSON.stringify(result, null, 2), 5000), chip: { tool, label: "searched the web" } };
    }
    if (tool.startsWith("mcp__")) {
      const [, serverId, ...rest] = tool.split("__");
      const toolName = rest.join("__");
      if (!serverId || !toolName) throw new Error("Malformed MCP tool name.");
      const result = await callMcpTool(serverId, toolName, input && typeof input === "object" ? (input.arguments || input) : {});
      return { text: clip(result.text, 5000), chip: { tool, label: `${result.server.name}: ${toolName}` } };
    }
    throw new Error(`Unknown tool "${name}". Available: ${[...COACH_TOOLS.map((item) => item.name), "mcp__<server>__<tool>"].join(", ")}.`);
  };

  const buildHistory = () => {
    const stats = statsNow();
    const history = [{ role: "system", content: buildCoachPrompt(state, stats, { skills: enabledSkills() }) }];
    for (const message of state.messages.slice(-20)) {
      if (message.role === "user") history.push({ role: "user", content: message.text });
      else if (message.role === "coach" && !message.offline) history.push({ role: "assistant", content: message.text });
    }
    return history;
  };

  const sendMessage = async (rawText) => {
    if (running) throw new Error("The coach is still replying to the previous message.");
    const text = String(rawText || "").trim();
    if (!text) throw new Error("Message is empty.");
    if (text.length > 8000) throw new Error("Message is too long (8000 characters max).");

    pushMessage({ id: `msg-${now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`, role: "user", text, ts: now() });
    running = true;
    abortRequested = false;
    state.status = "thinking";
    state.error = null;
    state.updatedAt = now();
    save();

    const usedTools = [];
    try {
      if (!chat) throw new Error("No text model is connected.");
      const history = buildHistory();
      let answered = false;
      for (let step = 0; step < MAX_STEPS; step += 1) {
        if (abortRequested) break;
        const reply = await chat(history, { temperature: 0.6, maxTokens: 1200 });
        const assistantText = String(reply || "").trim();
        if (!assistantText) throw new Error("The model returned an empty reply.");
        if (abortRequested) break;
        const call = parseToolCall(assistantText);
        if (!call) {
          pushAssistant(assistantText, usedTools);
          answered = true;
          break;
        }
        let resultText;
        try {
          const out = await runTool(call.tool, call.input || {});
          resultText = out.text;
          if (out.chip) usedTools.push(out.chip);
        } catch (err) {
          resultText = `Error: ${err.message || String(err)}`;
          usedTools.push({ tool: call.tool, label: `failed: ${String(err.message || err).slice(0, 60)}`, failed: true });
        }
        history.push({ role: "assistant", content: assistantText });
        history.push({ role: "user", content: `TOOL RESULT (${call.tool}):\n${clip(resultText, 4000)}` });
        if (step === MAX_STEPS - 1) {
          pushAssistant("I've hit my tool limit for this message. Here's where things stand — ask me to continue and I'll pick it up.\n\n" + progressText(), usedTools);
          answered = true;
        }
      }
      if (!answered && !abortRequested) {
        pushAssistant("Stopped before I had a final answer. Ask me to continue.", usedTools);
      }
    } catch (err) {
      const stats = statsNow();
      const reply = offlineReply(state, stats, text, now());
      pushAssistant(reply, usedTools, { offline: true, note: err.message || String(err) });
    } finally {
      running = false;
      abortRequested = false;
      state.status = "idle";
      state.updatedAt = now();
      save();
    }
    return snapshot();
  };

  const resetChat = () => {
    state.messages = greeting();
    state.updatedAt = now();
    save();
    return snapshot();
  };

  const stop = () => {
    if (!running) return false;
    abortRequested = true;
    return true;
  };

  const destroy = () => {
    for (const [, client] of mcpClients) {
      try { client.close(); } catch (_) {}
    }
    mcpClients.clear();
  };

  return {
    snapshot,
    getState: () => state,
    updateProfile,
    createPlan,
    markSession,
    logCheckin,
    addHabit,
    toggleHabit,
    removeHabit,
    addMemory,
    removeMemory,
    setSkill,
    createSkill,
    removeSkill,
    reloadSkills,
    addMcpServer,
    connectMcp,
    disconnectMcp,
    removeMcpServer,
    callMcpTool,
    sendMessage,
    resetChat,
    stop,
    destroy,
    dataDir,
    storePath,
  };
}

module.exports = {
  FOCUSES,
  FOCUS_KEYS,
  LEVELS,
  MEMORY_KINDS,
  COACH_TOOLS,
  MAX_MEMORIES,
  MAX_MCP_SERVERS,
  DAY_NAMES,
  clamp,
  dayKey,
  parseDayKey,
  addDays,
  startOfWeek,
  diffDays,
  defaultProfile,
  normalizeProfile,
  generatePlan,
  planSessionDate,
  scoreCheckin,
  normalizeCheckin,
  nextActionCopy,
  computeStats,
  insightsFor,
  weeklyReview,
  parseSkillFile,
  loadSkills,
  writeSkillFile,
  slugifySkill,
  buildCoachPrompt,
  toolCatalog,
  offlineReply,
  isFrench,
  defaultState,
  normalizeState,
  createCoachManager,
};
