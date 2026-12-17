/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * First launch on an unknown computer: show the three things a copied studio
 * needs, and the exact gesture when one is missing. It only reads the report.
 */

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle, ArrowRight, CheckCircle2, Cpu, Download, FolderDown, HardDrive,
  LoaderCircle, RefreshCw, X,
} from "lucide-react";
import { downloadLlmModel, getDownloadProgress, getInstallCheck } from "../services/api";
import { firstLaunchView, formatBytes } from "../utils/firstLaunch.mjs";
import { firstLaunchLanguage } from "../utils/firstLaunchCopy.mjs";
import { trapFocus } from "../utils/focusTrap.mjs";
import "./FirstLaunchCheck.css";

function savedLanguage(language) {
  if (language) return firstLaunchLanguage(language);
  try {
    const saved = localStorage.getItem("ui_language");
    if (saved) return firstLaunchLanguage(saved);
  } catch (_) {}
  const html = typeof document !== "undefined" ? document.documentElement.lang : "";
  return firstLaunchLanguage(html || (typeof navigator !== "undefined" ? navigator.language : "en"));
}

const ICONS = { node: Cpu, space: HardDrive, models: FolderDown };

export default function FirstLaunchCheck({ open = false, onClose = () => {}, platform = "", language = "" }) {
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [downloading, setDownloading] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState(0);
  const [downloadMessage, setDownloadMessage] = useState("");
  const [downloadError, setDownloadError] = useState("");
  const panelRef = useRef(null);
  const closeRef = useRef(null);
  const openerRef = useRef(null);
  const lang = savedLanguage(language);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setReport(await getInstallCheck());
    } catch (err) {
      setError(err?.message || String(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    let cancelled = false;
    setLoading(true);
    setError("");
    getInstallCheck()
      .then((payload) => { if (!cancelled) setReport(payload); })
      .catch((err) => { if (!cancelled) setError(err?.message || String(err)); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [open]);

  // 1.94.0 — focus starts on Close, Tab stays in the panel, Escape closes it
  // and focus returns to the opener when there is one.
  useEffect(() => {
    if (!open) return undefined;
    openerRef.current = typeof document !== "undefined" ? document.activeElement : null;
    const timer = setTimeout(() => closeRef.current?.focus(), 30);
    return () => {
      clearTimeout(timer);
      const opener = openerRef.current;
      openerRef.current = null;
      if (opener && opener !== document.body && typeof opener.focus === "function" && document.contains(opener)) {
        setTimeout(() => {
          if (document.querySelector(".app-dialog")) return;
          try { opener.focus(); } catch (_) {}
        }, 0);
      }
    };
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (event) => {
      if (document.querySelector(".app-dialog")) return;
      if (event.key === "Tab") {
        trapFocus(event, panelRef.current);
        return;
      }
      if (event.key === "Escape") {
        event.preventDefault();
        onClose?.();
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [open, onClose]);

  const startDownload = async (model) => {
    if (!model?.allowed || downloading) return;
    setDownloading(true);
    setDownloadProgress(0);
    setDownloadError("");
    setDownloadMessage("");
    try {
      await downloadLlmModel(model.downloadUrl, model.filename);
      setDownloadMessage("started");
    } catch (err) {
      setDownloadError(err?.message || String(err));
      setDownloading(false);
    }
  };

  useEffect(() => {
    if (!open || !downloading) return undefined;
    const timer = setInterval(async () => {
      try {
        const state = await getDownloadProgress();
        if (state?.active) {
          setDownloadProgress(Number(state.progress) || 0);
          return;
        }
        setDownloading(false);
        setDownloadMessage("done");
        load();
      } catch (_) {}
    }, 1000);
    return () => clearInterval(timer);
  }, [open, downloading, load]);

  if (!open) return null;

  const view = report ? firstLaunchView(report, { language: lang, platform }) : null;
  const copy = view?.copy || firstLaunchView({}, { language: lang }).copy;

  return (
    <div className="first-launch-backdrop" role="presentation">
      <section
        ref={panelRef}
        className="first-launch-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="first-launch-title"
        aria-describedby="first-launch-intro"
      >
        <header className="first-launch-head">
          <div>
            <span className="first-launch-eyebrow">{copy.eyebrow}</span>
            <h2 id="first-launch-title">{copy.title}</h2>
            <p id="first-launch-intro">{copy.intro}</p>
          </div>
          <button ref={closeRef} type="button" className="first-launch-close" onClick={onClose} aria-label={copy.close} title={copy.close}>
            <X size={19} />
          </button>
        </header>

        {loading && !view && (
          <div className="first-launch-loading" role="status">
            <LoaderCircle size={20} className="progress-spinner" />
            <span>{copy.checking}</span>
          </div>
        )}

        {error && !view && (
          <div className="first-launch-error" role="alert">
            <AlertTriangle size={19} />
            <div>
              <strong>{copy.errorTitle}</strong>
              <p>{error}</p>
            </div>
            <button type="button" className="m3-btn m3-btn-outlined" onClick={load} disabled={loading}>
              <RefreshCw size={14} /> {copy.retry}
            </button>
          </div>
        )}

        {view && (
          <>
            <div className={`first-launch-status ${view.ready ? "ready" : "missing"}`} role="status">
              {view.ready ? <CheckCircle2 size={18} /> : <AlertTriangle size={18} />}
              <strong>{view.status}</strong>
              <span>{view.ready ? copy.readyHint : copy.footer}</span>
            </div>

            <div className="first-launch-rows">
              {view.rows.map((row) => {
                const Icon = ICONS[row.id] || Cpu;
                return (
                  <article key={row.id} className={`first-launch-row ${row.ok ? "ok" : "missing"}`}>
                    <span className="first-launch-row-icon" aria-hidden="true"><Icon size={19} /></span>
                    <div className="first-launch-row-main">
                      <div className="first-launch-row-title">
                        <span>{row.label}</span>
                        {row.ok
                          ? <CheckCircle2 size={15} aria-label={copy.nodeFound} />
                          : <AlertTriangle size={15} aria-label={copy.nodeMissing} />}
                      </div>
                      <p className="first-launch-row-value">{row.value}</p>
                      {!row.ok && row.action && (
                        <p className="first-launch-action">
                          <ArrowRight size={14} aria-hidden="true" />
                          <span>{row.action}</span>
                        </p>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>

            {view.modelDownload.reason !== "installed" && (
              <div className="first-launch-download" role="group" aria-label={copy.downloadSmall}>
                <p>
                  {view.modelDownload.reason === "low-space"
                    ? copy.notEnoughSpace(formatBytes(view.modelDownload.missingBytes))
                    : copy.downloadSpace(formatBytes(view.modelDownload.neededBytes), formatBytes(report.freeBytes))}
                </p>
                <button
                  type="button"
                  className="m3-btn m3-btn-filled"
                  disabled={!view.modelDownload.allowed || downloading}
                  onClick={() => startDownload(view.modelDownload)}
                >
                  {downloading ? <LoaderCircle size={15} className="progress-spinner" /> : <Download size={15} />}
                  {downloading ? `${copy.downloading} ${Math.round(downloadProgress)} %` : copy.downloadSmall}
                </button>
                {downloadMessage === "started" && <span className="first-launch-download-note">{copy.downloadStarted}</span>}
                {downloadMessage === "done" && <span className="first-launch-download-note ok">{copy.downloadDone}</span>}
                {downloadError && <span className="first-launch-download-note error" role="alert">{copy.downloadFailed}: {downloadError}</span>}
              </div>
            )}

            <footer className="first-launch-footer">
              <button type="button" className="m3-btn m3-btn-text" onClick={load} disabled={loading}>
                <RefreshCw size={14} className={loading ? "progress-spinner" : ""} /> {copy.recheck}
              </button>
              <button type="button" className="m3-btn m3-btn-filled" onClick={onClose}>
                {copy.continue} <ArrowRight size={15} />
              </button>
            </footer>
          </>
        )}
      </section>
    </div>
  );
}
