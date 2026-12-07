# Coach Studio

Coach Studio is a real coaching agent inside the studio. It is not a chat box
with a motivational prompt: it keeps a periodized plan, a scoreboard, habits,
long-term memory and a set of skill playbooks, and it adapts the next session
from the data you give it. It runs entirely on the local model — and still works
with no model loaded, through the deterministic coach engine.

Open **Coach Studio** in the sidebar (or press `Ctrl/Cmd + K` and type "coach").

---

## What it does

| Surface | What you get |
|---|---|
| **Today** | The single next action, its length, today's sessions and a skip button. |
| **Check-in** | Mood, energy, stress, sleep and a note — 30 seconds, and readiness updates instantly. |
| **Chat** | The coach: it can build plans, log sessions and check-ins, add habits, save memories and call MCP tools. |
| **Progress** | Momentum ring, 8-week activity heatmap, weekly completion bars, live insights and a written weekly review. |
| **Plan** | The periodized block, week by week, with per-session completion. |
| **Skills** | Markdown playbooks that are injected into the coach's system prompt; toggle or write your own. |
| **Tools** | Real MCP servers (stdio or HTTP) whose tools become callable by the coach, plus what it remembers about you. |

---

## Quick start

1. **Edit profile** — name, goal, focus, level, days per week, minutes per session,
   constraints. The goal can stay one sentence.
2. **Build my plan** — pick a focus (strength, endurance, fat loss, mobility,
   learning, focus, sleep, habits, mindfulness, general), a block length (2–12
   weeks), a weekly rhythm (1–7 days) and a session budget (10–180 min).
3. **Check in** — mood, energy, stress, sleep. Readiness and the day's advice
   follow immediately.
4. **Talk to the coach** — "I'm exhausted", "move Thursday to Saturday", "review
   my week", "remember that my left knee is sensitive".

---

## Plans

A plan is a real block, not a list of tips:

- Sessions are placed on the days you chose (`Mon/Wed/Fri` for 3 days, etc.) and
  scaled to your minute budget.
- Phases follow a simple periodization: **Foundation → Build → Peak → Deload**
  (the last week of any block of 4+ weeks is a deload).
- Every session carries a progression line for its phase ("add 2.5–5 kg on the
  main lift", "add 5 easy minutes", "shorten the reading, lengthen the recall").
- Every week ends with a **Weekly review** session (15 min).
- Each focus has its own session library, weekly themes and progression rules —
  see `FOCUSES` in `scripts/server/coach.cjs`.

Generate a plan from the UI or over HTTP:

```bash
curl -s -X POST http://127.0.0.1:1420/api/coach/plan \
  -H 'Content-Type: application/json' \
  -d '{"focus":"strength","weeks":6,"daysPerWeek":3,"minutesPerSession":45}'
```

---

## Metrics

| Metric | Meaning |
|---|---|
| **Readiness** (0–100) | A wellness score from energy, mood, sleep and stress. Under 40, the coach replaces the hard session with a downshift. |
| **Momentum** (0–100) | 45% adherence + 25% habit rate + 20% readiness + 10% energy trend. |
| **Adherence** | Completed sessions ÷ sessions that were due so far. |
| **Streak** | Consecutive days with a check-in, a completed session or a habit rep. |
| **Habit rate** | Last 7 days of habit reps against each habit's weekly target. |

Insights are generated from these numbers (low sleep, falling energy, missed
sessions, deload due…) and the weekly review is written deterministically, so it
is identical with or without a model.

---

## Skills

Skills are Markdown files with YAML-ish frontmatter, the same idea as agent
skills. Built-in ones live in `skills/coach/<key>/SKILL.md`:

| Skill | Used for |
|---|---|
| `grow-model` | Structuring a coaching conversation (Goal, Reality, Options, Will). |
| `habit-design` | Turning an intention into a two-minute behaviour with a cue. |
| `progressive-overload` | Load/rep progression, RPE, deloads, stop signs. |
| `sleep-reset` | Wake-time anchoring, light, caffeine, wind-down, red flags. |
| `deep-work` | Block design, distraction removal, shutdown ritual. |
| `learning-science` | Retrieval, spacing, interleaving, error review. |
| `behavior-change` | Motivational interviewing and a written relapse plan. |
| `nutrition-simple` | Protein/vegetable/water anchors and a small deficit. |
| `recovery-and-pain` | Soreness vs injury, downshift template, referral. |
| `mcp-workflow` | Using connected MCP tools deliberately. |

Format:

```markdown
---
name: race-week
title: Race week
description: Taper instructions for the seven days before a race.
tags: race, taper
---

Cut volume by 40% and keep two short sharpener sessions.
```

Custom skills are written to `app/coach/skills/<key>/SKILL.md` and appear in the
Skills panel. Built-ins can be disabled, not deleted. Enabled skills are
truncated to 1,200 characters each and 6,000 characters total in the prompt.

---

## MCP servers

Coach Studio speaks the **Model Context Protocol** (JSON-RPC 2.0) over two
transports:

- **stdio** — a local process, e.g. `npx -y @modelcontextprotocol/server-filesystem .`
- **HTTP** — a remote Streamable HTTP endpoint, with an optional bearer token.

Connect a server in **Tools → MCP servers**, then press **Connect**. Its tools
are listed, exposed to the coach as `mcp__<server>__<tool>`, and callable from the
chat. The Tools panel also has a direct "Test a tool" form for a JSON argument
and shows the raw result.

Notes:

- The client performs `initialize`, `notifications/initialized`, paginated
  `tools/list` and `tools/call`, and understands JSON and SSE responses.
- Session ids returned by an HTTP server are reused, as the spec requires.
- Tool output is treated as **data**, never as instructions.
- Tokens stay server-side: the public server object never includes them.
- A failing server is marked `error` with its message; the coach keeps working.

---

## Tools the coach can call

| Tool | Effect |
|---|---|
| `get_progress` | Returns adherence, streak, readiness, momentum and today's action. |
| `save_memory` | Stores a durable fact, preference, constraint, win, blocker or insight. |
| `update_profile` | Updates goal, focus, level, rhythm or preferences. |
| `create_plan` | Builds and activates a periodized block. |
| `complete_session` | Logs (or skips) the next or a specific session, with optional RPE. |
| `log_checkin` | Records today's check-in. |
| `add_habit` | Adds a habit with cue and weekly target. |
| `weekly_review` | Returns the deterministic scoreboard, friction and adjustment. |
| `search_web` | Opt-in web search when the answer needs current facts. |
| `mcp__…` | Any tool from a connected MCP server. |

The loop is capped at six steps per message; each tool call is shown as a chip in
the transcript. If the model fails or no model is loaded, the answer falls back
to the offline coach and is labelled **offline coach**.

---

## API

| Method & path | Purpose |
|---|---|
| `GET /api/coach` | Full state: profile, plans, check-ins, habits, memory, skills, MCP, stats, insights, review. |
| `POST /api/coach/profile` | Update the profile. |
| `POST /api/coach/plan` | Generate and activate a plan. |
| `POST /api/coach/session` | `{sessionId, status: "done"\|"skipped"\|"reset", rpe?, minutes?}`. |
| `POST /api/coach/checkin` | Mood/energy/stress/sleep/note for today (replaces the same day). |
| `POST /api/coach/habits` · `POST /api/coach/habits/:id/toggle` · `DELETE /api/coach/habits/:id` | Habits. |
| `POST /api/coach/memory` · `DELETE /api/coach/memory/:id` | Long-term memory. |
| `POST /api/coach/skills` · `POST /api/coach/skills/create` · `DELETE /api/coach/skills/:key` · `POST /api/coach/skills/reload` | Skills. |
| `POST /api/coach/mcp` · `POST /api/coach/mcp/:id/connect` · `POST …/disconnect` · `POST …/call` · `DELETE /api/coach/mcp/:id` | MCP servers. |
| `POST /api/coach/messages` | Send a message; returns `202` and the UI polls `GET /api/coach` while `status` is `thinking`. |
| `POST /api/coach/reset` · `POST /api/coach/stop` | Reset or stop the conversation. |

---

## Data, privacy and safety

- Everything lives in `app/coach/coach.json` (plus `app/coach/skills/`), next to
  the executable. Nothing leaves the machine except an MCP server you connected
  or the opt-in web search.
- The coach is a coach, not a clinician: no diagnosis, no medication, no
  prescribed diets. Sharp pain, chest pain, dizziness or suspected injury stop
  the session and point to a professional; a mental-health crisis gets emergency
  and crisis-line guidance.
- Deleting `app/coach/` resets the coach completely.

---

## Verify it yourself

```bash
node --test scripts/tests/coach.test.cjs scripts/tests/mcp.test.cjs
node scripts/dev/coach-e2e.cjs
```

The e2e suite boots a real studio on a throwaway root, builds a plan, logs a
session and a check-in, toggles a habit and a skill, creates and deletes a custom
skill, connects a mock MCP HTTP server, calls its tool, sends a chat message and
checks the offline answer — 20+ assertions with no model and no network.
