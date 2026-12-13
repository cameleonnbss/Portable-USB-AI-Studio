# 🛠️ Troubleshooting & Common Errors

Every known error, its cause, and the fix. If your issue isn't listed, open an issue on GitHub with the **exact** terminal error.

---

## Launcher / Startup

### `windows.bat` closes immediately
- **Cause:** a setup step failed (download or extraction).
- **Fix:** reopen a terminal in the project folder and run `windows.bat` manually — the error stays on screen. Common culprits: blocked downloads (antivirus) or no internet on first run.

### Browser doesn't open after launch
- **Cause:** port 1420 is already used, or Node download failed.
- **Fix:** open `http://localhost:1420` manually. If nothing loads, check the terminal — it shows `EADDRINUSE` if the port is taken. Close other instances.

### `node is not recognized` (Windows)
- **Cause:** the portable Node runtime is missing or the PATH wasn't set.
- **Fix:** delete `app/tools/node*` and rerun `windows.bat` — it re-downloads Node.

### `chmod` errors on Linux/macOS
- **Fix:** run `chmod +x linux.sh` / `chmod +x mac.sh` before launching.

---

## Model Downloads

### The download stopped at 30 % and the model is not in the list
- **Cause:** the connection dropped, the Wi-Fi slept, or the Hugging Face server
  closed the transfer.
- **Fix:** press **Download** again on the same model. The studio keeps a
  `<file>.part` file and continues from the byte it reached — it does not start
  at zero. It also retries three times by itself before it reports the error.
- If the new attempt reports **Not enough disk space**, the message gives the
  file size and the free space, and keeps 64 MB of headroom. Free space (or
  delete a model you do not use) and press Download again. The partial file is
  kept.

### The models folder disappeared (USB key unplugged)
- **Cause:** the USB key was removed, or its mount point changed while the
  studio was open.
- **Signs:** the model list returns `503 MODELS_FOLDER_MISSING`, a red **Models
  folder unavailable** banner says the USB key may be unplugged, and the loaded
  model stays ready.
- **Fix:** reconnect the same key at the same path. The banner clears, the model
  list reloads, and conversations remain in `app/chat-history`. The studio does
  not create an empty models folder at the old mount point.

### The download says "Hugging Face rejected the download request"
- **Cause:** the model is gated, or the link is a model page and not a file.
- **Fix:** open the model page in a browser, accept its license, then use the
  direct `resolve/main/...` link. A token can be set in the environment for
  gated repositories.

### A model download never moves past "Reconnecting"
- **Cause:** the host is unreachable or blocks the studio.
- **Fix:** check the internet connection, then press **Stop** and start the
  download again. Stop removes the partial file; a retry after a plain failure
  keeps it.

---

## Gallery

### The grid still downloads full-size images
- **Cause:** the image has no cached thumbnail yet, and ffmpeg is not installed.
- **Fix:** open the gallery once. Each visible image is downscaled in the
  browser and cached in `app/cache/thumbnails/`, so the next visit loads the
  small file. Install ffmpeg to let the server make thumbnails for every image
  automatically.
- **Note:** the lightbox and Download always use the full file; only the grid
  uses thumbnails.

### A thumbnail is missing after I deleted the cache
- **Fix:** open the image once. The browser makes a new thumbnail, or ffmpeg
  does it if it is installed. Deleting `app/cache/thumbnails/` never deletes an
  image.

---

## Activity Centre

### The alert disappeared before I could read it
- **Fix:** open the **Activity** button in the top bar. The last 8 results stay
  under **Finished** for 30 minutes, and a click on the row opens the screen
  that owns the job.

### A finished job is not in the activity panel
- **Cause:** the panel tracks model downloads, video renders, backend installs
  and the USB copy only. A result older than 30 minutes, or one from before a
  server restart, is not kept.
- **Fix:** the job's own screen still has its result (Model Manager, Video,
  Install or Control).

### The badge shows a job but the panel is empty
- **Cause:** the server was restarted while the job was running, or the browser
  is still polling an old tab.
- **Fix:** reload the page. A job that is still running reappears on the next
  poll; a job that finished during the restart is gone from the panel.

---

## Image Generation

### "server is not responding or crashed"
- **Cause:** the stable-diffusion.cpp backend process died.
- **Fix:** check the launch terminal for the exact error. Common causes:
  - **Missing Vulkan driver** → update GPU driver, rerun setup to restore `app/backend/win/vulkan/`.
  - **Out of memory** → pick a smaller model (SD 1.5 instead of SDXL), reduce resolution in Settings.
  - **glibc mismatch (Linux)** → use a newer distro or the CPU backend.

### Windows exits with code `3221225781` (0xC0000135)
- **Cause:** a required DLL (CUDA/Vulkan runtime) is missing.
- **Fix:** update your GPU driver, then rerun the setup script to restore backend DLLs.

### Blank / black images
- **Cause:** model too big for VRAM, or the wrong VAE.
- **Fix:** lower resolution, use fewer steps, or use an SD 1.5 model.

---

## Text Chat (LLMs)

### Chat says "no model loaded"
- **Fix:** download a GGUF model in Model Manager → Text, then select it in Text Chat and press Load.

### Generation is very slow
- **Fix:** use a smaller quantized model (Q4_K_M instead of Q8), or enable GPU backend in Settings.

### "server is not responding" in Text Chat
- **Cause:** llama.cpp backend crashed or port 10086 is busy.
- **Fix:** close other instances, restart the studio. Check the terminal for OOM errors.

### Web search doesn't return results
- **Fix:** DuckDuckGo needs internet. Also verify the **External APIs & Internet** plugin is enabled.

### The Copy button does not copy
- **Cause:** browsers allow the async clipboard only on HTTPS or `localhost`. On a LAN address (`http://192.168.x.x:1420`) the studio tries the older `execCommand` path, and some browsers still block it.
- **Fix:** use `http://localhost:1420` on the machine that runs the studio, or select the text and copy it manually. The button shows **Copied** only when the write succeeded.

### Export .md is disabled
- **Cause:** the chat is empty, or a reply is still streaming.
- **Fix:** wait for the reply to finish. The file is named after the conversation and goes to your browser's Downloads folder.

---

## Speech-to-Text (Whisper)

### "Foreign Language Detected"
- **Cause:** you loaded an **English-only** Whisper model (`*.en.bin`).
- **Fix:** download a **Multilingual** model (Whisper Base Multilingual) from Model Manager → Speech.

### Transcription is empty
- **Fix:** speak closer to the microphone, reduce background noise. Check the model is loaded (green dot) before recording.

---

## Text-to-Speech (Kokoro)

### First "Speak" takes a long time / looks frozen
- **Cause:** the first generation downloads the ~80 MB ONNX model from Hugging Face. The studio pre-warms it at startup, but on a slow connection it can take a minute.
- **Fix:** wait for the first output — later generations are instant. Or open **Install & History** and confirm the TTS runtime shows *installed*.

### "Voice not found" / no voice in the list
- **Cause:** an outdated browser cache of the voice list.
- **Fix:** press **Refresh** in the TTS tab. The full voice registry (50+ voices, 9 languages) is served by the backend.

### No audio plays
- **Fix:** make sure the output WAV loads (`/tts-outputs/...wav`). If you use the **system voice** buttons (🔊 FR, EN…), your browser must have installed system voices (Windows/Edge have them by default).

---

## Video Generation

### "No API key configured"
- **Fix:** add a MiniMax API key in the Video Generator → Settings. Keys are stored locally in `app/config/video-config.json` and masked on the network.

### Task stuck on "running"
- **Fix:** the provider may still be processing — generation can take several minutes. Tasks time out after ~20 minutes.

### Videos not playing
- **Fix:** check `app/videos/` for the `.mp4`. The studio serves videos with range support for in-browser playback.

---

## AI Agents

### Agent shows "Not installed"
- **Fix:** run the install command shown for the agent, then press **Refresh** in the AI Agents tab.

### Agent output is empty
- **Cause:** the agent needs a model/API key of its own.
- **Fix:** for local-only use, point the agent at your local llama-server:
  - Aider: `aider --openai-api-base http://127.0.0.1:10086/v1 --openai-api-key local`
  - OpenCode: configure provider `ollama` or the local endpoint.
  - Claude Code / Codex: add their API keys.

### `npm` / `pip` not found
- **Fix:** install Node.js LTS (for npm agents) or Python (for Aider), or use a portable Node from `app/tools/`.

---

## Phone & Network Access

### Phone can't open the studio
- **Cause:** phone access is **off by default**; the server listens on `127.0.0.1` only.
- **Fix:** on the host, open **Settings → Phone & Network Access** → **Turn on phone access**. Use the URL shown there (not `localhost`), on the same Wi-Fi. If it still fails, allow the studio port in the computer firewall and disable AP/client isolation on the router.

### The phone shows "Phone access is locked"
- **Fix:** enter the 6-digit code shown on the host. If you lost it, press **New code** on the host (this signs out every device), or turn phone access off and on again.

### "This action is available only on the computer that runs the studio"
- **Cause:** by design. A remote device cannot open a terminal, run agents or plugins, export a backup, install an update, or read the access code. Use the host for those actions.

### The phone lost access after a new code
- **Cause:** **New code** rotates the signing secret and invalidates every session.
- **Fix:** open the studio URL again and enter the new code.

### API key visible on the network
- **Fix:** no API key is sent to a remote device, and responses mask them (only `••••` + last 4 shown). Keys are stored only on your drive.

---

## Models & Space

### "No space left on device"
- **Fix:** models are big (SDXL ~7 GB, 7B LLMs ~4-8 GB). Free up space or use a larger USB drive. The **Install & History** tab shows free space.

### Model downloads fail mid-way
- **Fix:** check internet, then retry. Partially-downloaded files are cleaned automatically.

### Deleted models still appear
- **Fix:** press Refresh in the Model Manager. Deletion removes the file immediately.

---

## Plugins & Appearance

### Toggled a plugin but nothing changed
- **Fix:** press **Save Changes** in the Plugins tab, then reload the page. Disabling *Video Generation* hides the Video tab; disabling *Uncensored Library* hides uncensored models; disabling *AI Agents* hides the Agents tab.

### Theme doesn't stick after restart
- **Fix:** theme is saved in browser `localStorage` — keep the same browser, or re-select it in Settings.

---

## Still stuck?

1. Capture the **exact** error from the terminal window (screenshot or copy).
2. Open a GitHub issue with:
   - Your OS and version
   - GPU model and driver version
   - The full error text
   - What you were doing when it failed
