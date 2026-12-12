# Control Center, Auto Model Pilot, Setup & Migration

The Control Center is the page that keeps the studio running itself: which model
is loaded, what the agent is allowed to touch, the first-run setup, and moving
everything to another USB stick. Jarvis is the same engine with a voice/text
front end.

Open it from the sidebar (**Control Center**), the command palette
(`Ctrl/Cmd+K` → "control"), or with `Ctrl/Cmd+J` for Jarvis.

---

## 1. Auto model pilot

Every downloaded model is described from its filename, then scored against the
hardware and the task. Nothing is loaded blindly.

### What a model is

`scripts/server/orchestrator.cjs` classifies each file:

| Field | Example | Notes |
| --- | --- | --- |
| `kind` | `text`, `image`, `audio`, `embedding`, `auxiliary` | `.gguf` in `app/llm-models` is text, `.gguf` in `app/models` is image; `mmproj`/VAE/CLIP files are auxiliary and never loaded alone |
| `family` | Qwen, Llama, Gemma, Mistral, DeepSeek, FLUX, SDXL… | drives the icon and the tint in the UI |
| `params` | `7` for `...-7B-...` | MoE totals (`8x7b` → 56B) are handled |
| `quant` | `Q4_K_M` | used for the size/quality score |
| `vision` | `true` for VL/LLaVA/minicpm-v models | only vision models may take a vision task |
| `footprintGb` | model + KV cache + runtime buffers | what actually has to fit in RAM/VRAM |

### Does it fit?

```
GPU   footprint ≤ 88% of VRAM     → fast
RAM   footprint ≤ 70% of RAM      → usable on CPU
tight footprint ≤ 95% of RAM      → loads, but slow
no    anything larger             → never recommended
```

### How the model is chosen

`rankModels(models, task, hardware)` scores 0–100 and explains the score:

- **+30** fits VRAM, **+16** runs on CPU, **−18** tight, **−45** too large
- quantization quality (`q5_k`/`q6_k`/`q8_0` above `q4_0`, `q2/q3` penalised)
- parameter count against the task's ideal range
- task keywords, plus a **+10** bonus for code-tuned models on the agent task
- **+25** if it is already loaded, so a running model is never reloaded for nothing

If the model cannot read images, a vision task scores 0 regardless of size.
Ties break on the smaller footprint (faster load).

### Tasks

| Task | Models | Intent |
| --- | --- | --- |
| `agent` | text | coding agent, tool calls |
| `chat` | text | conversation, writing |
| `vision` | text + projector | describe and reason about images |
| `image` | diffusion | text-to-image |
| `video` | diffusion | animated frames |
| `embedding` | embedding | search / retrieval |

### API

```http
GET  /api/orchestrator/state
POST /api/orchestrator/auto      {"task":"agent","force":false}
POST /api/orchestrator/load      {"model":"Qwen2.5-Coder-7B-Instruct-Q4_K_M.gguf"}
POST /api/orchestrator/unload    {"kind":"text" | "image" | "all"}
```

`/state` returns hardware, live runtime, every model with its verdict, a
recommendation per task, the current permissions and the setup suggestions.

---

## 2. Agent permissions

The Code Agent and Jarvis can only use capabilities the user granted. Grants are
stored in `app/config/agent-permissions.json`.

| Capability | Default | What it allows |
| --- | --- | --- |
| `models.list` | on | see the model library and hardware fit |
| `models.load` | on | load a model (starts llama.cpp or the image backend) |
| `models.unload` | on | stop a backend to free RAM/VRAM |
| `models.auto` | on | let the agent pick and load the best model |
| `models.download` | **off** | fetch new weights (bandwidth + disk) |
| `media.image` | **off** | render images |
| `media.video` | **off** | render videos (local frames or a configured API) |
| `media.audio` | **off** | speech synthesis and music |
| `files.write` | **off** | create or modify files in the workspace |
| `shell.run` | **off** | run shell commands |
| `network.fetch` | on | fetch pages and search the web |
| `usb.migrate` | **off** | copy the studio to another drive |

Rules:

- a denied tool returns `Permission denied: the "<capability>" capability ...`
  to the model as a tool result — it never crashes a run;
- the agent system prompt lists exactly what is granted, so the model does not
  retry a forbidden tool;
- risky tools (`write_file`, `edit_file`, `run_command`, model loads,
  downloads, media generation, migration) can additionally pause for approval
  when **Review changes** is enabled.

Change them in **Control Center → Agent permissions**, in **Code Agent →
Permissions**, or with a command (`autorise les vidéos`, `revoke shell access`).

```http
GET  /api/orchestrator/permissions
POST /api/orchestrator/permissions   {"permissions":["models.load","media.video"],"mode":"replace"}
POST /api/agent/sessions/:id/permissions {"permissions":{"media.video":true},"mode":"merge"}
```

`media.*` and `*` wildcards are expanded server-side; unknown ids are dropped.

---

## 3. Setup wizard

Opens from the Control Center or `Ctrl/Cmd+K` → "Setup wizard" (flag in
`app/config/setup.json`). A fresh stick lands on the three-step first-chat panel
instead; the wizard stays the place for hardware suggestions and permissions.

1. **Welcome** — hardware, installed components, repository link.
2. **Language** — the interface, chat suggestions and voice language.
3. **Models** — curated suggestions that fit this machine, one-click download.
4. **Permissions** — the opt-in capabilities, with their risk level.
5. **Ready** — a checklist that stays available in the Control Center.

Suggestions live in `scripts/server/orchestrator.cjs` (`SUGGESTIONS`) with
known-good Hugging Face links, file sizes and a minimum RAM. Models that cannot
fit are shown as disabled instead of being offered.

```http
GET  /api/setup/wizard
POST /api/setup/wizard/complete  {"step":"done"}
POST /api/setup/wizard/reset
POST /api/setup/wizard/download  {"id":"qwen25-coder-7b"}
```

Downloads reuse the Model Manager pipeline: one at a time, progress in the
Model Manager, no partial files kept on failure.

---

## 4. Move to another USB stick

`scripts/server/migrate.cjs` copies the studio's data (and optionally models) to
another drive, preserving the folder layout so the new stick works as soon as
the program is copied onto it.

| Scope | Contents |
| --- | --- |
| `data` | `app/config`, `app/chat-history`, `app/coach`, `app/outputs`, `app/videos`, `app/music`, `app/transcriptions`, `app/tts-outputs`, `app/agent` |
| `skills` | `skills/` (built-in playbooks and custom skills) |
| `models` | `app/models`, `app/llm-models`, `app/speech-models`, `app/tts-models` |

Safety rules:

- **The source is never modified or deleted.** This is a copy, not a move.
- The destination can never be inside the studio folder (no recursion).
- Every write is checked to stay inside the destination.
- Free space is checked before starting; a shortfall is reported, not ignored.
- A manifest (`studio-migration.json`) is written with per-area file counts and
  sizes, and **Verify** re-walks the destination instead of trusting the copy.
- A cancelled copy is reported as *partial*, never as complete.

```http
GET  /api/migrate/plan?target=E%3A%5CStudio&scopes=data,skills
POST /api/migrate/start   {"target":"E:\\Studio","scopes":["data","skills"]}
POST /api/migrate/start   {"target":"E:\\Studio","dryRun":true}
GET  /api/migrate/status
POST /api/migrate/cancel
POST /api/migrate/verify  {"target":"E:\\Studio"}
```

The studio program itself is not copied (the running executable may be locked);
copy the folder with your file manager, then start it on the new stick. Models
are optional because they are the slowest part of a migration.

---

## 5. Jarvis

A floating panel (bottom-right orb, `Ctrl/Cmd+J`) with live counters and a
command line. It accepts French and English, typed or spoken (Web Speech API
when the browser provides it).

| Command | Action |
| --- | --- |
| `statut` / `status` | loaded models, hardware, counts |
| `liste les modèles` / `list models` | the library with sizes |
| `charge le meilleur modèle pour du code` / `load the best model for code` | auto-pick and load |
| `charge qwen coder` / `load qwen coder` | load a specific model (fuzzy match) |
| `décharge la mémoire` / `unload memory` | free RAM/VRAM (text, image or all) |
| `génère une vidéo d'un chat sur la lune` / `generate a video of …` | start a video task |
| `quel modèle pour du code ?` / `which model for code?` | recommendation only |
| `autorise les vidéos` / `revoke shell access` | grant/revoke a permission |
| `migre vers E:\Studio` / `migrate to /media/usb/Studio` | start a migration |
| `ouvre le setup` / `open setup` | open the wizard |
| `ouvre le model manager` / `open the model manager` | switch tab |
| `aide` / `help` | command list |

Every action goes through the same permission checks as the agent:
`generate a video` without `media.video` answers with the exact permission to
enable instead of failing silently.

```http
GET  /api/jarvis/status
POST /api/jarvis/command  {"text":"statut"}
```

Jarvis does not spend money, place orders or touch accounts. It drives the local
studio only.

---

## 6. Agent tools added by the Control Center

| Tool | Capability | Purpose |
| --- | --- | --- |
| `studio_status` | `models.list` | hardware, runtime, counts, running video tasks |
| `models_list` | `models.list` | every model with family, quant, fit, loaded |
| `model_recommend` | `models.list` | best model for a task, read-only |
| `model_auto` | `models.auto` | pick and load the best model for a task |
| `model_load` | `models.load` | load a specific file |
| `model_unload` | `models.unload` | free text/image/all memory |
| `generate_video` | `media.video` | render a video and return its file |
| `download_model` | `models.download` | download a suggested model or URL |
| `migrate_studio` | `usb.migrate` | copy the studio to another drive |

`generate_video`, `download_model`, `migrate_studio` and `model_load` are
reviewed tools: with **Review changes** on, they wait for approval and show a
preview first.

---

## 7. Verification

```bash
node --test scripts/tests/*.test.cjs          # 198 unit tests (37 new)
node scripts/dev/control-e2e.cjs              # 37 checks on a real server
```

The e2e run boots a throwaway studio with small fake model files and checks the
orchestrator state, ranking, permissions (including a real 403), setup
completion, Jarvis in both languages, a full migration with verification, the
agent tool catalog and per-session permissions. It needs no backend, GPU or
network.
