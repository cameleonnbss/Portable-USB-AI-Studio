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
  ArrowRight, Bot, CheckCircle2, Cloud, FolderDown, KeyRound,
  LoaderCircle, Play, Settings as SettingsIcon, XCircle,
} from "lucide-react";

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
  cloudActive = false,
  busy = false,
  onCloudChange = () => {},
  onCloudKeyChange = () => {},
  onLoadModel = () => {},
  onOpenModels = () => {},
  onOpenSettings = () => {},
  onTestLocal = async () => ({ ok: false, message: "No test is available." }),
  onTestCloud = async () => ({ ok: false, message: "No test is available." }),
  onUseCloud = () => {},
  onSendFirst = () => {},
}) {
  const [choice, setChoice] = useState(selectedModel || models[0]?.filename || "");
  const [showCloud, setShowCloud] = useState(models.length === 0);
  const [testing, setTesting] = useState("");
  const [result, setResult] = useState(null);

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
        message: "Enter an API key first. The key stays in this tab and goes only to the provider.",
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
        <h3 id="chat-start-title">Start your first chat</h3>
        <p>
          Three short steps. Choose a brain, test it, and send one message.
          Everything stays on this computer unless you choose an API.
        </p>
      </div>

      {/* Step 1 — choose */}
      <div className="chat-start-step">
        <span className="chat-start-num" aria-hidden="true">1</span>
        <div className="chat-start-main">
          <h4>Choose a model or an API key</h4>
          <p>
            A local GGUF model is private and free after the download. An
            OpenAI-compatible API works without a download and needs a key.
          </p>

          {models.length > 0 ? (
            <>
              <div className="chat-start-row">
                <select
                  className="m3-select"
                  value={choice}
                  onChange={(event) => { setChoice(event.target.value); setResult(null); }}
                  aria-label="Local models available on this computer"
                  disabled={busy}
                >
                  {models.map((model) => (
                    <option key={model.filename} value={model.filename}>{model.filename}</option>
                  ))}
                </select>
                <button
                  type="button"
                  className="m3-btn m3-btn-filled"
                  onClick={() => { setResult(null); onLoadModel(choice); }}
                  disabled={busy || !choice || choiceLoaded}
                >
                  {choiceLoaded ? <><CheckCircle2 size={14} /> Loaded</> : <><Play size={14} /> Load this model</>}
                </button>
              </div>
              <p className="chat-start-note">
                The first load takes a few seconds. The model stays in memory until you unload it.
              </p>
              <div className="chat-start-row">
                <button type="button" className="chat-start-link" onClick={() => setShowCloud((value) => !value)}>
                  <KeyRound size={13} /> {showCloud ? "Hide the API form" : "Use an API key instead"}
                </button>
                <button type="button" className="chat-start-link" onClick={onOpenModels}>
                  <FolderDown size={13} /> Add another model
                </button>
              </div>
            </>
          ) : (
            <>
              <p className="chat-start-note">
                No local model is on this stick yet. Download one, or connect an API key now.
              </p>
              <div className="chat-start-row">
                <button type="button" className="m3-btn m3-btn-filled" onClick={onOpenModels}>
                  <FolderDown size={14} /> Open Model Manager
                </button>
                {!showCloud && (
                  <button type="button" className="m3-btn m3-btn-outlined" onClick={() => setShowCloud(true)}>
                    <KeyRound size={14} /> Use an API key
                  </button>
                )}
              </div>
            </>
          )}

          {showCloud && (
            <div className="chat-start-cloud">
              <div className="chat-start-form">
                <label className="chat-start-field">
                  Provider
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
                  Server URL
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
                  Model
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
                <label className="chat-start-field">
                  API key
                  <input
                    className="m3-input"
                    type="password"
                    value={cloudKey}
                    onChange={(event) => { onCloudKeyChange(event.target.value); setResult(null); }}
                    placeholder="sk-..."
                    autoComplete="off"
                    disabled={busy}
                  />
                </label>
              </div>
              <p className="chat-start-note">
                The key stays in this browser tab. It is sent only to the URL above.
                <button type="button" className="chat-start-link" onClick={onOpenSettings} style={{ marginLeft: 6 }}>
                  <SettingsIcon size={12} /> Keys and settings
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
          <h4>Test the connection</h4>
          <p>
            We send a very short prompt. A real answer means the model, the URL
            and the key all work. If it fails, the exact reason is shown below.
          </p>
          <div className="chat-start-row">
            <button
              type="button"
              className="m3-btn m3-btn-outlined"
              onClick={runLocalTest}
              disabled={!localLoaded || busy || Boolean(testing)}
            >
              {testing === "local" ? <LoaderCircle size={14} className="progress-spinner" /> : <Play size={14} />}
              Test local model
            </button>
            <button
              type="button"
              className="m3-btn m3-btn-outlined"
              onClick={runCloudTest}
              disabled={!cloudKey.trim() || busy || Boolean(testing)}
            >
              {testing === "cloud" ? <LoaderCircle size={14} className="progress-spinner" /> : <Cloud size={14} />}
              Test API
            </button>
          </div>
          {!localLoaded && !cloudKey.trim() && (
            <p className="chat-start-note">Load a model or enter an API key to enable a test.</p>
          )}
          {result && (
            <div className={`chat-start-result ${result.ok ? "ok" : "fail"}`} role={result.ok ? "status" : "alert"}>
              {result.ok ? <CheckCircle2 size={16} /> : <XCircle size={16} />}
              <div>
                <b>{result.ok ? "Connected." : "Connection failed."}</b>{" "}
                <span>{result.message}</span>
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
          <h4>Send your first message</h4>
          <p>
            This sends a short hello. The answer appears in the chat and the
            conversation is saved under Text Chat.
          </p>
          <div className="chat-start-row">
            <button
              type="button"
              className="m3-btn m3-btn-filled"
              onClick={sendFirst}
              disabled={!canSend || busy || Boolean(testing) || (cloudActive && !cloudKey.trim())}
            >
              {testing === "send" ? <LoaderCircle size={14} className="progress-spinner" /> : <ArrowRight size={14} />}
              Send my first message
            </button>
          </div>
          <p className="chat-start-note">
            {cloudActive
              ? `Ready with the API model ${cloud.model || "(no model)"}.`
              : localLoaded
                ? `Ready with the local model ${activeModel}.`
                : "Load a model or test an API first."}
          </p>
        </div>
      </div>
    </section>
  );
}
