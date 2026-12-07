# Changelog

All notable changes to **Uncensored AI Studio** are documented here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and
the project uses [Semantic Versioning](https://semver.org/).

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
