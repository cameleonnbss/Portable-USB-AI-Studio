# 📚 Full Tutorial — Uncensored AI Studio

A complete walkthrough: from first launch to advanced AI-agent workflows.

---

## 1. First Launch

1. Copy the project folder to your PC or USB drive.
2. Double-click the launcher for your platform:
   - **Windows:** `windows.bat`
   - **Linux:** `./linux.sh` (run `chmod +x linux.sh` first)
   - **macOS:** `./mac.sh` (run `chmod +x mac.sh` first)
3. On first run the setup downloads a **portable Node.js** runtime and the **GPU/CPU backends** (stable-diffusion.cpp, llama.cpp, whisper.cpp, Kokoro). Everything is stored inside `app/` — nothing is installed system-wide.
4. Your browser opens **http://localhost:1420**.
5. The **Text Chat** opens first. If no model is configured, a three-step
   panel asks you to choose a local model or an OpenAI-compatible API key,
   test the connection, then send a first message. The setup wizard stays
   available under **Control Center** and `Ctrl/Cmd+K`.

> If nothing opens, look at the terminal window — it prints the URL and any errors.

---

## 2. Install Components

Open the **Install & History** tab:

- It shows the install status of all 6 components (Frontend, Node, Image backend, Text backend, Speech backend, TTS runtime).
- It shows **model counts** per category and **free disk space**.
- The **Model History** list shows every model you've loaded with timestamps.

If a component shows *missing*, the setup scripts were interrupted — rerun the platform launcher and it will finish the download.

---

## 3. Download Your First Model

### Text model (chat)
1. Open the **Model Manager** tab.
2. Switch to the **Text** type.
3. Click a recommended model (e.g. *Qwen2.5 Coder 0.5B*) → **Download**.
4. When it finishes, open **Text Chat**, pick the model, and chat.

### Uncensored models
- In the **Text** type, scroll to the **Uncensored** group — one-click downloads of Gemma 2 Abliterated, Qwen 3.5 9B Aggressive, NemoMix 12B, Dolphin, Mistral, and more.
- In the **Image** type, the uncensored group includes **Pony Diffusion V6 XL**.

### Image model
1. Model Manager → **Image** type.
2. Download e.g. *DreamShaper XL* or *Juggernaut XL*.
3. Open **Image Generation**, select the model, write a prompt.

### Speech + TTS models
1. Model Manager → **Speech** type → download a **Whisper Multilingual** model (needed for non-English transcription).
2. Model Manager → **TTS** type → download a Kokoro model.

---

## 4. Paste Any Hugging Face Link

You don't need to use the curated library:

1. Go to any model page on Hugging Face (e.g. `https://huggingface.co/Qwen/Qwen2.5-Coder-7B-Instruct-GGUF`).
2. Open the **Files** tab, click the file you want (a `.gguf`, `.safetensors` or `.bin`).
3. Copy the URL (it looks like `https://huggingface.co/<org>/<repo>/resolve/main/<file>`).
4. In the Model Manager, paste it into the **download URL** box and press **Download**.
5. The studio **detects the type automatically** (GGUF → Text, safetensors → Image, bin → Speech) and saves it into the right folder.

---

## 5. Video Generation

1. Open the **Video Generator** tab.
2. Get a **MiniMax API key** (platform.minimaxi.com) or use any OpenAI-compatible video endpoint.
3. Paste the key in **Settings** (it's masked on the network — only the last 4 characters are ever shown).
4. Write a prompt, choose resolution/duration/aspect ratio, press **Generate**.
5. Finished videos appear in the history and are saved in `app/videos/`.

---

## 6. AI Agents (local coding agents)

The **AI Agents** tab lets you run real terminal coding agents from the web UI:

1. Open **AI Agents**.
2. Pick an agent:
   - **Qwen Code** — `npm install -g @qwen-code/qwen-code --prefix "<studio>\app\agents\bin"`
   - **Aider** — `pip install aider-chat` (works with your local llama-server via `--openai-api-base http://127.0.0.1:10086/v1`)
   - **OpenCode** — `npm install -g opencode-ai --prefix "<studio>\app\agents\bin"`
   - **Claude Code** — `npm install -g @anthropic-ai/claude-code --prefix "<studio>\app\agents\bin"` (needs Anthropic API key)
   - **Codex** — `npm install -g @openai/codex --prefix "<studio>\app\agents\bin"` (needs OpenAI API key)
3. Run the install command in a terminal, then press **Refresh** in the tab.
4. Once *Installed*, write a prompt and press **Run** — output streams into the console.

> 💡 For local-only agents, point them at your local llama-server:
> `aider --openai-api-base http://127.0.0.1:10086/v1 --openai-api-key local`

---

## 7. Voice Chat (multi-language)

1. In **Text Chat**, press the **Voice** button (🎤) and pick a language (FR, EN, ES, DE, IT, PT, JA, ZH, KO, HI).
2. Speak into your microphone — your words are transcribed into the input box.
3. Press **Talk** to enable spoken replies: after the model answers, the reply is read aloud in your chosen language.
4. The studio works fully with Whisper Multilingual for transcription.

---

## 8. Web Search in Chat

1. In **Text Chat**, press the **Web** button to enable web search.
2. Ask a question — the model searches DuckDuckGo and answers with up-to-date sources shown under its reply.

---

## 9. Chat: Copy & Export

- **Copy one message:** press **Copy** under any bubble. The label changes to
  **Copied** for a moment. Code blocks are copied exactly as shown.
- **Export the whole conversation:** press **Export .md** in the chat header
  (the download icon on a phone). The browser downloads a file named after the
  conversation, e.g. `My-Chat-2026-12-11.md`.
- The file uses `## User` and `## Assistant` headings, keeps fenced code blocks,
  puts the model's thinking in a collapsed **Thinking** block, and lists web
  sources as links. It opens in any Markdown editor.
- Copy and Export are disabled while a reply is streaming, so a file never
  contains a half-written answer.

### Keyboard in chat

- **Enter** sends the message. **Shift+Enter** adds a new line.
- **Ctrl+K** (or **Cmd+K** on macOS) opens conversation search in Text Chat.
  Type a title or any word from a message. The matching passage is highlighted.
- **Escape** stops a reply that is still being written.
- The same list is in the **Help** guide.

### Keyboard on the sidebar

- Press **Tab** to move through the sidebar: every entry takes focus and shows
  a visible outline.
- Press **Enter** or **Space** to open the focused entry.
- The active tab is marked with `aria-current`. Saved chats under **Text Chat**
  work the same way; the arrow next to the name opens or closes the list.

---

## 10. Phone & Network Access

By default the studio answers only on the computer that runs it
(`http://localhost:1420`). No other device can connect.

1. Open **Settings → Phone & Network Access**.
2. Press **Turn on phone access**. The card shows the Wi-Fi URL and a 6-digit
   access code.
3. On the phone or tablet, open that URL (same Wi-Fi) and enter the code.
4. The session lasts 30 days. Press **New code** to sign out every device.
5. Press **Turn off phone access** to close the network port immediately.

A remote device can chat, generate images, use speech and read the history. It
cannot open a terminal, run agents or plugins, drive the desktop, export a
backup, install an update, or read the access code. The code is shown only on
the host.

The page uses HTTP on the local network, not HTTPS. Use it only on a Wi-Fi you
trust. If the phone shows **Phone access is off**, turn it on on the host. If it
cannot connect, check the same Wi-Fi, the URL from the card (not `localhost`),
and the computer firewall for the studio port.

---

## 11. Plugins & Appearance

- **Plugins tab:** browse the **33-plugin library** grouped in 5 categories (Generation, Conversation & Agents, Internet & Models, Hardware & Backends, Interface & UX), toggle each with its checkbox, and press **Save Changes**. Disabling a gated plugin hides that feature from the interface.
- **Appearance:** use the theme switcher in the Settings tab to flip between Light / Dark / High-contrast / AMOLED looks.
- **Desktop launcher:** press the *Create desktop launcher* button to drop a shortcut on your desktop.
- **Phone access:** off by default. Turn it on in **Settings → Phone & Network Access**; see section 10.

---

## 12. Activity Centre

The **Activity** button in the top bar follows the long jobs from any screen:
model downloads (single and the parallel batch), video renders, backend
installs and the USB copy.

- While a job runs, the button shows a spinner and a count, and the browser tab
  title starts with `(n)`. Open the panel to see **Running** with progress,
  speed and ETA.
- Click a row to open the screen that owns the job: Model Manager, Video,
  Install or Control.
- When a job finishes, fails or is stopped, a toast appears in the bottom-right
  with **View** and **Dismiss**. The last 8 results stay in the panel for
  30 minutes.
- Results that were already there when the app opened are listed under
  **Finished** but do not raise an alert again. The studio remembers what it
  announced in the browser's `localStorage`.
- The tracker lives in the server process: after a restart, a job that is still
  running reappears on the next poll, but a result from before the restart is
  not kept.

---

## 13. Where Are My Files?

| Content | Folder |
|---|---|
| Image models | `app/models/` |
| Text (GGUF) models | `app/llm-models/` |
| Speech models | `app/speech-models/` |
| TTS models | `app/tts-models/` |
| Generated images | `app/outputs/` |
| Videos | `app/videos/` |
| TTS audio | `app/tts-outputs/` |
| Transcriptions | `app/transcriptions/` |
| Chat history | `app/chat-history/` |
| Config (plugins, video key…) | `app/config/` |
| Agent installs | `app/agents/` |
| Gallery thumbnails | `app/cache/thumbnails/` (safe to delete) |

---

## 14. Gallery & Thumbnails

The **Gallery** tab shows every image the studio saved in `app/outputs`.

- The grid loads a **400 px JPEG thumbnail** for each card, not the full image.
  Click a card to open the lightbox: that view and the **Download** button use
  the full-size file.
- New images get a thumbnail when they are saved. Older images get one from
  ffmpeg if it is installed; without ffmpeg, the browser makes one the first
  time you view the image and caches it in `app/cache/thumbnails/`.
- The grid renders 48 cards at a time. Scroll down and the next page loads by
  itself; the **Load more** button does the same. An image is requested only
  when its card is near the screen.
- Deleting an image also deletes its thumbnail. You can delete the whole
  `app/cache/thumbnails/` folder at any time; it is rebuilt on demand.

---

## 15. Update / Re-setup

- Rerun the platform launcher (`windows.bat` / `linux.sh` / `mac.sh`) — it repairs missing components without deleting your models.
- To reset everything except your models, delete `app/backend/`, `app/llm-backend/`, `app/speech-backend/`, `app/tts-runtime/`, and `app/tools/`, then rerun the launcher.

---

## 16. FAQ

**Q: The web UI doesn't open?**  
A: Check the terminal. Port 1420 may be busy — close other instances or free the port.

**Q: Where are my chats stored?**  
A: In `app/chat-history/` as JSON, one file per conversation.

**Q: Can I run two instances?**  
A: No — the server binds one port. Close the first before launching again.

**Q: Does it need internet?**  
A: Only for first-run downloads and optional web search / cloud agents. After setup, everything runs offline.
