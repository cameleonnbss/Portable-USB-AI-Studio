#  Uncensored AI Studio

<p align="center">
  <strong>A premium, zero-configuration local AI studio and offline GUI for Stable Diffusion (Image Generation), LLMs (Chat), Whisper (Speech-to-Text), and Kokoro (Text-to-Speech). Powered by hardware-accelerated GPU and NPU execution on Windows, Linux, and macOS.</strong>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Offline-100%25-green?style=for-the-badge&logo=offline" alt="100% Offline" />
  <img src="https://img.shields.io/badge/Platform-Windows%20%7C%20Linux%20%7C%20macOS-blue?style=for-the-badge" alt="Platforms" />
  <img src="https://img.shields.io/badge/License-MIT-orange?style=for-the-badge" alt="License" />
</p>



<p align="center">
  <a href="https://youtu.be/yeFvP3SWMak">
    <img src="https://img.youtube.com/vi/yeFvP3SWMak/maxresdefault.jpg" alt="Uncensored AI Studio Video Tutorial" width="800" style="border-radius: 8px;" />
  </a>
</p>

---


## 📖 Table of Contents
* [What is Uncensored AI Studio?](#what-is-uncensored-ai-studio)
* [Key Features](#key-features)
* [Workspace & Engine Architecture](#workspace-architecture)
* [Supported Models](#supported-models)
* [Folder Architecture](#folder-architecture)
* [Getting Started](#getting-started)
  * [Windows Setup](#windows-setup)
  * [Linux Setup](#linux-setup)
  * [macOS Setup](#macos-setup)
* [Hardware Compatibility & Acceleration](#hardware-compatibility-acceleration)
* [Troubleshooting & FAQ](#troubleshooting-faq)
* [Single Executable](#single-executable)
* [Portable Bundle & CLI](#portable-bundle-cli)
* [Auto-update](#auto-update)
* [Building From Source](#building-from-source)
* [Licensing](#licensing)

---

## <a id="what-is-uncensored-ai-studio"></a>📖 What is Uncensored AI Studio?

**Uncensored AI Studio** is a completely offline, zero-setup, self-contained AI studio for Windows, Linux, and macOS. Unlike cloud-based AI systems, it runs entirely on your own hardware with no censorship, tracking, subscriptions, or login requirements.

It unifies four major local AI capabilities into one high-performance desktop interface:
1. **🎨 Image Generation (Stable Diffusion):** Generate and edit high-quality images offline using `.safetensors`, `.gguf`, or `.ckpt` model weights.
2. **💬 Text Chat (LLMs):** Converse privately with open-source language models (GGUF format) powered by official, high-performance `llama.cpp` backends. Attach text/code files or PDFs (up to 5 files, 10 MB each, 25 MB per message); PDF text is extracted locally, and the composer shows the live token count of the current draft and an **Effacer** button tied to **Esc** while nothing is running. Import any Markdown file — a studio export or a third-party file with role headings, lists, code blocks and quotes, or a plain document as one message — with a preview and a clear reason when the file is unreadable. You can also drop a `.md` file anywhere on the conversation drawer to open the same preview; the preview names the file and its size, keeps `Tab` and `Shift+Tab` inside, and closing it with `Escape` or **Cancel** returns focus to **Import (.md)**. Each conversation keeps its own **permanent instruction** (sent with every message, saved with the conversation and shown in Markdown, HTML, text and clipboard exports), reusable instruction library, temperature, reply limit and local model choice. One **permanent instruction for export and import** can be set in the conversation drawer: it is saved locally, added to every following export and applied to every following import, with a preview before validation. A removed cloud API key is shown clearly as **Clé retirée** until a new key is saved. The library exports and imports as JSON, and a second tab editing the same conversation raises a conflict warning.
3. **🎙️ Speech-to-Text (Whisper):** Transcribe voice recordings and speech to text in real-time with an integrated `whisper.cpp` engine.
4. **🗣️ Text-to-Speech (Kokoro TTS):** Convert text outputs into highly natural, lifelike vocal audio offline using the `Kokoro-82M` ONNX model.

---

## <a id="key-features"></a>🌟 Key Features

*   **100% Offline & Private:** Run inferences locally. No internet, telemetry, cloud logging, or API keys required. Fonts are bundled, so the UI makes no third-party request.
*   **Zero-Install Portability:** Entire runtime (Node.js, models, GPU backends) is self-contained. Zero global system environment changes.
*   **Safari and tablet layout:** the shell follows the visible viewport and safe areas, touch screens keep every field at 16 px (no Safari zoom), the phone model picker keeps the model name, dialogs have opaque readable surfaces and scroll inside the screen, comparison columns stack without overlapping on phones and a long saved comparison title truncates inside its picker, and 320-360 px or short phones get a compact one-row chat header so messages stay visible. Drawer filters stack their labels above full-width values. Real WebKit (Safari 18.2) runs check **320×568**, **360×640**, **375×667**, **390×844**, **744×1133**, **768×1024**, **820×1180**, **834×1112**, **912×1368**, **1024×768** and **844×390** phone landscape with **0 page error** and no horizontal overflow, in addition to **1280×800**; touch screens get 40 px controls (44 px on phones for the drawer close button) and the 834 px token counter stays on one line.
*   **Keyboard access:** in Settings, the image-generation and speech toggles are real `role="switch"` buttons that take keyboard focus and flip with `Space` or `Enter`, and the image, text, speech and voice controls have labels; open dialogs keep `Tab` and `Shift+Tab` inside and give focus back to the button that opened them; the import preview is labelled by its visible title (preview or error) and described by its file, summary or error; the statistics popover takes focus, traps `Tab` and returns focus to **Stats** on `Escape`; the command palette traps `Tab`, exposes its search field as a combobox with `aria-activedescendant`, removes its options from the tab order, returns focus to its opener and shows the real **Ctrl/Cmd+Shift+K** shortcut. In both comparison dialogs each answer pane is a labelled, focusable scroll region (`Tab` reaches it; `↑`/`↓` and `PageDown` scroll it) with a visible focus ring, live answer status is announced, the model dialog is linked to its description, and the keep buttons name their answer; closing returns focus to the opener, or to the composer when keeping an older answer removes it. Menus in the chat and drawer (conversation row, **Export**, model picker and theme picker) take focus when they open, move with `↑`/`↓`, `Home` and `End`, close on `Tab` and give focus back to their trigger on `Escape`; the theme menu stays inside the screen above the chat header on phones and tablets, and the open menus are opaque. `Escape` clears a non-empty conversation search before it closes the drawer, and row menus return focus to their `…` button. The getting-started guide, gallery lightbox, Jarvis, guided models picker, setup wizard, first-launch check, activity centre and coach profile sheet take focus on open, keep `Tab` / `Shift+Tab` inside, close on `Escape` and return focus to their opener; the setup wizard announces each new step title, the lightbox keeps a large image and its **Download** / **Close** controls visible on 844×390 landscape, and the activity centre returns focus to its top-bar button. Sidebar history rows keep their open and delete controls as siblings (the history toggle has its own `aria-expanded` / `aria-controls`), the Coach tabs form a real tab list driven by `←` / `→` / `Home` / `End`, the Agents IA chevrons name and announce their details, the Code Agent transcript is a labelled focusable region, Chat button names match their visible text, and the First steps card is an opaque aside. An axe-core audit (WCAG 2.0/2.1 A/AA) of all 18 screens at 1280×800 and 390×844, with expanded histories and open overlays, reports 0 violations. On phones the closed drawer is inert; the open drawer takes focus on its **Close** button, keeps `Tab` / `Shift+Tab` inside, closes with `Escape`, **Close**, the scrim or a screen choice, and returns focus to the menu button; expanded history lists stay visible in the drawer with 44 px touch controls, and the **First steps** card stays out of the open drawer. Coach remembers its last tab (**Plan**, **Skills** or **Tools**) across reloads, and the composer Clear chip keeps its visible words in its accessible name. The three sidebar history sections (**Chat**, **Speech**, **TTS**) remember whether they are open across reloads; after a confirmed delete, focus moves to the next or previous history row, or to the section arrow when the list is empty, and cancelling returns focus to the same Delete button. Delete confirmations for chats, transcriptions and TTS outputs follow the chosen language in all nine languages. The install banner and the whole gallery (search, filter, captions, delete alerts, empty state and lightbox) follow the chosen language too, gallery dates use the selected locale, the lightbox Close button is readable on the dark overlay, and the chat model loading label and instruction name placeholder are translated. An unsent Chat draft (line breaks included) survives reloads and comes back in the composer; editing an old message does not overwrite it, and Clear, Escape or sending removes it. The remaining app alerts (save choice, diagnostics, cleanup) follow the same nine languages, and the theme switch exposes an explicit accessible name equal to its tooltip. The activity centre follows the chosen language in all nine languages (button, popover, job kinds, statuses, sections, toast View and Dismiss), its toasts sit above the Jarvis button on phones, and deleting a conversation from the panel moves focus to the next conversation or to the search field when the list is empty. Settings → Appearance offers **Reduce animations** (a real checkbox, saved in `app/config/ui-settings.json` and restored on reload) that turns off transitions, spinners and smooth scrolling across the studio; the font size slider has an accessible name; cancelling a conversation delete returns focus to the row’s `…` button; and the chat header labels (conversations, new chat, model picker, local model, saved instructions, instruction name, writing indicator) follow the chosen language in all nine languages.
*   **🔒 Safe by default:** the studio listens on `127.0.0.1` only. Phone/tablet access is opt-in in **Settings → Phone & Network Access**, protected by a 6-digit code and a 30-day session. Remote devices cannot open a terminal, run agents or plugins, export a backup, install an update, or read the code. Foreign origins are rejected and every response carries a strict Content Security Policy. See [docs/SECURITY.md](docs/SECURITY.md).
*   **Auto-Configured Acceleration:** Auto-detects hardware specs to load CUDA (Nvidia), ROCm (AMD), Vulkan (Intel/AMD/NVIDIA), Metal (macOS), or OpenVINO (Intel NPU) backends.
*   **Integrated Model Manager:** Paste any Hugging Face **model-page or direct-file link** (the studio resolves it to the right file and folder automatically), drag-and-drop local weights to import them, or **batch-download** any number of library models in one go — image and text models download **in parallel (up to 3 at once)** for maximum speed, with live per-model progress. **An interrupted download resumes from the byte it reached** instead of starting again. Before loading a text model, choose its **context window** (2,048 to 32,768 tokens) and see the estimated memory; the window is checked against the GGUF metadata and an unsupported value is refused before the active model is unloaded. The local model list shows each file's size and full SHA-256, with a **Verify hash** button that recomputes it on demand and deletes a model from disk. The built-in catalog includes uncensored and vision models. A **Start here** list offers 3 small Q4 models with exact size and SHA-256; every recommended file is checked after download, and **Test local model** runs a real short generation with response time and tokens per second. **Browse this key** lists the folders and `.gguf` files already on the USB stick: choosing one avoids downloading it, checks the header and permissions, and copies or links it after comparing the SHA-256 of the source and the written file.
*   **Reliable chat controls:** Copy any answer, edit a sent question and restart from it, or regenerate the last answer with a fresh seed. A live bar and the stats line under each answer show first-token time, elapsed time, tokens and tokens per second. **Stop** cancels the model request in under a second and freezes the text already received on disk. Closing or reopening a tab does not lose an answer: it keeps running on the server, resumes live token-by-token in a new tab, can still be stopped there, returns with its state (**Terminée** or **Arrêtée**), and if the server already finished while the tab was closed, the reopened tab shows the complete answer (**Terminée**), never **Arrêtée**. The header shows the context usage against the loaded model's window. Export any conversation as **Markdown** or **plain text** from the list, with the model and statistics of every answer; copy an answer, rename a chat and see a clear empty state when none exists. **Compare two models** asks the same question to two GGUF models at the same time, streams both answers side by side with their live token rates, then restores the previous model; each answer keeps its first-token time, duration, token count and rate so you can keep the better one in the conversation. Comparisons of two models or of two answers can be saved locally, reloaded later and deleted. In the narrow 834 px tablet layout the draft token counter stays compact and never overflows. If the local model server stops during an answer, the interface says so clearly, keeps the partial text and offers **Retry** and **Continue** instead of leaving the answer stuck as running. The unsafe q4_0 KV cache is disabled: the UI offers Q8_0 and F16 only, and the server refuses q4_0 with a clear notice.
*   **Model integrity at load:** a downloaded model gets a SHA-256 sidecar. The file is hashed again before every load; a damaged file is refused with a clear message and an **Open Model Manager** action. Imported models get their baseline checksum on first load.
*   **Saved choices and quick cleanup:** theme, preferred model, context size and work folder are saved automatically in `app/config/ui-settings.json` and restored on the next opening; **Reset all settings** puts those four back to their defaults. The conversation list searches every message with the matching words highlighted and jumps directly to the message; a one-tap **Clear** button or `Escape` empties the search field, and search results can be filtered by type (title or message) and by source (user or assistant). **Delete > 30 days** removes old conversations after a confirmation that shows the exact count, with an undo action.
*   **Health chip, threaded replies, Markdown import and list sorting:** the top bar shows the measured local-server response time and the readable RAM use, with a clear red light and label when the model is unloaded (**Modèle déchargé**) or the server stops answering (**Serveur muet**). A search result has a **Répondre** action that continues the same conversation with the found message kept as context and quoted on the reply. The conversation drawer imports a Markdown export with a preview before validation, sorts chats by date, title or size, and filters them by model.
*   **USB-safe daily use:** a download resumes from the bytes on disk after a network drop or a server stop, and its final SHA-256 is checked. Before writing, the studio verifies the free space on the models drive, counts an existing partial file and keeps 64 MB of headroom. If the models folder disappears, the loaded model stays up, conversations stay in `app/chat-history`, a clear warning appears, and the model list reloads when the folder returns.
*   **Smart Hugging Face Import:** Paste any `huggingface.co/.../resolve/main/...` URL — the studio detects the model type from the file extension (GGUF → chat, safetensors → image, bin → speech) and saves it into the right folder automatically.
*   **📡 Global Activity Centre:** A button in the top bar follows every long job from any screen — model downloads (single and parallel), video renders, backend installs and the USB copy — with live progress, speed and ETA. When a job finishes or fails, a toast offers **View** to jump to the screen that owns it, and the tab title shows the running count. The last 8 results stay for 30 minutes. See [docs/TUTORIAL.md](docs/TUTORIAL.md#12-activity-centre).
*   **Live Performance Monitor:** Track CPU, RAM, GPU, and VRAM utilization in real-time directly inside the web UI.
*   **🎨 Image Style Presets:** 12 one-click looks (portrait, cinematic, anime, concept art, product shot, landscape, dark fantasy, watercolour, pixel art, 3D render, cyberpunk, line art) that add style words and matching steps/CFG/size without overwriting your prompt.
*   **🍎 Mac Executables:** releases ship `PortableAIStudio-macos-arm64` (Apple Silicon) and `PortableAIStudio-macos-x64` alongside the Windows and Linux builds — no Node.js install.
*   **Local Output Gallery:** Saves generated images side-by-side with prompt parameters and metadata JSON files. The grid loads **400 px thumbnails** and only the images near the screen, so a folder with hundreds of images opens fast; the lightbox and Download keep the full file. New images get a thumbnail at save time, and older ones are cached on first view (ffmpeg is used when installed). Search, filters, captions, delete alerts, buttons and the lightbox follow the chosen language, and gallery dates use its locale.
*   **🕵️ Uncensored Model Library:** One-click curated uncensored text models (Gemma 2 Abliterated, Gemma 4 Heretic, Qwen 3.5 9B, NemoMix 12B, Dolphin, Mistral…) and uncensored image checkpoints (Pony Diffusion V6 XL…).
*   **🧑‍💻 Studio Code Agent (built-in):** A Claude-Code-style agent that runs entirely on your local model — it lists, reads, writes and edits files, searches the project, runs tests and commands, searches the web and fetches pages inside a sandboxed workspace folder. Commands are opt-in, destructive ones are blocked, and every tool call is shown in the transcript. No cloud key, no account. See [docs/AGENT.md](docs/AGENT.md).
*   **🎯 Coach Studio:** A real coaching agent — periodized plans (strength, endurance, fat loss, mobility, learning, focus, sleep, habits, mindfulness), daily check-ins, habits, long-term memory, a live scoreboard (readiness, momentum, adherence, streaks, heatmap, weekly review), 10 Markdown **skill** playbooks you can toggle or extend, and real **MCP** servers (stdio or HTTP) whose tools the coach can call. Works fully offline, and still answers from the plan when no model is loaded. See [docs/COACH.md](docs/COACH.md).
*   **🧭 Control Center & Auto Model Pilot:** Every downloaded model is classified (family, size, quantization, vision), scored against your RAM/VRAM and loaded automatically for the task — the agent can pick, load and unload models, render a video, download a suggestion or copy the whole studio to another USB stick, all inside permissions you grant. Includes a first-run **setup wizard** with curated model suggestions, a **USB-to-USB migration** tool with verification, and **Jarvis mode** (`Ctrl/Cmd+J`) for typed or spoken commands in French or English. See [docs/CONTROL.md](docs/CONTROL.md).
*   **🤖 AI Agents (CLI):** Install and run real coding agents — **Qwen Code, Aider, OpenCode, Claude Code, Codex** — from the web UI, with a live output console. **One-click auto-install** (no terminal) installs the agent **and connects it to your local llama.cpp server automatically** once the install finishes, for fully offline coding.
*   **🖥️ Server Tab:** Launch, stop and diagnose the local runtimes (llama.cpp, Stable Diffusion, whisper, Kokoro) — live status, ports, the exact model-loading error, and a live in-memory log tail.
*   **⌨️ Terminal Tab:** A real, persistent web terminal that runs shell commands on the local server (in the project folder) — uses Git Bash on Windows so Unix commands (`ls`, `pwd`, `grep`, `tar`) work, and keeps your session state (`cd`, `export`, current folder) alive between commands. Install tools or fix models without leaving the browser.
*   **🎵 Music Studio:** Offline **stereo 44.1 kHz** procedural tracks (lo-fi, synthwave, ambient, chiptune) with key/scale/tempo/seed controls, waveform view, Surprise me/Variation, **MIDI export** and audio tools (trim, fade curves, speed, gain, low/high-pass, reverse, loop, normalise) — no model or key needed. The studio agent composes through the same engine (`generate_music`), lists the library (`music_list`) and applies those audio tools to a copy (`process_music`). See [docs/MUSIC.md](docs/MUSIC.md).
*   **🎬 Video Generation — real models, real MP4:** Choose a **local text-to-video model** (Wan 2.1 1.3B/14B, Wan 2.2 TI2V 5B, LTX-Video 0.9.5, CogVideoX 2B/5B, HunyuanVideo, Mochi 1, Stable Video Diffusion, AnimateDiff Lightning) and the studio tells you honestly what your GPU can render, downloads the weights from Hugging Face in parallel, and renders through `diffusers` with live progress. Hosted models (**MiniMax Hailuo 02 / H3**, Wan through DashScope, any compatible endpoint) are in the same picker. Frames are encoded to **H.264 MP4** with ffmpeg. **No GPU and no weights? The offline motion renderer** draws a real MP4 from your prompt on the CPU in seconds — ten scenes (ocean, sunset, mountains, forest, city, space, desert, rain, fire, abstract) and five moods (night, neon, winter, autumn, fog), with an optional soundtrack, and a GIF fallback when ffmpeg is missing. The older **still-image animation** mode is still there (6 presets, ping-pong/crossfade loops, motion smoothing, GIF fallback). See [docs/MEDIA.md](docs/MEDIA.md).
*   **🎧 Sound & music inside videos:** Pick **no soundtrack**, a **generated music bed** (cinematic, epic, ambient, lo-fi, dark, tension, upbeat, playful — synthesised offline), or the newest **Music Studio** track, and it is muxed into the clip as AAC. A bank of **20 synthesised sound effects** (whoosh, impact, explosion, rain, thunder, wind, birds, city, engine, heartbeat, laser, glitch, UI clicks, alarm…) renders to WAV in milliseconds with no model.
*   **🧑‍💻 The agents already on your PC:** The studio scans PATH, `~/.local/bin`, `~/.bun/bin`, `~/.cargo/bin`, npm/pip globals and its own `app/agents/bin` for **Claude Code, Codex, Qwen Code, OpenCode, Aider, Gemini CLI, Crush, Goose, Cursor Agent and Copilot CLI**, then gives each one a button that opens a **real terminal session running that agent** (pseudo-terminal on macOS/Linux), wired to your local llama.cpp server when you want it. One-click install for the missing ones.
*   **🖥️ The real computer:** The terminal keeps a persistent shell (so `cd`, `export` and your session survive between commands), jumps to your home folder, opens the current folder in the OS file manager, or opens a **native terminal window** on this machine. Audio/video re-encoding uses a real ffmpeg found on PATH or in `tools/ffmpeg/bin`.
*   **🗣️ Voice Chat:** Talk to your models — press the mic, speak in 10+ languages, the reply is read aloud. Multi-language voice input and output.
*   **🌐 Web Search in Chat:** Optional live web search (DuckDuckGo) so local models can answer with up-to-date sources.
*   **🧩 Core Features + Real External Plugins:** Every built-in feature (image/text/voice generation, chat, model downloads, history…) is a **core system capability** — always installed, always on, never a toggleable plugin. Optional third-party plugins live in the `plugins/` folder (see `plugins/README.md`): drop a folder with a `plugin.json` (+ optional `run.cjs` script), refresh the Plugins tab, and enable/disable or even **run** them from the UI. Plugins can now be **installed from the internet** (git repository or npm package, cloned straight into `plugins/`), **declare named actions** with their own command and payload schema, and run with a timeout, captured output and parsed JSON — each action gets its own button.
*   **🌗 Appearance Themes:** **13 complete themes** — **Liquid Glass (Apple)**, **Liquid Glass Dark (Apple)**, **OriginOS (vivo)**, **OriginOS Dark (vivo)** and **Material 3 Expressive (Google)** plus the classic light, dark, Nord, Sakura, Dracula, Cyberpunk, Emerald and OLED looks. The choice applies everywhere and is kept in the browser and in `app/config/ui-settings.json`, so it survives a restart. Text wraps instead of overlapping at any font size up to **24 px**, even with long translations. Dark themes use dark native selects, number fields and scrollbars, solid container surfaces and a slightly lighter red in Dracula/OLED so text keeps at least **4.5:1** contrast; the Cyberpunk stats pill also uses a lighter pink so its separators stay readable, and the cleanup age field in the drawer is a full-height themed control. Light themes keep at least **4.5:1** on muted labels, placeholders, the active sidebar pill, the red health chip and the filled button gradients in OriginOS and Material 3 Expressive. The 1.93.0 screen-by-screen audit covers all 18 screens in all 13 themes with **0 text contrast defect under 4.5:1**, including the generator placeholder, coach chips and hero copy, control center risk badges and disabled suggestions, model tabs, server log, install badge, agents banner, settings badge and bare buttons.
*   **⌨️ Keyboard-first:** **Ctrl/Cmd + /** opens the full shortcut sheet. **Ctrl/Cmd + K** searches every message, **Ctrl/Cmd + Shift + K** opens the command palette, **Ctrl/Cmd + N** starts a new conversation, **Ctrl/Cmd + E** exports Markdown, **Ctrl/Cmd + B** toggles the sidebar, **Ctrl/Cmd + Shift + L** switches light/dark in the same family, **Ctrl/Cmd + J** opens Jarvis and **Esc** stops a running reply, or clears the draft when nothing is running. Every sidebar entry is a tab stop: press **Tab** to reach it, then **Enter** or **Space** to open it. **↑**/**↓**, **Home** and **End** move inside open menus, and **Esc** returns focus to the button that opened the menu. The command palette traps `Tab` in its search field, moves with **↑**/**↓**, runs with **Enter**, returns focus to its opener on **Esc** and displays **Ctrl/Cmd+Shift+K** in its footer. The last tab you used is restored on reload.
*   **💾 Backup & Restore:** export your settings, plugins, histories and generated media as one portable `.tar.gz` and restore it on any machine (Settings → Backup & Restore). A daily automatic backup keeps the newest **three days**; each one shows its date and real size with a **Restore** button and a confirmation. Model weights and backends are never included, so archives stay small; restores are previewed first and sandboxed to the workspace data folders.
*   **🖥️ Desktop Launcher:** One click creates a launcher shortcut on your desktop.
*   **🗃️ Model Load History:** See every model you've loaded in Text/Image/Speech/TTS with timestamps.
*   **🌍 Nine-language interface:** English, French, Spanish, German, Italian, Portuguese, Arabic, Chinese and Japanese for the navigation, the Settings page, the Code Agent and the image, video, music, gallery and chat screens. Pick it in **Settings → Appearance → Language**: it applies instantly, and a label that is not translated yet falls back to English instead of showing a key.
*   **🌍 Multi-language TTS:** 50+ Kokoro voices across 9 languages — **French is on by default** (Kokoro `ff_siwis` voice) — plus one-click system-voice playback for French, Spanish, German, Italian, Portuguese, Japanese, Chinese and more.

---

## <a id="workspace-architecture"></a>⚙️ Workspace & Engine Architecture

To avoid exhausting system RAM or VRAM, text and image engines are mutually exclusive by default. You can switch between workspaces inside the UI:

*   **Image Generation Workspace:** Uses a dedicated `stable-diffusion.cpp` backend node. Model weights are stored in `app/models/`.
*   **Text Chat Workspace:** Uses a portable `llama.cpp` server backend. Model weights (.gguf) are stored in `app/llm-models/`. A small Qwen2.5 Coder starter model can be downloaded directly from the Text Chat panel.
*   **Speech Worker (Whisper):** Runs a localized `whisper-cli` process to convert your vocal input to text.
*   **Audio Output (Kokoro TTS):** Utilizes `kokoro-js` locally on the server side to read responses in natural voices.

---

## <a id="supported-models"></a>Supported Models

The app is designed around single-file local models that can be loaded directly by the bundled backend engines.

### Image generation

| Model type | Supported | Put files in | Notes |
| :--- | :--- | :--- | :--- |
| Stable Diffusion 1.5 checkpoints | Yes | `app/models/` | Best compatibility. Use `.safetensors` or `.ckpt` files. |
| SDXL checkpoints | Yes | `app/models/` | Supported as single-file checkpoints. Requires more RAM/VRAM than SD 1.5. |
| Single-file SD/SDXL GGUF checkpoints | Limited | `app/models/` | Only complete single-file checkpoints are supported. |
| OpenVINO image model folders | Intel NPU only | `app/openvino-models/` | Download from the Model Manager after running the OpenVINO setup. |
| CoreML image models | Apple Silicon only | `app/models/` | Requires macOS on Apple Silicon and the CoreML setup path. |
| Flux, HiDream, Hunyuan, Wan, Qwen Image, Z-Image workflows | No | N/A | These usually require separate diffusion, VAE, and text encoder files and are not one-click checkpoint loads in this app. |
| LoRA, ControlNet, VAE-only, text-encoder-only, or diffusion-only files | No | N/A | Companion files are not loaded as standalone image models. |

Known-good image models available from the Model Manager:

| Name | Filename | Type | Approx. size | Recommended use |
| :--- | :--- | :--- | :--- | :--- |
| Juggernaut XL v9 Lightning | `Juggernaut_RunDiffusionPhoto2_Lightning_4Steps.safetensors` | SDXL | 6.6 GB | High-quality photorealism on mid/high tier machines. |
| DreamShaper XL Lightning | `DreamShaperXL_Lightning.safetensors` | SDXL | 6.6 GB | General SDXL images, fantasy, renders, and illustration. |
| RealVisXL V5.0 | `RealVisXL_V5.0_fp16.safetensors` | SDXL | 6.9 GB | Top-tier photorealistic SDXL portraits & scenes. |
| Stable Diffusion XL Base 1.0 | `sd_xl_base_1.0.safetensors` | SDXL | 6.9 GB | The official SDXL base model. |
| Animagine XL 3.1 | `animagine-xl-3.1.safetensors` | SDXL | 6.9 GB | Premium anime / illustration SDXL model. |
| DreamShaper 8 | `DreamShaper_8_pruned.safetensors` | SD 1.5 | 2.1 GB | Faster, lower-memory image generation. |
| CyberRealistic V8 | `CyberRealistic_V8_FP16.safetensors` | SD 1.5 | 2.0 GB | Realistic SD 1.5 images and lower-memory systems. |
| Rev Animated | `rev-animated-v1-2-2.safetensors` | SD 1.5 | 2.0 GB | Stylized/anime SD 1.5 images. |
| Realistic Vision V5.1 | `Realistic_Vision_V5.1_fp16-no-ema.safetensors` | SD 1.5 | 2.1 GB | One of the most popular realistic SD 1.5 models. |
| Deliberate v2 | `Deliberate_v2.safetensors` | SD 1.5 | 2.1 GB | Versatile fantasy / semi-realistic SD 1.5 model. |
| Counterfeit V3.0 | `Counterfeit-V3.0_fix_fp16.safetensors` | SD 1.5 | 2.1 GB | High-quality anime / illustration SD 1.5 model. |
| LCM DreamShaper OpenVINO | `OpenVINO/LCM_Dreamshaper_v7-fp16-ov` | OpenVINO | 2.7 GB | Intel Core Ultra NPU test model. |

### Text, speech, and TTS

| Workspace | Supported model files | Put files in | Notes |
| :--- | :--- | :--- | :--- |
| Text Chat | `.gguf` llama.cpp models | `app/llm-models/` | Use single-file GGUF chat/instruct models. Vision models may also require a matching `mmproj` file. Attach `.txt`/`.md`/code files or PDFs from the composer; PDF extraction stays local. Conversation instructions and advanced settings are saved with each chat. |
| Speech-to-Text | whisper.cpp `.bin` models | `app/speech-models/` | Use Whisper GGML/whisper.cpp model files. |
| Text-to-Speech | Kokoro `.json` manifests and model assets | `app/tts-models/` / `app/tts-runtime/` | Use the built-in Kokoro setup and Model Manager entries. |

> [!NOTE]
> Linux release binaries are built for Ubuntu 24.04-era systems and require `glibc 2.38+` plus `GLIBCXX_3.4.32+`. On older Ubuntu/Debian VMs, a model such as CyberRealistic may be valid but the backend can still fail before loading it. Upgrade the VM OS or build the backend from source.

### Qwen abliterated models (text chat)

The Model Manager ships a curated **Qwen abliterated** library: Qwen 2.5 and Qwen 3 with the refusal direction removed, in several sizes. Pick a size, pick a quantization (Q4_K_M by default, Q5_K_M / Q6_K / Q8_0 for more quality) and press **Download** — the file lands in `app/llm-models/` and loads with llama.cpp like any other GGUF.

| Model | Params | Context | Q4_K_M size | RAM needed (min → recommended) | Best for |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Qwen 2.5 3B Abliterated | 3B | 32,768 | 1.93 GB | 5 → 7 GB | Low-power laptops, 4 GB GPUs |
| Qwen 2.5 7B Abliterated | 7B | 32,768 | 4.68 GB | 8 → 10 GB | The usual sweet spot, fits an 8 GB GPU at Q4 |
| Qwen 2.5 14B Abliterated | 14B | 32,768 | 8.99 GB | 12 → 14 GB | Better reasoning, 12–16 GB VRAM |
| Qwen 2.5 32B Abliterated | 32B | 32,768 | 19.85 GB | 23 → 25 GB | High-end workstations (no Q5 published) |
| Qwen 3 4B Abliterated | 4B | 40,960 | 2.50 GB | 5 → 8 GB | Great first download, fast writing |
| Qwen 3 8B Abliterated | 8B | 40,960 | 5.03 GB | 8 → 11 GB | Balanced everyday model |
| Qwen 3 14B Abliterated | 14B | 40,960 | 9.00 GB | 12 → 14 GB | Long-form writing, 12–16 GB VRAM |
| Qwen 3 30B-A3B Abliterated (MoE) | 30B total / 3B active | 262,144 | 18.56 GB | 22 → 24 GB | Large knowledge at fast speeds |
| Qwen 3 32B Abliterated | 32B | 40,960 | 19.76 GB | 23 → 25 GB | Dense flagship for high-end machines |

Most sizes are also published as Q5_K_M, Q6_K and Q8_0 (the 32B Qwen 2.5 conversion has no Q5) — quantization is selectable per model in the Model Manager. Exact per-quantization sizes are listed in [Model Downloads](docs/MODELS.md).

**Batch downloads:** tick _Add to batch download_ on the sizes you want, or press **Select all sizes** to queue the whole library, then **Download selected**. Qwen files download through the same parallel queue as the rest of the library (up to 3 files at once, live progress per file). _Set every size to_ applies one quantization across every size that publishes it.

The same library also carries **Qwen 2.5 Coder** (7B / 14B / 32B), **Llama 3.2 3B** and **Llama 3.1 8B**, **Gemma 3** (4B / 12B / 27B) and a reasoning model, **DeepSeek R1 Distill 7B**, all abliterated and verified on Hugging Face — every repository, filename and byte size was checked against the API.

---

## <a id="folder-architecture"></a>📁 Folder Architecture

```
Uncensored-AI-Studio/
├── windows.bat                # Windows Launcher (Double-click entrypoint)
├── linux.sh                   # Linux Launcher (Terminal entrypoint)
├── mac.sh                     # macOS Launcher (Terminal entrypoint)
├── LICENSE                    # MIT Open Source License
├── .gitignore                 # Excludes models and output images from version control
├── README.md                  # Detailed system documentation
├── scripts/
│   ├── setup/                 # Platform setup and backend installers
│   ├── reset/                 # Clean install & environment repair
│   ├── server/                # UI web server and backend lifecycle manager
│   ├── workers/               # Local worker processes
│   ├── build/                 # Optional source build helpers
│   └── config/                # Runtime configuration catalogs
└── app/
    ├── frontend/              # UI source code (Vite + React)
    ├── models/                # Place image weights here (.safetensors, .gguf, .ckpt)
    ├── llm-models/            # Place text GGUF weights here
    └── outputs/               # Saved images and parameters metadata
```

---

## <a id="getting-started"></a>🚀 Getting Started

Ensure you have a modern web browser installed. Follow the quick guide below for your platform:

### Windows Setup

1. **Launch:** Double-click **`windows.bat`**.
   > [!NOTE]
   > On the first run, the script will automatically download a portable Node.js runtime and configure pre-compiled GPU/CPU backend binaries.
2. **Add Models:** Drop `.safetensors`, `.gguf`, or `.ckpt` weights into `app/models/` (or download them via the **Model Manager** tab in the UI).
3. **Generate:** Open `http://localhost:1420` in your browser, select your model, and write a prompt.

### Linux Setup

1. **Make executable:** Open a terminal in the project folder and make the script executable:
   ```bash
   chmod +x linux.sh
   ```
2. **Launch:** Run **`./linux.sh`**.
   - **NVIDIA GPU Users:** You will be prompted to set up the high-performance **CUDA** backend (downloads prebuilt or automatically compiles from source as a fallback).
   - **AMD Radeon Performance:** Run with **`./linux.sh --max-perf`** to add the ROCm backend (~1.3 GB download).
   - **Intel Core Ultra NPU:** Run with **`./linux.sh --setup-openvino`** to configure Intel NPU support (requires Intel Linux NPU driver).
3. **Add Models:** Drop your weights into `app/models/` or download them via the **Model Manager** tab.
4. **Generate:** Open `http://localhost:1420` in your browser.

### macOS Setup

1. **Make executable:** Open a terminal in the project folder and make the script executable:
   ```bash
   chmod +x mac.sh
   ```
2. **Launch:** Run **`./mac.sh`**.
   > [!IMPORTANT]
   > The prebuilt macOS backend is optimized for **Apple Silicon (M1 or newer)** and uses **Metal** GPU acceleration. *(macOS Intel hardware is completely unsupported)*.
3. **Add Models:** Drop your weights into `app/models/` or download them via the **Model Manager** tab.
4. **Generate:** Open `http://localhost:1420` in your browser.

---

## <a id="hardware-compatibility-acceleration"></a>🖥️ Hardware Compatibility & Acceleration

### Windows

| GPU Vendor | Tech | Status | Notes |
| :--- | :--- | :--- | :--- |
| **Nvidia** | CUDA | ✅ Native | Maps `sd-cuda.exe` with Nvidia SDK 12 optimizations. |
| **AMD Radeon** | Vulkan | ✅ Native | Maps `sd-vulkan.exe` with Vulkan API acceleration. |
| **Intel Arc** | Vulkan | ✅ Native | Maps `sd-vulkan.exe` for Intel hardware. |
| **Integrated / None** | CPU | ⚠️ Fallback | Runs on logical CPU threads (slow). |

### Linux

| GPU Vendor | Primary | Fallback | Notes |
| :--- | :--- | :--- | :--- |
| **NVIDIA** | CUDA / Vulkan | Vulkan / CPU | Auto-detects NVIDIA. Prompt-driven CUDA setup downloads prebuilt or compiles from source. Falls back to Vulkan for GTX. |
| **AMD Radeon** | ROCm | Vulkan | ROCm provides best AMD performance when host ROCm drivers are available. |
| **Intel Arc / integrated** | Vulkan | CPU | Cross-vendor Vulkan support. |
| **Intel Core Ultra NPU** | OpenVINO NPU | CPU | Requires the Intel Linux NPU driver, kernel 6.6+, Python 3, and `./linux.sh --setup-openvino`. |
| **Integrated / None** | CPU | — | Runs on logical CPU threads (slow). |

### macOS

| Hardware | Primary | Fallback | Notes |
| :--- | :--- | :--- | :--- |
| **Apple Silicon (M1 or newer)** | Metal | CPU | Uses the official Darwin arm64 stable-diffusion.cpp backend. |

> [!IMPORTANT]
> **System Requirements & Notes:**
> - **64-bit Windows 10 or Windows 11** is required for the portable Node.js 22 runtime used by the Windows launcher.
> - **glibc 2.38 or newer** is required for the prebuilt Linux backends (Ubuntu 24.04, Fedora 40+, etc.). The setup script will warn you if your glibc is older.
> - **Linux runtime libraries:** The prebuilt backends require `libgomp.so.1`; Vulkan additionally requires `libvulkan.so.1` and a working GPU driver. The setup script now checks these before installing a backend and prints the exact distro package command when one is missing.
> - **Linux OpenVINO NPU:** Intel Core Ultra, x86_64 Linux, kernel 6.6+, a working `/dev/accel/accel0` device, Python 3 with `venv`, and the Intel Linux NPU driver are required.

> [!WARNING]
> **Platform test status — no unverified claims.**
> - **Windows is not tested on a real Windows PC.** The v1.54.0 x64 executable (PE32+ console, x86-64) was started with **Wine 12.0** on Linux. It answered `/api/version` with version 1.54.0 and `platform: win32`, and served the web UI. The Windows UI was not opened, no local model was loaded, and no real Windows hardware was used.
> - **macOS is not tested.** No Mac hardware was available. The arm64 and x64 executables are built by CI, but they were not executed.
> - **Linux is the only platform tested here** (server, UI, local generation). CI compiles the Windows and macOS binaries; a successful build is not a runtime test.

---

## <a id="troubleshooting-faq"></a>🛠️ Troubleshooting & FAQ

<details>
  <summary><strong> Reset Environment: If a build fails or you want to clear dependencies</strong></summary>
  <p>Run <code>scripts/reset/reset.ps1</code> (Windows) or <code>scripts/reset/reset.sh</code> (Linux/macOS). This will clear temporary compilation and package caches to repair your environment. <em>(Note: This preserves your model weights and generated output images).</em></p>
</details>

<details>
  <summary><strong> Linux backends fail to start with <code>GLIBC_2.38 not found</code></strong></summary>
  <p>The prebuilt binaries require glibc 2.38+ (e.g. Ubuntu 24.04). If your distribution uses an older glibc version, you can upgrade your operating system or compile the backend from source (see the <a href="#building-from-source">Building From Source</a> guide below).</p>
</details>

<details>
  <summary><strong> Port Conflicts: Default port address already busy</strong></summary>
  <p>The web user interface runs on port <code>1420</code> by default. The GPU backend manager attempts to bind to port <code>8080</code> first, then automatically detects and falls back to a free system port if <code>8080</code> is already occupied.</p>
</details>

<details>
  <summary><strong> Linux ROCm not loading for AMD Radeon GPUs</strong></summary>
  <p>Ensure your AMD GPU hardware and host kernel are fully compatible with ROCm 7.13. If ROCm fails to initialize correctly, the application will automatically fall back to Vulkan acceleration.</p>
</details>

<details>
  <summary><strong> Linux uses the integrated GPU instead of the discrete GPU</strong></summary>
  <p>On dual-GPU Linux systems, Vulkan device order can put the integrated Intel GPU at <code>vulkan0</code> and the discrete AMD/NVIDIA GPU at <code>vulkan1</code>. The launcher now tries to prefer a discrete Vulkan device when <code>vulkaninfo --summary</code> is available. To force a device manually, start the app with <code>SD_VULKAN_DEVICE=vulkan1 ./linux.sh</code> or use another index such as <code>vulkan0</code>/<code>vulkan2</code>.</p>
</details>

<details>
  <summary><strong> Windows exits with code <code>3221225781</code> (0xC0000135)</strong></summary>
  <p>This code means Windows could not locate a required backend DLL:</p>
  <ul>
    <li><strong>For AMD/Intel Vulkan:</strong> Update your GPU driver to one with full Vulkan runtime support, then rerun the setup script to restore <code>app/backend/win/vulkan/</code>.</li>
    <li><strong>For NVIDIA CUDA:</strong> Install or update your NVIDIA graphics driver, then rerun the setup script to restore the CUDA runtime DLLs.</li>
  </ul>
</details>

<details>
  <summary><strong> Generation shows "server is not responding or crashed"</strong></summary>
  <p>This indicates that the local backend engine process terminated. Check your launch terminal (where you executed <code>windows.bat</code>, <code>./linux.sh</code>, or <code>./mac.sh</code>) for the exact console error. Common causes include glibc version mismatches, missing Vulkan drivers, or system out-of-memory (OOM) issues.</p>
</details>

---

## 🧭 The New Tabs & Features

Beyond the classic four workspaces, the studio now ships a full plugin ecosystem:

| Tab | What it does |
|---|---|
| **Install & History** | Shows install status of every component (Node, llama.cpp, whisper, Kokoro, SD backend), model counts, free disk space, and a log of every model you've loaded. |
| **AI Agents** | Install & run local coding agents (**Qwen Code, Aider, OpenCode, Claude Code, Codex**) with a live output console. Works with your local GGUF models or cloud APIs. |
| **Coach Studio** | A coaching agent that keeps the plan and the scoreboard: periodized blocks, check-ins, habits, memory, skill playbooks, MCP tools, momentum and weekly reviews. Full reference: [docs/COACH.md](docs/COACH.md). |
| **Control Center** | Auto model pilot (picks and loads the best model that fits), agent permissions, first-run setup and suggested downloads, and a verified USB-to-USB migration. Full reference: [docs/CONTROL.md](docs/CONTROL.md). |
| **Studio Agent** | The agent's real setup: **long-term memory**, **skill playbooks it loads itself**, **connectors** (GitHub, Telegram, Discord, HTTP), **Telegram remote control**, the **long-horizon autonomy budget**, cloud **API keys** (a removed key is shown as **Clé retirée**), studio **language**, and **copy vs move** transfer to another stick. Full reference: [docs/AGENT-STUDIO.md](docs/AGENT-STUDIO.md). |
| **Video Generator** | Five providers: **Offline motion renderer** (real MP4 drawn on the CPU, no model, no GPU, no key), **real local video models** (Wan, LTX-Video, CogVideoX, HunyuanVideo, Mochi, SVD, AnimateDiff — with GPU fit, parallel weight download, MP4 + soundtrack), **Local animated GIF** (offline still-image animation), **MiniMax Hailuo 02/H3**, or any compatible endpoint. Tasks are tracked and videos land in `app/videos/`. |
| **Terminal & system** | Persistent shell on the real machine, home-folder jump, open the folder in your file manager or a native terminal window, plus the detected agent terminals (Claude Code, Codex, Qwen, OpenCode, Aider…). |
| **Plugins** | A **33-plugin library** in 5 categories (Generation, Conversation & Agents, Internet & Models, Hardware & Backends, Interface & UX) — including Batch Model Downloads, One-Click Agent Install and Connect Local Server to Agents. Disabling a gated plugin hides its feature from the UI. |
| **Text Chat extras** | 🌐 Web search toggle, 🎤 voice input (10+ languages), 🔊 spoken replies (voice-chat mode), DeepThink reasoning, 📋 Copy on every message, ⬇️ clear **Export Markdown** header button with dates, headings, code blocks, thinking, attachments and sources. |
| **TTS** | 50+ Kokoro voices across 9 languages (incl. French Siwis) + one-click system-voice playback for many more languages. |

> **Voice Chat:** In the Text Chat tab, press the 🎤 **Voice** button, pick a language (FR, EN, ES, DE…), and speak. Your words are transcribed, answered by the local LLM, and the reply is read aloud automatically when **Talk** mode is on.

> **Coach Studio:** Open the **Coach Studio** tab → **Edit profile** (goal, focus, days per week) → **Build my plan** → check in each day. Talk to the coach in plain language: *"I'm exhausted today"*, *"move Thursday to Saturday"*, *"what did I actually complete this week?"*. It logs sessions, habits and memories with real tools, and connected MCP servers give it calendars, notes or files to work with.

> **Control Center & Jarvis:** Open **Control Center** → **Auto-pilot** → **Load best** for the code agent, chat, vision, images or video. Grant only the permissions you want under **Agent permissions**; anything denied comes back as a readable refusal, not a crash. **Move to another USB stick** copies your data (and optionally models) with a free-space check, a manifest and a **Verify** button — the source is never touched. Press `Ctrl/Cmd+J` anywhere to talk to **Jarvis**: *"statut"*, *"charge le meilleur modèle pour du code"*, *"génère une vidéo d'un chat sur la lune"*, *"migre vers E:\Studio"*.

> **Studio Agent:** Open the **Studio Agent** tab. **Memory** keeps durable notes (Jarvis and Telegram commands are recorded too) and the agent recalls them by keyword in later sessions; **Skills** lists every `SKILL.md` under `skills/` and the agent loads the full playbook on demand; **Connectors** adds GitHub (repo, issues, open an issue, comment), Telegram, Discord webhooks or any HTTP endpoint with masked secrets; **Phone** starts a real Telegram bot that answers Jarvis commands from approved chat ids only; **Autonomy** sets how many steps and minutes a run may use and previews the next continuation prompt; **Transfer** copies or moves data and models to another USB stick (`move` only deletes after the copy verified as complete).

> **Setup, language and models:** The wizard now starts with a language (10 choices) that drives the suggested chat models, voice and Jarvis; then it shows a curated shelf — chat, code, **uncensored**, **MoE** (Qwen3 30B-A3B, Mixtral, DeepSeek V2 Lite), vision, SDXL/FLUX, Whisper and video — filtered by your RAM/VRAM, with **Download everything recommended** queued one file at a time. Every agent permission is granted by default so long tasks are not interrupted, and optional cloud API keys can be pasted there.

> **Android:** The repo now has an `android/` companion app — a WebView for the studio running on your computer with microphone support. Turn on **Settings → Phone & Network Access** on the host first, then open the Wi-Fi URL in the app. CI builds `PortableAIStudio-android.apk` on every `v*` tag and attaches it to the release (`.github/workflows/android.yml`); see [android/README.md](android/README.md).

> **AI Agents:** Open the **AI Agents** tab → pick an agent (e.g. Qwen Code) → press **⚡ Auto-install** (or follow the one-line install command in a terminal) → press **Refresh** → optionally press **Connect local** to run it against your loaded local model → write a prompt and press **Run**. Output streams into the on-screen console. The **Installed on this computer** panel scans your real PATH: press **Open terminal** on any detected agent to get a live session with it, or **Install** the ones you are missing.

> **Real video models:** In **Video Generator** → *Provider Settings* → **🎬 Local video model**, pick a model (the studio recommends one that fits your VRAM), press **Download weights**, then **Generate Video**. Add a soundtrack in the *Soundtrack* card. Local generation needs Python 3.10+, `pip install torch diffusers transformers accelerate imageio[ffmpeg] pillow` and **ffmpeg** for MP4 (`winget install Gyan.FFmpeg`, `brew install ffmpeg`, or drop the binary in `tools/ffmpeg/bin`). Without ffmpeg the studio still renders an animated GIF and keeps the WAV separately — it never reports a video it did not make.

> **HF URL Import:** In the Model Manager, paste any `https://huggingface.co/<org>/<repo>` model **page** link (or a direct `/resolve/...` file link) — the studio resolves it to the best downloadable file, detects the model kind from the extension, and downloads it into the correct folder automatically. Tick several library models and press **Download selected** to fetch them **in parallel**.

---

## 🚀 Your First Chat

A fresh stick opens **Text Chat**, not an empty box. The start panel has three steps:

1. **Choose a model or an API key** — download a local GGUF from the Model Manager, or connect an OpenAI-compatible API (OpenAI, OpenRouter, Groq, Mistral, or your own URL).
2. **Test the connection** — a real, very short prompt. A bad key, a wrong URL or no network is shown in plain text, not a generic error.
3. **Send your first message** — the reply appears in the chat and the conversation is saved.

API replies arrive in pieces as the model writes them. A blinking caret shows the answer is still coming; **Stop** cuts the request and keeps the text already shown. If the server sends one block, the reply still appears normally.

Your conversations stay on the stick. The browser keeps one copy and the app folder keeps another. After a reload, the chat you were in comes back. The **History** button opens the conversation list: start a new chat, rename it, delete it, search by title or message text (the matching passage is highlighted), or export it as Markdown or JSON. The newest 100 chats are kept. **Clear all** removes every chat after a confirmation.

The API key stays in the browser tab and is sent only to the URL you entered. The setup wizard stays available in **Control Center** for hardware suggestions and permissions.

---

## 📱 Phone & Network Access

By default only this computer can open the studio (`http://localhost:1420`).

1. Open **Settings → Phone & Network Access** and press **Turn on phone access**.
2. On the phone, open the shown Wi-Fi URL and enter the 6-digit code.
3. The session lasts 30 days. **New code** signs out every device.
4. **Turn off phone access** closes the network port immediately.

A phone can chat, generate images, use speech and read the history. It cannot open a terminal, run agents or plugins, export a backup, install an update, or read the code. The page uses HTTP on the local network, so use it only on a Wi-Fi you trust. Full threat model: [docs/SECURITY.md](docs/SECURITY.md).

---

## ⌨️ Keyboard Shortcuts

| Shortcut | Action |
| :--- | :--- |
| `Enter` | Send the message in Text Chat |
| `Shift + Enter` | Add a new line without sending |
| `Esc` | Stop a running reply (keeps the text already written); when idle, clear the draft field; close the palette, a light box or a dialog |
| `Ctrl/Cmd + K` | Search every message from any tab |
| `Ctrl/Cmd + Shift + K` | Open the command palette |
| `Ctrl/Cmd + N` (or `Alt + N`) | Start a new conversation |
| `Ctrl/Cmd + E` | Export the conversation as Markdown |
| `Ctrl/Cmd + B` | Show / hide the sidebar (or the phone menu) |
| `Ctrl/Cmd + Shift + L` | Switch light / dark theme, keeping the same family (Liquid Glass, OriginOS…) |
| `Ctrl/Cmd + J` | Open / close Jarvis |
| `Ctrl/Cmd + /` | Show or hide this shortcut list from any tab |
| `↑` `↓` `Enter` | Move through and run a palette entry |
| `Tab`, then `Enter` / `Space` | Move through the sidebar and open the focused entry |

The same list is in the **Keyboard shortcuts** sheet (`Ctrl/Cmd + /`) and in the **Help** guide. `Ctrl` means `Command` on macOS. The chat header also has a direct **Export Markdown** button that saves the whole conversation (dates, headings, code blocks, thinking, attachments and sources) as a `.md` file. Each downloaded text model also has a
card with its size, measured RAM and measured speed; press **Measure on this PC**
to run a real generation and fill in the numbers.

> Backups live in **Settings → Backup & Restore**: choose *Settings only* for a
> tiny archive of your configuration and histories, or *Settings + generated
> media* to include images, transcriptions, TTS audio and videos. One automatic
> backup is also written each day (the newest three kept); each one has its own
> **Restore** button with a confirmation.

## 📚 Documentation

* [**Verify on your PC**](docs/VERIFIER.md) — eight steps, each with the result you should see.
* [**Full Tutorial**](docs/TUTORIAL.md) — complete walkthrough from first launch to advanced use.
* [**Troubleshooting & Common Errors**](docs/TROUBLESHOOTING.md) — every known error and its fix.
* [**Model Downloads**](docs/MODELS.md) — the curated model list with direct Hugging Face links.
* [**Single Executable**](docs/EXE.md) — building, moving and troubleshooting the one-file studio.
* [**Studio Code Agent**](docs/AGENT.md) — the built-in coding agent, its tools, sandbox and limits.
* [**Coach Studio**](docs/COACH.md) — plans, check-ins, metrics, skills, MCP servers and the coach API.
* [**Control Center, Setup & Migration**](docs/CONTROL.md) — auto model pilot, agent permissions, first-run wizard, USB migration, Jarvis and the new agent tools.
* [**Video Models, Sound & Agent Terminals**](docs/MEDIA.md) — the local video catalog, hardware fit, downloads, ffmpeg, soundtracks and effects, detected CLI agents, system actions and installable plugins.
* [**Portable USB Folder**](docs/PORTABLE.md) — what to copy, what stays on the key or the PC, cold start, exact tested size and the installation check.
* [**Portable Bundle & CLI**](docs/CLI.md) — the `.tar.gz` bundle, `studio` commands and auto-update.

---

## <a id="single-executable"></a>📦 Single Executable

Don't want to install anything? The studio also ships as **one executable** that contains the Node server and the built web UI. No Node.js, no npm, no `app/dist` to copy.

- **Windows x64** — `dist-exe/PortableAIStudio-win-x64.exe` (~39 MB, also linked from the Releases page).
- **Linux x64** — `dist-exe/PortableAIStudio-linux-x64` (~47 MB).

Double-click it (or run it from a USB stick): the studio creates its `app/` folder — models, outputs, chats, settings — right next to the exe, then opens `http://localhost:1420`. Moving the folder keeps everything. A second launch just focuses the running studio, a taken port moves to the next free one, `--no-browser` starts headless, and a read-only location falls back to the user's app-data folder. GPU backends and model weights are still downloaded on demand from the UI.

The build is reproducible: `npm run build:exe` (see [docs/EXE.md](docs/EXE.md) for targets, data layout and limitations).

---

## <a id="portable-bundle-cli"></a>🧰 Portable Bundle & CLI

The Releases page also publishes **one portable `.tar.gz`** — server, prebuilt UI, plugins, docs, Python tools and the `studio` launchers in a single archive. Extract it and drive the studio from a terminal:

```bash
tar -xzf PortableAIStudio-1.5.0.tar.gz
cd portable-ai-studio
./studio serve                 # or: ./studio serve --port 8080 --no-browser
./studio status                # is it running? on which port?
./studio models --kind text    # what is downloaded
./studio update check          # is a newer release out?
```

Two people can share one USB key: `./studio serve --profile alice` and
`./studio serve --profile bob --port 1421` keep separate conversations,
settings and model folders under `app/profiles/<name>/`. Without `--profile`
the classic shared layout is used, so existing sticks keep working. The same
profiles can be created, renamed, deleted and switched from **Settings →
Profiles & users** without restarting the studio. Each browser also remembers
its own profile with a cookie, so two browsers on the same server can stay on
`alice` and `bob` at the same time without ever seeing each other's
conversations or settings; the loaded text model is shared and runs one answer
at a time.

Windows uses `studio.cmd` instead of `./studio`. Both need Node.js 18+; the single executable does not. `--json` on `status`, `models`, `version`, `where` and `update` makes the output scriptable. `STUDIO_ROOT` keeps the data somewhere else (a USB stick, a NAS mount).

Two Python helpers ship with it: `tools/python/studio_report.py` prints an inventory (models, media, backends, free space) and `tools/python/hf_download.py` downloads Hugging Face files with resume support.

Full reference: [docs/CLI.md](docs/CLI.md).

---

## <a id="auto-update"></a>🔄 Auto-update

The studio can update itself from GitHub — **Settings → Updates & Version**, `studio update check` / `studio update apply`, or `GET /api/update/check` + `POST /api/update/apply`.

- Versions are compared numerically, so `1.10.0` is newer than `1.9.9`.
- The download is verified before it is used: the `.tar.gz` must contain the server, launcher and built UI; the Windows exe must be a PE file of at least 5 MB.
- Updates are **staged** in `app/updates/<version>/` and installed on the next start. Only program files are replaced — models, outputs, chats, settings and downloaded backends stay untouched.
- The Windows executable swaps itself after the studio exits and restarts automatically.

No background polling: nothing is downloaded until you ask for it. The GitHub check is cached for 5 minutes.

Every release is built by GitHub Actions (`.github/workflows/release.yml`): the bundle, the Windows executable and the Linux executable are compiled from the tagged source, checksummed in `SHA256SUMS.txt` and attached to the release — those assets are what the updater downloads. A CI workflow (`.github/workflows/ci.yml`) runs the test suite, the frontend build and the packaging step on every push.

---

## <a id="building-from-source"></a>🔨 Building From Source

The setup script (`scripts/setup/setup.sh`) now automates building and setting up the CUDA backend from source when selected. If you want to manually build all backends (CPU, Vulkan, and CUDA) at once, you can run the included `scripts/build/build_from_source.sh` script.

For macOS, the included `scripts/build/build_from_source.sh` builds the Metal backend and copies it to `app/backend/mac/sd`.

### Requirements
- `git`, `cmake`, `make` (or `ninja`), and a C++17 compiler (`g++` / `clang++`).
- For **CUDA**: the NVIDIA CUDA toolkit (`nvcc`) must be on your `PATH`.
- For **Vulkan**: the Vulkan SDK / loader, a compatible driver, and `glslc` (Ubuntu/Debian package: `glslc`).
- For **ROCm**: AMD ROCm development libraries.
- For **macOS Metal**: Apple Command Line Tools or Xcode.

### Build commands

```bash
# 1. Clone upstream
git clone https://github.com/leejet/stable-diffusion.cpp.git
cd stable-diffusion.cpp
mkdir build && cd build

# 2. Configure for your backend (pick ONE)
# CPU only
cmake .. -DSD_BUILD_SHARED_LIBS=ON -DCMAKE_BUILD_TYPE=Release

# CUDA
cmake .. -DSD_CUDA=ON -DSD_BUILD_SHARED_LIBS=ON -DCMAKE_BUILD_TYPE=Release

# Vulkan
cmake .. -DSD_VULKAN=ON -DSD_BUILD_SHARED_LIBS=ON -DCMAKE_BUILD_TYPE=Release

# ROCm
cmake .. -DSD_HIPBLAS=ON -DSD_BUILD_SHARED_LIBS=ON -DCMAKE_BUILD_TYPE=Release

# macOS Metal
cmake .. -DSD_METAL=ON -DSD_BUILD_SHARED_LIBS=ON -DCMAKE_BUILD_TYPE=Release

# 3. Build
cmake --build . --config Release -j$(getconf _NPROCESSORS_ONLN 2>/dev/null || sysctl -n hw.ncpu)

# 4. Copy the binaries into this project
cp bin/sd* /path/to/Uncensored-AI-Studio/app/backend/linux/<backend>/
```

After copying, rename the server binary to match what `scripts/server/serve.cjs` expects:
- Vulkan: `sd` → `sd-vulkan`
- ROCm: `sd` → `sd-rocm`

Then restart the app with `./linux.sh` (Linux) or `./mac.sh` (macOS).

---

## <a id="licensing"></a>📝 License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file. Bundles [stable-diffusion.cpp](https://github.com/leejet/stable-diffusion.cpp) (MIT License). Model weights are subject to their respective creators' licenses.
