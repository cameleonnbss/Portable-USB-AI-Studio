/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * One question, two models, both running at the same time on two short-lived
 * llama-server processes. The dialog polls one server job and shows both
 * answers and both token rates as they stream. The previous model is restored
 * after the comparison.
 */

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Check, Columns2, FolderOpen, LoaderCircle, Save, Square, Trash2, X } from "lucide-react";
import { startCompareJob, getCompareJob, cancelCompareJob } from "../services/api";
import { listSavedComparisons, removeSavedComparison, saveSavedComparison } from "../utils/savedComparisons.mjs";
import { tr, useLanguage } from "../i18n";
import { trapFocus } from "../utils/focusTrap.mjs";

function formatTime(ms) {
  const value = Number(ms);
  if (!Number.isFinite(value) || value <= 0) return "—";
  return value >= 1000 ? `${(value / 1000).toFixed(2)} s` : `${Math.round(value)} ms`;
}

const ACTIVE_STATUSES = ["queued", "loading", "generating", "restoring"];

function sideStatus(item, jobStatus) {
  if (jobStatus === "cancelled" && ["queued", "loading", "generating"].includes(item.status)) return "cancelled";
  return item.status;
}

function savedOptionLabel(entry) {
  const subject = String(entry.question || "").trim().slice(0, 70) || `${entry.modelA || "A"} vs ${entry.modelB || "B"}`;
  const date = new Date(entry.savedAt);
  const when = Number.isNaN(date.getTime()) ? "" : date.toLocaleDateString();
  return when ? `${subject} · ${when}` : subject;
}

function sideStatusLabel(status) {
  if (status === "queued") return tr("Waiting to start…");
  if (status === "loading") return tr("Loading model…");
  if (status === "generating") return tr("Writing…");
  if (status === "done") return tr("Finished");
  if (status === "cancelled") return tr("Stopped");
  if (status === "error") return tr("Failed");
  return status || "";
}

export default function ModelCompareDialog({ models = [], currentModel = "", initialQuestion = "", onClose, onKeep }) {
  useLanguage();
  const names = useMemo(() => models.map((model) => model.filename).filter(Boolean), [models]);
  const [modelA, setModelA] = useState(currentModel && names.includes(currentModel) ? currentModel : names[0] || "");
  const [modelB, setModelB] = useState(names.find((name) => name !== (currentModel || names[0])) || names[1] || "");
  const [question, setQuestion] = useState(initialQuestion || "");
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState("");
  const [job, setJob] = useState(null);
  const [saved, setSaved] = useState(() => listSavedComparisons(null, "models"));
  const [savedId, setSavedId] = useState("");
  const [savedNotice, setSavedNotice] = useState("");
  const resultRef = useRef(null);
  const activeJobRef = useRef("");
  const pollTimerRef = useRef(null);
  const pollErrorsRef = useRef(0);
  const mountedRef = useRef(true);
  const openerRef = useRef(null);

  const running = starting || ACTIVE_STATUSES.includes(job?.status);
  const generating = starting || ["queued", "loading", "generating"].includes(job?.status);
  const restoring = job?.status === "restoring";
  const busy = running;

  const stopPolling = () => {
    if (pollTimerRef.current) {
      clearTimeout(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  };

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      stopPolling();
    };
  }, []);

  // 1.90.0 — the model comparison owns focus while it is open and gives it
  // back to the Compare button when it closes.
  useEffect(() => {
    openerRef.current = typeof document !== "undefined" ? document.activeElement : null;
    const timer = setTimeout(() => {
      document.querySelector(".model-compare-dialog .chat-compare-close")?.focus();
    }, 40);
    return () => {
      clearTimeout(timer);
      const opener = openerRef.current;
      openerRef.current = null;
      // 1.92.0 — fall back to the composer when the opener is no longer in the page.
      setTimeout(() => {
        const target = opener && document.contains(opener) ? opener : document.querySelector(".chat-composer-textarea");
        try { target?.focus?.(); } catch (_) {}
      }, 0);
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.key === "Tab") {
        trapFocus(event, document.querySelector(".model-compare-dialog"));
        return;
      }
      if (event.key === "Escape" && !generating) onClose?.();
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [generating, onClose]);

  useEffect(() => {
    if (job?.id && resultRef.current) resultRef.current.scrollIntoView({ block: "start" });
  }, [job?.id]);

  const pollJob = async (id) => {
    if (!mountedRef.current || activeJobRef.current !== id) return;
    try {
      const next = await getCompareJob(id);
      if (!mountedRef.current || activeJobRef.current !== id) return;
      pollErrorsRef.current = 0;
      setJob(next);
      if (["done", "error", "cancelled"].includes(next?.status)) {
        setStarting(false);
        return;
      }
    } catch (err) {
      pollErrorsRef.current += 1;
      if (pollErrorsRef.current >= 3) {
        if (!mountedRef.current) return;
        setJob((previous) => previous ? {
          ...previous,
          status: "error",
          error: tr("The local server stopped. The comparison is interrupted."),
          results: previous.results.map((item) => (
            ["queued", "loading", "generating"].includes(item.status)
              ? { ...item, status: "error", error: tr("The local server stopped.") }
              : item
          )),
        } : previous);
        setError(tr("The local server stopped. The comparison is interrupted."));
        setStarting(false);
        return;
      }
    }
    pollTimerRef.current = setTimeout(() => { pollJob(id); }, 300);
  };

  const runComparison = async () => {
    if (!modelA || !modelB) {
      setError(tr("Choose two models."));
      return;
    }
    if (!question.trim()) {
      setError(tr("Write a question first."));
      return;
    }
    stopPolling();
    activeJobRef.current = "";
    pollErrorsRef.current = 0;
    setStarting(true);
    setError("");
    setJob(null);
    setSavedId("");
    setSavedNotice("");
    try {
      const started = await startCompareJob({ modelA, modelB, question });
      if (!mountedRef.current) return;
      activeJobRef.current = started.id;
      setJob(started);
      setStarting(false);
      pollTimerRef.current = setTimeout(() => { pollJob(started.id); }, 280);
    } catch (err) {
      setStarting(false);
      setError(err.message || String(err));
    }
  };

  const stopComparison = async () => {
    if (!job?.id) return;
    try {
      const next = await cancelCompareJob(job.id);
      if (!mountedRef.current) return;
      setJob(next);
      if (next?.status !== "restoring") stopPolling();
    } catch (err) {
      setError(err.message || String(err));
    }
  };

  const loadSavedComparison = (id) => {
    if (!id) return;
    const entry = saved.find((item) => item.id === id);
    if (!entry) return;
    stopPolling();
    activeJobRef.current = "";
    pollErrorsRef.current = 0;
    setStarting(false);
    setError("");
    setModelA(entry.modelA || modelA);
    setModelB(entry.modelB || modelB);
    setQuestion(entry.question || "");
    setSavedId(entry.id);
    setSavedNotice(tr("Saved comparison loaded."));
    setJob({
      id: entry.id,
      status: entry.status || "done",
      question: entry.question || "",
      results: entry.results,
      restoredModel: "",
      savedAt: entry.savedAt,
    });
  };

  const saveCurrentComparison = () => {
    if (!job || !Array.isArray(job.results) || job.results.length === 0 || running) return;
    const { item, list } = saveSavedComparison({
      id: savedId || "",
      kind: "models",
      question: job.question || question,
      modelA,
      modelB,
      status: job.status,
      results: job.results,
    });
    if (!item) return;
    setSaved(list.filter((entry) => entry.kind === "models"));
    setSavedId(item.id);
    setSavedNotice(tr("Comparison saved."));
  };

  const deleteSavedComparison = () => {
    if (!savedId) return;
    const list = removeSavedComparison(savedId);
    setSaved(list.filter((entry) => entry.kind === "models"));
    setSavedId("");
    setSavedNotice(tr("Saved comparison removed."));
  };

  return (
    <div
      className="app-dialog-backdrop chat-compare-backdrop"
      role="presentation"
      onMouseDown={(event) => { if (event.target === event.currentTarget && !generating) onClose?.(); }}
    >
      <div className="app-dialog chat-compare-dialog model-compare-dialog" role="dialog" aria-modal="true" aria-labelledby="model-compare-title" aria-describedby="model-compare-description">
        <div className="chat-compare-head">
          <h3 id="model-compare-title" style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <Columns2 size={18} /> {tr("Compare two models")}
          </h3>
          <button type="button" className="chat-compare-close" onClick={onClose} disabled={generating} aria-label={tr("Close comparison")}>
            <X size={16} />
          </button>
        </div>

        <p id="model-compare-description" style={{ margin: "0 0 12px", fontSize: "0.78rem", color: "var(--md-sys-color-on-surface-variant)" }}>
          {tr("The same question goes to both models at the same time. Both answers and both speeds appear live, side by side.")}
        </p>

        <div className="model-compare-controls" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 10, marginBottom: 10 }}>
          <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: "0.74rem", fontWeight: 700 }}>
            {tr("Model A")}
            <select value={modelA} onChange={(event) => setModelA(event.target.value)} disabled={generating} className="chat-settings-select">
              {names.map((name) => <option key={name} value={name}>{name}</option>)}
            </select>
          </label>
          <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: "0.74rem", fontWeight: 700 }}>
            {tr("Model B")}
            <select value={modelB} onChange={(event) => setModelB(event.target.value)} disabled={generating} className="chat-settings-select">
              {names.map((name) => <option key={name} value={name}>{name}</option>)}
            </select>
          </label>
        </div>

        <div className="chat-compare-saved">
          <label className="chat-compare-saved-pick">
            <span><FolderOpen size={13} /> {tr("Saved comparisons")}</span>
            <select
              value={savedId}
              onChange={(event) => loadSavedComparison(event.target.value)}
              disabled={generating}
              aria-label={tr("Saved comparisons")}
              className="chat-settings-select"
            >
              <option value="">{saved.length > 0 ? tr("Choose a saved comparison…") : tr("No saved comparison yet")}</option>
              {saved.map((entry) => (
                <option key={entry.id} value={entry.id}>{savedOptionLabel(entry)}</option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="m3-btn m3-btn-outlined"
            onClick={saveCurrentComparison}
            disabled={running || !job?.results?.length}
            title={tr("Save this comparison")}
          >
            <Save size={13} /> {tr("Save comparison")}
          </button>
          {savedId && (
            <button
              type="button"
              className="m3-btn m3-btn-outlined chat-compare-delete"
              onClick={deleteSavedComparison}
              aria-label={tr("Delete saved comparison")}
              title={tr("Delete saved comparison")}
            >
              <Trash2 size={13} />
            </button>
          )}
        </div>
        {savedNotice && <div className="chat-compare-saved-note" role="status">{savedNotice}</div>}

        <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: "0.74rem", fontWeight: 700 }}>
          {tr("Question for both")}
          <textarea
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            disabled={generating}
            rows={3}
            className="chat-composer-textarea"
            style={{ minHeight: 74 }}
          />
        </label>

        {error && (
          <div role="alert" style={{ marginTop: 8, color: "var(--md-sys-color-error)", fontSize: "0.78rem" }}>{error}</div>
        )}

        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 10 }}>
          {generating && job?.id && (
            <button type="button" className="m3-btn m3-btn-outlined" onClick={stopComparison}>
              <Square size={13} /> {tr("Stop comparison")}
            </button>
          )}
          <button type="button" className="m3-btn m3-btn-filled" onClick={runComparison} disabled={busy || names.length < 2}>
            {starting || job?.status === "queued" || job?.status === "loading"
              ? <><LoaderCircle size={14} className="progress-spinner" /> {job?.status === "loading" ? tr("Loading the two models…") : tr("Starting both models…")}</>
              : tr("Run comparison")}
          </button>
        </div>

        {job && (
          <>
            {restoring && (
              <div className="chat-compare-restore" role="status">
                <LoaderCircle size={13} className="progress-spinner" /> {tr("Restoring the previous model…")}
              </div>
            )}
            {job.status === "done" && job.restoredModel && (
              <div className="chat-compare-note">{tr("Previous model restored:")} {job.restoredModel}</div>
            )}
            {job.restoreError && (
              <div className="chat-compare-note is-error">{tr("The previous model could not be restored:")} {job.restoreError}</div>
            )}
            {job.status === "cancelled" && (
              <div className="chat-compare-note">{tr("Comparison stopped. What was written so far is kept below.")}</div>
            )}
            {job.error && job.status === "error" && (
              <div className="chat-compare-note is-error" role="alert">{job.error}</div>
            )}
            <div className="chat-compare-grid" ref={resultRef}>
              {job.results.map((item, index) => {
                const status = sideStatus(item, job.status);
                const active = status === "generating";
                const headingId = `model-compare-answer-${index}`;
                return (
                  <section className={`chat-compare-column is-${status}`} key={item.model} aria-labelledby={headingId}>
                    <header>
                      <h4 id={headingId} title={item.model}>{item.model}</h4>
                      <div className="chat-compare-status" role="status" aria-live="polite" aria-atomic="true">
                        {active && <LoaderCircle size={12} className="progress-spinner" />}
                        <span>{sideStatusLabel(status)}</span>
                      </div>
                      <div className="chat-compare-meta">
                        <span className="chat-compare-rate">{item.tokensPerSecond ? `${Number(item.tokensPerSecond).toFixed(1)} tok/s` : tr("No rate")}</span>
                        <span className="chat-compare-first-token">{tr("First token")}: {formatTime(item.ttftMs)}</span>
                        <span className="chat-compare-duration">{tr("Duration")}: {formatTime(item.totalMs)}</span>
                        <span className="chat-compare-tokens">{item.tokens} {tr("tokens")}</span>
                      </div>
                    </header>
                    {item.error ? (
                      <div className="chat-compare-text" role="alert" aria-labelledby={headingId} tabIndex={0} style={{ color: "var(--md-sys-color-error)" }}>{item.error}</div>
                    ) : (
                      <div
                        className={`chat-compare-text${active ? " is-streaming" : ""}`}
                        role="region"
                        aria-labelledby={headingId}
                        aria-busy={active}
                        tabIndex={0}
                      >
                        {item.content || (
                          <span className="chat-compare-placeholder">
                            {status === "loading" || status === "queued" ? tr("Loading model…") : active ? tr("Waiting for the first token…") : status === "cancelled" ? tr("Stopped before any text.") : ""}
                          </span>
                        )}
                      </div>
                    )}
                    <button
                      type="button"
                      className="m3-btn m3-btn-filled chat-compare-keep"
                      disabled={!item.content || generating}
                      title={tr("Keep this answer in the conversation")}
                      aria-label={`${tr("Keep this answer")}: ${item.model}`}
                      onClick={() => onKeep?.({ selected: item, other: job.results.find((other) => other.model !== item.model) || null, question: job.question })}
                    >
                      <Check size={14} /> {tr("Keep this answer")}
                    </button>
                  </section>
                );
              })}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
