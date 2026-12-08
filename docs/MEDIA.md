# Video Models, Sound & Agent Terminals

Everything added in **1.21.0**: real local text-to-video, soundtracks and sound
effects, the coding agents already installed on your computer with their own
terminals, and plugins you can install from the internet.

---

## 1. Real local video models

The Video tab used to have one "local" mode: animate a still image with Stable
Diffusion. That is a slideshow, not a video. The studio now runs the actual
open-weights video families through [`diffusers`](https://github.com/huggingface/diffusers)
and gives you the numbers you need before downloading 30 GB.

| Model | Weights | Min VRAM | Output | Speed |
|---|---|---|---|---|
| **AnimateDiff Lightning** | ~4 GB | 6 GB | 512×512 · 8 fps | very fast (4 steps) |
| **Wan 2.1 T2V 1.3B** | ~14 GB | 8 GB | 832×480 · 16 fps | slow |
| **Wan 2.2 TI2V 5B** | ~22 GB | 12 GB | 1280×704 · 24 fps | medium |
| **Wan 2.1 T2V 14B** | ~45 GB | 24 GB | 1280×720 · 16 fps | very slow |
| **LTX-Video 0.9.5** | ~9 GB | 12 GB | 768×512 · 24 fps | fast |
| **CogVideoX 2B / 5B** | ~5 / ~12 GB | 8 / 16 GB | 720×480 · 8 fps | medium / slow |
| **Stable Video Diffusion XT** | ~10 GB | 10 GB | 1024×576 · 25 fps | fast (image → video) |
| **HunyuanVideo** | ~30 GB | 30 GB | 1280×720 · 24 fps | very slow |
| **Mochi 1 (preview)** | ~25 GB | 30 GB | 848×480 · 30 fps | very slow |

Hosted models live in the same picker: **MiniMax Hailuo 02**, **MiniMax H3** and
**Wan 2.5** through a custom/DashScope endpoint.

### Requirements

* **Python 3.10+** with `torch`, `diffusers`, `transformers`, `accelerate`,
  `imageio[ffmpeg]` and `pillow` — installed in one click (below) or by hand:
  `pip install torch diffusers transformers accelerate imageio[ffmpeg] pillow`
* **ffmpeg** for MP4 output (and for muxing audio):
  * Windows: `winget install Gyan.FFmpeg`
  * macOS: `brew install ffmpeg`
  * Linux: `sudo apt install ffmpeg`
  * or drop a binary in `tools/ffmpeg/bin/ffmpeg(.exe)` — the studio checks there
    first, then `STUDIO_FFMPEG`, then `PATH`.
* A CUDA or Apple-silicon GPU for anything real. Without one the catalog says
  `cpu-only` instead of promising a render that would take hours.

### Installing the backend from the app

The panel is not a hint any more. **Install the video backend** builds a private
venv in `app/video-runtime`, streams `pip`'s output into the card and probes the
worker when it finishes:

```
POST /api/video/backend/install          # start (idempotent while running)
GET  /api/video/backend/install          # status, phase, %, pip log tail, packages
POST /api/video/backend/install/cancel   # stop it; starting again resumes
```

* **No GPU → CPU wheels.** Without VRAM the installer adds
  `--index-url https://download.pytorch.org/whl/cpu`, which is a ~200 MB torch
  instead of ~4 GB of CUDA libraries that could never run. With a GPU it takes
the default PyPI build.
* Nothing is installed system-wide, and `app/video-runtime` is git-ignored and
  outside the checkpoint: delete the folder to start clean.
* The probe prefers that venv over a system Python, so the same machine that had
  "torch missing" turns green without restarting anything.

### Flow

1. **Video Generator → Provider Settings → 🎬 Local video model.**
2. Pick a model. The panel shows resolution, steps, license and a plain-language
   **fit verdict** for your RAM/VRAM (great / ok / tight / too big).
3. **Download weights** — three files at a time from Hugging Face, with live
   progress and a **Stop** button. Stopping deletes the partial folder, so the
   next attempt is a clean download rather than a half-written diffusers repo.
   Gated repositories need you to accept the license and export `HF_TOKEN`;
   renamed orgs (a 307 redirect) are followed instead of failing.
4. Choose duration (clamped to the model limit), low-VRAM offload if needed, a
   soundtrack, then **Generate Video**. Progress appears in *Active Tasks*.

The worker (`scripts/video/diffusers_worker.py`) loads the right pipeline class,
enables VAE slicing/tiling and CPU offload when asked, renders, writes the PNG
frames and, when it can, the MP4. The server then encodes with ffmpeg (H.264,
`yuv420p`, `+faststart`) and muxes the soundtrack.

**Honest limits:** local generation needs the weights and a GPU; the studio
never fakes a render. Without ffmpeg it writes an animated GIF and a separate
WAV, and says so in the history entry.

### When there is no GPU at all: the offline motion renderer

`scripts/server/motion-render.cjs` draws video instead of generating it. It
needs no weights, no Python, no GPU and no network — a plain CPU renders a
5-second 640×360 clip in a few seconds.

* **Prompt → scene.** Keywords choose one of ten scenes: *ocean, sunset,
  mountains, forest, city, space, desert, rain, fire, abstract*. So "drone shot
  over the ocean at sunset" is water, a low sun and glitter; "neon city at
  night, cyberpunk" is a skyline with lit windows and light trails.
* **Mood modifiers.** *night* (darker sky, stars), *neon* (magenta/cyan grade),
  *winter* (cool grade plus snow), *autumn* (warm grade), *fog* (haze at the
  horizon).
* **What is drawn per frame:** sky gradient, drifting clouds, sun/moon/planet
  with glow and optional ring, nebula or flowing colour ribbons, stars, layered
  ridges/dunes/forest/city silhouettes with snow caps, water with reflected sky
  and sun glitter, rain, embers, snow, dust, birds, shooting stars, lightning,
  vignette and grain — all deterministic from the seed.
* **Output.** PNG frames → H.264 MP4 (`yuv420p`, `+faststart`) with an optional
  AAC soundtrack from the *Soundtrack* card, or an animated GIF when ffmpeg is
  not installed.

Where to use it:

* UI: **Video Generator → Provider Settings → 🎨 Offline motion renderer**, then
  seconds / fps / seed in the card below and **Generate Video**.
* HTTP: `POST /api/video/motion {prompt, seconds?, fps?, ratio?, seed?, speed?,
  soundtrack?}` (the task shows up in `/api/video/tasks` and the clip in
  `/api/video/history`); `GET /api/video/motion` lists the scenes;
  `GET /api/video/motion/preview?prompt=…&ratio=…&seed=…&at=0.45` returns one
  PNG frame of that clip, which is what the **Preview frame** button shows
  before a render.
* Jarvis: when no video model and no API key are configured, "génère une vidéo
  d'un chat sur la lune" starts this renderer instead of failing.
* Agent: `render_motion {prompt, seconds?, fps?, ratio?, seed?, soundtrack?}`
  (`media.video`).
* Video history: every clip now has a **Download** button next to Delete.

The history entry says **Motion renderer (offline)** — this is motion graphics,
not a diffusion model, and it is never described as one.

---

## 2. Soundtracks and sound effects

### Music beds (inside a video)

`scripts/server/video-render.cjs` synthesises a stereo 44.1 kHz bed offline:
8 styles (cinematic, epic, ambient, lo-fi, dark, tension, upbeat, playful), each
with its own tempo, chord progression, pad, bass, optional pulse and air layer,
then a soft limiter and fades. Choose it in the **Soundtrack** card:

* **Silent** — no audio track.
* **Generate a music bed** — pick a style; **Preview bed** renders a WAV first.
* **Use the newest Music Studio track** — muxes your own procedural track.

For hosted API clips the same soundtrack is muxed into the downloaded MP4 (video
stream copied, audio re-encoded as AAC).

### Sound-effect bank

20 effects, all synthesised (no model, no download): whoosh, riser, footsteps,
impact, explosion, laser, sci-fi hum, glitch, UI click, UI error, coin, alarm,
rain, thunder, wind, birds, city, engine, heartbeat, applause.

* UI: **Video Generator → Sound effects**, one button per effect with instant
  playback and a WAV download.
* HTTP: `GET /api/sound/effects`, `POST /api/sound/design {id, seconds?, seed?, gain?}`
* Agent tool: `generate_sound {effect}` or `generate_sound {style, seconds}`
  (needs the `media.audio` permission).

### Music tracks

Four styles (lo-fi, synthwave, ambient, chiptune) rendered offline with chords,
bass, drums and a lead, saved in `app/music` with a waveform, a MIDI export and
the audio tools of the Music Studio.

* UI: **Music Studio → Generate track**
* HTTP: `POST /api/music/generate {style, key, scale, tempo, bars, seed}`
* Agent tools (all need the `media.audio` permission):
  `generate_music {style, key, scale, tempo, bars, seed}` composes a track;
  `music_list {limit?}` lists the library with the ids to work on;
  `process_music {id, fadeInMs?, fadeOutMs?, gainDb?, speed?, lowpassHz?,
  highpassHz?, reverse?, loopSeconds?, trim?, normalize?}` applies the audio
  tools and returns a new copy, leaving the original untouched.
  `generate_sound` stays the effects and short beds tool, so the agent picks the
  right one.

---

## 3. Agent terminals for the CLIs you already have

**AI Agents → Installed on this computer** scans:

* your `PATH`
* `~/.local/bin`, `~/.bun/bin`, `~/.cargo/bin`, `~/go/bin`, `~/.npm-global/bin`
* `/opt/homebrew/bin`, `/usr/local/bin` (macOS/Linux)
* the studio's own `app/agents/bin` and its `node_modules/.bin`

and detects **Claude Code**, **Codex**, **Qwen Code**, **OpenCode**, **Aider**,
**Gemini CLI**, **Crush**, **Goose**, **Cursor Agent** and **GitHub Copilot CLI**
(including `.cmd`/`.exe`/`.bat` shims on Windows).

Each detected agent gets **Open terminal**, which starts a real session:

* on macOS/Linux the process runs under `script -qfc`, so it gets a **real
  pseudo-terminal** and full-screen TUIs work;
* the studio streams its output (polling `/api/cli-agents/sessions/:id`) and
  forwards what you type (`/input`);
* **Use local model** points OpenAI-compatible agents at your loaded llama.cpp
  server (`OPENAI_BASE_URL`, `QWEN_CODE_BASE_URL`, and the right `--model` /
  `--openai-api-base` flags for Aider/Qwen Code).

Missing agents show **Install**, which runs the vendor command inside the studio
folder (`npm_config_prefix=app/agents/bin`) and streams into the Agent Console.

**Limit:** a pipe-based terminal cannot redraw a full-screen TUI as crisply as a
native one. When an agent looks garbled, use **Terminal → OS terminal** to open
the same folder in your operating system's terminal.

### API

```
GET  /api/cli-agents                          # catalog + install state + sessions
POST /api/cli-agents/:id/install              # background install task
POST /api/cli-agents/:id/terminal             # {prompt?, useLocal?, cwd?} -> session
GET  /api/cli-agents/sessions                 # open sessions
GET  /api/cli-agents/sessions/:id?offset=N    # new output only (cursor)
POST /api/cli-agents/sessions/:id/input       # {data}
POST /api/cli-agents/sessions/:id/kill|close
```

---

## 4. The real computer

* `GET /api/system/info` — platform, home, cwd, studio root, shell, hostname,
  ffmpeg, Python, free disk space.
* `POST /api/system/open {target: "folder"|"terminal"|"url", value}` — opens the
  file manager, a native terminal window or an http(s) URL with the OS handler.
* The **Terminal** tab is a persistent shell on the host: `cd` anywhere, `export`,
  run installers. New buttons jump to **Home**, open **OS files** and **OS
  terminal**. State survives between commands because it is one long-lived shell,
  not one process per command.

---

## 5. Plugins that are actually plugins

`plugin.json` can now declare actions:

```json
{
  "key": "weather",
  "label": "Weather",
  "script": "run.cjs",
  "actions": [
    { "id": "forecast", "label": "Forecast", "description": "Today + 3 days" },
    { "id": "raw", "label": "Raw JSON", "command": "python3", "args": ["raw.py"] }
  ]
}
```

* **Install from the internet:** paste a git URL or `npm:<package>` in the
  Plugins tab. The studio clones the repository into `plugins/<slug>` (or npm
  installs it under `plugins/<slug>/node_modules`) and reloads the list.
* **Run an action:** each declared action gets a button. The action runs with a
  60 s timeout (configurable via the API), a JSON payload from the textarea, its
  cwd pinned to the plugin folder, and returns stdout/stderr/exit code/parsed
  JSON.
* **Agent tools:** every enabled plugin action is described as
  `plugin_<key>_<action>` in the plugin tool list, so agents can call them.

```
GET  /api/plugins                                  # includes actions
POST /api/plugins/install {source}
POST /api/plugins/:key/actions/:action/run {payload}
```

Archives (`.zip`, `.tar.gz`) are refused on purpose: unzip them yourself into
`plugins/` so nothing silently unpacks over your files.

---

## 6. Checks that were run

```
node --test scripts/tests/*.test.cjs        # 337 unit tests, 0 failures
node scripts/dev/control-e2e.cjs            # 43 checks against a live studio
node scripts/dev/media-e2e.cjs              # 43 checks: catalog, WAV, agents, plugins
node scripts/dev/video-local-e2e.cjs        # 21 checks: catalog, fit, probe, download, cancel
STUDIO_FFMPEG=/path/to/ffmpeg node scripts/dev/video-render-e2e.cjs
                                            # real H.264 + AAC MP4 verified with ffprobe
```

The render check was executed against a static **ffmpeg 7.0.2**, and confirmed
with `ffprobe`: video `h264` 320×180, audio `aac`, both 2.000 s, and a silent
render with no audio stream. `video-local-e2e.cjs` downloaded real weights from
Hugging Face (hundreds of MB of AnimateDiff/CogVideoX), stopped them mid-flight,
and confirmed the folder and every `.part` file were gone.

The one-click installer was run for real on Linux: it built
`app/video-runtime`, installed **torch 2.15.0+cpu** and **diffusers 0.43.0**, and
the worker then reported all ten pipelines importing
(`WanPipeline`, `WanImageToVideoPipeline`, `LTXPipeline`, `LTXImageToVideoPipeline`,
`CogVideoXPipeline`, `CogVideoXImageToVideoPipeline`, `HunyuanVideoPipeline`,
`MochiPipeline`, `StableVideoDiffusionPipeline`, `AnimateDiffPipeline`) on `cpu`.

What was **not** executed here: a full clip from a Wan/Hunyuan checkpoint (no
GPU in the test machine — the catalog says `cpu-only` instead of pretending),
and the Windows/macOS binaries.
