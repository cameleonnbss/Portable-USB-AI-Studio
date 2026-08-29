/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  LoaderCircle,
  Play,
  RefreshCw,
  Save,
  Square,
  Volume2,
} from "lucide-react";
import {
  getTtsStatus,
  listTtsModels,
  speakTts,
  startTts,
  stopTts,
} from "../services/api";

const FALLBACK_VOICES = [
  { id: "af_heart", name: "Heart", language: "en-us", gender: "Female" },
  { id: "af_bella", name: "Bella", language: "en-us", gender: "Female" },
  { id: "af_nicole", name: "Nicole", language: "en-us", gender: "Female" },
  { id: "af_sarah", name: "Sarah", language: "en-us", gender: "Female" },
  { id: "am_michael", name: "Michael", language: "en-us", gender: "Male" },
  { id: "am_fenrir", name: "Fenrir", language: "en-us", gender: "Male" },
  { id: "bf_emma", name: "Emma", language: "en-gb", gender: "Female" },
  { id: "bm_george", name: "George", language: "en-gb", gender: "Male" },
  { id: "ff_siwis", name: "Siwis", language: "fr-fr", gender: "Female" },
  { id: "ef_dora", name: "Dora", language: "es", gender: "Female" },
  { id: "if_sara", name: "Sara", language: "it", gender: "Female" },
  { id: "pf_dora", name: "Dora", language: "pt", gender: "Female" },
  { id: "jf_alpha", name: "Alpha", language: "ja", gender: "Female" },
  { id: "zf_xiaobei", name: "Xiaobei", language: "zh", gender: "Female" },
  { id: "kf_alpha", name: "Alpha", language: "ko", gender: "Female" },
  { id: "hf_alpha", name: "Alpha", language: "hi", gender: "Female" },
];

const LANG_LABELS = {
  "en-us": "English (US)", "en-gb": "English (UK)", "fr-fr": "Français", es: "Español", it: "Italiano",
  pt: "Português", ja: "日本語", zh: "中文", ko: "한국어", hi: "हिन्दी", en: "English", fr: "Français",
};

const LANG_GROUPS = ["en-us", "en-gb", "fr-fr", "es", "it", "pt", "ja", "zh", "ko", "hi"];

function downloadUrl(url, filename) {
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
}

export default function TextToSpeech({
  showAlert,
  selectedOutput,
  onOutputsChanged,
  ttsSettings,
  setTtsSettings,
  plugins = null,
}) {
  const systemVoicesEnabled = plugins ? plugins.systemVoices?.enabled !== false : true;
  const [status, setStatus] = useState({ ready: false, running: false, runtimeInstalled: false, settings: {}, voices: [] });
  const [models, setModels] = useState([]);
  const [selectedModel, setSelectedModel] = useState("");
  const [text, setText] = useState("Hello from Local AI Studio text to speech.");
  const [isLoadingModel, setIsLoadingModel] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [output, setOutput] = useState(null);
  const abortRef = useRef(null);

  const installedModels = useMemo(() => models.filter((model) => model.installed), [models]);
  const allVoices = status.voices?.length ? status.voices : FALLBACK_VOICES;
  const [voiceLang, setVoiceLang] = useState("all");
  const voices = useMemo(
    () => (voiceLang === "all" ? allVoices : allVoices.filter((v) => v.language === voiceLang)),
    [allVoices, voiceLang]
  );
  const selectedVoice = ttsSettings?.voice || "af_heart";
  const speed = ttsSettings?.speed || 1;
  const [browserSpeaking, setBrowserSpeaking] = useState(false);
  const [browserVoices, setBrowserVoices] = useState([]);

  // Browser SpeechSynthesis fallback — multilingual via OS voices.
  useEffect(() => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    const load = () => setBrowserVoices(window.speechSynthesis.getVoices() || []);
    load();
    window.speechSynthesis.onvoiceschanged = load;
    return () => { window.speechSynthesis.onvoiceschanged = null; };
  }, []);

  const speakWithBrowser = (lang = "fr-FR") => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      showAlert?.({ title: "No Browser TTS", message: "Your browser does not support speechSynthesis.", danger: true });
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text || "Hello.");
    const match = browserVoices.find((v) => v.lang.toLowerCase().startsWith(lang.toLowerCase()));
    if (match) utterance.voice = match;
    utterance.lang = lang;
    utterance.rate = speed;
    utterance.onstart = () => setBrowserSpeaking(true);
    utterance.onend = () => setBrowserSpeaking(false);
    utterance.onerror = () => setBrowserSpeaking(false);
    window.speechSynthesis.speak(utterance);
  };

  const updateTtsSetting = (key, value) => {
    setTtsSettings((prev) => ({ ...prev, [key]: value }));
  };

  const refresh = useCallback(async () => {
    const [nextStatus, nextModels] = await Promise.all([
      getTtsStatus(),
      listTtsModels(),
    ]);
    setStatus(nextStatus);
    setModels(nextModels);
    setSelectedModel((current) => {
      const installed = nextModels.filter((model) => model.installed);
      if (current && installed.some((model) => model.filename === current || model.id === current)) return current;
      const active = nextStatus.settings?.model;
      if (active && installed.some((model) => model.filename === active)) return active;
      const preferred = ttsSettings?.model;
      if (preferred && installed.some((model) => model.filename === preferred)) return preferred;
      return installed.find((model) => model.recommended)?.filename || installed[0]?.filename || "";
    });
  }, [ttsSettings?.model]);

  useEffect(() => {
    refresh().catch((err) => showAlert?.({ title: "TTS Status Failed", message: err.message || String(err), danger: true }));
    const interval = setInterval(() => {
      refresh().catch(() => {});
    }, 2500);
    return () => clearInterval(interval);
  }, [refresh, showAlert]);

  useEffect(() => {
    if (!selectedOutput) return;
    setOutput(selectedOutput);
    setText(selectedOutput.text || "");
    if (selectedOutput.voice) updateTtsSetting("voice", selectedOutput.voice);
    if (selectedOutput.speed) updateTtsSetting("speed", selectedOutput.speed);
    if (selectedOutput.model) setSelectedModel(selectedOutput.model);
  }, [selectedOutput]);

  useEffect(() => {
    return () => abortRef.current?.abort();
  }, []);

  const handleLoadModel = async () => {
    if (!selectedModel) return;
    setIsLoadingModel(true);
    try {
      await startTts(selectedModel, { voice: selectedVoice, speed });
      updateTtsSetting("model", selectedModel);
      await refresh();
    } catch (err) {
      showAlert?.({ title: "TTS Model Load Failed", message: err.message || String(err), danger: true });
    } finally {
      setIsLoadingModel(false);
    }
  };

  const handleStop = async () => {
    try {
      await stopTts();
      await refresh();
    } catch (err) {
      showAlert?.({ title: "Stop TTS Failed", message: err.message || String(err), danger: true });
    }
  };

  const handleGenerate = async () => {
    if (!text.trim() || !selectedModel) return;
    setIsGenerating(true);
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      if (!status.ready || status.settings?.model !== selectedModel) {
        setIsLoadingModel(true);
        try {
          await startTts(selectedModel, { voice: selectedVoice, speed });
          updateTtsSetting("model", selectedModel);
          await refresh();
        } finally {
          setIsLoadingModel(false);
        }
      }
      const generated = await speakTts(text, {
        model: selectedModel,
        voice: selectedVoice,
        speed,
        signal: controller.signal,
      });
      setOutput(generated);
      await refresh();
      await onOutputsChanged?.();
    } catch (err) {
      if (err.name !== "AbortError") {
        showAlert?.({ title: "TTS Generation Failed", message: err.message || String(err), danger: true });
      }
    } finally {
      abortRef.current = null;
      setIsGenerating(false);
    }
  };

  const handleCancel = () => {
    abortRef.current?.abort();
    setIsGenerating(false);
  };

  const isLoaded = status.ready && status.settings?.model === selectedModel;

  return (
    <div className="workspace-area speech-workspace">
      <div className="workspace-title-section">
        <h2 className="workspace-title">Text to Speech</h2>
        <p className="workspace-subtitle">
          Generate local WAV narration with Kokoro ONNX.
        </p>
      </div>

      <div className="speech-grid">
        <section className="m3-card speech-panel">
          <div className="speech-panel-header">
            <h3>Runtime</h3>
            <span className={`status-chip ${status.runtimeInstalled ? "" : "offline"}`}>
              {status.runtimeInstalled ? (status.ready ? "Ready" : "Installed") : "Runtime missing"}
            </span>
          </div>

          {status.error && <div className="text-progress error">{status.error}</div>}

          <label className="speech-label">
            Kokoro model
            <select className="m3-input" value={selectedModel} onChange={(event) => setSelectedModel(event.target.value)}>
              {installedModels.length === 0 && <option value="">No downloaded TTS models</option>}
              {installedModels.map((model) => (
                <option key={model.id || model.filename} value={model.filename}>
                  {model.name || model.filename}
                </option>
              ))}
            </select>
          </label>

          <div className="speech-controls-row">
            <label className="speech-label">
              Voice language
              <select className="m3-input" value={voiceLang} onChange={(event) => setVoiceLang(event.target.value)}>
                <option value="all">All languages</option>
                {LANG_GROUPS.map((lang) => (
                  <option key={lang} value={lang}>{LANG_LABELS[lang] || lang}</option>
                ))}
              </select>
            </label>
            <label className="speech-label">
              Voice
              <select className="m3-input" value={selectedVoice} onChange={(event) => updateTtsSetting("voice", event.target.value)}>
                {voices.length === 0 && <option value="">No voices in this language</option>}
                {voices.map((voice) => (
                  <option key={voice.id} value={voice.id}>
                    {voice.name} ({voice.gender}, {LANG_LABELS[voice.language] || voice.language})
                  </option>
                ))}
              </select>
            </label>
            <label className="speech-label">
              Speed
              <input
                className="m3-input"
                type="number"
                min="0.5"
                max="2"
                step="0.05"
                value={speed}
                onChange={(event) => updateTtsSetting("speed", Math.max(0.5, Math.min(2, Number(event.target.value) || 1)))}
              />
            </label>
          </div>

          <div className="speech-button-row">
            <button
              className="m3-btn m3-btn-filled"
              onClick={handleLoadModel}
              disabled={!selectedModel || isLoadingModel || isGenerating || isLoaded}
            >
              {isLoadingModel ? <LoaderCircle className="progress-spinner" size={14} /> : <Play size={14} />}
              <span>{isLoaded ? "Loaded" : isLoadingModel ? "Loading" : "Load"}</span>
            </button>
            <button className="m3-btn m3-btn-outlined" onClick={refresh}>
              <RefreshCw size={14} />
              <span>Refresh</span>
            </button>
            {status.ready && (
              <button className="m3-btn m3-btn-error" onClick={handleStop}>
                <Square size={14} />
                <span>Stop Runtime</span>
              </button>
            )}
          </div>

          {installedModels.length === 0 && (
            <div className="text-progress">
              Download a Kokoro model from Model Manager, TTS Models first.
            </div>
          )}
        </section>

        <section className="m3-card speech-panel">
          <div className="speech-panel-header">
            <h3>Input</h3>
            <span className="status-chip">{text.trim().length} chars</span>
          </div>
          <textarea
            className="m3-input"
            value={text}
            onChange={(event) => setText(event.target.value)}
            rows={10}
            maxLength={5000}
            style={{ width: "100%", resize: "vertical", minHeight: "220px", lineHeight: 1.45 }}
            placeholder="Type text to turn into speech..."
          />
          <div className="speech-button-row">
            {isGenerating ? (
              <button className="m3-btn m3-btn-error" onClick={handleCancel}>
                <Square size={14} />
                <span>Cancel</span>
              </button>
            ) : (
              <button
                className="m3-btn m3-btn-filled"
                onClick={handleGenerate}
                disabled={!text.trim() || !selectedModel || !status.runtimeInstalled}
              >
                <Volume2 size={14} />
                <span>Generate WAV</span>
              </button>
            )}
            {isGenerating && <span className="text-progress"><LoaderCircle className="progress-spinner" size={14} /> Generating locally...</span>}
          </div>
          {systemVoicesEnabled && (
          <div className="speech-button-row" style={{ marginTop: 8 }}>
            {["fr-FR", "en-US", "es-ES", "de-DE", "it-IT", "pt-PT", "ja-JP", "zh-CN"].map((lang) => (
              <button
                key={lang}
                className="m3-btn m3-btn-outlined"
                style={{ fontSize: 12, padding: "6px 10px" }}
                onClick={() => speakWithBrowser(lang)}
                disabled={browserSpeaking}
                title={"Play with the browser's system voice (" + lang + ") — works for many languages without downloading a model"}
              >
                🔊 {lang.split("-")[0]}
              </button>
            ))}
            <span style={{ fontSize: 11, color: "var(--md-sys-color-on-surface-variant)", alignSelf: "center" }}>
              System voices (instant, multilingual)
            </span>
          </div>
          )}
        </section>
      </div>

      <section className="m3-card speech-result-panel">
        <div className="speech-panel-header">
          <h3>Output</h3>
          <div className="speech-button-row">
            <button className="m3-btn m3-btn-outlined" onClick={() => output?.url && downloadUrl(output.url, output.audioFile || "tts.wav")} disabled={!output?.url}>
              <Save size={14} />
              <span>WAV</span>
            </button>
          </div>
        </div>
        {output?.url ? (
          <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
            <audio controls src={output.url} style={{ width: "100%" }} />
            <div className="text-progress">
              {output.voiceName || output.voice} &bull; {output.modelName || output.model} &bull; {new Date(output.createdAt).toLocaleString()}
            </div>
            <textarea
              className="m3-input"
              value={output.text || text}
              onChange={(event) => setOutput((prev) => ({ ...(prev || {}), text: event.target.value }))}
              rows={5}
              style={{ width: "100%", resize: "vertical", minHeight: "120px", lineHeight: 1.45 }}
            />
          </div>
        ) : (
          <div className="empty-state" style={{ padding: "32px 0" }}>
            <Volume2 size={42} />
            <p>Generated speech will appear here.</p>
          </div>
        )}
      </section>
    </div>
  );
}
