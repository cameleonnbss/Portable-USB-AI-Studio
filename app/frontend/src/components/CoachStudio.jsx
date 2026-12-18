/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { tr, useLanguage } from "../i18n";
import {
  Activity, Award, BookOpen, Brain, CalendarDays, Check, ChevronDown, Circle, Clock,
  Dumbbell, Flame, Gauge, HeartPulse, Layers, LoaderCircle, Moon, Plus, Plug, PlugZap,
  Play, RefreshCw, Save, Send, Sparkles, Square, Target, Trash2, TrendingUp, User, X, Zap,
} from "lucide-react";
import {
  addCoachHabit,
  addCoachMcpServer,
  addCoachMemory,
  callCoachMcpTool,
  connectCoachMcp,
  createCoachPlan,
  createCoachSkill,
  deleteCoachHabit,
  deleteCoachMcpServer,
  deleteCoachMemory,
  deleteCoachSkill,
  disconnectCoachMcp,
  getCoachState,
  logCoachCheckin,
  markCoachSession,
  resetCoachChat,
  sendCoachMessage,
  setCoachSkill,
  stopCoach,
  toggleCoachHabit,
  updateCoachProfile,
} from "../services/api";
import { trapFocus } from "../utils/focusTrap.mjs";
import { nextTabIndex } from "../utils/tabKeys.mjs";
import { readCoachPanel, saveCoachPanel } from "../utils/coachPanel.mjs";
import "./CoachStudio.css";

const COACH_TABS = [
  { id: "plan", label: "Plan" },
  { id: "skills", label: "Skills" },
  { id: "toolkit", label: "Tools" },
];

const FOCUS_OPTIONS = [
  { key: "strength", label: "Strength & muscle" },
  { key: "endurance", label: "Endurance & cardio" },
  { key: "fatloss", label: "Fat loss & conditioning" },
  { key: "mobility", label: "Mobility & pain-free movement" },
  { key: "learning", label: "Learning & exams" },
  { key: "focus", label: "Focus & deep work" },
  { key: "sleep", label: "Sleep & recovery" },
  { key: "habit", label: "Habits & consistency" },
  { key: "mindfulness", label: "Calm & mindfulness" },
  { key: "general", label: "General fitness" },
];

const MEMORY_KINDS = ["fact", "preference", "constraint", "win", "blocker", "insight"];
const DAY_SHORT = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const SCALES = {
  mood: ["Low", "Meh", "OK", "Good", "Great"],
  energy: ["Empty", "Low", "OK", "Good", "High"],
  stress: ["Calm", "Mild", "Medium", "High", "Max"],
};
const SUGGESTIONS = [
  "What should I do today?",
  "Build me a plan for 3 days a week",
  "I'm exhausted — adapt today's session",
  "Review my week honestly",
];

function localKey(date = new Date()) {
  const pad = (value) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function addDaysKey(key, days) {
  const [year, month, day] = String(key).split("-").map(Number);
  const date = new Date(year, month - 1, day, 12);
  date.setDate(date.getDate() + days);
  return localKey(date);
}

function formatTime(ts) {
  try {
    return new Date(ts).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  } catch (_) {
    return "";
  }
}

function habitStreak(habit) {
  if (!habit || !habit.log) return 0;
  let cursor = localKey();
  if (!habit.log[cursor]) cursor = addDaysKey(cursor, -1);
  let streak = 0;
  while (habit.log[cursor] && streak < 3650) {
    streak += 1;
    cursor = addDaysKey(cursor, -1);
  }
  return streak;
}

/** Minimal markdown: headings, bullets, bold, italics and inline code. */
function inlineNodes(text, prefix) {
  const nodes = [];
  const regex = /(\*\*[^*]+\*\*|\*[^*\n]+\*|`[^`]+`)/g;
  let last = 0;
  let match;
  let index = 0;
  while ((match = regex.exec(text))) {
    if (match.index > last) nodes.push(text.slice(last, match.index));
    const token = match[0];
    if (token.startsWith("**")) nodes.push(<strong key={`${prefix}-b${index}`}>{token.slice(2, -2)}</strong>);
    else if (token.startsWith("`")) nodes.push(<code key={`${prefix}-c${index}`}>{token.slice(1, -1)}</code>);
    else nodes.push(<em key={`${prefix}-i${index}`}>{token.slice(1, -1)}</em>);
    index += 1;
    last = match.index + token.length;
  }
  if (last < text.length) nodes.push(text.slice(last));
  return nodes;
}

function RichText({ text }) {
  const lines = String(text || "").split("\n");
  const blocks = [];
  let bullets = [];
  const flush = () => {
    if (!bullets.length) return;
    blocks.push(<ul key={`ul-${blocks.length}`}>{bullets}</ul>);
    bullets = [];
  };
  lines.forEach((line, index) => {
    if (/^\s*-\s+/.test(line)) {
      bullets.push(<li key={`li-${index}`}>{inlineNodes(line.replace(/^\s*-\s+/, ""), `li-${index}`)}</li>);
      return;
    }
    flush();
    if (!line.trim()) return;
    if (/^###\s+/.test(line)) blocks.push(<h4 key={index}>{inlineNodes(line.replace(/^###\s+/, ""), `h-${index}`)}</h4>);
    else blocks.push(<p key={index}>{inlineNodes(line, `p-${index}`)}</p>);
  });
  flush();
  return <div className="coach-rich">{blocks}</div>;
}

function CoachStudio({ showAlert }) {
  useLanguage();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [notice, setNotice] = useState("");
  const [draft, setDraft] = useState("");
  const [checkin, setCheckin] = useState({ mood: 3, energy: 3, stress: 3, sleepHours: 7, note: "" });
  const [planForm, setPlanForm] = useState({ focus: "strength", weeks: 6, daysPerWeek: 3, minutesPerSession: 45 });
  const [showPlanForm, setShowPlanForm] = useState(false);
  const [habitDraft, setHabitDraft] = useState({ title: "", cue: "", target: 7 });
  const [memoryDraft, setMemoryDraft] = useState({ text: "", kind: "fact" });
  const [profileOpen, setProfileOpen] = useState(false);
  const [profileDraft, setProfileDraft] = useState(null);
  const [panel, setPanel] = useState(() => readCoachPanel());
  const [weekOpen, setWeekOpen] = useState({});
  const [skillOpen, setSkillOpen] = useState({});
  const [skillDraft, setSkillDraft] = useState(null);
  const [showMcpForm, setShowMcpForm] = useState(false);
  const [mcpDraft, setMcpDraft] = useState({ name: "", transport: "stdio", command: "", args: "", url: "", token: "" });
  const [mcpTest, setMcpTest] = useState({ serverId: "", tool: "", args: "{}" });
  const [mcpResult, setMcpResult] = useState(null);
  const chatRef = useRef(null);
  const noticeTimer = useRef(null);
  const checkinDateRef = useRef("");
  const planInitRef = useRef(false);
  const profileSheetRef = useRef(null);
  const profileHeadingRef = useRef(null);
  const profileOpenerRef = useRef(null);
  const coachTabRefs = useRef({});

  // 1.96.0 — remember the last Coach tab across reloads and restarts.
  useEffect(() => {
    saveCoachPanel(panel);
  }, [panel]);

  // 1.95.0 — a real tab list: arrows, Home and End move the selection and
  // focus together, so one Tab stop reaches the active panel.
  const onCoachTabKeyDown = (event, currentId) => {
    const currentIndex = COACH_TABS.findIndex((tab) => tab.id === currentId);
    const nextIndex = nextTabIndex(event.key, currentIndex, COACH_TABS.length);
    if (nextIndex === null) return;
    event.preventDefault();
    const nextTab = COACH_TABS[nextIndex];
    setPanel(nextTab.id);
    const target = coachTabRefs.current[nextTab.id];
    if (target && typeof target.focus === "function") target.focus();
  };

  const flash = useCallback((message) => {
    setNotice(message);
    if (noticeTimer.current) clearTimeout(noticeTimer.current);
    noticeTimer.current = setTimeout(() => setNotice(""), 2600);
  }, []);

  useEffect(() => () => {
    if (noticeTimer.current) clearTimeout(noticeTimer.current);
  }, []);

  const apply = useCallback((result) => {
    if (result && result.state) setData(result.state);
    else if (result && result.ok !== false) setData(result);
  }, []);

  const refresh = useCallback(async (quiet = false) => {
    const result = await getCoachState();
    if (!result || result.ok === false) {
      if (!quiet) showAlert?.({ title: "Coach unavailable", message: result?.error || "The local server did not answer.", danger: true });
      setLoading(false);
      return;
    }
    setData(result);
    setLoading(false);
  }, [showAlert]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  // Poll while the coach is thinking, like the code agent does.
  useEffect(() => {
    if (!data || data.status !== "thinking") return undefined;
    const timer = setInterval(async () => {
      const result = await getCoachState();
      if (result && result.ok !== false) setData(result);
    }, 1200);
    return () => clearInterval(timer);
  }, [data?.status]);

  useEffect(() => {
    if (chatRef.current) chatRef.current.scrollTop = chatRef.current.scrollHeight;
  }, [data?.messages?.length, data?.status]);

  useEffect(() => {
    if (planInitRef.current || !data?.profile) return;
    planInitRef.current = true;
    setPlanForm((previous) => ({
      ...previous,
      focus: data.profile.focus || previous.focus,
      daysPerWeek: data.profile.daysPerWeek || previous.daysPerWeek,
      minutesPerSession: data.profile.minutesPerSession || previous.minutesPerSession,
    }));
  }, [data?.profile]);

  // 1.94.0 — focus starts on the profile title, Tab stays in the sheet,
  // Escape closes it and focus returns to the Edit profile button.
  useEffect(() => {
    if (!profileOpen) return undefined;
    profileOpenerRef.current = typeof document !== "undefined" ? document.activeElement : null;
    const timer = setTimeout(() => profileHeadingRef.current?.focus(), 30);
    const onKeyDown = (event) => {
      if (document.querySelector(".app-dialog")) return;
      if (event.key === "Tab") {
        trapFocus(event, profileSheetRef.current);
        return;
      }
      if (event.key === "Escape") {
        event.preventDefault();
        setProfileOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("keydown", onKeyDown, true);
      const opener = profileOpenerRef.current;
      profileOpenerRef.current = null;
      if (opener && opener !== document.body && typeof opener.focus === "function" && document.contains(opener)) {
        setTimeout(() => {
          if (document.querySelector(".app-dialog")) return;
          try { opener.focus(); } catch (_) {}
        }, 0);
      }
    };
  }, [profileOpen]);

  useEffect(() => {
    const today = data?.stats?.today;
    if (!today || checkinDateRef.current === today) return;
    checkinDateRef.current = today;
    if (!data?.stats?.checkedInToday) return;
    const latest = [...(data.checkins || [])].reverse().find((entry) => entry.date === today);
    if (latest) {
      setCheckin({
        mood: latest.mood,
        energy: latest.energy,
        stress: latest.stress,
        sleepHours: latest.sleepHours,
        note: latest.note || "",
      });
    }
  }, [data?.stats?.today, data?.stats?.checkedInToday, data?.checkins]);

  const run = useCallback(async (key, action, message) => {
    if (busy) return null;
    setBusy(key);
    try {
      const result = await action();
      apply(result);
      if (message) flash(message);
      return result;
    } catch (err) {
      showAlert?.({ title: "Coach", message: err.message || String(err), danger: true });
      return null;
    } finally {
      setBusy("");
    }
  }, [apply, busy, flash, showAlert]);

  const stats = data?.stats || {};
  const profile = data?.profile || {};
  const activePlan = data?.activePlan || null;
  const messages = data?.messages || [];
  const skills = data?.skills || [];
  const mcpServers = data?.mcp || [];
  const insights = data?.insights || [];
  const habits = data?.habits || [];
  const memories = data?.memories || [];
  const llm = data?.llm || null;
  const thinking = data?.status === "thinking";
  const focusOption = FOCUS_OPTIONS.find((option) => option.key === profile.focus) || FOCUS_OPTIONS[FOCUS_OPTIONS.length - 1];
  const momentum = Math.max(0, Math.min(100, Number(stats.momentum) || 0));
  const ringLength = 2 * Math.PI * 40;

  const sendMessage = useCallback(async (text) => {
    const message = String(text == null ? draft : text).trim();
    if (!message || thinking || busy === "send") return;
    setBusy("send");
    try {
      const result = await sendCoachMessage(message);
      apply(result);
      setDraft("");
    } catch (err) {
      showAlert?.({ title: "Coach", message: err.message || String(err), danger: true });
    } finally {
      setBusy("");
    }
  }, [apply, busy, draft, showAlert, thinking]);

  const saveCheckin = () => run("checkin", () => logCoachCheckin({
    mood: checkin.mood,
    energy: checkin.energy,
    stress: checkin.stress,
    sleepHours: Number(checkin.sleepHours),
    note: checkin.note,
  }), "Check-in saved");

  const buildPlan = () => run("plan", () => createCoachPlan(planForm), "Plan built — today's session is ready");

  const markSession = (sessionId, doneNow) => run(`session-${sessionId}`, () => markCoachSession({
    sessionId,
    status: doneNow ? "reset" : "done",
  }), doneNow ? "Session reopened" : "Session logged");

  const skipSession = (sessionId) => run(`skip-${sessionId}`, () => markCoachSession({ sessionId, status: "skipped" }), "Session skipped — no drama");

  const saveHabit = () => run("habit-add", async () => {
    const result = await addCoachHabit(habitDraft);
    setHabitDraft({ title: "", cue: "", target: 7 });
    return result;
  }, "Habit added");

  const openProfile = () => {
    setProfileDraft({
      name: profile.name || "",
      goal: profile.goal || "",
      why: profile.why || "",
      focus: profile.focus || "general",
      level: profile.level || "beginner",
      daysPerWeek: profile.daysPerWeek || 3,
      minutesPerSession: profile.minutesPerSession || 45,
      constraints: profile.constraints || "",
      preferences: Array.isArray(profile.preferences) ? profile.preferences.join(", ") : "",
    });
    setProfileOpen(true);
  };

  const saveProfile = () => run("profile", async () => {
    const result = await updateCoachProfile(profileDraft);
    setProfileOpen(false);
    return result;
  }, "Profile saved");

  const saveMemory = () => run("memory-add", async () => {
    const result = await addCoachMemory(memoryDraft);
    setMemoryDraft({ text: "", kind: "fact" });
    return result;
  }, "Memory saved");

  const saveMcpServer = () => run("mcp-add", async () => {
    const payload = mcpDraft.transport === "http"
      ? { name: mcpDraft.name, transport: "http", url: mcpDraft.url, token: mcpDraft.token }
      : { name: mcpDraft.name, transport: "stdio", command: mcpDraft.command, args: mcpDraft.args };
    const result = await addCoachMcpServer(payload);
    setMcpDraft({ name: "", transport: "stdio", command: "", args: "", url: "", token: "" });
    setShowMcpForm(false);
    return result;
  }, "MCP server saved — press Connect");

  const testMcpTool = async () => {
    if (!mcpTest.serverId || !mcpTest.tool) return;
    let args = {};
    try {
      args = mcpTest.args.trim() ? JSON.parse(mcpTest.args) : {};
    } catch (_) {
      setMcpResult({ ok: false, text: "Arguments must be valid JSON, e.g. {\"day\":\"monday\"}." });
      return;
    }
    setBusy("mcp-test");
    setMcpResult(null);
    try {
      const result = await callCoachMcpTool(mcpTest.serverId, mcpTest.tool, args);
      setMcpResult({ ok: result?.ok !== false, text: result?.result?.text || "(empty result)" });
    } catch (err) {
      setMcpResult({ ok: false, text: err.message || String(err) });
    } finally {
      setBusy("");
    }
  };

  const testServer = useMemo(() => mcpServers.find((server) => server.id === mcpTest.serverId) || null, [mcpServers, mcpTest.serverId]);

  if (loading && !data) {
    return (
      <div className="coach-root">
        <div className="coach-card">
          <div className="coach-card-body" style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <LoaderCircle size={18} className="progress-spinner" />
            <span>Waking up your coach…</span>
          </div>
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="coach-root">
        <div className="coach-card">
          <div className="coach-card-body">
            <strong>The coach is not reachable.</strong>
            <span className="coach-hint">Restart the studio, then open Coach Studio again.</span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="coach-root">
      <header className="coach-hero">
        <div className="coach-hero-left">
          <div className="coach-hero-ring">
            <svg className="coach-ring" viewBox="0 0 96 96" aria-hidden="true">
              <defs>
                <linearGradient id="coachRingGradient" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor="#2dd4bf" />
                  <stop offset="100%" stopColor="#6366f1" />
                </linearGradient>
              </defs>
              <circle cx="48" cy="48" r="40" className="coach-ring-track" />
              <circle
                cx="48"
                cy="48"
                r="40"
                className="coach-ring-value"
                strokeDasharray={`${(momentum / 100) * ringLength} ${ringLength}`}
              />
            </svg>
            <div className="coach-ring-label">
              <strong>{momentum}</strong>
              <span>momentum</span>
            </div>
          </div>
          <div className="coach-hero-copy">
            <p className="coach-eyebrow">Coach Studio</p>
            <h1 className="coach-title">{profile.name ? `Let's go, ${profile.name}` : "Your coach is ready"}</h1>
            <p className="coach-subtitle">
              {profile.goal || `${focusOption.label} — ${activePlan ? activePlan.tagline : "set a goal and the coach builds the block."}`}
            </p>
            <div className="coach-chips">
              {activePlan ? (
                <span className="coach-chip coach-chip--accent">
                  <CalendarDays size={11} /> Week {stats.planWeek || 1}/{stats.planTotalWeeks || activePlan.weeks}
                </span>
              ) : (
                <span className="coach-chip coach-chip--warn"><Target size={11} /> No plan yet</span>
              )}
              <span className={`coach-chip ${stats.streak >= 3 ? "coach-chip--good" : ""}`}>
                <Flame size={11} /> {stats.streak || 0}-day streak
              </span>
              <span className="coach-chip"><TrendingUp size={11} /> {stats.adherence || 0}% adherence</span>
              <span className={`coach-chip ${llm?.ready ? "coach-chip--good" : ""}`}>
                <Brain size={11} /> {llm?.ready ? llm.model || "local model" : "offline coach"}
              </span>
            </div>
          </div>
        </div>
        <div className="coach-hero-kpis">
          <div className="coach-kpi">
            <span>Readiness</span>
            <strong>{stats.readiness ?? "—"}</strong>
            <small>{stats.readinessLabel || "check in"}</small>
          </div>
          <div className="coach-kpi">
            <span>This week</span>
            <strong>{stats.weekDone || 0}/{stats.weekPlanned || 0}</strong>
            <small>{stats.weekRate || 0}% done</small>
          </div>
          <div className="coach-kpi">
            <span>Best streak</span>
            <strong>{stats.bestStreak || 0}</strong>
            <small>days in a row</small>
          </div>
          <button className="m3-btn" onClick={openProfile} style={{ alignSelf: "stretch" }}>
            <User size={14} /> Edit profile
          </button>
        </div>
      </header>

      <div className="coach-grid">
        <aside className="coach-col coach-col--left">
          <section className="coach-card">
            <div className="coach-card-head">
              <h3><Sparkles size={15} color="var(--md-sys-color-primary)" /> Today</h3>
              <span className="spacer" />
              <button className="coach-icon-btn" onClick={() => refresh(true)} title="Refresh">
                <RefreshCw size={14} />
              </button>
            </div>
            <div className="coach-card-body">
              <h4 className="coach-today-title">{stats.nextAction?.title || "Start with a check-in"}</h4>
              <p className="coach-today-detail">{stats.nextAction?.detail || "Log how you feel and the coach adapts the day."}</p>
              <div className="coach-today-meta">
                <span className="coach-chip"><Clock size={11} /> {stats.nextAction?.minutes ? `${stats.nextAction.minutes} min` : "as long as it takes"}</span>
                {stats.checkedInToday ? <span className="coach-chip coach-chip--good"><Check size={11} /> checked in</span> : <span className="coach-chip coach-chip--warn">no check-in yet</span>}
              </div>
              {(stats.todaySessions || []).map((session) => (
                <div key={session.id} className={`coach-session-row ${session.doneAt ? "is-done" : ""} ${session.skippedAt ? "is-skipped" : ""}`}>
                  <button
                    className={`coach-check ${session.doneAt ? "is-done" : ""}`}
                    onClick={() => markSession(session.id, Boolean(session.doneAt))}
                    disabled={busy === `session-${session.id}`}
                    title={session.doneAt ? "Reopen this session" : "Mark this session done"}
                  >
                    {busy === `session-${session.id}` ? <LoaderCircle size={13} className="progress-spinner" /> : session.doneAt ? <Check size={14} /> : <Circle size={12} />}
                  </button>
                  <div className="coach-session-copy">
                    <strong>{session.title}</strong>
                    <small>{session.minutes} min · {session.type}</small>
                  </div>
                  {!session.doneAt && (
                    <button className="coach-link" onClick={() => skipSession(session.id)} disabled={busy === `skip-${session.id}`}>
                      skip
                    </button>
                  )}
                </div>
              ))}
              {!stats.todaySessions?.length && (
                <div className="coach-empty">
                  <strong>Rest day.</strong> {stats.nextSession ? `Next up: ${stats.nextSession.title} on ${DAY_SHORT[(stats.nextSession.day || 1) - 1]} (${stats.nextSession.date}).` : "Walk, water, sleep — recovery is part of the plan."}
                </div>
              )}
            </div>
          </section>

          <section className="coach-card">
            <div className="coach-card-head">
              <h3><HeartPulse size={15} color="#e0566f" /> Check-in</h3>
              <span className="spacer" />
              <span className="coach-hint">{stats.lastCheckinDate ? `last ${stats.lastCheckinDate === stats.today ? "today" : stats.lastCheckinDate}` : "first one"}</span>
            </div>
            <div className="coach-card-body">
              {["mood", "energy", "stress"].map((field) => (
                <div key={field} style={{ display: "flex", flexDirection: "column", gap: 5 }}>
                  <span className="coach-label">{field}</span>
                  <div className="coach-scale" role="group" aria-label={field}>
                    {SCALES[field].map((label, index) => (
                      <button
                        key={label}
                        className={`coach-scale-option ${Number(checkin[field]) === index + 1 ? "is-active" : ""}`}
                        onClick={() => setCheckin((previous) => ({ ...previous, [field]: index + 1 }))}
                        title={`${label} (${index + 1}/5)`}
                      >
                        {index + 1}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
              <div className="coach-inline">
                <Moon size={15} color="#6366f1" />
                <input
                  type="number"
                  min="0"
                  max="14"
                  step="0.5"
                  value={checkin.sleepHours}
                  onChange={(event) => setCheckin((previous) => ({ ...previous, sleepHours: event.target.value }))}
                  aria-label="Hours of sleep"
                />
                <span className="coach-hint">hours of sleep</span>
              </div>
              <textarea
                className="coach-input"
                placeholder="One line: what felt good, what felt heavy?"
                value={checkin.note}
                onChange={(event) => setCheckin((previous) => ({ ...previous, note: event.target.value }))}
                maxLength={2000}
              />
              <button className="m3-btn m3-btn-filled" onClick={saveCheckin} disabled={busy === "checkin"}>
                {busy === "checkin" ? <LoaderCircle size={14} className="progress-spinner" /> : <Save size={14} />}
                {stats.checkedInToday ? "Update today's check-in" : "Save today's check-in"}
              </button>
            </div>
          </section>

          <section className="coach-card">
            <div className="coach-card-head">
              <h3><Zap size={15} color="#d97706" /> Habits</h3>
              <span className="spacer" />
              <span className="coach-hint">{stats.habitRate == null ? "none yet" : `${stats.habitRate}% this week`}</span>
            </div>
            <div className="coach-card-body">
              {habits.length === 0 && (
                <div className="coach-empty">Start with one two-minute habit. It is the smallest thing that still counts.</div>
              )}
              {habits.map((habit) => {
                const doneToday = Boolean(habit.log?.[localKey()]);
                const streak = habitStreak(habit);
                const total = Object.values(habit.log || {}).filter(Boolean).length;
                return (
                  <div key={habit.id} className="coach-habit">
                    <button
                      className={`coach-check ${doneToday ? "is-done" : ""}`}
                      onClick={() => run(`habit-${habit.id}`, () => toggleCoachHabit(habit.id, localKey()))}
                      title={doneToday ? "Undo today" : "Log this habit today"}
                      disabled={busy === `habit-${habit.id}`}
                    >
                      {doneToday ? <Check size={14} /> : <Circle size={12} />}
                    </button>
                    <div className="coach-habit-main">
                      <strong>{habit.title}</strong>
                      <small>{habit.cue || habit.tiny || `${habit.target}×/week`} · {total} reps</small>
                    </div>
                    {streak > 0 && <span className="coach-flame"><Flame size={12} /> {streak}</span>}
                    <button className="coach-icon-btn" onClick={() => run(`habit-del-${habit.id}`, () => deleteCoachHabit(habit.id))} title="Delete habit">
                      <Trash2 size={13} />
                    </button>
                  </div>
                );
              })}
              <div style={{ display: "flex", gap: 6 }}>
                <input
                  className="coach-input"
                  placeholder="e.g. stretch 2 minutes"
                  value={habitDraft.title}
                  onChange={(event) => setHabitDraft((previous) => ({ ...previous, title: event.target.value }))}
                  onKeyDown={(event) => event.key === "Enter" && habitDraft.title.trim() && saveHabit()}
                />
                <button className="m3-btn m3-btn-tonal" onClick={saveHabit} disabled={!habitDraft.title.trim() || busy === "habit-add"} title="Add habit">
                  <Plus size={14} />
                </button>
              </div>
              <input
                className="coach-input"
                placeholder="cue (optional): after coffee…"
                value={habitDraft.cue}
                onChange={(event) => setHabitDraft((previous) => ({ ...previous, cue: event.target.value }))}
              />
            </div>
          </section>
        </aside>

        <main className="coach-col coach-col--main">
          <section className="coach-card coach-chat">
            <div className="coach-chat-head">
              <h3><MessageIcon /> Coach</h3>
              <div className="coach-chat-status">
                <span className={`coach-dot ${thinking ? "coach-dot--thinking" : llm?.ready ? "coach-dot--connected" : ""}`} />
                {thinking ? "thinking…" : llm?.ready ? "model connected" : "offline coach engine"}
              </div>
              <button className="coach-icon-btn" onClick={() => run("reset", resetCoachChat, "Conversation reset")} title="Reset conversation">
                <RefreshCw size={14} />
              </button>
            </div>
            <div className="coach-msgs" ref={chatRef}>
              {messages.map((message) => (
                <div key={message.id} className={`coach-msg coach-msg--${message.role === "user" ? "user" : "coach"}`}>
                  <div className="coach-bubble">
                    {message.role === "user" ? <p style={{ margin: 0 }}>{message.text}</p> : <RichText text={message.text} />}
                    {message.tools?.length > 0 && (
                      <div className="coach-tools">
                        {message.tools.map((tool, index) => (
                          <span key={`${tool.tool}-${index}`} className={`coach-tool ${tool.failed ? "is-failed" : ""}`}>
                            {tool.failed ? <X size={10} /> : <Check size={10} />} {tool.label || tool.tool}
                          </span>
                        ))}
                      </div>
                    )}
                    {message.offline && <span className="coach-tag">offline coach</span>}
                  </div>
                  <span className="coach-msg-time">{formatTime(message.ts)}</span>
                </div>
              ))}
              {thinking && (
                <div className="coach-typing" aria-label="The coach is typing">
                  <span /><span /><span />
                </div>
              )}
            </div>
            {messages.length <= 2 && !thinking && (
              <div className="coach-suggestions">
                {SUGGESTIONS.map((suggestion) => (
                  <button key={suggestion} className="coach-suggestion" onClick={() => sendMessage(suggestion)}>
                    {suggestion}
                  </button>
                ))}
              </div>
            )}
            <div className="coach-composer">
              <textarea
                className="coach-textarea"
                rows={2}
                placeholder="Tell your coach what's going on — a session, a slip, a question…"
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.shiftKey) {
                    event.preventDefault();
                    sendMessage();
                  }
                }}
                disabled={thinking}
              />
              {thinking ? (
                <button className="coach-send" onClick={() => run("stop", stopCoach)} title="Stop the coach">
                  <Square size={15} />
                </button>
              ) : (
                <button className="coach-send" onClick={() => sendMessage()} disabled={!draft.trim() || busy === "send"}>
                  <Send size={15} /> Send
                </button>
              )}
            </div>
          </section>
        </main>

        <aside className="coach-col coach-col--right">
          <section className="coach-card">
            <div className="coach-card-head">
              <h3><Gauge size={15} color="#2dd4bf" /> Progress</h3>
              <span className="spacer" />
              <span className="coach-hint">{stats.doneSessions || 0}/{stats.dueSessions || 0} due sessions</span>
            </div>
            <div className="coach-card-body">
              <div className="coach-heatmap" aria-label="Last eight weeks of activity">
                {(stats.heatmap || []).map((day) => (
                  <span
                    key={day.date}
                    className={`coach-heat coach-heat--${day.level}`}
                    title={`${day.date} — ${["nothing", "activity", "check-in", "session", "session + check-in"][day.level] || "activity"}`}
                  />
                ))}
              </div>
              <div className="coach-weeks">
                {(stats.weekly || []).map((week) => (
                  <div key={week.weekStart} className="coach-week" title={`Week of ${week.weekStart}: ${week.done}/${week.planned}`}>
                    <div className="coach-week-bar" style={{ height: `${Math.max(6, week.rate || 0)}%` }} />
                    <span>{week.weekStart.slice(5)}</span>
                  </div>
                ))}
              </div>
              <div className="coach-insights">
                {insights.length === 0 && <span className="coach-hint">Log a check-in and the coach starts reading the trend.</span>}
                {insights.map((insight, index) => (
                  <div key={index} className={`coach-insight coach-insight--${insight.tone || "info"}`}>
                    {insight.tone === "good" ? <Award size={13} /> : insight.tone === "warn" ? <Activity size={13} /> : <Sparkles size={13} />}
                    <span>{insight.text}</span>
                  </div>
                ))}
              </div>
              {data.weeklyReview && (
                <details className="coach-week-block">
                  <summary className="coach-week-head" style={{ cursor: "pointer" }}>
                    <BookOpen size={13} /> Weekly review
                  </summary>
                  <div className="coach-week-body">
                    <RichText text={data.weeklyReview} />
                  </div>
                </details>
              )}
            </div>
          </section>

          <section className="coach-card">
            <div className="coach-card-body">
              <div className="coach-tabs" role="tablist" aria-label="Coach sections">
                {COACH_TABS.map((tab) => (
                  <button
                    key={tab.id}
                    ref={(node) => { coachTabRefs.current[tab.id] = node; }}
                    type="button"
                    role="tab"
                    id={`coach-tab-${tab.id}`}
                    aria-selected={panel === tab.id}
                    aria-controls={`coach-panel-${tab.id}`}
                    tabIndex={panel === tab.id ? 0 : -1}
                    className={`coach-tab ${panel === tab.id ? "is-active" : ""}`}
                    onClick={() => setPanel(tab.id)}
                    onKeyDown={(event) => onCoachTabKeyDown(event, tab.id)}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div role="tabpanel" id="coach-panel-plan" aria-labelledby="coach-tab-plan" tabIndex={0} hidden={panel !== "plan"} className="coach-panel">
                  {activePlan ? (
                    <>
                      <div>
                        <strong style={{ fontSize: "0.9rem" }}>{activePlan.title}</strong>
                        <p className="coach-card-sub" style={{ padding: "2px 0 6px" }}>{activePlan.summary} · starts {activePlan.startsOn}</p>
                        <div className="coach-plan-progress">
                          <div style={{ width: `${Math.min(100, Math.round(((stats.planWeek || 1) / Math.max(1, activePlan.weeks)) * 100))}%` }} />
                        </div>
                      </div>
                      {(activePlan.weekData || []).map((week) => {
                        const open = weekOpen[week.index] ?? week.index === stats.planWeek;
                        const doneCount = week.sessions.filter((session) => session.doneAt).length;
                        return (
                          <div key={week.index} className="coach-week-block">
                            <button className="coach-week-head" onClick={() => setWeekOpen((previous) => ({ ...previous, [week.index]: !open }))}>
                              {open ? <ChevronDown size={13} /> : <ChevronRightIcon />}
                              Week {week.index} · {week.phase}
                              <span className="coach-chip">{doneCount}/{week.sessions.length}</span>
                            </button>
                            {open && (
                              <div className="coach-week-body">
                                <span className="coach-hint">{week.theme}</span>
                                {week.sessions.map((session) => (
                                  <div key={session.id} className={`coach-session ${session.doneAt ? "is-done" : ""} ${session.skippedAt ? "is-skipped" : ""}`}>
                                    <button
                                      className={`coach-check ${session.doneAt ? "is-done" : ""}`}
                                      onClick={() => markSession(session.id, Boolean(session.doneAt))}
                                      title={session.type === "review" ? "Mark the review done" : "Toggle done"}
                                    >
                                      {session.doneAt ? <Check size={12} /> : <Circle size={10} />}
                                    </button>
                                    <span className="coach-session-day">{DAY_SHORT[(session.day || 1) - 1]}</span>
                                    <div className="coach-session-name">
                                      <span>{session.title}</span>
                                      <small>{session.minutes} min · {session.type}</small>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      })}
                      <button className="m3-btn m3-btn-outlined" onClick={() => setShowPlanForm((previous) => !previous)}>
                        <Sparkles size={14} /> New block
                      </button>
                    </>
                  ) : (
                    <div className="coach-empty">
                      No plan yet. Pick a focus, a rhythm, and the coach writes a periodized block with a deload.
                    </div>
                  )}

                  {(!activePlan || showPlanForm) && (
                    <div style={{ display: "flex", flexDirection: "column", gap: 9 }}>
                      <select className="coach-input" aria-label="Focus" value={planForm.focus} onChange={(event) => setPlanForm((previous) => ({ ...previous, focus: event.target.value }))}>
                        {FOCUS_OPTIONS.map((option) => <option key={option.key} value={option.key}>{option.label}</option>)}
                      </select>
                      <div className="coach-sheet-grid">
                        <label className="coach-field">
                          <span className="coach-label">Weeks: {planForm.weeks}</span>
                          <input type="range" min="2" max="12" value={planForm.weeks} onChange={(event) => setPlanForm((previous) => ({ ...previous, weeks: Number(event.target.value) }))} />
                        </label>
                        <label className="coach-field">
                          <span className="coach-label">Days/week: {planForm.daysPerWeek}</span>
                          <input type="range" min="1" max="7" value={planForm.daysPerWeek} onChange={(event) => setPlanForm((previous) => ({ ...previous, daysPerWeek: Number(event.target.value) }))} />
                        </label>
                        <label className="coach-field coach-field--wide">
                          <span className="coach-label">Minutes per session: {planForm.minutesPerSession}</span>
                          <input type="range" min="10" max="180" step="5" value={planForm.minutesPerSession} onChange={(event) => setPlanForm((previous) => ({ ...previous, minutesPerSession: Number(event.target.value) }))} />
                        </label>
                      </div>
                      <button className="m3-btn m3-btn-filled" onClick={buildPlan} disabled={busy === "plan"}>
                        {busy === "plan" ? <LoaderCircle size={14} className="progress-spinner" /> : <Dumbbell size={14} />}
                        Build my plan
                      </button>
                    </div>
                  )}
              </div>

              <div role="tabpanel" id="coach-panel-skills" aria-labelledby="coach-tab-skills" tabIndex={0} hidden={panel !== "skills"} className="coach-panel">
                  <p className="coach-hint" style={{ margin: 0 }}>
                    Playbooks the coach loads into its prompt. Disable one to change how it thinks.
                  </p>
                  {skills.map((skill) => (
                    <div key={skill.key} className="coach-skill">
                      <div className="coach-skill-head">
                        <label className="coach-switch" title={skill.enabled ? "Disable skill" : "Enable skill"}>
                          <input
                            type="checkbox"
                            checked={skill.enabled}
                            onChange={(event) => run(`skill-${skill.key}`, () => setCoachSkill(skill.key, event.target.checked))}
                          />
                          <span />
                        </label>
                        <button className="coach-skill-toggle" onClick={() => setSkillOpen((previous) => ({ ...previous, [skill.key]: !previous[skill.key] }))}>
                          <strong>{skill.title}</strong>
                          <small>{skill.description}</small>
                        </button>
                        <span className="coach-chip">{skill.source === "custom" ? "custom" : "built-in"}</span>
                        {skill.source === "custom" && (
                          <button className="coach-icon-btn" onClick={() => run(`skill-del-${skill.key}`, () => deleteCoachSkill(skill.key))} title="Delete skill">
                            <Trash2 size={13} />
                          </button>
                        )}
                      </div>
                      {skillOpen[skill.key] && <pre className="coach-skill-body">{skill.body}</pre>}
                    </div>
                  ))}
                  {skillDraft ? (
                    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                      <input className="coach-input" placeholder="Skill title, e.g. Race week" value={skillDraft.title} onChange={(event) => setSkillDraft((previous) => ({ ...previous, title: event.target.value }))} />
                      <input className="coach-input" placeholder="One-line description" value={skillDraft.description} onChange={(event) => setSkillDraft((previous) => ({ ...previous, description: event.target.value }))} />
                      <textarea className="coach-input" rows={4} placeholder="Instructions the coach should follow…" value={skillDraft.body} onChange={(event) => setSkillDraft((previous) => ({ ...previous, body: event.target.value }))} />
                      <div style={{ display: "flex", gap: 6 }}>
                        <button className="m3-btn m3-btn-filled" onClick={() => run("skill-add", async () => {
                          const result = await createCoachSkill(skillDraft);
                          setSkillDraft(null);
                          return result;
                        }, "Skill added")}>Save skill</button>
                        <button className="m3-btn" onClick={() => setSkillDraft(null)}>Cancel</button>
                      </div>
                    </div>
                  ) : (
                    <button className="m3-btn m3-btn-outlined" onClick={() => setSkillDraft({ title: "", description: "", body: "" })}>
                      <Plus size={14} /> Add a skill
                    </button>
                  )}
              </div>

              <div role="tabpanel" id="coach-panel-toolkit" aria-labelledby="coach-tab-toolkit" tabIndex={0} hidden={panel !== "toolkit"} className="coach-panel">
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <Plug size={14} color="#2dd4bf" />
                    <strong style={{ fontSize: "0.84rem" }}>MCP servers</strong>
                    <span className="spacer" style={{ flex: 1 }} />
                    <button className="coach-link" onClick={() => setShowMcpForm((previous) => !previous)}>{showMcpForm ? "close" : "add"}</button>
                  </div>
                  <p className="coach-hint" style={{ margin: 0 }}>
                    Real Model Context Protocol servers. Their tools become callable by the coach.
                  </p>

                  {showMcpForm && (
                    <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
                      <input className="coach-input" placeholder="Name, e.g. Calendar" value={mcpDraft.name} onChange={(event) => setMcpDraft((previous) => ({ ...previous, name: event.target.value }))} />
                      <select className="coach-input" aria-label="MCP transport" value={mcpDraft.transport} onChange={(event) => setMcpDraft((previous) => ({ ...previous, transport: event.target.value }))}>
                        <option value="stdio">stdio — local process</option>
                        <option value="http">HTTP — remote server</option>
                      </select>
                      {mcpDraft.transport === "stdio" ? (
                        <>
                          <input className="coach-input" placeholder="command, e.g. npx" value={mcpDraft.command} onChange={(event) => setMcpDraft((previous) => ({ ...previous, command: event.target.value }))} />
                          <input className="coach-input" placeholder="args, e.g. -y @modelcontextprotocol/server-filesystem ." value={mcpDraft.args} onChange={(event) => setMcpDraft((previous) => ({ ...previous, args: event.target.value }))} />
                        </>
                      ) : (
                        <>
                          <input className="coach-input" placeholder="https://example.com/mcp" value={mcpDraft.url} onChange={(event) => setMcpDraft((previous) => ({ ...previous, url: event.target.value }))} />
                          <input className="coach-input" placeholder="Bearer token (optional)" value={mcpDraft.token} onChange={(event) => setMcpDraft((previous) => ({ ...previous, token: event.target.value }))} />
                        </>
                      )}
                      <button className="m3-btn m3-btn-filled" onClick={saveMcpServer} disabled={busy === "mcp-add"}>Save server</button>
                    </div>
                  )}

                  {mcpServers.length === 0 && <div className="coach-empty">No MCP server yet. Add one to give the coach calendars, notes, files or health data.</div>}
                  {mcpServers.map((server) => (
                    <div key={server.id} style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                      <div className="coach-mcp-row">
                        <span className={`coach-dot coach-dot--${server.status === "connected" ? "connected" : server.status === "error" ? "error" : ""}`} />
                        <div className="coach-mcp-copy">
                          <strong>{server.name}</strong>
                          <span className="coach-mcp-url">{server.transport === "http" ? server.url : `${server.command} ${(server.args || []).join(" ")}`}</span>
                        </div>
                        {server.status === "connected" ? (
                          <button className="m3-btn m3-btn-tonal" onClick={() => run(`mcp-disc-${server.id}`, () => disconnectCoachMcp(server.id), "Disconnected")} title="Disconnect">
                            <PlugZap size={13} />
                          </button>
                        ) : (
                          <button className="m3-btn" onClick={() => run(`mcp-con-${server.id}`, () => connectCoachMcp(server.id), "Connected — tools are live")} disabled={busy === `mcp-con-${server.id}`} title="Connect">
                            {busy === `mcp-con-${server.id}` ? <LoaderCircle size={13} className="progress-spinner" /> : <Plug size={13} />}
                          </button>
                        )}
                        <button className="coach-icon-btn" onClick={() => run(`mcp-del-${server.id}`, () => deleteCoachMcpServer(server.id))} title="Remove server">
                          <Trash2 size={13} />
                        </button>
                      </div>
                      {server.error && <span className="coach-hint" style={{ color: "var(--md-sys-color-error)" }}>{server.error}</span>}
                      {server.tools?.length > 0 && (
                        <div className="coach-mcp-tools">
                          {server.tools.map((tool) => (
                            <span key={tool.name} className="coach-chip" title={tool.description}>{tool.name}</span>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}

                  {mcpServers.some((server) => server.status === "connected" && server.tools?.length) && (
                    <div style={{ display: "flex", flexDirection: "column", gap: 6, borderTop: "1px solid var(--md-sys-color-outline-variant)", paddingTop: 10 }}>
                      <span className="coach-label">Test a tool</span>
                      <select
                        className="coach-input"
                        aria-label="MCP server"
                        value={mcpTest.serverId}
                        onChange={(event) => setMcpTest({ serverId: event.target.value, tool: "", args: "{}" })}
                      >
                        <option value="">Choose a server…</option>
                        {mcpServers.filter((server) => server.status === "connected").map((server) => (
                          <option key={server.id} value={server.id}>{server.name}</option>
                        ))}
                      </select>
                      {testServer && (
                        <select
                          className="coach-input"
                          aria-label="MCP tool"
                          value={mcpTest.tool}
                          onChange={(event) => setMcpTest((previous) => ({ ...previous, tool: event.target.value }))}
                        >
                          <option value="">Choose a tool…</option>
                          {(testServer.tools || []).map((tool) => <option key={tool.name} value={tool.name}>{tool.name}</option>)}
                        </select>
                      )}
                      <textarea className="coach-input" rows={2} value={mcpTest.args} onChange={(event) => setMcpTest((previous) => ({ ...previous, args: event.target.value }))} placeholder='{"day":"monday"}' />
                      <button className="m3-btn" onClick={testMcpTool} disabled={!mcpTest.tool || busy === "mcp-test"}>
                        {busy === "mcp-test" ? <LoaderCircle size={13} className="progress-spinner" /> : <PlayIcon />} Run tool
                      </button>
                      {mcpResult && <pre className="coach-result" style={{ color: mcpResult.ok ? "inherit" : "#d1242f" }}>{mcpResult.text}</pre>}
                    </div>
                  )}

                  <div style={{ display: "flex", alignItems: "center", gap: 8, borderTop: "1px solid var(--md-sys-color-outline-variant)", paddingTop: 10 }}>
                    <Brain size={14} color="#6366f1" />
                    <strong style={{ fontSize: "0.84rem" }}>What the coach remembers</strong>
                    <span style={{ flex: 1 }} />
                    <span className="coach-hint">{memories.length}</span>
                  </div>
                  {memories.length === 0 && <div className="coach-empty">Nothing yet. Facts, preferences and blockers the coach should not forget land here.</div>}
                  {memories.map((memory) => (
                    <div key={memory.id} className="coach-memory-row">
                      <span className="coach-chip">{memory.kind}</span>
                      <span style={{ flex: 1 }}>{memory.text}</span>
                      <button className="coach-icon-btn" onClick={() => run(`memory-del-${memory.id}`, () => deleteCoachMemory(memory.id))} title="Forget this">
                        <Trash2 size={12} />
                      </button>
                    </div>
                  ))}
                  <div style={{ display: "flex", gap: 6 }}>
                    <input
                      className="coach-input"
                      placeholder="e.g. trains at 6am, bad left knee"
                      value={memoryDraft.text}
                      onChange={(event) => setMemoryDraft((previous) => ({ ...previous, text: event.target.value }))}
                      onKeyDown={(event) => event.key === "Enter" && memoryDraft.text.trim() && saveMemory()}
                    />
                    <select className="coach-input" aria-label="Memory kind" style={{ maxWidth: 118 }} value={memoryDraft.kind} onChange={(event) => setMemoryDraft((previous) => ({ ...previous, kind: event.target.value }))}>
                      {MEMORY_KINDS.map((kind) => <option key={kind} value={kind}>{kind}</option>)}
                    </select>
                    <button className="m3-btn m3-btn-tonal" onClick={saveMemory} disabled={!memoryDraft.text.trim() || busy === "memory-add"} title="Remember">
                      <Plus size={14} />
                    </button>
                  </div>

                  <div style={{ borderTop: "1px solid var(--md-sys-color-outline-variant)", paddingTop: 10 }}>
                    <span className="coach-label">Available tools ({data.tools?.length || 0})</span>
                    <div className="coach-mcp-tools">
                      {(data.tools || []).map((tool) => (
                        <span key={tool.name} className="coach-chip" title={tool.description}>{tool.name}</span>
                      ))}
                    </div>
                  </div>
              </div>
            </div>
          </section>
        </aside>
      </div>

      {notice && <div className="coach-notice">{notice}</div>}

      {profileOpen && profileDraft && (
        <div className="coach-sheet-backdrop" role="presentation" onClick={(event) => { if (event.target === event.currentTarget) setProfileOpen(false); }}>
          <div ref={profileSheetRef} className="coach-sheet" role="dialog" aria-modal="true" aria-labelledby="coach-profile-title">
            <h2 ref={profileHeadingRef} tabIndex={-1} id="coach-profile-title"><User size={17} /> {tr("Your profile")}</h2>
            <div className="coach-sheet-grid">
              <label className="coach-field">
                <span className="coach-label">Name</span>
                <input className="coach-input" value={profileDraft.name} onChange={(event) => setProfileDraft((previous) => ({ ...previous, name: event.target.value }))} />
              </label>
              <label className="coach-field">
                <span className="coach-label">Focus</span>
                <select className="coach-input" value={profileDraft.focus} onChange={(event) => setProfileDraft((previous) => ({ ...previous, focus: event.target.value }))}>
                  {FOCUS_OPTIONS.map((option) => <option key={option.key} value={option.key}>{option.label}</option>)}
                </select>
              </label>
              <label className="coach-field coach-field--wide">
                <span className="coach-label">Goal</span>
                <input className="coach-input" placeholder="e.g. squat bodyweight for 5 reps by March" value={profileDraft.goal} onChange={(event) => setProfileDraft((previous) => ({ ...previous, goal: event.target.value }))} />
              </label>
              <label className="coach-field coach-field--wide">
                <span className="coach-label">Why it matters</span>
                <textarea className="coach-input" rows={2} value={profileDraft.why} onChange={(event) => setProfileDraft((previous) => ({ ...previous, why: event.target.value }))} />
              </label>
              <label className="coach-field">
                <span className="coach-label">Level</span>
                <select className="coach-input" value={profileDraft.level} onChange={(event) => setProfileDraft((previous) => ({ ...previous, level: event.target.value }))}>
                  <option value="beginner">Beginner</option>
                  <option value="intermediate">Intermediate</option>
                  <option value="advanced">Advanced</option>
                </select>
              </label>
              <label className="coach-field">
                <span className="coach-label">Days per week</span>
                <input className="coach-input" type="number" min="1" max="7" value={profileDraft.daysPerWeek} onChange={(event) => setProfileDraft((previous) => ({ ...previous, daysPerWeek: Number(event.target.value) }))} />
              </label>
              <label className="coach-field">
                <span className="coach-label">Minutes per session</span>
                <input className="coach-input" type="number" min="10" max="180" value={profileDraft.minutesPerSession} onChange={(event) => setProfileDraft((previous) => ({ ...previous, minutesPerSession: Number(event.target.value) }))} />
              </label>
              <label className="coach-field">
                <span className="coach-label">Preferences</span>
                <input className="coach-input" placeholder="morning, home gym, no running" value={profileDraft.preferences} onChange={(event) => setProfileDraft((previous) => ({ ...previous, preferences: event.target.value }))} />
              </label>
              <label className="coach-field coach-field--wide">
                <span className="coach-label">Constraints / injuries</span>
                <input className="coach-input" value={profileDraft.constraints} onChange={(event) => setProfileDraft((previous) => ({ ...previous, constraints: event.target.value }))} />
              </label>
            </div>
            <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
              <button className="m3-btn" onClick={() => setProfileOpen(false)}>Cancel</button>
              <button className="m3-btn m3-btn-filled" onClick={saveProfile} disabled={busy === "profile"}>
                {busy === "profile" ? <LoaderCircle size={14} className="progress-spinner" /> : <Save size={14} />} Save profile
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* Tiny wrappers keep the icon imports tidy without pulling extra packages. */
function MessageIcon() {
  return <Layers size={15} color="var(--md-sys-color-primary)" />;
}

function ChevronRightIcon() {
  return <ChevronDown size={13} style={{ transform: "rotate(-90deg)" }} />;
}

function PlayIcon() {
  return <Play size={13} />;
}

export default memo(CoachStudio);
