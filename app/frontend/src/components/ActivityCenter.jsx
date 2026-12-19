/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * The top-bar activity centre: one place to see model downloads, video
 * renders, backend installs and the USB copy from any screen. It polls
 * /api/activity, shows a badge while something runs, and raises a small alert
 * when a job finishes or fails.
 */

import React, { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  Activity, AlertTriangle, CheckCircle2, Clapperboard, DatabaseBackup,
  Download, LoaderCircle, PackageCheck, X,
} from "lucide-react";
import { trapFocus } from "../utils/focusTrap.mjs";
import { tr, useLanguage } from "../i18n";

const POLL_MS = 2000;
const SEEN_KEY = "studio.activity.seen";
const TOAST_MS = 9000;

const STATUS_KEYS = {
  running: "Job running",
  queued: "Job waiting",
  done: "Job finished",
  failed: "Job failed",
  cancelled: "Job stopped",
};

const KIND_KEYS = {
  download: "Download job",
  video: "Video job",
  install: "Install job",
  migration: "Copy job",
};

function statusLabel(status) {
  return tr(STATUS_KEYS[status] || "Job finished");
}

function kindLabel(kind) {
  return tr(KIND_KEYS[kind] || "Job");
}

function KindIcon({ kind }) {
  if (kind === "video") return <Clapperboard size={12} />;
  if (kind === "install") return <PackageCheck size={12} />;
  if (kind === "migration") return <DatabaseBackup size={12} />;
  return <Download size={12} />;
}

function ActivityRow({ item, onOpen }) {
  const running = item.status === "running";
  const showBar = running || item.status === "queued";
  return (
    <button
      type="button"
      className={`activity-row ${item.status}`}
      onClick={() => onOpen(item.tab)}
      title={`${tr("Open")} ${item.title}`}
    >
      <span className="activity-row-top">
        <span className="activity-kind"><KindIcon kind={item.kind} />{kindLabel(item.kind)}</span>
        <span className="activity-title">{item.title}</span>
        <span className="activity-pct">
          {running && item.progress != null ? `${item.progress}%` : statusLabel(item.status)}
        </span>
      </span>
      {showBar && (
        <span className={`activity-bar ${item.progress == null ? "indeterminate" : ""}`}>
          <span style={item.progress == null ? undefined : { width: `${item.progress}%` }} />
        </span>
      )}
      {item.detail && <span className="activity-detail">{item.detail}</span>}
    </button>
  );
}

export default function ActivityCenter({ onNavigate = null }) {
  useLanguage();
  const [state, setState] = useState({ active: [], recent: [] });
  const [open, setOpen] = useState(false);
  const [toasts, setToasts] = useState([]);
  const seenRef = useRef(new Set());
  const firstLoadRef = useRef(true);
  const rootRef = useRef(null);
  const buttonRef = useRef(null);
  const popoverRef = useRef(null);
  const closeRef = useRef(null);

  // Remember which results were already announced, so a reload does not replay
  // every alert and a second poll does not repeat one.
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(SEEN_KEY) || "[]");
      seenRef.current = new Set(Array.isArray(saved) ? saved : []);
    } catch (_) {
      seenRef.current = new Set();
    }
  }, []);

  const remember = useCallback((keys) => {
    for (const key of keys) seenRef.current.add(key);
    try {
      localStorage.setItem(SEEN_KEY, JSON.stringify([...seenRef.current].slice(-80)));
    } catch (_) {}
  }, []);

  useEffect(() => {
    let stopped = false;
    const poll = async () => {
      try {
        const res = await fetch("/api/activity", { cache: "no-store" });
        if (!res.ok) return;
        const data = await res.json();
        if (stopped || !data?.ok) return;
        const active = Array.isArray(data.active) ? data.active : [];
        const recent = Array.isArray(data.recent) ? data.recent : [];
        setState({ active, recent });

        const keys = recent.map((item) => `${item.id}|${item.finishedAt}`);
        if (firstLoadRef.current) {
          // Results that were already there when the app opened are history,
          // not news: show them in the panel, but do not raise an alert.
          firstLoadRef.current = false;
          remember(keys);
          return;
        }
        const fresh = recent.filter((item) => !seenRef.current.has(`${item.id}|${item.finishedAt}`));
        if (fresh.length === 0) return;
        remember(fresh.map((item) => `${item.id}|${item.finishedAt}`));
        setToasts((current) => [
          ...fresh.slice(0, 3).map((item) => ({ ...item, key: `${item.id}|${item.finishedAt}` })),
          ...current,
        ].slice(0, 3));
      } catch (_) {}
    };
    poll();
    const timer = setInterval(poll, POLL_MS);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [remember]);

  // Alerts dismiss themselves; a click on View or the close button removes one.
  useEffect(() => {
    if (toasts.length === 0) return undefined;
    const timers = toasts.map((toast) => setTimeout(() => {
      setToasts((current) => current.filter((item) => item.key !== toast.key));
    }, TOAST_MS));
    return () => timers.forEach(clearTimeout);
  }, [toasts]);

  // The tab title carries the count, so a job is visible even when the studio
  // is in a background tab.
  useEffect(() => {
    const base = document.title.replace(/^\(\d+\)\s*/, "");
    document.title = state.active.length > 0 ? `(${state.active.length}) ${base}` : base;
  }, [state.active.length]);

  const closeActivity = useCallback((restoreFocus = true) => {
    setOpen(false);
    if (restoreFocus) {
      const target = buttonRef.current;
      if (target && typeof target.focus === "function") {
        setTimeout(() => {
          if (typeof document !== "undefined" && !document.contains(target)) return;
          try { target.focus(); } catch (_) {}
        }, 0);
      }
    }
  }, []);

  // 1.94.0 — focus starts on Close, Tab stays in the popover, Escape closes
  // it and gives focus back to the Activity button.
  useEffect(() => {
    if (!open) return undefined;
    const timer = setTimeout(() => closeRef.current?.focus(), 30);
    const onPointerDown = (event) => {
      if (rootRef.current && !rootRef.current.contains(event.target)) setOpen(false);
    };
    const onKeyDown = (event) => {
      if (document.querySelector(".app-dialog")) return;
      if (event.key === "Tab") {
        trapFocus(event, popoverRef.current);
        return;
      }
      if (event.key === "Escape") {
        event.preventDefault();
        closeActivity(true);
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown, true);
    };
  }, [open, closeActivity]);

  const openTab = useCallback((tab, restoreFocus = false) => {
    if (tab && onNavigate) onNavigate(tab);
    if (restoreFocus) closeActivity(true);
    else setOpen(false);
  }, [onNavigate, closeActivity]);

  const dismiss = useCallback((key) => {
    setToasts((current) => current.filter((item) => item.key !== key));
  }, []);

  const running = state.active.length;
  const activityLabel = running > 0
    ? (running === 1 ? tr("1 job running") : `${running} ${tr("jobs running")}`)
    : tr("Activity");

  return (
    <div className="activity-center" ref={rootRef}>
      <button
        ref={buttonRef}
        type="button"
        className={`activity-btn ${running > 0 ? "busy" : ""}`}
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-controls="activity-popover"
        aria-label={activityLabel}
        title={activityLabel}
      >
        {running > 0 ? <LoaderCircle size={18} className="progress-spinner" /> : <Activity size={18} />}
        {running > 0 && <span className="activity-badge">{running}</span>}
      </button>

      {open && (
        <div ref={popoverRef} id="activity-popover" className="activity-popover" role="dialog" aria-labelledby="activity-title">
          <div className="activity-head">
            <strong id="activity-title">{tr("Activity")}</strong>
            <button ref={closeRef} type="button" className="activity-close" onClick={() => closeActivity(true)} aria-label={tr("Close activity")}>
              <X size={14} />
            </button>
          </div>

          {running === 0 && state.recent.length === 0 && (
            <p className="activity-empty">{tr("Nothing is running. Downloads, video renders and installs appear here.")}</p>
          )}

          {running > 0 && (
            <>
              <div className="activity-section">{tr("Running now")} ({running})</div>
              {state.active.map((item) => (
                <ActivityRow key={item.id} item={item} onOpen={(tab) => openTab(tab, true)} />
              ))}
            </>
          )}

          {state.recent.length > 0 && (
            <>
              <div className="activity-section">{tr("Finished")}</div>
              {state.recent.map((item) => (
                <ActivityRow key={`${item.id}|${item.finishedAt}`} item={item} onOpen={(tab) => openTab(tab, true)} />
              ))}
            </>
          )}
        </div>
      )}

      {typeof document !== "undefined" && createPortal(
        <div className="activity-toasts" aria-live="polite">
          {toasts.map((toast) => (
            <div key={toast.key} className={`activity-toast ${toast.status}`} role="status">
              <span className="activity-toast-icon">
                {toast.status === "failed"
                  ? <AlertTriangle size={16} />
                  : toast.status === "cancelled"
                    ? <X size={16} />
                    : <CheckCircle2 size={16} />}
              </span>
              <div className="activity-toast-body">
                <span className="activity-toast-title">{toast.title}</span>
                <span className="activity-toast-meta">{kindLabel(toast.kind)} · {statusLabel(toast.status)}</span>
              </div>
              <div className="activity-toast-actions">
                <button type="button" className="activity-toast-btn" onClick={() => openTab(toast.tab)}>{tr("View")}</button>
                <button type="button" className="activity-toast-close" onClick={() => dismiss(toast.key)} aria-label={tr("Dismiss")}>
                  <X size={14} />
                </button>
              </div>
            </div>
          ))}
        </div>,
        document.body
      )}
    </div>
  );
}
