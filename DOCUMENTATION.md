# 📘 Uncensored AI Studio — Complete Documentation

**Author:** camzzz  
**License:** MIT  
**Platforms:** Windows, Linux, macOS (Apple Silicon)  
**Architecture:** React + Vite frontend, Node.js backend, llama.cpp / stable-diffusion.cpp / whisper.cpp / Kokoro-ONNX engines

This document is the complete reference for the studio. For a step-by-step tutorial see [docs/TUTORIAL.md](docs/TUTORIAL.md), for errors and fixes see [docs/TROUBLESHOOTING.md](docs/TROUBLESHOOTING.md), and for the model catalog see [docs/MODELS.md](docs/MODELS.md).

---

## 1. What Is It?

A **100% offline, zero-install, portable AI studio** that fits on a USB stick. It runs entirely on your own hardware — no subscriptions, no accounts, no censorship, no telemetry. It bundles four local AI engines plus a plugin ecosystem into one web interface served from `http://localhost:1420`.

| Engine | Purpose | Backend |
|---|---|---|
| 🎨 Image Generation | Text-to-image, img2img | stable-diffusion.cpp (CUDA/Vulkan/ROCm/Metal/CPU/NPU) |
| 💬 Text Chat | Private LLM conversations | llama.cpp (GGUF models) |
| 🎙️ Speech-to-Text | Voice transcription | whisper.cpp |
| 🗣️ Text-to-Speech | Natural voice output | Kokoro-82M ONNX via kokoro-js |
| 🤖 AI Agents | Local coding agents | Qwen Code / Aider / OpenCode / Claude Code / Codex |
| 🎬 Video | Text-to-video (cloud API) | MiniMax H3 / OpenAI-compatible endpoints |

---

## 2. Project Layout

```
Uncensored-AI-Studio/
├── windows.bat / linux.sh / mac.sh   # Platform launchers (setup + start)
├── app/
│   ├── dist/                          # Built frontend (served by the server)
│   ├── frontend/                      # React source (Vite)
│   │   └── src/
│   │       ├── App.jsx                # Tab router, global state
│   │       ├── main.jsx               # React entry
│   │       ├── services/api.js        # All backend API calls
│   │       └── components/            # One component per workspace/tab
│   ├── models/                        # Image models (.safetensors)
│   ├── llm-models/                    # Text models (.gguf)
│   ├── speech-models/                 # Whisper models (.bin)
│   ├── tts-models/                    # Kokoro markers (.json)
│   ├── backend/                       # stable-diffusion.cpp binaries
│   ├── llm-backend/                   # llama.cpp binaries
│   ├── speech-backend/                # whisper.cpp binaries
│   ├── tts-runtime/                   # Node + kokoro-js runtime
│   ├── agents/                        # npm-installed CLI agents
│   ├── outputs/                       # Generated images
│   ├── videos/                        # Generated videos
│   ├── tts-outputs/                   # Generated speech WAVs
│   ├── chat-history/                  # Saved conversations (JSON)
│   ├── config/                        # plugins.json, video-config.json…
│   └── cache/ / tts-cache/            # Caches
├── scripts/
│   ├── server/serve.cjs               # THE server (routes, engines, plugins)
│   ├── setup/                         # One-time setup scripts per component
│   ├── workers/                       # Helper workers (TTS, NPU…)
│   ├── search/                        # Web search providers
│   ├── reset/                         # Reset utilities
│   └── preflight-check.sh             # USB drive pre-flight check
└── docs/                              # TUTORIAL, TROUBLESHOOTING, MODELS
```

---

## 3. How the Server Works

`scripts/server/serve.cjs` is a single-file Node HTTP server. It:

1. **Serves the static frontend** from `app/dist/` on `http://localhost:1420`. It listens on `127.0.0.1` by default; **Settings → Phone & Network Access** can bind it to `0.0.0.0` behind a 6-digit code.
2. **Manages backend processes** — spawns/kills stable-diffusion.cpp, llama.cpp (llama-server), whisper.cpp, and the Kokoro worker with correct flags.
3. **Provides ~60 REST endpoints** — see section 5.
4. **Auto-detects hardware** (CUDA, ROCm, Vulkan, Metal, OpenVINO NPU, Apple NPU) and picks the right backend binary.
5. **Stores user state** in `app/config/` (JSON files): plugin toggles, video API key, model load history.
6. **Prints a startup banner** with the local URL, and the Wi-Fi URL plus access code only while phone access is on.

---

## 4. The Workspaces (UI Tabs)

### 🎨 Image Generation
- Select a model (curated library + uncensored group + OpenVINO/CoreML), download with progress, load, and generate.
- Supports resolution, steps, CFG, negative prompt, img2img.
- Outputs saved to `app/outputs/` with metadata JSON.

### 💬 Text Chat
- Load any GGUF model, chat with streaming tokens, DeepThink reasoning, attachments (images + documents).
- **Web search toggle** — model answers with live DuckDuckGo sources.
- **Voice chat** — mic button (10+ languages), spoken replies (Talk mode).
- Conversations persist in `app/chat-history/` and the sidebar history.
- **Copy & export** — a **Copy** button under every message, and **Export .md** downloads the whole conversation with roles, code blocks, thinking and sources.

### 🎙️ Speech-to-Text
- Record or upload audio → Whisper transcription.
- Language selection, translation to English, model + backend choice.

### 🗣️ Text-to-Speech
- 50+ Kokoro voices across 9 languages (en-us, en-gb, fr-fr, es, it, pt, ja, zh, ko, hi).
- Speed control, WAV download, output history.
- **System-voice buttons** (🔊 FR, EN, ES, DE, IT, PT, JA, ZH) for instant browser voices.
- The TTS model pre-warms at server start so the first generation is fast.

### 🤖 AI Agents (CLI)
- Catalog: Qwen Code, Aider, OpenCode, Claude Code, Codex.
- Install commands shown per agent; once installed the web UI can run them with a prompt and stream output to a console.

### 🎬 Video Generator
Three providers, switchable in the Video tab settings:
- **Local (offline, no API key)** — `provider: "local"` generates N animated frames (2–48) with the installed Stable Diffusion backend by walking the seed, encodes them into an **animated GIF** (`app/videos/*.gif`), and serves them via `/videos/*` with range support. Requires an image model loaded in the Image Generation tab.
- **MiniMax H3** — cloud text-to-video (also image-to-video / reference-to-video) at 768P / 2K. API key stored locally and **masked** in every response.
- **Custom / Generic** — any OpenAI-compatible endpoint that accepts a model + prompt payload.
- Task tracking (polling) + saved videos in `app/videos/` (MP4 for cloud, GIF for local).

### 📦 Install & History
- Component install status (Node, SD, llama, whisper, Kokoro).
- Model counts + free disk space.
- **Model load history** — every model loaded, with timestamps.

### 🧩 Plugins (33-plugin library)
All 30 toggles are saved to `app/config/plugins.json`. They are grouped into 5 categories
in the Plugins tab; disabling a gated plugin hides its feature from the interface.

**Generation** — `uncensoredLibrary` (uncensored text & image models in Model Manager), `imageGeneration` (Image tab), `img2img` (image-to-image / inpainting), `videoGeneration` (Video tab), `gifFrames` (local animated GIF provider), `ttsSpeech` (Text-to-Speech tab).

**Conversation & Agents** — `textChat` (Text Chat tab), `deepThink` (DeepThink reasoning button), `webSearch` (Web button in chat), `voiceChat` (mic + spoken replies), `agents` (AI Agents tab), `agentTasks` (agent task console).

**Internet & Models** — `externalApis` (web search + external API access), `hfImport` (smart HF URL import), `hfSearch` (Hugging Face search box), `modelDownloader` (direct GGUF downloads with progress).

**Hardware & Backends** — `openvino` (OpenVINO NPU models), `coreml` (CoreML models on Mac), `lanAccess` (phone access after the opt-in code), `systemVoices` (browser system-voice TTS buttons), `speechRecognition` (Speech tab).

**Interface & UX** — `appearance` (theme switcher), `multiLanguage` (FR/EN/ES UI + models), `desktopLauncher` (desktop shortcut creator), `backup` (backup/restore), `modelHistory` (Recently Loaded Models in Install), `chatHistory`, `speechHistory`, `ttsHistory` (sidebar history panels), `videoHistory` (Video history list).

### ⚙️ Settings
- Hardware acceleration preferences, performance constraints, theme (light/dark/high-contrast/AMOLED), font size, diagnostics, cleanup.

---

## 5. REST API Reference (all under `/api`)

### Backends
| Endpoint | Method | Purpose |
|---|---|---|
| `/api/backend/status`, `/api/backend/start`, `/api/backend/stop` | GET/POST | Image backend lifecycle |
| `/api/restart-backend` | POST | Reload image model |
| `/api/llm/status`, `/api/llm/start`, `/api/llm/stop`, `/api/llm/chat` | — | Text backend + streaming chat |
| `/api/speech/status`, `/api/speech/start`, `/api/speech/stop`, `/api/speech/transcribe` | — | Speech backend |
| `/api/tts/status`, `/api/tts/start`, `/api/tts/stop`, `/api/tts/speak`, `/api/tts/prewarm` | — | TTS runtime |

### Models
| Endpoint | Purpose |
|---|---|
| `/api/models`, `/api/llm/models`, `/api/speech/models`, `/api/tts/models` | List local models |
| `/api/llm/download-model`, `/api/speech/download-model`, `/api/tts/download-model` | Download from URL |
| `/api/llm/import-model`, `/api/llm/delete-model` (and speech/tts) | Import / delete |
| `/api/hf-import`, `/api/hf-import/tasks` | Smart Hugging Face URL import (auto-type detection) |
| `/api/search` (HF model search) | Hugging Face catalog search |

### Features
| Endpoint | Purpose |
|---|---|
| `/api/agents`, `/api/agents/run`, `/api/agents/tasks` | CLI agent catalog, run, console |
| `/api/video/config`, `/api/video/generate`, `/api/video/tasks`, `/api/video/history`, `/api/video/delete` | Video generation |
| `/api/plugins` | Plugin registry GET/POST |
| `/api/setup/status` | Component install status |
| `/api/history/models` | Model load history |
| `/api/launcher` | Create desktop launcher |
| `/api/web-search`, `/api/web-search/config` | Web search (DuckDuckGo) |
| `/api/health`, `/api/diagnostics`, `/api/cleanup-candidates`, `/api/hardware-specs`, `/api/telemetry`, `/api/backend-options` | System |
| `/api/generated-outputs` (list/save/delete) | Image gallery |
| `/api/llm/conversations`, `/api/llm/save-conversation`, `/api/llm/delete-conversation` | Chat history |
| `/api/speech/transcriptions`, `/api/tts/outputs` (list/delete) | History |

Static files: `/images/*` (outputs), `/videos/*` (range-enabled MP4/GIF), `/tts-outputs/*` (WAV), `/llm-conversations/*`.

---

## 6. Plugins & Configuration Files

| File | Contents |
|---|---|
| `app/config/plugins.json` | `{ "uncensoredLibrary": {"enabled": true}, … }` |
| `app/config/video-config.json` | Video provider, masked API key, model, resolution |
| `app/config/model-history.json` | Last 100 model loads |
| `app/config/llm-settings.json` | Text model settings per file |
| `app/config/speech-settings.json` | Whisper settings |

The video API key is **never returned in full** — the server masks it (`••••` + last 4) in every response.

---

## 7. Model Management

### Curated libraries
- **Recommended text:** Qwen2.5 Coder (0.5B/7B), SmolLM2 1.7B, Llama 3 8B, Mistral 7B, Phi 3.
- **Uncensored text:** Gemma 2 2B Abliterated, Gemma 4 Heretic, Qwen 3.5 9B Aggressive, NemoMix Unleashed 12B, Dolphin 8B, Mistral v0.3, Llama 3.2 3B, Phi 3.5.
- **Image:** Juggernaut XL, DreamShaper XL/8, CyberRealistic, RevAnimated + **uncensored Pony Diffusion V6 XL**.
- **Speech:** Whisper English + Multilingual (tiny/base/small).
- **TTS:** Kokoro ONNX Q8/FP32.

### Smart Hugging Face import
Paste a Hugging Face **model-page link** (`https://huggingface.co/<org>/<repo>`) or a direct `.../resolve/main/<file>` file link in the Model Manager. The server:
1. For a page link, resolves it against the Hugging Face API to the best single-file weights (prefers a Quants for `.gguf`, an SDXL/1.5 checkpoint for images) — no need to find the exact file.
2. Classifies the type by extension: `.gguf` → text, `.safetensors` → image, `.bin` → speech.
3. Downloads it into the correct folder with progress (text vision models auto-download their mmproj companion).
4. Records it in the model history.

Only `huggingface.co` URLs are auto-resolved (other hosts use the plain download box).

### Parallel batch downloads
Tick several models in the library and press **Download selected**. Image and text models stream **in parallel** (up to 3 at a time); the server exposes a per-file progress batch endpoint (`/api/models/batch`, `/api/models/batch/progress`, `/api/models/batch/cancel`) so the next queued file starts the moment a slot frees up. Speech/TTS models stay sequential.

---

## 8. AI Agents — Deep Dive

The Agents tab lists 5 agents. Install commands:

```bash
# Qwen Code (local-friendly)
npm install -g @qwen-code/qwen-code --prefix "E:\Uncensored-Local-Studio-main\app\agents\bin"

# Aider (local-friendly, works with llama-server)
pip install aider-chat
aider --openai-api-base http://127.0.0.1:10086/v1 --openai-api-key local

# OpenCode
npm install -g opencode-ai --prefix "E:\Uncensored-Local-Studio-main\app\agents\bin"

# Claude Code (needs Anthropic key)
npm install -g @anthropic-ai/claude-code --prefix "E:\Uncensored-Local-Studio-main\app\agents\bin"

# Codex (needs OpenAI key)
npm install -g @openai/codex --prefix "E:\Uncensored-Local-Studio-main\app\agents\bin"
```

After install, press **Refresh** in the tab, then run with a prompt. Output streams into the web console (updates every 2s). Tasks persist 10 minutes after finishing. Agent working directories are constrained to the project root for safety.

---

## 9. Voice Chat — How It Works

1. **Input:** browser `SpeechRecognition` (Web Speech API) transcribes your mic in the selected language (FR, EN, ES, DE, IT, PT, JA, ZH, KO, HI).
2. **Reasoning:** the text is sent to the loaded local LLM.
3. **Output:** when **Talk** mode is on, the reply is read aloud with the browser's speech synthesis in the same language.

For best results, load a **Whisper Multilingual** model if you want offline STT of the same conversation (the Speech tab has the recording UI).

---

## 10. TTS — Languages & Voices

Kokoro ships 50+ voice style files. The server registers all of them:

| Language | Recommended voice |
|---|---|
| English (US) | af_heart (Female) |
| English (UK) | bf_emma |
| **Français** | **ff_siwis** |
| Español | ef_dora |
| Italiano | if_sara |
| Português | pf_dora |
| 日本語 | jf_alpha |
| 中文 | zf_xiaobei |
| 한국어 | kf_alpha |
| हिन्दी | hf_alpha |

The kokoro-js package only registers English voices out of the box, so the studio ships a **patch script** (`scripts/setup/patch-kokoro-voices.mjs`) that rewrites the runtime's voice registry to accept every shipped voice. It runs automatically during TTS setup and is re-applied (idempotently) on every generation, so multilingual voices work even on fresh installs. The **system-voice buttons** give you additional languages (German, etc.) instantly using your OS voices.

---

## 11. Video Generation — API Details

- **Provider:** MiniMax (`https://api.minimax.io/v2/video_generation`, model `MiniMax-H3`).
- **Custom provider:** any OpenAI-compatible `POST {base}/v2/video_generation` endpoint.
- **Flow:** generate → poll `/v2/query/video_generation/{task_id}` until done → download MP4 into `app/videos/`.
- **Settings:** model, resolution (768P/1080P), duration (5-10s), aspect ratio.
- **Security:** the API key is stored in `app/config/video-config.json` and masked on the network. Sending an empty key keeps the existing one.

---

## 12. Web Search

The **External APIs & Internet** plugin enables web search. Text Chat shows a **Web** toggle; when active, the LLM request includes a DuckDuckGo search and the reply lists sources below the answer (`webSources`). No API key required.

---

## 13. Performance & Hardware

The studio auto-selects the best backend:
- **NVIDIA:** CUDA
- **AMD:** ROCm (Linux) / HIP
- **Intel / any GPU:** Vulkan
- **Apple Silicon:** Metal
- **Intel Core Ultra NPU:** OpenVINO (image models)
- **Apple Neural Engine:** CoreML (image models)
- **Fallback:** CPU

Text generation uses llama-server with GPU offload when available. You can constrain threads/context in Settings.

---

## 14. Data & Privacy

- Everything runs locally; nothing is uploaded except **optional** web search and cloud agents (only when you enable them).
- Chats, outputs, and settings live in `app/` on your drive.
- The studio listens on `127.0.0.1` by default. Phone access is opt-in in **Settings → Phone & Network Access** and requires a 6-digit code; remote devices cannot use host-control features. The Wi-Fi link is HTTP, so use it only on a trusted network. See [docs/SECURITY.md](docs/SECURITY.md).

---

## 15. Backup & Reset

- **Backup your data:** copy `app/chat-history/`, `app/outputs/`, `app/videos/`, `app/config/`, and your `app/*-models/` folders.
- **Reset to factory:** run `scripts/reset/reset.sh` (or `reset.ps1`) — it cleans runtimes/caches but keeps your models (or not, depending on flags).
- **Repair:** rerun the platform launcher; it re-downloads any missing component.

---

## 16. Development

### Frontend
```bash
cd app/frontend
npm install
npm run build   # outputs to app/dist
```

### Server (dev)
```bash
node scripts/server/serve.cjs
# or with a custom port:
PORT=1420 node scripts/server/serve.cjs
```

### Adding a plugin
1. Add an entry to `DEFAULT_PLUGINS` in `scripts/server/serve.cjs`.
2. Add an icon in `components/Plugins.jsx` (`PLUGIN_ICONS`).
3. Gate your feature on `plugins?.yourPlugin?.enabled !== false` in `App.jsx`/`Sidebar.jsx`.

### Adding models to the curated libraries
Edit the library constants in `components/ModelManager.jsx` (image/text/speech/tts). Each entry: `{ id, name, filename, url, size, approxSize, notes }`.

---

## 17. Release Checklist

1. `npm run build` in `app/frontend` (rebuilds `app/dist`).
2. Test all tabs on your platform launcher.
3. Run `scripts/preflight-check.sh` on the target USB drive.
4. Verify `.gitignore` excludes `app/models`, `app/backend`, `node_modules`, `.freebuff/`, etc.
5. Update `README.md` + `docs/` if behavior changed.
6. Commit and push to GitHub (repo: `Portable-USB-AI-Studio`).

---

*© 2026 camzzz — MIT License. Built to be portable, private, and uncensored.*
