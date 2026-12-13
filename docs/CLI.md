# 🖥️ Portable bundle & command line

The release ships the studio in two flavours, both usable without installing
anything permanent:

| Flavour | File | Needs | Best for |
|---|---|---|---|
| Single executable | `dist-exe/PortableAIStudio-win-x64.exe` | nothing | Windows desktop, USB stick, double-click |
| Portable bundle | `dist-release/PortableAIStudio-<version>.tar.gz` | Node.js 18+ | Linux/macOS, servers, scripts, hacking on the code |

The bundle is **one `.tar.gz`** that contains the server, the prebuilt web UI,
the plugins, the docs, the Python tools and the `studio` launchers. Model
weights and GPU backends are still downloaded on demand.

## Get and run the bundle

```bash
tar -xzf PortableAIStudio-1.8.0.tar.gz
cd portable-ai-studio
./studio serve            # creates app/ here, opens http://localhost:1420
```

On Windows (PowerShell or cmd):

```bat
studio.cmd serve
```

`./studio` is a tiny shell launcher around
`node scripts/exe/entry.cjs`; on Windows `studio.cmd` does the same. Both print
a clear message if Node.js is missing.

## Commands

```
studio [command] [options]

serve        Start the studio (the default when no command is given)
status       Is a studio running, on which port?
models       List downloaded models, grouped by kind
update       check | apply | status — auto-update
agent        Run a coding task with the built-in Code Agent (needs a running studio)
version      Version, runtime and release link
where        The data folder this copy uses
help         Usage
```

Options:

| Option | Applies to | Meaning |
|---|---|---|
| `--port <n>` | serve, status | Force the port (default 1420, next free up to 1469) |
| `--profile <name>` | serve | Separate chats, settings and models for one user (`app/profiles/<name>/`) |
| `--no-browser` | serve | Do not open a browser (also `STUDIO_NO_BROWSER=1`) |
| `--json` | status, models, version, where, update | Machine-readable output |
| `--kind image\|text\|speech\|tts\|openvino` | models | Filter by model kind |
| `--workspace <dir>` | agent | Folder the agent may edit (default: the studio folder) |
| `--allow-commands` | agent | Let the agent run shell commands in that folder |
| `--session <id>` | agent | Continue an existing session |
| `--timeout <seconds>` | agent | Time limit, default 600 |
| `--list` | agent | List agent sessions and exit |
| `--review` | agent | Ask before each write/edit/command (interactive terminal) |
| `--yes` | agent | Approve reviewed changes automatically (no prompt) |

Examples:

```bash
# Headless server on a NAS, data on the USB stick
STUDIO_ROOT=/media/usb/studio ./studio serve --port 8080 --no-browser

# Script that waits for the studio
./studio status --json | jq -r .url

# How much space do the models take?
./studio models --json | jq '[.models[].bytes] | add'

# Only the GGUF text models
./studio models --kind text

# Two people share the same USB key without sharing anything
./studio serve --profile alice --port 1420 --no-browser
./studio serve --profile bob   --port 1421 --no-browser
```

## Two users on one stick

`--profile <name>` (or `STUDIO_PROFILE=<name>`) gives one person a private
folder: `app/profiles/<name>/config`, `chat-history`, `llm-models` and `models`.
The other profile cannot list or open those conversations, settings or models.
Without a profile the studio keeps the classic shared folders (`app/config`,
`app/chat-history`, `app/llm-models`), so an existing stick still works.

Run one studio per profile at the same time, on different ports. The profile
name accepts 1–32 letters, numbers, dashes or underscores. `GET /api/profile`
shows the active profile. Profiles can also be created, renamed, deleted and
switched from **Settings → Profiles & users**: switching stops the loaded
models, moves the paths and reloads the page, with no server restart.

`studio status` exits with code `1` when nothing is running, and `studio` exits
with code `2` for an unknown command, so it is safe in scripts.

## Code agent from the terminal

The built-in **Code Agent** is normally used from the *Code Agent* tab, but the
same session can be driven from a terminal. It talks to the running studio, so
start one first and load a text model in Model Manager; otherwise the command
exits with a clear message.

```bash
./studio serve --no-browser &          # or the desktop app
./studio agent --list                  # sessions kept in this data folder
./studio agent "explain the scripts/exe folder"
./studio agent --workspace /path/to/project --allow-commands \
  "run the tests and fix what fails"
```

With `--review`, each write, edit or command stops and shows its diff, then asks:

```
Apply this change? [y]es / [n]o / [a]lways / [q]uit:
```

`a` allows the rest of the session, `q` stops without applying. Without a TTY
(or with `--yes`) there is no prompt: `--yes` approves everything, otherwise the
diff is printed and the command exits 1 with the session id.

Each tool call is printed as it happens, followed by the agent's final answer:

```
Workspace: /path/to/project
Model    : qwen2.5-coder-7b-instruct-q4_k_m.gguf
Session  : agent-mx1k2-abc123

[1] list_files ✓ 3ms — src/
[2] read_file ✓ 1ms — 412: export async function…
[3] run_command ✓ 2410ms — exit 0 in 2398 ms

Done — 3 tool calls.
```

Exit codes: `0` the agent finished, `1` no model / no studio / error / timeout,
`2` usage error. `--json` prints the whole session (messages and tool steps)
instead of the live trace, which is handy in scripts:

```bash
./studio agent --json "list the TODOs" | python3 -m json.tool
```

Sessions are saved to `app/config/agent-sessions.json` (last 10 transcripts),
so `--session <id>` can continue one after a restart of the studio or the CLI.

If several copies of the studio are running, `agent` prefers the one serving
this data folder and skips builds that predate the agent (`1.7+`); if it only
finds an older one it says so instead of failing with an API error. Point
`--port <n>` at a specific copy to choose it yourself.

## Data folder

Everything the studio writes lives under one folder:

```
portable-ai-studio/            ← the extracted bundle (or the folder holding the .exe)
└── app/
    ├── models/                image checkpoints
    ├── llm-models/            GGUF text models
    ├── speech-models/         Whisper models
    ├── tts-models/            Kokoro voices
    ├── outputs/               generated images
    ├── videos/  transcriptions/  tts-outputs/
    ├── chat-history/  config/
    └── updates/               staged auto-updates
```

`STUDIO_ROOT` overrides the folder (useful when the program folder is
read-only). Without it, a read-only location falls back to
`%APPDATA%\Portable-AI-Studio` on Windows,
`~/Library/Application Support/Portable-AI-Studio` on macOS and
`~/.local/share/Portable-AI-Studio` on Linux.

## Auto-update

All three entry points can update the studio:

- **UI** — Settings → **Updates & Version** → *Check for updates* →
  *Download & install* → restart.
- **CLI** — `studio update check`, then `studio update apply`.
- **API** — `GET /api/update/check`, `POST /api/update/apply`,
  `GET /api/update/status`.

How it works:

1. The studio asks GitHub for the latest release and compares versions
   (`1.10.0` is newer than `1.9.9`, not the other way round).
2. `apply` downloads the release artifact matching the runtime:
   - **portable bundle** → `PortableAIStudio-<version>.tar.gz`;
   - **Windows executable** → `PortableAIStudio-win-x64.exe`;
   - **Linux executable** → `PortableAIStudio-linux-x64` (when the release has
     a CI-built asset).
   Assets attached to the release by the `Release artifacts` workflow are used
   first; without them the updater falls back to the copy committed on the tag
   (which only exists for the Windows executable and the bundle).
   Everything is verified before staging: the archive must contain the server,
   the launcher and the built UI; the executable must be a PE/ELF file of at
   least 5 MB.
3. The update is staged in `app/updates/<version>/` with a `pending.json`
   marker. Nothing is replaced yet.
4. On the next start the launcher installs it:
   - the bundle update replaces **program files only** (`scripts/`, `app/dist/`,
     `docs/`, `plugins/`, `tools/`, `package.json`, launchers). Models,
     outputs, chats, settings and downloaded backends are never touched. The
     launcher then re-execs itself once so the new code is what runs — no second
     manual restart needed (from 1.6.2 onward; an update applied by 1.6.0 or
     1.6.1 still needs one extra start before the new version is active);
   - the Windows executable update swaps the binary after the studio exits and
     restarts it.

A Linux single executable can update itself when the release carries the
`PortableAIStudio-linux-x64` asset (the release workflow builds and attaches
it). macOS executables and releases without attached assets get a clear pointer
to the portable `.tar.gz` (`studio serve` runs it with Node.js).

Nothing is downloaded without an explicit check + install (or
`studio update apply`); there is no background polling that changes files on
its own. The GitHub check is cached for 5 minutes.

### Troubleshooting updates

| Symptom | Cause / fix |
|---|---|
| `Could not check for updates: … HTTP 403` | GitHub rate limit or no network. Retry later; the check is read-only. |
| `This build cannot install updates automatically` | Linux/macOS single executable — download the `.tar.gz`. |
| Update staged but version unchanged | Restart the studio: staged updates install at startup. |
| `script is not a valid .tar.gz` | The download was truncated or intercepted; run `studio update apply` again. |
| Asset download answers `404` | The release has no attached artifacts yet; the workflow runs when the release is published. Retry after it finishes, or download the bundle from the release page. |

## Python helpers

Two dependency-free scripts complement the CLI (Python 3.9+):

```bash
# Inventory: models, media, backends, free space (human or JSON)
python3 tools/python/studio_report.py
python3 tools/python/studio_report.py --root /media/usb/studio --json

# Resumable Hugging Face download (survives an interruption)
python3 tools/python/hf_download.py \
  https://huggingface.co/mradermacher/Qwen2.5-7B-Instruct-abliterated-GGUF/resolve/main/Qwen2.5-7B-Instruct-abliterated.Q4_K_M.gguf \
  --dest app/llm-models
```

`hf_download.py` writes to `<file>.part` and resumes with an HTTP `Range`
request; set `HF_TOKEN` only for gated repositories (the token is never written
to disk).

## Building the bundle yourself

```bash
npm run build:release                 # builds the frontend, then the archive
npm run build:release -- --skip-build  # reuse app/dist
```

Output: `dist-release/PortableAIStudio-<version>.tar.gz`, validated before it
is reported as built (required files present, entry count sane, archive
readable). The script prints the SHA-256 of the archive.

On GitHub, `.github/workflows/release.yml` runs the same commands for every
published release, builds both executables, writes `SHA256SUMS.txt` and attaches
the files to the release — so users can either download a single `.tar.gz` or let
the studio update itself.
