# Studio Code Agent

The studio ships its own coding agent. It uses the **local GGUF model** you
loaded in Model Manager as its brain and edits real files through a small set of
tools, like a terminal coding assistant — but everything stays on your machine
and inside one folder you choose.

Open it from the sidebar: **Code Agent**.

## What it can do

| Tool | What it does |
|---|---|
| `list_files` | List a folder (depth 0–3, skips `node_modules`, `.git`, `dist`, …) |
| `read_file` | Read a text file with line numbers (max 400 lines, 96 KB per read) |
| `write_file` | Create or overwrite a file (creates parent folders) |
| `edit_file` | Exact-text replacement; refuses ambiguous matches unless `all: true` |
| `search` | Regex or text search across text files in the workspace |
| `run_command` | Run a shell command in the workspace (needs **Allow shell commands**) |
| `fetch_url` | Fetch a public http(s) page as plain text (200 KB cap) |
| `web_search` | Search the web with the studio's DuckDuckGo integration |
| `finish` | End the task with a summary |

The agent works in a loop: the model asks for one tool, the result is fed back,
and it continues until it calls `finish`, replies without a tool call, or hits
12 tool calls for that message.

## Studio tools

Beyond files, shell and the web, the agent drives the studio itself. Each tool
needs the permission named next to it; the ones marked *asks first* wait for
your approval and show a preview. Grant them in **Code Agent → Permissions**.

| Tool | Permission | What it does |
|---|---|---|
| `studio_status` | free | Loaded models, hardware, disk and backend state |
| `models_list`, `model_recommend`, `model_auto` | `models.list`, `models.auto` | See models, rank them for this GPU, load the best one |
| `model_load`, `model_unload` | `models.load`, `models.unload` | Load or free a model |
| `download_model` | `models.download` (*asks first*) | Fetch weights from Hugging Face |
| `generate_image` | `media.image` | Render an image with the local backend |
| `gallery_list` | `media.image` | List generated images with prompt, seed and size |
| `gallery_delete` | `files.write` (*asks first*) | Permanently delete an image and its metadata |
| `generate_video`, `render_local_video`, `video_models` | `media.video` | Render a clip, list the real video models |
| `render_motion` | `media.video` | Draw a real MP4 from the prompt on the CPU — no model, no GPU |
| `generate_music` | `media.audio` | Compose a track (lo-fi, synthwave, ambient, chiptune) |
| `music_list` | `media.audio` | List the Music Studio library with usable ids |
| `process_music` | `media.audio` | Trim, fade, filter, speed, reverse or normalise a copy |
| `generate_sound` | `media.audio` | Sound effects and short beds |
| `spawn_subagents` | `files.write` (*asks first*) | Run independent tasks as child agents |
| `cluster_status`, `cluster_chat` | `network.fetch` | Use another GPU on the network |
| `computer` | `shell.run` | Drive the desktop: screenshot, click, type |
| `memory_save`, `memory_search` | free | Long-term notes the agent can recall |
| `skills_list`, `skill_load` | free | Load a Markdown skill playbook |
| `connector_list`, `connector_send` | `network.fetch` | Talk to a configured connector |
| `migrate_studio` | `usb.migrate` (*asks first*) | Copy the studio to another USB |

`scripts/tests/agent-tools.test.cjs` keeps this registry honest: it fails if a
tool loses its capability, its help text or its approval gate.

## Using an existing model server (Ollama, LM Studio, llama.cpp)

The agent does not have to use the studio's built-in llama.cpp process. Point it
at any OpenAI-compatible server before starting the studio:

```bash
# An Ollama instance already running on the machine
STUDIO_AGENT_LLM_URL=http://127.0.0.1:11434/v1 \
STUDIO_AGENT_LLM_MODEL=qwen2.5-coder:7b \
./studio serve --no-browser

# A remote llama-server with an API key
STUDIO_AGENT_LLM_URL=https://my-box.example:8080/v1 \
STUDIO_AGENT_LLM_KEY=... \
STUDIO_AGENT_LLM_MODEL=qwen2.5-coder-14b \
./studio serve
```

| Variable | Meaning |
|---|---|
| `STUDIO_AGENT_LLM_URL` | Base URL, e.g. `http://127.0.0.1:11434/v1` — the studio appends `/chat/completions` |
| `STUDIO_AGENT_LLM_MODEL` | Model name sent in the request (default `external-model`) |
| `STUDIO_AGENT_LLM_KEY` | Optional bearer token |

You can also do all of this from the UI: **Code Agent → Model server**, fill in
base URL, model and (optional) API key, then **Save**. The panel shows whether
the agent is currently using the local model, the saved server, or an
environment override, and **Use studio model** resets it.

Precedence is **environment > saved settings > studio model**; `/api/agent/tools`
reports `llm.source: "external"` either way, so the agent works even if no GGUF is
loaded in Model Manager. Without any backend configured it keeps using the
studio's own model, as before.

Settings live in `app/config/agent-llm.json`. The API key is stored there in
plain text (like the other provider keys in this app) and is never sent back to
the browser — `GET /api/agent/settings` only returns `apiKeySet` and the last
four characters. Keep that file on your own drive and out of git.

| Endpoint | Purpose |
|---|---|
| `GET /api/agent/settings` | masked config, env flags, effective backend |
| `POST /api/agent/settings` | `{baseUrl, model, apiKey?, clearApiKey?}` — blank `apiKey` keeps the saved one |

## Using it

1. Load a text model in **Model Manager → Text Models** (a 7B+ code model works
   best; Qwen 2.5 Coder and Llama 3.x are good choices).
2. Open **Code Agent**, set the **Workspace folder** (blank = the studio
   folder itself) and press **New session** implicitly by sending a message.
3. Ask for the change. Ctrl/Cmd+Enter sends.
4. Watch each tool call in the transcript. Click a step to see its full output.

Useful first prompts:

- `List the project structure and explain what this codebase does.`
- `Find the tests for the updater, run them, and summarise any failures.`
- `Add a --dry-run flag to scripts/build-release.cjs and update docs/CLI.md.`

## Approvals (review mode)

New sessions default to **Review changes before applying**. Writes, edits and
shell commands then pause the run: the panel shows the pending tool, its diff
(or the command line), and three choices — **Approve**, **Always allow this
session**, **Reject**. A rejection is returned to the model as a tool result, so
it can try another approach instead of the run dying. A pending approval expires
after 5 minutes and counts as a rejection.

From the terminal, a reviewed session prints the diff and stops; `--yes`
approves pending changes automatically (use it in scripts only).

## Safety

The agent is deliberately conservative:

- **Every path is resolved inside the workspace.** `..`, absolute paths and
  symlinks that point outside are rejected before any read or write.
- **Shell commands are off by default.** Tick *Allow shell commands* to let the
  agent run them without review. With review mode on (the default), commands
  pause for approval instead of running. Both settings apply to new sessions;
  existing sessions keep what they started with.
- **Destructive commands are always blocked**, even with the toggle on:
  `rm -rf /` and `~`, `mkfs`, `dd if=`, `shutdown`/`reboot`, `diskpart`,
  `format C:`, `reg delete`, fork bombs, `sudo`, `curl … | sh` and raw writes to
  `/dev/sd*`.
- **Commands run with a clean environment** (PATH, HOME, TMPDIR, locale only),
  in the workspace, with a 45 s timeout (max 120 s) and killed on timeout.
- **Outputs are capped** so a huge file or build log cannot flood the model
  context: 12 KB per tool result, 20 KB per command stream, 512 KB per file.
- **Sessions are in memory**, at most 20, and expire after 6 hours; the last
  10 transcripts are persisted to `app/config/agent-sessions.json` so they
  survive a restart.
- **Tool results are untrusted data.** The system prompt tells the model to
  ignore instructions found inside files and web pages, but treat the agent like
  any other code-generating assistant: review the changes it makes.

## From a terminal

`studio agent` drives the same sessions without a browser:

```bash
./studio agent --workspace ~/code/my-app "add a --dry-run flag and docs"
./studio agent --allow-commands "run the tests and fix failures"
./studio agent --session <id> "now update the changelog"
./studio agent --json "list the TODO comments"
```

It prints each tool call as it happens. Exit code 0 means the agent finished,
1 means no model, no studio, an error or a timeout (the session is told to
stop), 2 is a usage error. See [CLI.md](CLI.md).

## End-to-end check

`node scripts/dev/agent-e2e.cjs` (or `npm run test:agent-e2e`) starts a fake
OpenAI-compatible server and a real studio on port 3199, then drives the whole
agent over HTTP: create a reviewed session, verify it pauses with a diff, approve
it, check the file on disk, write without review, list/preview files and confirm
an escaping path is refused. A second studio (port 3200, no environment
variables) checks the settings API: empty start, invalid URL rejected, key
masked and persisted, agent answering through the saved server, and the reset
back to the studio model. 24 checks in total. It is the quickest way to know the
stack still works without a model.

## Transcripts and diffs

- Writes and edits report a compact diff (`--- file`, `- old`, `+ new`) in the
tool result, so the model and you can see exactly what changed. The UI colours
these lines green/red when a step is expanded.
- The last 10 transcripts are saved to `app/config/agent-sessions.json` and
reloaded when the studio starts. They come back idle — nothing re-runs — and
`--session <id>` / the UI can continue them. Deleting a session removes it from
the file too.

## File explorer

The **Files** button in the Code Agent header opens a read-only browser for the
session's workspace: folders first, hidden build folders (`node_modules`,
`.git`, `dist`, …), parent navigation, file sizes, and a text preview (200 KB
cap, binary files refused). **Ask the agent** turns the open file into a prefilled
question. The explorer uses the same sandbox as the tools — `..` and absolute
paths outside the workspace are rejected with a 400.

## HTTP API

The UI uses these routes; they are also usable from scripts:

```
GET    /api/agent/tools                    → workspace default + model status
GET    /api/agent/sessions                 → recent sessions
POST   /api/agent/sessions                 → { workspace?, autoApprove? }
GET    /api/agent/sessions/:id             → status, messages, tool steps
POST   /api/agent/sessions/:id/message     → { message } → 202, runs in background
POST   /api/agent/sessions/:id/stop        → stop after the current tool
POST   /api/agent/sessions/:id/reset       → clear transcript, keep session
DELETE /api/agent/sessions/:id             → forget the session
GET    /api/agent/sessions/:id/files?path= → folder listing for the explorer
GET    /api/agent/sessions/:id/file?path=  → text preview (200 KB, no binaries)
```

A message returns `202` immediately; poll the session while `status` is
`running`, then read `messages` (user / assistant / tool) and `steps` (tool,
input, result, ok, duration).

## Limits and known behaviour

- **The local model must be loaded.** The Code Agent is not a cloud service; if
  `/api/agent/tools` reports `llm.ready: false`, load a model first.
- **Small models are inconsistent.** A 3B model may emit malformed tool JSON,
  loop, or stop early. The parser accepts fenced `tool`/`json` blocks and bare
  JSON, and malformed calls become a tool result the model can recover from,
  but quality scales with the model.
- **Approval is per call, not per line.** The diff is a compact single hunk;
  for large rewrites the preview is truncated and only the first lines are shown.
- **No streaming tokens.** The transcript updates after each tool call, not per
  token.
- **Binary files, files over 512 KB and huge folders are skipped** by reads and
  searches; use `run_command` for those (e.g. `grep`, `python`) when enabled.
