# 📥 Model Downloads

All models are free, open-source weights from Hugging Face. Download them in the studio via **Model Manager** (one-click) or with the direct links below (then drag-and-drop into the right folder).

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
