# Changelog

All notable changes to **Uncensored AI Studio** are documented here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and
the project uses [Semantic Versioning](https://semver.org/).

## [1.3.0] — 2026-12-07

### Added

- **Qwen abliterated sizes join the batch download queue.** Every size card in
  Model Manager → Text Models has an _Add to batch download_ checkbox, and
  **Select all sizes** queues the whole library in one press. Selected sizes use
  the same parallel downloader as the rest of the library (up to 3 files at
  once, live per-file progress, one stop button for the whole queue) and land in
  `app/llm-models/` like any other text model.
- **One quantization for every size.** A _Set every size to_ selector applies
  Q4_K_M, Q5_K_M, Q6_K or Q8_0 across all sizes that publish it, so a batch can
  be downloaded at a consistent quality. A size already queued follows the new
  quantization instead of silently dropping out of the selection.
- The quantization dropdown marks files that are already downloaded with
  `· on disk`, and the batch selection bar counts library models and Qwen sizes
  together.

### Fixed

- The batch queue no longer queues the same file twice when a model is selected
  in the library and in the Qwen library, so a shared filename cannot be
  reported as finished without being downloaded.
- A single Qwen download can no longer start while a batch is running.

## [1.2.0] — 2026-12-07

### Added

- **Qwen abliterated model library** (Model Manager → Text Models): 35 verified
  GGUF files across two families and nine sizes.
  - **Qwen 2.5 abliterated** — 3B, 7B, 14B, 32B.
  - **Qwen 3 abliterated** — 4B, 8B, 14B, 30B-A3B (mixture-of-experts) and 32B.
  - A **quantization selector per size** (Q4_K_M, Q5_K_M, Q6_K, Q8_0 where
    published) that updates the file size, the quality/size trade-off note and
    the RAM/VRAM guidance live, and remembers your choice for each size.
  - Every repository, filename and byte size was checked against the Hugging
    Face API, and all 35 download URLs answer `200`, so a download never starts
    on a missing or renamed file.
  - Each card shows the exact GGUF filename, an _already downloaded_ state, live
    progress and speed, and a link to the model page.
- `app/frontend/src/data/abliteratedModels.js` — the catalog plus
  `downloadForVariant()` / `defaultVariantForSize()` helpers.

### Fixed

- Model downloads reject any filename that is not `.gguf`, `.safetensors`,
  `.ckpt` or `.bin`, and refuse path separators.
- A web page returned with HTTP 200 (HTML/JSON error page, gated repository) is
  now rejected with a readable message instead of being written as a `.gguf`,
  and the partial file is deleted.
- Free disk space is checked before a download starts; the error names the
  required and available sizes.
- A failed or cancelled download can no longer leave the progress state stuck
  (it recovers from a dead stream or a restart), and `POST /api/download-model`
  returns the real error instead of a misleading `ok: true`.

### Improved

- README and `docs/MODELS.md` document the Qwen library, every quantization size
  and how to choose one for a machine.
- 7 new automated tests validate the catalog (unique filenames, repositories,
  quantization order, download URLs, RAM guidance) — 21 tests total.

## [1.1.0] — 2026-12-07

### Added

- **Backup & Restore** (Settings → Backup & Restore). Export the studio as a
  single portable `.tar.gz` archive and restore it on any machine.
  - Two scopes: **Settings only** (settings, plugins, model history, chat
    conversations) and **Settings + generated media** (adds images,
    transcriptions, TTS audio and videos). Model weights and backend binaries
    are never archived, so backups stay small.
  - Every archive carries a manifest (format, version, scope, creation date,
    file count, skipped files).
  - Restore shows a preview of the archive (date, scope, file count, areas)
    before anything is written, and asks for confirmation.
  - Restore is sandboxed to the workspace data folders: absolute paths, `..`
    traversal, symlinks and non-workspace paths are ignored.
  - Corrupted, truncated and foreign archives are rejected with a readable
    message instead of a raw zlib error.
  - New API: `GET /api/backup/info`, `GET /api/backup/export?scope=`,
    `POST /api/backup/import[?dryRun=1]`.
- **Command palette** — press **Ctrl/Cmd + K** (or the search button in the
  status bar) to jump to any tab or run quick actions (toggle sidebar, toggle
  theme, open backups, stop the local server). Arrow keys navigate, Enter runs,
  Escape closes.
- **Global shortcuts** — **Ctrl/Cmd + B** toggles the sidebar, **Ctrl/Cmd +
  Shift + L** switches light/dark.
- **Error boundary** — a rendering error in any tab now shows a recovery screen
  with the error, its component stack, a copy button and “Reload studio”
  instead of a blank page.
- **Remembered tab** — the studio reopens on the tab you were last using.

### Fixed

- **Server** no longer hangs or dies on an unexpected handler exception: every
  request is wrapped and answers `500` instead of leaving the browser waiting.
- **Image proxy** no longer crashes with `ERR_HTTP_HEADERS_SENT` when the
  upstream fails after streaming has started.
- **`POST /api/plugins`** validates its payload instead of writing a corrupted
  `plugins.json` (`400` with a clear message).
- **`POST /api/download-model`** validates the URL and refuses non-HTTP schemes.
- **Gallery** distinguishes a failed load from an empty gallery, with a retry
  banner; the lightbox no longer closes when clicking Download or the image,
  can be dismissed with Escape, and thumbnails are keyboard accessible.
- **Server tab** keeps “Clear view” cleared across the 2.5 s polling instead of
  restoring the logs, reports an unreachable server instead of staying silent,
  and no longer shows two buttons that do the same thing.
- **Install** and **Video** tabs no longer flash “requires the local server” on
  first paint, and a failed status load shows an error card with a retry rather
  than an endless “Loading…”.
- **Video tab** lists failed tasks with their error instead of silently dropping
  them; invalid dates and missing media URLs no longer break the layout.
- **Dialogs** can be dismissed with Escape or a click on the backdrop, and take
  focus when they open.

### Improved

- Visible keyboard focus on every interactive element, including the custom
  Material-style buttons, plus full support for `prefers-reduced-motion`.
- Backup exports are capped at 512 MB with an actionable message, and partial
  downloads (`.part`, `.tmp`) are excluded from archives.
- 5 new automated tests cover backup/restore round-trips, scope separation,
  dry runs, path-traversal rejection and corrupted archives.

## [0.1.0] — 2026-11-27

- Initial import: portable local AI studio for Stable Diffusion, llama.cpp,
  Whisper and Kokoro TTS, with model manager, gallery, plugins, AI agents,
  server/terminal tabs, video generation and multi-language voices.
