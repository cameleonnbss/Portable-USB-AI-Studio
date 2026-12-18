/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * First-run panel shown in an empty chat when nothing can answer yet. Three
 * steps: choose a local model or an OpenAI-compatible API, test the
 * connection, then send one real message.
 */

import React, { useEffect, useState } from "react";
import {
  ArrowRight, Bot, CheckCircle2, Cloud, Download, FolderDown, KeyRound,
  LoaderCircle, Play, Settings as SettingsIcon, XCircle,
} from "lucide-react";
import { downloadLlmModel, getDownloadProgress, getSetupWizard } from "../services/api";
import { tr, useLanguage } from "../i18n";
import { formatDownloadEta, formatModelSize } from "../utils/downloadEstimate.mjs";

function formatProgressEta(seconds) {
  const value = Number(seconds) || 0;
  if (value <= 0) return "";
  if (value < 60) return `${Math.ceil(value)} s left`;
  return `${Math.ceil(value / 60)} min left`;
}

const CLOUD_PROVIDERS = [
  { id: "openai", label: "OpenAI", baseUrl: "https://api.openai.com/v1", model: "gpt-4o-mini" },
  { id: "openrouter", label: "OpenRouter", baseUrl: "https://openrouter.ai/api/v1", model: "openai/gpt-4o-mini" },
  { id: "groq", label: "Groq", baseUrl: "https://api.groq.com/openai/v1", model: "llama-3.3-70b-versatile" },
  { id: "mistral", label: "Mistral", baseUrl: "https://api.mistral.ai/v1", model: "mistral-small-latest" },
  { id: "custom", label: "Custom OpenAI-compatible server", baseUrl: "", model: "" },
];

function providerPreset(id) {
  return CLOUD_PROVIDERS.find((entry) => entry.id === id) || CLOUD_PROVIDERS[0];
}

export default function ChatStart({
  models = [],
  selectedModel = "",
  status = {},
  cloud = {},
  cloudKey = "",
  cloudKeyRemoved = false,
  cloudActive = false,
  busy = false,
  onCloudChange = () => {},
  onCloudKeyChange = () => {},
  onRemoveCloudKey = () => {},
  onLoadModel = () => {},
  onOpenModels = () => {},
  onOpenSettings = () => {},
  onTestLocal = async () => ({ ok: false, message: "No test is available." }),
  onTestCloud = async () => ({ ok: false, message: "No test is available." }),
  onUseCloud = () => {},
  onSendFirst = () => {},
  onRefreshModels = () => {},
}) {
  useLanguage();
  const [choice, setChoice] = useState(selectedModel || models[0]?.filename || "");
  const [showCloud, setShowCloud] = useState(false);
  const [testing, setTesting] = useState("");
  const [result, setResult] = useState(null);
  const [starterModels, setStarterModels] = useState([]);
  const [starterState, setStarterState] = useState("idle");
  const [starterError, setStarterError] = useState("");
  const [downloading, setDownloading] = useState("");
  const [downloadState, setDownloadState] = useState(null);
  const [downloadStartedAt, setDownloadStartedAt] = useState(0);
  const [downloadDone, setDownloadDone] = useState("");

  // Initialize once, and again when the model list changes. A user selection
  // must not be overwritten by a parent re-render.
  useEffect(() => {
    if (!choice || !models.some((model) => model.filename === choice)) {
      const saved = selectedModel && models.some((model) => model.filename === selectedModel)
        ? selectedModel
        : models[0]?.filename || "";
      setChoice(saved);
    }
  }, [models, selectedModel]);

  // With no local model, offer the smallest text models that fit this machine.
  // The time is a reference at a labelled speed, never a promise.
  useEffect(() => {
    if (models.length > 0) return undefined;
    let cancelled = false;
    setStarterState("loading");
    getSetupWizard()
      .then((payload) => {
        if (cancelled) return;
        const textGroup = (payload?.catalog?.groups || []).find((group) => group.id === "text");
        const picks = [...(textGroup?.models || [])]
          .sort((a, b) => (Number(a.sizeGb) || 0) - (Number(b.sizeGb) || 0))
          .slice(0, 3);
        setStarterModels(picks);
        setStarterState(picks.length > 0 ? "ready" : "empty");
      })
      .catch((err) => {
        if (cancelled) return;
        setStarterState("empty");
        setStarterError(err.message || String(err));
      });
    return () => { cancelled = true; };
  }, [models.length]);

  useEffect(() => {
    if (!downloading) return undefined;
    let cancelled = false;
    const poll = async () => {
      try {
        const state = await getDownloadProgress();
        if (cancelled) return;
        if (state.filename && state.filename !== downloading) return;
        // Ignore the result of an older download from the same page: the
        // progress endpoint still returns the previous state until the new
        // request replaces it.
        const finishedAt = Date.parse(state.finishedAt || "");
        if (!state.active && finishedAt && finishedAt < downloadStartedAt) return;
        setDownloadState(state);
        if (!state.active) {
          if (state.error) {
            setStarterError(state.error);
            setDownloading("");
          } else if (state.progress === 100) {
            setDownloadDone(downloading);
            setDownloading("");
            onRefreshModels();
          }
        }
      } catch (err) {
        if (cancelled) return;
        setStarterError(err.message || String(err));
        setDownloading("");
      }
    };
    const firstPoll = setTimeout(poll, 900);
    const timer = setInterval(poll, 1200);
    return () => {
      cancelled = true;
      clearTimeout(firstPoll);
      clearInterval(timer);
    };
  }, [downloading, downloadStartedAt, onRefreshModels]);

  const startStarterDownload = async (entry) => {
    if (!entry?.url || !entry?.filename) return;
    setStarterError("");
    setDownloadDone("");
    setDownloadState({
      active: true,
      filename: entry.filename,
      progress: 0,
      speed: "Starting",
      eta: 0,
    });
    setDownloadStartedAt(Date.now());
    setDownloading(entry.filename);
    try {
      // `sizeGb` is an estimate for the screen, not an exact byte count. The
      // server verifies the real Content-Length after the first response.
      await downloadLlmModel(entry.url, entry.filename);
    } catch (err) {
      setDownloading("");
      setDownloadState(null);
      setStarterError(err.message || String(err));
    }
  };

  const activeModel = status?.settings?.model || "";
  const localLoaded = Boolean(status?.ready);
  const choiceLoaded = localLoaded && activeModel === choice;
  const canSendLocal = localLoaded;
  const canSend = canSendLocal || cloudActive;

  const changeProvider = (id) => {
    const preset = providerPreset(id);
    onCloudChange({ provider: id, baseUrl: preset.baseUrl, model: preset.model });
    setResult(null);
  };

  const changeCloud = (patch) => {
    onCloudChange(patch);
    setResult(null);
  };

  const runLocalTest = async () => {
    setTesting("local");
    setResult(null);
    try {
      const outcome = await onTestLocal();
      setResult({ ...outcome, scope: "local" });
    } catch (err) {
      setResult({ ok: false, scope: "local", message: err.message || String(err) });
    } finally {
      setTesting("");
    }
  };

  const runCloudTest = async () => {
    if (!String(cloudKey || "").trim()) {
      setResult({
        ok: false,
        scope: "cloud",
        message: tr("Enter an API key first. The key stays in this tab and goes only to the provider."),
      });
      return;
    }
    setTesting("cloud");
    setResult(null);
    try {
      const outcome = await onTestCloud();
      if (outcome.ok) onUseCloud();
      setResult({ ...outcome, scope: "cloud" });
    } catch (err) {
      setResult({ ok: false, scope: "cloud", message: err.message || String(err) });
    } finally {
      setTesting("");
    }
  };

  const sendFirst = async () => {
    setTesting("send");
    try {
      await onSendFirst();
    } finally {
      setTesting("");
    }
  };

  return (
    <section className="chat-start" aria-labelledby="chat-start-title">
      <div className="chat-start-head">
        <div className="chat-empty-icon"><Bot size={30} /></div>
        <h3 id="chat-start-title">{tr("Start your first chat")}</h3>
        <p>{tr("Three short steps: choose a model, load it, then write one message. Everything stays on this computer unless you choose an API.")}</p>
      </div>

      {/* Step 1 — choose */}
      <div className="chat-start-step">
        <span className="chat-start-num" aria-hidden="true">1</span>
        <div className="chat-start-main">
          <h4>{tr("Choose a model")}</h4>
          <p>{tr("A local GGUF model is private and free after the download. An OpenAI-compatible API works without a download and needs a key.")}</p>

          {models.length > 0 ? (
            <>
              <div className="chat-start-row">
                <select
                  className="m3-select"
                  value={choice}
                  onChange={(event) => { setChoice(event.target.value); setResult(null); }}
                  aria-label={tr("Local models available on this computer")}
                  disabled={busy}
                >
                  {models.map((model) => (
                    <option key={model.filename} value={model.filename}>{model.filename}</option>
                  ))}
                </select>
              </div>
              <div className="chat-start-row">
                <button type="button" className="chat-start-link" onClick={() => setShowCloud((value) => !value)}>
                  <KeyRound size={13} /> {showCloud ? tr("Hide the API form") : tr("Use an API key instead")}
                </button>
                <button type="button" className="chat-start-link" onClick={onOpenModels}>
                  <FolderDown size={13} /> {tr("Add another model")}
                </button>
              </div>
            </>
          ) : (
            <>
              <p className="chat-start-note">{tr("No local model is on this stick yet. Pick one below; the size and a download time are shown before anything starts.")}</p>

              {starterState === "loading" && (
                <div className="chat-start-loading" role="status">
                  <LoaderCircle size={14} className="progress-spinner" /> {tr("Finding small models for this computer…")}
                </div>
              )}

              {starterModels.length > 0 && (
                <div className="chat-start-suggestions" aria-label={tr("Models you can download now")}>
                  {starterModels.map((entry) => {
                    const isDownloading = downloading === entry.filename;
                    const progress = isDownloading && downloadState?.filename === entry.filename
                      ? downloadState
                      : null;
                    const percent = progress && Number(progress.progress) >= 0
                      ? Math.min(99, Math.round(Number(progress.progress)))
                      : null;
                    return (
                      <div className="chat-start-suggestion" key={entry.id || entry.filename}>
                        <div className="chat-start-suggestion-main">
                          <b>{entry.name}</b>
                          <span>{entry.why}</span>
                          <span className="chat-start-suggestion-meta">
                            {formatModelSize(entry.sizeGb)} · {formatDownloadEta(entry.sizeGb)}
                          </span>
                          {isDownloading && (
                            <div className="chat-start-download" role="status">
                              <div className="chat-start-download-line">
                                <span>{percent === null ? tr("Starting download…") : `${percent}% ${tr("downloaded")}`}</span>
                                <span>{progress?.speed || ""} {progress?.eta > 0 ? `· ${formatProgressEta(progress.eta)}` : ""}</span>
                              </div>
                              <div className="chat-start-download-track">
                                <span style={{ width: `${percent === null ? 4 : Math.max(4, percent)}%` }} />
                              </div>
                            </div>
                          )}
                        </div>
                        <button
                          type="button"
                          className="m3-btn m3-btn-filled chat-start-download-btn"
                          onClick={() => startStarterDownload(entry)}
                          disabled={Boolean(downloading) || busy}
                          aria-label={`${isDownloading ? tr("Downloading") : tr("Download")} ${entry.name}, ${formatModelSize(entry.sizeGb)}`}
                        >
                          {isDownloading
                            ? <><LoaderCircle size={14} className="progress-spinner" /> {tr("Downloading")}</>
                            : <><Download size={14} /> {tr("Download")}</>}
                        </button>
                      </div>
                    );
                  })}
                  <p className="chat-start-note">{tr("Times are a reference at 8 MB/s. A slow connection takes longer.")}</p>
                </div>
              )}

              {downloadDone && (
                <div className="chat-start-result ok" role="status">
                  <CheckCircle2 size={16} />
                  <div><b>{tr("Download complete.")}</b> <span>{downloadDone}</span></div>
                </div>
              )}

              {starterError && (
                <div className="chat-start-result fail" role="alert">
                  <XCircle size={16} />
                  <div><b>{tr("Download did not start.")}</b> <span>{tr(starterError)}</span></div>
                </div>
              )}

              {starterState === "empty" && !starterError && (
                <p className="chat-start-note">{tr("No starter suggestion is available. Open Model Manager to import a GGUF file or pick a model yourself.")}</p>
              )}

              <div className="chat-start-row">
                <button type="button" className="m3-btn m3-btn-outlined" onClick={onOpenModels}>
                  <FolderDown size={14} /> {tr("More models")}
                </button>
                {!showCloud && (
                  <button type="button" className="m3-btn m3-btn-outlined" onClick={() => setShowCloud(true)}>
                    <KeyRound size={14} /> {tr("Use an API key")}
                  </button>
                )}
              </div>
            </>
          )}

          {showCloud && (
            <div className="chat-start-cloud">
              <div className="chat-start-form">
                <label className="chat-start-field">
                  {tr("Provider")}
                  <select
                    className="m3-select"
                    value={cloud.provider || "openai"}
                    onChange={(event) => changeProvider(event.target.value)}
                    disabled={busy}
                  >
                    {CLOUD_PROVIDERS.map((entry) => (
                      <option key={entry.id} value={entry.id}>{entry.label}</option>
                    ))}
                  </select>
                </label>
                <label className="chat-start-field">
                  {tr("Server URL")}
                  <input
                    className="m3-input"
                    type="url"
                    value={cloud.baseUrl || ""}
                    onChange={(event) => changeCloud({ baseUrl: event.target.value })}
                    placeholder="https://api.openai.com/v1"
                    spellCheck="false"
                    disabled={busy}
                  />
                </label>
                <label className="chat-start-field">
                  {tr("Model")}
                  <input
                    className="m3-input"
                    type="text"
                    value={cloud.model || ""}
                    onChange={(event) => changeCloud({ model: event.target.value })}
                    placeholder="gpt-4o-mini"
                    spellCheck="false"
                    disabled={busy}
                  />
                </label>
                <div className="chat-start-field">
                  <label className="chat-start-field-head" htmlFor="chat-start-api-key">
                    <span>{tr("API key")}</span>
                    {cloudKeyRemoved && !String(cloudKey || "").trim() && (
                      <span className="chat-start-key-removed" role="status">{tr("Key removed")}</span>
                    )}
                  </label>
                  <div className="chat-start-key-row">
                    <input
                      id="chat-start-api-key"
                      className="m3-input"
                      type="password"
                      value={cloudKey}
                      onChange={(event) => { onCloudKeyChange(event.target.value); setResult(null); }}
                      placeholder="sk-..."
                      autoComplete="off"
                      disabled={busy}
                    />
                    {String(cloudKey || "").trim() && (
                      <button
                        type="button"
                        className="chat-start-remove-key"
                        onClick={() => { onRemoveCloudKey(); setResult(null); }}
                        disabled={busy}
                        title={tr("Remove key")}
                      >
                        {tr("Remove key")}
                      </button>
                    )}
                  </div>
                </div>
              </div>
              <p className="chat-start-note">
                {tr("The key stays in this browser tab. It is sent only to the URL above.")}
                <button type="button" className="chat-start-link" onClick={onOpenSettings} style={{ marginLeft: 6 }}>
                  <SettingsIcon size={12} /> {tr("Keys and settings")}
                </button>
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Step 2 — test */}
      <div className="chat-start-step">
        <span className="chat-start-num" aria-hidden="true">2</span>
        <div className="chat-start-main">
          <h4>{tr("Load the model")}</h4>
          <p>{tr("Load the model you chose. The first load takes a few seconds and the model stays in memory until you unload it. The test is optional: a real short answer means the model, the URL and the key all work.")}</p>
          <div className="chat-start-row">
            <button
              type="button"
              className="m3-btn m3-btn-filled"
              onClick={() => { setResult(null); onLoadModel(choice); }}
              disabled={busy || !choice || choiceLoaded || models.length === 0}
            >
              {choiceLoaded
                ? <><CheckCircle2 size={14} /> {tr("Loaded")}</>
                : busy
                  ? <><LoaderCircle size={14} className="progress-spinner" /> {tr("Loading…")}</>
                  : <><Play size={14} /> {tr("Load this model")}</>}
            </button>
            <button
              type="button"
              className="m3-btn m3-btn-outlined"
              onClick={runLocalTest}
              disabled={!localLoaded || busy || Boolean(testing)}
            >
              {testing === "local" ? <LoaderCircle size={14} className="progress-spinner" /> : <Play size={14} />}
              {tr("Test local model")}
            </button>
            <button
              type="button"
              className="m3-btn m3-btn-outlined"
              onClick={runCloudTest}
              disabled={!cloudKey.trim() || busy || Boolean(testing)}
            >
              {testing === "cloud" ? <LoaderCircle size={14} className="progress-spinner" /> : <Cloud size={14} />}
              {tr("Test API")}
            </button>
          </div>
          {!localLoaded && !cloudKey.trim() && (
            <p className="chat-start-note">{tr("Load a model or enter an API key to enable a test.")}</p>
          )}
          {result && (
            <div className={`chat-start-result ${result.ok ? "ok" : "fail"}`} role={result.ok ? "status" : "alert"}>
              {result.ok ? <CheckCircle2 size={16} /> : <XCircle size={16} />}
              <div>
                <b>{result.ok ? tr("Connected.") : tr("Connection failed.")}</b>{" "}
                <span>{tr(result.message)}</span>
                {result.detail && <div className="chat-start-detail">{result.detail}</div>}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Step 3 — first message */}
      <div className="chat-start-step">
        <span className="chat-start-num" aria-hidden="true">3</span>
        <div className="chat-start-main">
          <h4>{tr("Write your first message")}</h4>
          <p>{tr("This sends a short hello. The answer appears in the chat and the conversation is saved under Text Chat.")}</p>
          <div className="chat-start-row">
            <button
              type="button"
              className="m3-btn m3-btn-filled"
              onClick={sendFirst}
              disabled={!canSend || busy || Boolean(testing) || (cloudActive && !cloudKey.trim())}
            >
              {testing === "send" ? <LoaderCircle size={14} className="progress-spinner" /> : <ArrowRight size={14} />}
              {tr("Send my first message")}
            </button>
          </div>
          <p className="chat-start-note">
            {cloudActive
              ? `${tr("Ready with the API model")} ${cloud.model || tr("(no model)")}.`
              : localLoaded
                ? `${tr("Ready with the local model")} ${activeModel}.`
                : tr("Load a model or test an API first.")}
          </p>
        </div>
      </div>
    </section>
  );
}
