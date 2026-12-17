/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

import React, { memo, useState, useEffect, useRef, useCallback } from "react";
import { tr, useLanguage } from "../i18n";
import { Server, RefreshCw, Square, Play, RotateCcw, AlertTriangle, LoaderCircle, Trash2, ShieldCheck, CheckCircle2, XCircle } from "lucide-react";
import { getServerStatus, stopLlm, startLlm, createInstallReport } from "../services/api";

// The log tail always sits on #111, so its colours must stay light in every
// theme instead of following the light-theme on-surface tokens.
const KIND_COLOR = {
  llm: "#7cc4ff",
  term: "#e0aaff",
  info: "#e5e7eb",
};

function ServerTab({ showAlert = async () => {} }) {
  useLanguage();
  const [status, setStatus] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busyLlm, setBusyLlm] = useState(false);
  const [installReport, setInstallReport] = useState(null);
  const [installBusy, setInstallBusy] = useState(false);
  const [error, setError] = useState("");
  // Timestamp of the last "Clear view" — logs older than this stay hidden even
  // though the status poll keeps returning the full server buffer.
  const [logsClearedAt, setLogsClearedAt] = useState(0);
  const logRef = useRef(null);

  const refresh = useCallback(async () => {
    try {
      const res = await getServerStatus();
      setStatus(res);
      setError("");
    } catch (err) {
      setError(err?.message || "Could not reach the local server.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
    const t = setInterval(refresh, 2500);
    return () => clearInterval(t);
  }, [refresh]);

  const visibleLogs = (status?.logs || []).filter((entry) => Number(entry.t) > logsClearedAt);

  useEffect(() => {
    if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight;
  }, [status?.logs, logsClearedAt]);

  const handleInstallCheck = async () => {
    setInstallBusy(true);
    try {
      const report = await createInstallReport();
      setInstallReport(report);
    } catch (err) {
      showAlert({ title: "Installation check failed", message: err.message || String(err), danger: true });
    } finally {
      setInstallBusy(false);
    }
  };

  const handleStopLlm = async () => {
    setBusyLlm(true);
    try {
      await stopLlm();
      await refresh();
      showAlert({ title: "Llama stopped", message: "The local llama.cpp server has been stopped." });
    } catch (err) {
      showAlert({ title: "Stop failed", message: err.message || String(err), danger: true });
    } finally {
      setBusyLlm(false);
    }
  };

  const handleStartLlm = async () => {
    const model = status?.llm?.settings?.model;
    if (!model) {
      showAlert({ title: "No Text Model", message: "Load a GGUF model first in Model Manager → Text Models, then start the server here.", danger: true });
      return;
    }
    setBusyLlm(true);
    try {
      await startLlm(model, status.llm.settings);
      await refresh();
      showAlert({ title: "Llama starting", message: `Starting llama.cpp with ${model}. Watch the log tail for the exact result.` });
    } catch (err) {
      showAlert({ title: "Start failed", message: err.message || String(err), danger: true });
    } finally {
      setBusyLlm(false);
    }
  };

  const llm = status?.llm || {};
  const ready = Boolean(llm.ready || status?.sd?.ready || status?.speech?.ready || status?.tts?.ready);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16, padding: 20, overflow: "auto", height: "100%" }}>
      <div>
        <h2 style={{ margin: 0, display: "flex", alignItems: "center", gap: 8 }}>
          <Server size={20} color="var(--md-sys-color-primary)" /> {tr("Local Server")}
        </h2>
        <p style={{ color: "var(--md-sys-color-on-surface-variant)", margin: "4px 0 0" }}>
          {tr("Status of the local runtimes (llama.cpp, Stable Diffusion, whisper, Kokoro), their ports, and a live log tail.")}
        </p>
      </div>

      <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
        <button className="m3-btn m3-btn-outlined" onClick={refresh} style={{ display: "flex", gap: 6, alignItems: "center" }}>
          <RefreshCw size={14} className={loading || busyLlm ? "progress-spinner" : ""} /> Refresh
        </button>
        <button className="m3-btn m3-btn-filled" onClick={handleInstallCheck} disabled={installBusy} style={{ display: "flex", gap: 6, alignItems: "center" }}>
          {installBusy ? <LoaderCircle size={14} className="progress-spinner" /> : <ShieldCheck size={15} />}
          {installBusy ? "Checking…" : tr("Verify installation")}
        </button>
        <span style={{ fontSize: 12, color: "var(--md-sys-color-on-surface-variant)" }}>
          {loading && !status ? "Loading…" : error ? "Cannot reach the local server." : ready ? "At least one runtime is online." : "No runtime is currently running."}
        </span>
      </div>

      {installReport && (
        <div className="m3-card" style={{ margin: 0, padding: 16, borderLeft: `4px solid ${installReport.ok ? "var(--md-sys-color-success)" : "var(--md-sys-color-error)"}` }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 8 }}>
            <ShieldCheck size={17} color={installReport.ok ? "var(--md-sys-color-success)" : "var(--md-sys-color-error)"} />
            <strong style={{ flex: 1 }}>Installation check</strong>
            <span style={{ fontSize: 11, fontWeight: 700, color: installReport.ok ? "var(--md-sys-color-success)" : "var(--md-sys-color-error)" }}>
              {installReport.ok ? "READY" : "NEEDS ATTENTION"}
            </span>
          </div>
          <p style={{ margin: "0 0 10px", fontSize: 12.5, color: "var(--md-sys-color-on-surface-variant)" }}>{installReport.summary}</p>
          <div style={{ fontSize: 11, color: "var(--md-sys-color-outline)", wordBreak: "break-all", marginBottom: 10 }}>{installReport.root} · {installReport.platform}/{installReport.arch} · {installReport.freeSize} free</div>
          {installReport.reportName && (
            <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 10, fontSize: 11.5 }}>
              <span style={{ color: "var(--md-sys-color-on-surface-variant)", wordBreak: "break-all" }}>{installReport.reportPath}</span>
              <button
                type="button"
                className="m3-btn m3-btn-outlined"
                style={{ height: 26, fontSize: 11 }}
                onClick={() => {
                  const blob = new Blob([installReport.reportText || ""], { type: "text/plain;charset=utf-8" });
                  const url = URL.createObjectURL(blob);
                  const link = document.createElement("a");
                  link.href = url;
                  link.download = installReport.reportName;
                  document.body.appendChild(link);
                  link.click();
                  link.remove();
                  setTimeout(() => URL.revokeObjectURL(url), 3000);
                }}
              >
                {tr("Download .txt report")}
              </button>
            </div>
          )}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(250px, 1fr))", gap: 8 }}>
            {(installReport.checks || []).map((check) => (
              <div key={check.id} style={{ display: "flex", gap: 7, alignItems: "flex-start", padding: "7px 9px", borderRadius: 8, background: "var(--md-sys-color-surface-container)" }}>
                {check.ok
                  ? <CheckCircle2 size={15} color="var(--md-sys-color-success)" style={{ flexShrink: 0, marginTop: 1 }} />
                  : <XCircle size={15} color="var(--md-sys-color-error)" style={{ flexShrink: 0, marginTop: 1 }} />}
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 12, fontWeight: 650 }}>{check.label}</div>
                  <div style={{ fontSize: 11, color: "var(--md-sys-color-on-surface-variant)", overflowWrap: "anywhere" }}>{check.detail}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {error && (
        <div style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 12, color: "var(--md-sys-color-error)", background: "rgba(211,47,47,0.08)", border: "1px solid rgba(211,47,47,0.3)", borderRadius: 8, padding: "8px 10px" }}>
          <AlertTriangle size={14} />
          <span style={{ flex: 1 }}>{error}</span>
          <button type="button" className="m3-btn m3-btn-outlined" onClick={refresh} style={{ height: 26, fontSize: 11 }}>Retry</button>
        </div>
      )}

      {/* llama.cpp card */}
      <div className="m3-card" style={{ margin: 0, padding: 16 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 8 }}>
          <strong style={{ flex: 1 }}>llama.cpp (Text LLM)</strong>
          {llm.ready ? (
            <span style={{ fontSize: 11, color: "var(--md-sys-color-success)", background: "color-mix(in srgb, var(--md-sys-color-success) 12%, transparent)", padding: "3px 9px", borderRadius: 10 }}>● Running</span>
          ) : (
            <span style={{ fontSize: 11, color: "var(--md-sys-color-on-surface-variant)", background: "var(--md-sys-color-surface-variant)", padding: "3px 9px", borderRadius: 10 }}>
              {llm.running ? "Starting…" : "Stopped"}
            </span>
          )}
        </div>
        {llm.model && <div style={{ fontSize: 13, marginBottom: 4 }}>Model: <b>{llm.model}</b></div>}
        <div style={{ fontSize: 12, color: "var(--md-sys-color-on-surface-variant)", marginBottom: 10 }}>
          Image port {status?.ports?.image} · llama port {status?.ports?.llm} · frontend {status?.ports?.frontend}
          {llm.settings?.backendMode ? ` · backend: ${llm.settings.backendMode}` : ""}
        </div>
        {llm.error && (
          <div style={{ fontSize: 12, color: "var(--md-sys-color-error)", background: "rgba(211,47,47,0.08)", border: "1px solid rgba(211,47,47,0.3)", borderRadius: 8, padding: "8px 10px", marginBottom: 10, whiteSpace: "pre-wrap", wordBreak: "break-word" }}>
            <AlertTriangle size={13} style={{ verticalAlign: "-2px" }} /> {llm.error}
          </div>
        )}
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          {llm.ready ? (
            <button className="m3-btn m3-btn-error" onClick={handleStopLlm} disabled={busyLlm} style={{ display: "flex", gap: 6, alignItems: "center" }}>
              {busyLlm ? <LoaderCircle size={14} className="progress-spinner" /> : <Square size={14} />} Stop llama
            </button>
          ) : llm.running || busyLlm ? (
            <button className="m3-btn" disabled style={{ display: "flex", gap: 6, alignItems: "center" }}><LoaderCircle size={14} className="progress-spinner" /> Starting…</button>
          ) : (
            <button className="m3-btn m3-btn-filled" onClick={handleStartLlm} disabled={busyLlm} style={{ display: "flex", gap: 6, alignItems: "center" }}>
              {llm.error ? <RotateCcw size={14} /> : <Play size={14} />} {llm.error ? "Retry start" : "Start llama"}
            </button>
          )}
          {!llm.model && <span style={{ fontSize: 12, color: "var(--md-sys-color-outline)" }}>No text model loaded — load one in Model Manager → Text Models first.</span>}
        </div>
      </div>

      {/* Other runtimes overview */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 12 }}>
        {[
          { label: "Stable Diffusion (Image)", ready: status?.sd?.ready, error: status?.sd?.error, detail: status?.sd?.model ? `${status.sd.model} (${status.sd.backendMode || "?"})` : "No image model loaded" },
          { label: "Whisper (Speech-to-Text)", ready: status?.speech?.ready, error: status?.speech?.error, detail: status?.speech?.model || "Not loaded" },
          { label: "Kokoro (Text-to-Speech)", ready: status?.tts?.ready, error: status?.tts?.error, detail: status?.tts?.model || "Not loaded" },
          { label: "Studio Health", ready: status?.health?.ok, error: status?.health?.issues?.join(" · "), detail: status?.health?.stale ? "Server/frontend version mismatch — restart the server" : "OK" },
        ].map((card) => (
          <div key={card.label} className="m3-card" style={{ margin: 0, padding: 14 }}>
            <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 4 }}>{card.label}</div>
            <div style={{ fontSize: 12, color: card.ready ? "#2e7d32" : "var(--md-sys-color-error)", marginBottom: 4 }}>{card.ready ? "● Ready" : card.error ? "● Error" : "○ Idle"}</div>
            <div style={{ fontSize: 12, color: "var(--md-sys-color-on-surface-variant)", wordBreak: "break-word" }}>{card.detail}</div>
            {card.error && <div style={{ fontSize: 11, color: "var(--md-sys-color-error)", marginTop: 4, wordBreak: "break-word" }}>{card.error}</div>}
          </div>
        ))}
      </div>

      {/* Log tail */}
      <div className="m3-card" style={{ margin: 0, padding: 12, display: "flex", flexDirection: "column", gap: 6 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <strong style={{ flex: 1, fontSize: 13 }}>Log tail (live, in-memory)</strong>
          <button
            className="m3-btn m3-btn-outlined"
            onClick={() => setLogsClearedAt(Date.now())}
            disabled={visibleLogs.length === 0}
            title="Hide the current log lines (new output still appears)"
            style={{ display: "flex", gap: 5, alignItems: "center", height: 30, fontSize: 12 }}
          >
            <Trash2 size={13} /> Clear view
          </button>
        </div>
        <div ref={logRef} style={{ height: 320, overflow: "auto", background: "#111", borderRadius: 8, padding: 10, fontSize: 11.5, fontFamily: "monospace", lineHeight: 1.5, whiteSpace: "pre-wrap", wordBreak: "break-word" }}>
          {visibleLogs.length === 0 ? (
            <span style={{ color: "#9ca3af" }}>
              {logsClearedAt > 0
                ? "Log view cleared — new output will appear here."
                : "No runtime logs captured yet. Start a runtime or run a terminal command to see output here."}
            </span>
          ) : (
            visibleLogs.map((entry, i) => (
              <div key={i} style={{ color: KIND_COLOR[entry.kind] || "#e5e7eb" }}>
                <span style={{ color: "#9ca3af" }}>[{new Date(entry.t).toLocaleTimeString()}]</span> {entry.line}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

export default memo(ServerTab);