# 📥 Model Downloads

All models are free, open-source weights from Hugging Face. Download them in the studio via **Model Manager** (one-click) or with the direct links below (then drag-and-drop into the right folder).

## Interrupted downloads resume

Model weights are large, so a dropped connection must not throw away an hour of
downloading.

- The studio writes to `<file>.part` while it downloads and keeps that file when
the connection fails.
- It retries three times on its own. Each retry asks the server only for the
bytes that are still missing (an HTTP `Range` request).
- If all four attempts fail, the partial file stays. Press **Download** again
and the download continues where it stopped — it does not start at byte 0.
- **Stop** deletes the partial file, so a stopped download starts clean later.
- A server that does not support `Range` restarts from zero; the file is still
correct, it is just downloaded again.

This applies to the single model download, the parallel batch (up to three
files at once) and the local video models, whose weights reach tens of
gigabytes. The progress line shows **resumed at …** when bytes came from an
earlier run and **Reconnecting (1/3)** while it waits to retry.

---

## 💬 Uncensored Text Models (GGUF — put in `app/llm-models/`)

| Model | Size | Hugging Face URL |
|---|---|---|
| Gemma 2 2B Abliterated | ~2 GB | https://huggingface.co/.../resolve/main/...gguf |
| Gemma 4 Heretic | ~3-8 GB | see Model Manager → Uncensored |
| Qwen 3.5 9B Aggressive | ~6 GB | see Model Manager → Uncensored |
| NemoMix Unleashed 12B | ~8 GB | see Model Manager → Uncensored |
| Dolphin 2.x 8B | ~5 GB | see Model Manager → Uncensored |
| Mistral 7B Instruct v0.3 | ~4.5 GB | https://huggingface.co/TheBloke/Mistral-7B-Instruct-v0.3-GGUF |
| Llama 3.2 3B | ~2 GB | https://huggingface.co/ggml-org/llama-3.2-3B-instruct-GGUF |
| Phi 3.5 mini | ~2.5 GB | https://huggingface.co/microsoft/Phi-3.5-mini-instruct-gguf |

> The exact uncensored URLs are maintained inside the Model Manager's **Uncensored** group — they're checked and updated with the app.

---

## 🧠 Qwen Abliterated Models — choose size & quantization (GGUF — `app/llm-models/`)

"Abliterated" means the refusal behaviour was removed directly from the weights, so the model answers instead of lecturing. These are normal GGUF files for llama.cpp.

**How to download:** Model Manager → **Text Models** → the Qwen abliterated library → pick a size → pick a quantization in the dropdown → **Download**. The file is saved to `app/llm-models/` and appears in your local model list when it finishes.

**Downloading several at once:** tick _Add to batch download_ on each size you want (or press **Select all sizes**), then **Download selected**. Qwen sizes join the normal batch queue, so they download in parallel (up to 3 files at once) with per-file progress and one stop button. _Set every size to_ applies a single quantization (Q4_K_M, Q5_K_M, Q6_K, Q8_0) to every size that publishes it; a size without that quantization keeps its current one. Quantizations already on disk are marked `· on disk` in the dropdown.

Every size below is a real, verified file on Hugging Face. Sizes are the GGUF file size, not the RAM required.

### Qwen 2.5 Instruct — Abliterated

| Size | Params | Context | Q4_K_M | Q5_K_M | Q6_K | Q8_0 | Hugging Face repo |
|---|---|---|---|---|---|---|---|
| 3B — smallest | 3B | 32,768 | 1.93 GB | 2.22 GB | 2.54 GB | 3.29 GB | [mradermacher/Qwen2.5-3B-Instruct-abliterated-GGUF](https://huggingface.co/mradermacher/Qwen2.5-3B-Instruct-abliterated-GGUF) |
| 7B — balanced | 7B | 32,768 | 4.68 GB | 5.44 GB | 6.25 GB | 8.10 GB | [mradermacher/Qwen2.5-7B-Instruct-abliterated-GGUF](https://huggingface.co/mradermacher/Qwen2.5-7B-Instruct-abliterated-GGUF) |
| 14B — higher quality | 14B | 32,768 | 8.99 GB | 10.51 GB | 12.12 GB | 15.70 GB | [mradermacher/Qwen2.5-14B-Instruct-abliterated-GGUF](https://huggingface.co/mradermacher/Qwen2.5-14B-Instruct-abliterated-GGUF) |
| 32B — maximum quality | 32B | 32,768 | 19.85 GB | — (not published) | 26.89 GB | 34.82 GB | [zetasepic/Qwen2.5-32B-Instruct-abliterated-v2-GGUF](https://huggingface.co/zetasepic/Qwen2.5-32B-Instruct-abliterated-v2-GGUF) |

### Qwen 3 — Abliterated

| Size | Params | Context | Q4_K_M | Q5_K_M | Q6_K | Q8_0 | Hugging Face repo |
|---|---|---|---|---|---|---|---|
| 4B — smallest | 4B | 40,960 | 2.50 GB | 2.89 GB | 3.31 GB | 4.28 GB | [bartowski/mlabonne_Qwen3-4B-abliterated-GGUF](https://huggingface.co/bartowski/mlabonne_Qwen3-4B-abliterated-GGUF) |
| 8B — balanced | 8B | 40,960 | 5.03 GB | 5.85 GB | 6.73 GB | 8.71 GB | [bartowski/Goekdeniz-Guelmez_Josiefied-Qwen3-8B-abliterated-v1-GGUF](https://huggingface.co/bartowski/Goekdeniz-Guelmez_Josiefied-Qwen3-8B-abliterated-v1-GGUF) |
| 14B — higher quality | 14B | 40,960 | 9.00 GB | 10.51 GB | 12.12 GB | 15.70 GB | [mradermacher/Qwen3-14B-abliterated-GGUF](https://huggingface.co/mradermacher/Qwen3-14B-abliterated-GGUF) |
| 30B-A3B (MoE) — fast large model | 30B total / 3B active | 262,144 | 18.56 GB | 21.73 GB | 25.09 GB | 32.48 GB | [mradermacher/Huihui-Qwen3-30B-A3B-Instruct-2507-abliterated-GGUF](https://huggingface.co/mradermacher/Huihui-Qwen3-30B-A3B-Instruct-2507-abliterated-GGUF) |
| 32B — maximum quality | 32B | 40,960 | 19.76 GB | 23.21 GB | 26.88 GB | 34.82 GB | [mradermacher/Qwen3-32B-abliterated-GGUF](https://huggingface.co/mradermacher/Qwen3-32B-abliterated-GGUF) |

### Qwen 2.5 Coder — Abliterated

Coding-specialised Qwen 2.5 with the refusal direction removed. Same quantization scheme; the 32B conversion also publishes Q5_K_M.

| Size | Params | Context | Q4_K_M | Q5_K_M | Q6_K | Q8_0 | Hugging Face repo |
|---|---|---|---|---|---|---|---|
| 7B — coding on modest hardware | 7B | 32,768 | 4.68 GB | 5.44 GB | 6.25 GB | 8.10 GB | [mradermacher/Qwen2.5-Coder-7B-Instruct-abliterated-GGUF](https://huggingface.co/mradermacher/Qwen2.5-Coder-7B-Instruct-abliterated-GGUF) |
| 14B — stronger refactors | 14B | 32,768 | 8.99 GB | 10.51 GB | 12.12 GB | 15.70 GB | [mradermacher/Qwen2.5-Coder-14B-Instruct-abliterated-GGUF](https://huggingface.co/mradermacher/Qwen2.5-Coder-14B-Instruct-abliterated-GGUF) |
| 32B — maximum coding quality | 32B | 32,768 | 19.85 GB | 23.26 GB | 26.89 GB | 34.82 GB | [mradermacher/Qwen2.5-Coder-32B-Instruct-abliterated-GGUF](https://huggingface.co/mradermacher/Qwen2.5-Coder-32B-Instruct-abliterated-GGUF) |

### Llama 3 — Abliterated

| Size | Params | Context | Q4_K_M | Q5_K_M | Q6_K | Q8_0 | Hugging Face repo |
|---|---|---|---|---|---|---|---|
| 3.2 3B — ultra light | 3B | 131,072 | 2.24 GB | 2.59 GB | 2.97 GB | 3.84 GB | [mradermacher/Llama-3.2-3B-Instruct-abliterated-GGUF](https://huggingface.co/mradermacher/Llama-3.2-3B-Instruct-abliterated-GGUF) |
| 3.1 8B — balanced | 8B | 131,072 | 4.92 GB | 5.73 GB | 6.60 GB | 8.54 GB | [mradermacher/Llama-3.1-8B-Instruct-abliterated-GGUF](https://huggingface.co/mradermacher/Llama-3.1-8B-Instruct-abliterated-GGUF) |

### Gemma 3 — Abliterated

Gemma 3 is natively multimodal; these single-file GGUFs are the text models. The repository also publishes a separate `mmproj` file if you want to load vision with llama.cpp manually.

| Size | Params | Context | Q4_K_M | Q5_K_M | Q6_K | Q8_0 | Hugging Face repo |
|---|---|---|---|---|---|---|---|
| 4B — smallest | 4B | 131,072 | 2.49 GB | 2.83 GB | 3.19 GB | 4.13 GB | [mradermacher/gemma-3-4b-it-abliterated-GGUF](https://huggingface.co/mradermacher/gemma-3-4b-it-abliterated-GGUF) |
| 12B — balanced | 12B | 131,072 | 7.30 GB | 8.45 GB | 9.66 GB | 12.51 GB | [mradermacher/gemma-3-12b-it-abliterated-GGUF](https://huggingface.co/mradermacher/gemma-3-12b-it-abliterated-GGUF) |
| 27B — highest quality | 27B | 131,072 | 16.55 GB | 19.27 GB | 22.17 GB | 28.71 GB | [mradermacher/gemma-3-27b-it-abliterated-GGUF](https://huggingface.co/mradermacher/gemma-3-27b-it-abliterated-GGUF) |

### DeepSeek R1 Distill — Abliterated

Reasoning-distilled Qwen 2.5 7B. It writes its thinking out before the answer, which suits math and multi-step questions.

| Size | Params | Context | Q4_K_M | Q5_K_M | Q6_K | Q8_0 | Hugging Face repo |
|---|---|---|---|---|---|---|---|
| 7B distill — reasoning | 7B | 32,768 | 4.68 GB | 5.44 GB | 6.25 GB | 8.10 GB | [mradermacher/DeepSeek-R1-Distill-Qwen-7B-abliterated-GGUF](https://huggingface.co/mradermacher/DeepSeek-R1-Distill-Qwen-7B-abliterated-GGUF) |

### Which quantization should I pick?

| Quantization | Pick it when… | Trade-off |
|---|---|---|
| **Q4_K_M** | Almost always — it is the default for every size. | Best size/quality balance. |
| **Q5_K_M** | You have a little spare RAM/VRAM and want sharper prose. | ~15% larger than Q4. |
| **Q6_K** | You want near-lossless output for long-form or technical work. | Noticeably larger, slower per token. |
| **Q8_0** | You want reference quality and have room to spare. | Largest and slowest; rarely worth it over Q6_K. |

### RAM guidance (Q4_K_M)

| Size | Qwen 2.5 Q4 file | Qwen 3 Q4 file | Minimum RAM | Recommended RAM |
|---|---|---|---|---|
| 3B / 4B | 1.93 GB | 2.50 GB | 5 GB | 7–8 GB |
| 7B / 8B | 4.68 GB | 5.03 GB | 8 GB | 10–11 GB |
| 14B | 8.99 GB | 9.00 GB | 12 GB | 14 GB |
| 30B-A3B (MoE) | — | 18.56 GB | 22 GB | 24 GB |
| 32B | 19.85 GB | 19.76 GB | 23 GB | 25 GB |

> [!NOTE]
> Model weights are never part of a studio backup. **Settings → Backup & Restore** archives your settings, plugins, histories and generated media; the `.gguf` files stay in `app/llm-models/` and are re-downloaded (or copied) separately.

---

## 💬 Standard / Code Text Models (GGUF — `app/llm-models/`)

| Model | Size | URL |
|---|---|---|
| Qwen2.5 Coder 0.5B | ~0.5 GB | https://huggingface.co/Qwen/Qwen2.5-Coder-0.5B-Instruct-GGUF |
| Qwen2.5 Coder 7B | ~4.7 GB | https://huggingface.co/Qwen/Qwen2.5-Coder-7B-Instruct-GGUF |
| SmolLM2 1.7B | ~1.2 GB | https://huggingface.co/HuggingFaceTB/SmolLM2-1.7B-Instruct-GGUF |
| Meta Llama 3 8B | ~5.5 GB | https://huggingface.co/QuantFactory/Meta-Llama-3-8B-Instruct-GGUF |
| Mistral 7B v0.3 | ~4.5 GB | https://huggingface.co/TheBloke/Mistral-7B-Instruct-v0.3-GGUF |
| Phi 3 mini 4K | ~2.4 GB | https://huggingface.co/microsoft/Phi-3-mini-4k-instruct-gguf |

---

## 🎨 Image Models (safetensors — `app/models/`)

| Model | Type | Size | URL |
|---|---|---|---|
| Pony Diffusion V6 XL | SDXL, uncensored-capable | ~6.9 GB | https://huggingface.co/AstraliteHeart/pony-diffusion-v6/resolve/main/v6.safetensors |
| Juggernaut XL Lightning | SDXL, fast | ~4.5 GB | https://huggingface.co/RunDiffusion/Juggernaut-XL-Lightning/resolve/main/Juggernaut_RunDiffusionPhoto2_Lightning_4Steps.safetensors |
| DreamShaper XL Lightning | SDXL | ~4.4 GB | https://huggingface.co/Lykon/dreamshaper-xl-lightning/resolve/main/DreamShaperXL_Lightning.safetensors |
| DreamShaper 8 | SD 1.5 | ~2 GB | https://huggingface.co/Lykon/DreamShaper/resolve/main/DreamShaper_8_pruned.safetensors |
| CyberRealistic V8 | SD 1.5 | ~2 GB | https://huggingface.co/cyberdelia/CyberRealistic/resolve/main/CyberRealistic_V8_FP16.safetensors |

---

## 🎙️ Speech Models (Whisper GGML — `app/speech-models/`)

| Model | Language | Size | URL |
|---|---|---|---|
| Whisper Base Multilingual | 100+ languages | 142 MB | https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-base.bin |
| Whisper Small Multilingual | 100+ languages | 466 MB | https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-small.bin |
| Whisper Base English | English only | 142 MB | https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-base.en.bin |

> Use **Multilingual** models to transcribe French, Spanish, German, etc.

---

## 🗣️ TTS Models (Kokoro — `app/tts-models/`)

Kokoro models are downloaded through the Model Manager → TTS tab (the runtime manages the cache in `app/tts-cache/`).

| Model | Languages |
|---|---|
| Kokoro 82M Q8 | en-US, en-GB + voice files for fr, es, it, pt, ja, zh, ko, hi |

---

## 🔗 Adding Your Own

**Any** Hugging Face file works: paste the `resolve/main/...` URL into the Model Manager download box and the studio auto-detects the type (GGUF → text, safetensors → image, bin → speech).
