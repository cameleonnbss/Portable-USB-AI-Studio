/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

import React, { memo, useState, useEffect, useCallback } from "react";
import { tr, useLanguage } from "../i18n";
import { PackageCheck, PackageX, HardDrive, History, RefreshCw, CheckCircle2, XCircle, FolderDown } from "lucide-react";
import {
  getSetupStatus,
  getModelHistory,
  getBackends,
  installBackend,
  getBackendInstall,
  cancelBackendInstall,
} from "../services/api";

function Install({ showAlert = async () => {}, plugins = null }) {
  useLanguage();
  const modelHistoryEnabled = plugins ? plugins.modelHistory?.enabled !== false : true;
  const [status, setStatus] = useState(null);
  const [history, setHistory] = useState([]);
  const [backends, setBackends] = useState([]);
  const [backendInstall, setBackendInstall] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // Decided on the first render so the "requires the local server" notice never
  // flashes before the check runs.
  const [isLocalMode] = useState(() => {
    if (typeof window === "undefined") return false;
    return window.__TAURI_INTERNALS__ === undefined;
  });

  const refresh = useCallback(async () => {
    setBusy(true);
    setError("");
    try {
      const [statusRes, historyRes, backendsRes] = await Promise.all([getSetupStatus(), getModelHistory(), getBackends()]);
      setStatus(statusRes);
      setHistory(Array.isArray(historyRes?.history) ? historyRes.history : []);
      setBackends(Array.isArray(backendsRes?.backends) ? backendsRes.backends : []);
      if (backendsRes?.install) setBackendInstall(backendsRes.install);
    } catch (err) {
      setError(err?.message || "Could not read the component status from the local server.");
    } finally {
      setBusy(false);
    }
  }, []);

  const formatHistoryDate = (value) => {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? "" : date.toLocaleString();
  };

  useEffect(() => {
    if (isLocalMode) refresh();
  }, [isLocalMode, refresh]);

  // Follow a running backend install, then re-read the list when it lands.
  useEffect(() => {
    if (backendInstall?.status !== "running") return undefined;
    const timer = setInterval(async () => {
      try {
        const res = await getBackendInstall();
        setBackendInstall(res.install);
        if (res.install?.status !== "running") await refresh();
      } catch (_) {}
    }, 2500);
    return () => clearInterval(timer);
  }, [backendInstall?.status, refresh]);

  const handleInstallBackend = async (kind) => {
    try {
      const res = await installBackend(kind);
      setBackendInstall(res.install);
    } catch (err) {
      showAlert({ title: "Install failed", message: err?.message || String(err), danger: true });
    }
  };

  const handleCancelInstall = async () => {
    try {
      const res = await cancelBackendInstall();
      setBackendInstall(res.install);
    } catch (_) {}
  };

  if (!isLocalMode) {
    return (
      <div style={{ padding: 24 }}>
        <div className="m3-card">Setup status requires the local server. Launch the studio via windows.bat / linux.sh / mac.sh.</div>
      </div>
    );
  }

  const freeGb = status?.freeSpaceBytes != null ? (status.freeSpaceBytes / (1024 ** 3)).toFixed(1) : null;

  return (
    <div style={{ padding: 24, display: "flex", flexDirection: "column", gap: 16, overflowY: "auto" }}>
      <div className="m3-card" style={{ margin: 0 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 12 }}>
          <PackageCheck size={22} />
          <h2 style={{ fontWeight: 700, margin: 0, flex: 1 }}>{tr("Install & Components")}</h2>
          <button className="m3-btn m3-btn-outlined" onClick={refresh} disabled={busy} style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <RefreshCw size={15} className={busy ? "progress-spinner" : ""} /> Refresh
          </button>
        </div>

        {error && !status ? (
          <div style={{ display: "flex", alignItems: "center", gap: 10, fontSize: "0.8rem", color: "var(--md-sys-color-error)", background: "rgba(211,47,47,0.08)", border: "1px solid rgba(211,47,47,0.3)", borderRadius: 8, padding: "8px 10px" }}>
            <span style={{ flex: 1 }}>{error}</span>
            <button type="button" className="m3-btn m3-btn-outlined" onClick={refresh} disabled={busy} style={{ height: 26, fontSize: 11 }}>Retry</button>
          </div>
        ) : !status ? (
          <div style={{ fontSize: "0.8rem", color: "var(--md-sys-color-outline)" }}>Loading component status...</div>
        ) : (
          <>
            <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 14 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 14px", borderRadius: "var(--md-shape-corner-small)", background: status.ready ? "rgba(46,125,50,0.12)" : "rgba(211,47,47,0.12)", color: status.ready ? "#2e7d32" : "#d32f2f", fontWeight: 600, fontSize: "0.8rem" }}>
                {status.ready ? <CheckCircle2 size={16} /> : <XCircle size={16} />}
                {status.ready ? "All components installed" : `${status.installedCount}/${status.totalCount} components installed`}
              </div>
              {freeGb != null && (
                <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 14px", borderRadius: "var(--md-shape-corner-small)", background: "var(--md-sys-color-surface-variant)", fontSize: "0.8rem" }}>
                  <HardDrive size={16} /> {freeGb} GB free on drive
                </div>
              )}
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {(status.components || []).map((comp) => (
                <div key={comp.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 12px", borderRadius: "var(--md-shape-corner-small)", background: "var(--md-sys-color-surface-variant)", border: "1px solid var(--md-sys-color-outline-variant)" }}>
                  {comp.installed ? <PackageCheck size={17} style={{ color: "#2e7d32" }} /> : <PackageX size={17} style={{ color: "#d32f2f" }} />}
                  <span style={{ flex: 1, fontSize: "0.82rem" }}>{comp.label}</span>
                  <span style={{ fontSize: "0.72rem", fontWeight: 600, color: comp.installed ? "#2e7d32" : "#d32f2f" }}>
                    {comp.installed ? "Installed" : "Missing"}
                  </span>
                </div>
              ))}
            </div>

            {!status.ready && (
              <div style={{ marginTop: 14, fontSize: "0.78rem", color: "var(--md-sys-color-on-surface-variant)", background: "rgba(255,171,0,0.1)", border: "1px solid rgba(255,171,0,0.35)", padding: "10px 12px", borderRadius: "var(--md-shape-corner-small)" }}>
                Missing components are downloaded automatically on first launch (portable Node runtime, stable-diffusion.cpp, llama.cpp, whisper.cpp, Kokoro). Just close this window and run the launcher again: <b>windows.bat</b> / <b>bash linux.sh</b> / <b>bash mac.sh</b> — it repairs missing pieces before starting. Models are downloaded separately from the Model Manager.
              </div>
            )}

            <div style={{ display: "flex", gap: 18, flexWrap: "wrap", marginTop: 14 }}>
              {Object.entries(status.modelCounts || {}).map(([kind, count]) => (
                <div key={kind} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: "0.78rem" }}>
                  <FolderDown size={14} />
                  <span style={{ textTransform: "capitalize" }}>{kind}:</span>
                  <b>{count}</b> model{count === 1 ? "" : "s"}
                </div>
              ))}
            </div>
          </>
        )}
      </div>

      <div className="m3-card" style={{ margin: 0 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 6 }}>
          <FolderDown size={20} />
          <h3 style={{ fontWeight: 700, margin: 0, flex: 1 }}>Local engines</h3>
        </div>
        <p style={{ margin: "0 0 12px", fontSize: "0.78rem", color: "var(--md-sys-color-on-surface-variant)" }}>
          llama.cpp answers text, whisper.cpp transcribes speech, stable-diffusion.cpp draws images and Kokoro reads aloud. Install them here — no terminal, and the download is the official build for this computer.
        </p>
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {backends.map((engine) => {
            const running = backendInstall?.status === "running" && backendInstall.kind === engine.kind;
            const label = {
              text: "Text engine (llama.cpp)",
              speech: "Speech engine (whisper.cpp)",
              image: "Image engine (stable-diffusion.cpp)",
              tts: "Voice engine (Kokoro TTS)",
            }[engine.kind] || engine.kind;
            return (
              <div key={engine.kind} style={{ padding: "10px 12px", borderRadius: "var(--md-shape-corner-small)", background: "var(--md-sys-color-surface-variant)", border: "1px solid var(--md-sys-color-outline-variant)" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  {engine.installed ? <PackageCheck size={17} style={{ color: "#2e7d32" }} /> : <PackageX size={17} style={{ color: "#d32f2f" }} />}
                  <span style={{ flex: 1, fontSize: "0.82rem" }}>{label}</span>
                  {engine.installed ? (
                    <span style={{ fontSize: "0.72rem", fontWeight: 600, color: "#2e7d32" }}>Installed</span>
                  ) : engine.supported === false ? (
                    <span style={{ fontSize: "0.72rem", color: "var(--md-sys-color-outline)" }}>Manual</span>
                  ) : running ? (
                    <button className="m3-btn m3-btn-outlined" onClick={handleCancelInstall} style={{ height: 26, fontSize: "0.72rem" }}>Stop</button>
                  ) : (
                    <button className="m3-btn m3-btn-filled" onClick={() => handleInstallBackend(engine.kind)} style={{ height: 26, fontSize: "0.72rem", display: "flex", gap: 5, alignItems: "center" }}>
                      <FolderDown size={13} /> Install
                    </button>
                  )}
                </div>
                {running && (
                  <div style={{ marginTop: 8 }}>
                    <div style={{ height: 5, borderRadius: 3, background: "var(--md-sys-color-surface)", overflow: "hidden", marginBottom: 4 }}>
                      <div style={{ width: `${backendInstall.progress || 0}%`, height: "100%", background: "var(--md-sys-color-primary)", transition: "width 0.3s" }} />
                    </div>
                    <div style={{ fontSize: "0.7rem", color: "var(--md-sys-color-outline)" }}>
                      {backendInstall.phase} {backendInstall.bytesTotal ? `· ${(backendInstall.bytesDone / 1048576).toFixed(0)}/${(backendInstall.bytesTotal / 1048576).toFixed(0)} MB` : ""}
                    </div>
                  </div>
                )}
                {!engine.installed && backendInstall?.status === "failed" && backendInstall.kind === engine.kind && (
                  <div style={{ marginTop: 6, fontSize: "0.7rem", color: "var(--md-sys-color-error)" }}>{backendInstall.error}</div>
                )}
                {!engine.installed && engine.supported !== false && !running && (
                  <div style={{ marginTop: 6, fontSize: "0.7rem", color: "var(--md-sys-color-outline)" }}>{engine.hint}</div>
                )}
                {engine.supported === false && (
                  <div style={{ marginTop: 6, fontSize: "0.7rem", color: "var(--md-sys-color-outline)" }}>{engine.hint}</div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {modelHistoryEnabled && (
      <div className="m3-card" style={{ margin: 0 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 12 }}>
          <History size={20} />
          <h3 style={{ fontWeight: 700, margin: 0 }}>Recently Loaded Models</h3>
        </div>
        {history.length === 0 ? (
          <div style={{ fontSize: "0.8rem", color: "var(--md-sys-color-outline)" }}>
            No models loaded yet. Load an image, text, speech, or TTS model and it will show up here.
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {history.map((entry, i) => (
              <div key={`${entry.at}-${i}`} style={{ display: "flex", alignItems: "center", gap: 10, fontSize: "0.78rem", padding: "7px 10px", borderRadius: "var(--md-shape-corner-small)", background: "var(--md-sys-color-surface-variant)" }}>
                <span style={{ fontWeight: 600, textTransform: "capitalize", minWidth: 48 }}>{entry.kind}</span>
                <span style={{ flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={entry.name}>{entry.name || "(unknown)"}</span>
                <span style={{ color: "var(--md-sys-color-outline)", fontSize: "0.68rem" }}>{formatHistoryDate(entry.at)}</span>
              </div>
            ))}
          </div>
        )}
      </div>
      )}
    </div>
  );
}

export default memo(Install);
