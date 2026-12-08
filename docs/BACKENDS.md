# Installing the native engines from the app

The text, speech, image and voice engines are native builds, not npm packages:

| Engine | What runs | Binary / module | Where it lives |
| --- | --- | --- | --- |
| Text | llama.cpp server (GGUF models) | `llama-server` | `app/llm-backend/<os>/<variant>` |
| Speech | whisper.cpp | `whisper-cli` | `app/speech-backend/<os>/cpu` |
| Image | stable-diffusion.cpp | `sd-server-cpu` (`sd-cpu.exe`, `sd`) | `app/backend/{linux,win}/cpu`, `app/backend/mac` |
| Voice | Kokoro 82M through kokoro-js | `kokoro-js` npm package | `app/tts-runtime` |

Until 1.36 they came only from `scripts/setup/*.sh` / `*.ps1` in a terminal, so
a fresh copy of the studio could download a GGUF model and still answer
"llama.cpp is not installed". **Install & History → Local engines** now installs
each one with a click, and the download is the official GitHub build for the
machine.

## API

```
GET  /api/backends                 # [{kind, installed, supported, path, expected, asset, release, hint}]
POST /api/backends/install {kind}  # kind: "text" | "speech" | "image" | "tts"
GET  /api/backends/install         # {status, phase, progress, bytesDone, bytesTotal, log, error}
POST /api/backends/install/cancel
```

The job is one at a time, survives closing the tab (it lives in the server), and
reports real byte counts while downloading. Cancelling stops the child process;
starting again re-downloads and extracts over the same folder.

## What gets downloaded

* **Text**: `llama-<release>-bin-<platform>-<arch>.tar.gz` (or `-win-cpu-x64.zip`)
  from `ggml-org/llama.cpp`, default release `b9668`, overridable with
  `LLAMA_RELEASE`.
* **Speech**: `whisper-bin-<platform>-<arch>.tar.gz` (or `whisper-bin-x64.zip`)
  from `ggml-org/whisper.cpp`, default `v1.9.1`, overridable with
  `WHISPER_RELEASE`. macOS has no portable archive — the panel says so and points
  at Homebrew instead of pretending.
* **Voice**: `npm install --prefix app/tts-runtime kokoro-js`. npm is taken from
  the bundled `app/tools/node-*` runtime when present, then from `PATH`.

Archives are extracted with the system `tar`, which handles both tar.gz and zip
(bsdtar on Windows and macOS, GNU tar on Linux). Files are flattened into the
target folder and **symlinks are followed**, because llama.cpp ships
`libllama-common.so.0` as a link to `…so.0.15.1`: copying only regular files left
`llama-server` failing with "error while loading shared libraries".

## Model files are still separate

Installing the engine does not download weights:

* text → a `.gguf` in `app/llm-models` (Model Manager, or any Hugging Face link)
* speech → a `ggml-*.bin` in `app/speech-models`
* voice → the Kokoro manifest from TTS → Models (the ONNX cache is managed by
  kokoro-js under `app/tts-cache`)

`llm-models/`, `speech-models/`, `tts-models/`, `tts-runtime/`, `tts-cache/`,
`llm-backend/`, `speech-backend/` are all git-ignored and rebuilt by these
installers.

## Verified on Linux x64 without a GPU

* text: `llama-b9668-bin-ubuntu-x64.tar.gz` installed (38 MB, 38 shared libs),
  `llama-server` started on CPU, Qwen2.5-0.5B-Instruct Q4_K_M answered through
  `POST /api/llm/chat`.
* speech: `whisper-bin-ubuntu-x64.tar.gz` installed, `ggml-tiny.en.bin`
  transcribed the JFK sample in 1.1 s: *"And so my fellow Americans ask not what
  your country can do for you, ask what you can do for your country."*
* image: `sd-master-19bdfe2-bin-Linux-Ubuntu-24.04-x86_64.zip` installed from
  the app (64 MB, `sd-server-cpu` + `libstable-diffusion.so`), Realistic Vision
  V5.1 loaded on CPU and a 320×320, 20-step render came back in 269 s.

Not verified here: Windows and macOS binaries, CUDA/Vulkan acceleration, and
`llama-server` on Apple silicon.
