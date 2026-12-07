# One executable — Portable AI Studio

The whole studio (HTTP server + built web UI) is packaged into **one executable**.
Nothing has to be installed: no Node.js, no npm, no `app/dist` folder to copy.

Four builds are produced by the same script:

| File | Platform | Size | In the repository |
|---|---|---|---|
| `dist-exe/PortableAIStudio-win-x64.exe` | Windows 10/11 x64 | ~39 MB | yes |
| `dist-exe/PortableAIStudio-linux-x64` | Linux x64 (glibc 2.31+) | ~47 MB | built locally |
| `dist-exe/PortableAIStudio-macos-arm64` | macOS 11+ Apple Silicon | ~45 MB | built locally |
| `dist-exe/PortableAIStudio-macos-x64` | macOS 11+ Intel | ~50 MB | built locally |
| `dist-release/PortableAIStudio-1.7.0.tar.gz` | any OS with Node.js 18+ | ~0.5 MB | yes |

The macOS binaries are cross-compiled by `pkg` on the Linux CI runner, so every
release workflow attaches all four executables plus `SHA256SUMS.txt`.

The Windows build is committed so it can be downloaded straight from GitHub
(raw file in `dist-exe/`, or the link on the Releases page). The Linux build is
produced by the same command and kept out of git to avoid duplicating 47 MB on
every rebuild.

## First launch

1. Copy the executable to a USB stick or any folder.
2. Double-click it (Windows), or run `./PortableAIStudio-linux-x64` (Linux) or
   `./PortableAIStudio-macos-arm64` (Apple Silicon; use the `-x64` build on Intel).
   On macOS the binaries are unsigned, so the first launch needs
   `chmod +x ./PortableAIStudio-macos-arm64` and either right-click → **Open** or
   `xattr -d com.apple.quarantine ./PortableAIStudio-macos-arm64`.
3. The studio creates its data folders next to the executable and opens
   `http://localhost:1420` in the default browser.

```
YourFolder/
├─ PortableAIStudio-win-x64.exe
└─ app/                 ← created on first run, stays next to the exe
   ├─ models/           image checkpoints
   ├─ llm-models/       GGUF text models
   ├─ speech-models/    Whisper models
   ├─ tts-models/       Kokoro voices
   ├─ outputs/          generated images
   ├─ videos/           generated videos
   ├─ transcriptions/   speech transcripts
   ├─ tts-outputs/      generated audio
   ├─ chat-history/     chat conversations
   └─ config/           settings, plugins, model history
```

Because the data lives beside the executable, moving the folder (or the USB
stick) keeps every model, setting and conversation. Nothing is written to
`AppData`, the registry, or a system folder.

If the executable sits in a read-only place (Program Files, a mounted image),
the launcher prints a notice and keeps its data in
`%APPDATA%\Portable-AI-Studio` (Windows) or
`~/.local/share/Portable-AI-Studio` (Linux) instead. Set `STUDIO_ROOT` to force
a specific folder.

## Behaviour details

- **Ports** — the frontend starts on `1420`. If that port is taken by another
  program, the next free port up to `1469` is used and printed in the console.
  `--port 1500` (or `PORT=1500`) forces a port.
- **Second launch** — if the studio already answers on 1420, the new process
  does not start a second server: it just opens the running one and exits.
- **Browser** — `--no-browser` (or `STUDIO_NO_BROWSER=1`) starts the server
  without opening a browser, handy for a headless machine or a shortcut.
- **Console** — keep the console window open while the studio runs; closing it
  (or Ctrl+C) stops the server.

## What is *not* inside the executable

The engine binaries are large, platform-specific and often GPU-specific, so the
studio installs them on demand from its own UI (Server / Install tabs), exactly
like the source build:

- `stable-diffusion.cpp` backend → `app/backend/…`
- `llama.cpp` server → `app/llm-backend/…`
- Whisper / Kokoro runtimes → `app/speech-backend`, `app/tts-backend`

Model weights are downloaded by the Model Manager (including the Qwen
abliterated library and its batch queue). The executable itself is therefore
small and can ship on the same USB stick as the models.

## Release artifacts and CI

Publishing a release runs `.github/workflows/release.yml`, which rebuilds from
the tagged source and attaches:

- `PortableAIStudio-<version>.tar.gz` — the portable bundle;
- `PortableAIStudio-win-x64.exe` and `PortableAIStudio-linux-x64` — the single
  executables;
- `SHA256SUMS.txt` — checksums for all three.

Those assets are what the auto-updater downloads, so a release becomes
installable from Settings → *Updates & Version* as soon as the workflow ends.
The Windows and bundle copies committed in `dist-exe/` and `dist-release/`
remain the fallback used when a release has no attached assets.

## Command line and auto-update

The same executable and the portable `.tar.gz` bundle run without a browser:

```bash
PortableAIStudio-linux-x64 serve --port 8080 --no-browser
PortableAIStudio-linux-x64 status
PortableAIStudio-linux-x64 models --kind text
PortableAIStudio-linux-x64 update check
```

`studio help` lists everything; `docs/CLI.md` is the full reference.

Auto-update keeps an install current without reinstalling:

- **Settings → Updates & Version** checks GitHub, shows the release notes and
  downloads the matching artifact.
- Updates are staged in `app/updates/<version>/` and applied on the next start.
  Only program files are replaced; models, outputs, chats, settings and
  downloaded backends stay where they are.
- The Windows executable downloads a fresh PE binary, verifies it (PE header,
  at least 5 MB), then a detached helper swaps the file once the studio exits
  and restarts it.
- Linux/macOS executables cannot replace themselves while running: the check
  still works and points at the portable `.tar.gz` for the update.
- Nothing is downloaded in the background; the GitHub check is cached for five
  minutes and an install always needs an explicit action.

## Building it yourself

```bash
# Windows build (default)
npm run build:exe

# Both platforms
npm run build:exe -- --targets win-x64,linux-x64

# Re-package without rebuilding the frontend
npm run build:exe -- --skip-build

# Other targets
npm run build:exe -- --targets win-arm64,linux-arm64
```

The script builds `app/frontend` (unless `--skip-build`), then runs
[`pkg`](https://github.com/vercel/pkg) with the `bin` + `pkg` section of the root
`package.json`. The first run downloads a Node 18 base binary (~40 MB) into
`~/.pkg-cache`; later builds are offline. Output goes to `dist-exe/`.
Every build is checked before it is reported as successful: the file must exist,
weigh more than 5 MB (so the embedded frontend is really there) and start with
the right magic bytes (`MZ` for Windows, `ELF` for Linux).

`pkg` is deprecated upstream but remains the only tool that cross-builds a
self-contained Node executable for Windows from Linux without a Windows
toolchain; the version is pinned (`pkg@5.8.1`) so builds stay reproducible.

## Known limitations

- The executables are **unsigned**. Windows SmartScreen may show
  “Windows protected your PC” on first run: choose *More info → Run anyway*.
  macOS builds additionally need signing/notarization before distribution.
- The Windows artifact is cross-built on Linux; the packaging step is verified
  (PE header, size, embedded assets) but the Windows binary itself is not
  executed in this repository's checks. The Linux build of the same entry point
  is run end-to-end (serves the UI, answers the API, creates its data folders).
- The studio needs a writable folder next to the executable, unless
  `STUDIO_ROOT` (or the automatic fallback) points somewhere writable.
- Only the web UI and the Node server are embedded; GPU backends and model
  weights are downloaded on demand, as described above.
- Automatic binary self-update is Windows-only. On Linux/macOS, update by
  downloading the portable `.tar.gz` and running `./studio serve`.
- The portable bundle needs Node.js 18+ on the machine; the executable does
  not.
