/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * One question, two models, one model in memory at a time. The server loads
 * each model, measures the real stream and restores the model that was active
 * before the comparison.
 */

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Check, Columns2, LoaderCircle, X } from "lucide-react";
import { compareLlmModels } from "../services/api";
import { tr, useLanguage } from "../i18n";

function formatTime(ms) {
  const value = Number(ms);
  if (!Number.isFinite(value)) return "—";
  return value >= 1000 ? `${(value / 1000).toFixed(2)} s` : `${Math.round(value)} ms`;
}

export default function ModelCompareDialog({ models = [], currentModel = "", initialQuestion = "", onClose, onKeep }) {
  useLanguage();
  const names = useMemo(() => models.map((model) => model.filename).filter(Boolean), [models]);
  const [modelA, setModelA] = useState(currentModel && names.includes(currentModel) ? currentModel : names[0] || "");
  const [modelB, setModelB] = useState(names.find((name) => name !== (currentModel || names[0])) || names[1] || "");
  const [question, setQuestion] = useState(initialQuestion || "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);
  const resultRef = useRef(null);

  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.key === "Escape" && !busy) onClose?.();
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [busy, onClose]);

  useEffect(() => {
    if (result) resultRef.current?.scrollIntoView({ block: "start" });
  }, [result]);

  const runComparison = async () => {
    if (!modelA || !modelB) {
      setError(tr("Choose two models."));
      return;
    }
    if (!question.trim()) {
      setError(tr("Write a question first."));
      return;
    }
    setBusy(true);
    setError("");
    setResult(null);
    try {
      const data = await compareLlmModels({ modelA, modelB, question });
      setResult(data);
    } catch (err) {
      setError(err.message || String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="app-dialog-backdrop chat-compare-backdrop"
      role="presentation"
      onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) onClose?.(); }}
    >
      <div className="app-dialog chat-compare-dialog model-compare-dialog" role="dialog" aria-modal="true" aria-labelledby="model-compare-title">
        <div className="chat-compare-head">
          <h3 id="model-compare-title" style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <Columns2 size={18} /> {tr("Compare two models")}
          </h3>
          <button type="button" className="chat-compare-close" onClick={onClose} disabled={busy} aria-label={tr("Close comparison")}>
            <X size={16} />
          </button>
        </div>

        <p style={{ margin: "0 0 12px", fontSize: "0.78rem", color: "var(--md-sys-color-on-surface-variant)" }}>
          {tr("The same question goes to both models. One model is loaded at a time, so the answers are generated one after the other.")}
        </p>

        <div className="model-compare-controls" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 10, marginBottom: 10 }}>
          <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: "0.74rem", fontWeight: 700 }}>
            {tr("Model A")}
            <select value={modelA} onChange={(event) => setModelA(event.target.value)} disabled={busy} className="chat-settings-select">
              {names.map((name) => <option key={name} value={name}>{name}</option>)}
            </select>
          </label>
          <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: "0.74rem", fontWeight: 700 }}>
            {tr("Model B")}
            <select value={modelB} onChange={(event) => setModelB(event.target.value)} disabled={busy} className="chat-settings-select">
              {names.map((name) => <option key={name} value={name}>{name}</option>)}
            </select>
          </label>
        </div>

        <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: "0.74rem", fontWeight: 700 }}>
          {tr("Question for both")}
          <textarea
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            disabled={busy}
            rows={3}
            className="chat-composer-textarea"
            style={{ minHeight: 74 }}
          />
        </label>

        {error && (
          <div role="alert" style={{ marginTop: 8, color: "var(--md-sys-color-error)", fontSize: "0.78rem" }}>{error}</div>
        )}

        <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 10 }}>
          <button type="button" className="m3-btn m3-btn-filled" onClick={runComparison} disabled={busy || names.length < 2}>
            {busy ? <><LoaderCircle size={14} className="progress-spinner" /> {tr("Running one after the other…")}</> : tr("Run comparison")}
          </button>
        </div>

        {result && (
          <>
            <div ref={resultRef} style={{ margin: "12px 0 6px", fontSize: "0.72rem", color: "var(--md-sys-color-outline)" }}>
              {tr("One model is loaded at a time, so the two answers were generated one after the other.")}
            </div>
            <div className="chat-compare-grid">
              {result.results.map((item) => (
                <section className="chat-compare-column" key={item.model} aria-label={item.model}>
                  <header>
                    <h4 title={item.model}>{item.model}</h4>
                    <div className="chat-compare-meta">
                      <span className="chat-compare-rate">{item.tokensPerSecond ? `${Number(item.tokensPerSecond).toFixed(1)} tok/s` : tr("No rate")}</span>
                      <span className="chat-compare-first-token">{tr("First token")}: {formatTime(item.ttftMs)}</span>
                      <span className="chat-compare-duration">{tr("Duration")}: {formatTime(item.totalMs)}</span>
                      <span className="chat-compare-tokens">{item.tokens} {tr("tokens")}</span>
                    </div>
                  </header>
                  {item.error ? (
                    <div className="chat-compare-text" style={{ color: "var(--md-sys-color-error)" }}>{item.error}</div>
                  ) : (
                    <div className="chat-compare-text">{item.content}</div>
                  )}
                  <button
                    type="button"
                    className="m3-btn m3-btn-filled chat-compare-keep"
                    disabled={!item.content}
                    title={tr("Keep this answer in the conversation")}
                    onClick={() => onKeep?.({ selected: item, other: result.results.find((other) => other !== item) || null, question: result.question })}
                  >
                    <Check size={14} /> {tr("Keep this answer")}
                  </button>
                </section>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
