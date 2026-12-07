# Studio Agent — memory, skills, connectors, remote control

The Studio Agent tab turns the assistant into something that keeps working
across sessions. Everything here is local to the stick, except the connectors
you explicitly configure.

## Memory

`POST /api/studio/memory` with `{ text, tags?, importance? }` stores a note in
`app/agent/memory/notes.json`. The same text updates the existing note instead of
duplicating it. `GET /api/studio/memory?query=` searches (phrase, then word,
then tag matches), and `DELETE /api/studio/memory/:id` forgets one.

The agent has two tools: `memory_save` and `memory_search`. Jarvis commands and
Telegram commands are recorded automatically with the `jarvis` / `telegram` tag.

## Skills

Any folder with a `SKILL.md` file (or a flat Markdown file with YAML
frontmatter) under `skills/` or `app/skills/` is a skill:

```markdown
---
name: release
description: Push a version to GitHub and attach assets.
tags: [github, release]
---

Steps the agent should follow…
```

`GET /api/studio/skills?query=` ranks them; `GET /api/studio/skills/:slug`
returns the full playbook. The agent calls `skills_list` then `skill_load`, so it
does not carry every playbook in the prompt.

## Connectors

| Type | Fields | Actions |
|---|---|---|
| `github` | `token` (secret), `repo` | `repo`, `issues`, `create_issue`, `comment` |
| `telegram` | `botToken` (secret), `chatId` | `send` |
| `discord` | `webhookUrl` (secret) | `send` |
| `http` | `baseUrl`, `token` (optional, secret) | `get`, `post` |

Secrets are stored in `app/config/connectors.json` and are always returned
masked. The agent tool `connector_send` requires the `net.fetch` permission.

## Telegram remote

1. Create a bot with @BotFather and copy the token.
2. Send it with one or more chat ids in Studio Agent → Phone → Start bot.
3. Send `/start`, `/status`, or a normal sentence to the bot.

Only listed chats are answered. Every action still goes through the same agent
permissions as the desktop UI. The bot token lives in
`app/config/studio-prefs.json`.

## Autonomy

`POST /api/agent/autonomy/next` returns the next decision for a run:

```json
{ "goal": "Ship v1.22", "step": 2, "maxSteps": 8, "maxMinutes": 45,
  "lastOutput": "…", "previousOutput": "…" }
```

It stops at the step/minute budget, on `TASK COMPLETE`, or when two answers are
identical, and otherwise returns a continuation prompt that names what is already
done. The Studio Agent tab previews the decision; the budget is saved in
`app/config/studio-prefs.json`.

## Setup shelf

`GET /api/setup/catalog?language=fr` groups models by category and keeps only the
ones that fit this machine (RAM for text/image/speech, VRAM for video).
`POST /api/setup/download-all` queues the recommended ones — one download at a
time, with the projector file for vision models. Video weights download from
Video Generator → Local models.

## Moving to another stick

`POST /api/migrate/start` with `{ target, scopes, mode }`:

* `mode: "copy"` (default) never touches the source;
* `mode: "move"` deletes the copied `data` / `models` folders **after** the
  destination verified as complete. Built-in skills are never deleted.

## Android

`android/` is a WebView shell for the studio on your computer. CI builds
`PortableAIStudio-android.apk` on `v*` tags; see `android/README.md`.
