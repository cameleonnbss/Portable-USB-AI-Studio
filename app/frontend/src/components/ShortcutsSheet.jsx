/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * The small keyboard sheet. It reads the same SHORTCUTS list as the handlers.
 */

import React, { useEffect, useRef } from "react";
import { Keyboard, X } from "lucide-react";
import { SHORTCUTS } from "../utils/shortcuts.mjs";
import { trapFocus } from "../utils/focusTrap.mjs";
import { tr, useLanguage } from "../i18n";

export default function ShortcutsSheet({ open, onClose }) {
  useLanguage();
  const closeRef = useRef(null);
  const openerRef = useRef(null);
  const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/i.test(navigator.platform || "");

  // 1.90.0 — focus starts on Close, Tab stays in the sheet, and closing gives
  // focus back to the button or shortcut that opened it.
  useEffect(() => {
    if (!open) return undefined;
    openerRef.current = typeof document !== "undefined" ? document.activeElement : null;
    const timer = setTimeout(() => closeRef.current?.focus(), 30);
    return () => {
      clearTimeout(timer);
      const opener = openerRef.current;
      openerRef.current = null;
      if (opener && typeof opener.focus === "function" && document.contains(opener)) {
        setTimeout(() => { try { opener.focus(); } catch (_) {} }, 0);
      }
    };
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (event) => {
      if (event.key === "Tab") {
        trapFocus(event, document.querySelector(".shortcuts-sheet"));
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

  if (!open) return null;

  return (
    <div
      className="app-dialog-backdrop"
      role="presentation"
      onMouseDown={(event) => { if (event.target === event.currentTarget) onClose?.(); }}
    >
      <div
        className="app-dialog shortcuts-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="shortcuts-title"
      >
        <div className="chat-compare-head">
          <h3 id="shortcuts-title" style={{ display: "flex", alignItems: "center", gap: 8, margin: 0 }}>
            <Keyboard size={18} /> {tr("Keyboard shortcuts")}
          </h3>
          <button ref={closeRef} type="button" className="chat-compare-close" onClick={onClose} aria-label={tr("Close")}>
            <X size={16} />
          </button>
        </div>
        <p style={{ margin: "0 0 12px", fontSize: "0.78rem", color: "var(--md-sys-color-on-surface-variant)" }}>
          {tr("These keys work from any tab. Ctrl means Command on macOS.")}
        </p>
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {SHORTCUTS.map((shortcut) => (
            <div
              key={shortcut.id}
              style={{
                display: "flex", flexWrap: "wrap", alignItems: "flex-start", gap: 10, minWidth: 0,
                padding: "8px 10px", borderRadius: 8,
                background: "var(--md-sys-color-surface-variant)",
              }}
            >
              <kbd style={{
                minWidth: 78, flexShrink: 0, textAlign: "center", fontFamily: "ui-monospace, monospace",
                fontSize: "0.74rem", fontWeight: 700, padding: "4px 7px",
                border: "1px solid var(--md-sys-color-outline-variant)", borderRadius: 6,
                background: "var(--md-sys-color-surface)", whiteSpace: "nowrap",
              }}>
                {isMac ? shortcut.macKeys : shortcut.keys}
              </kbd>
              <div style={{ flex: "1 1 160px", minWidth: 0, overflowWrap: "anywhere" }}>
                <b style={{ display: "block", fontSize: "0.8rem" }}>{tr(shortcut.label)}</b>
                <span style={{ fontSize: "0.72rem", color: "var(--md-sys-color-on-surface-variant)" }}>{tr(shortcut.description)}</span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
