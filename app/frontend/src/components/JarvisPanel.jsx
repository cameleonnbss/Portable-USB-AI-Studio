/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

// Jarvis mode — a always-available command panel. It reads the live studio state
// (so its counters refresh themselves), accepts typed or spoken commands, and
// routes actions the server can perform (load a model, unload, render a video,
// start a migration) or opens the right tab.

import React, { useCallback, useEffect, useRef, useState } from "react";
import { Mic, MicOff, Send, X, Sparkles, Power, LoaderCircle, Volume2, VolumeX } from "lucide-react";
import { getJarvisStatus, sendJarvisCommand } from "../services/api";
import { trapFocus } from "../utils/focusTrap.mjs";
import "./StudioControl.css";

const QUICK = [
  "status",
  "load the best model for code",
  "unload memory",
  "permissions",
  "open setup",
  "migrate to E:\\Studio",
];

function gb(value) {
  const number = Number(value) || 0;
  return number >= 10 ? `${Math.round(number)} GB` : `${Math.round(number * 10) / 10} GB`;
}

export default function JarvisPanel({ open = false, onClose = () => {}, onNavigate = () => {}, onOpenSetup = () => {} }) {
  const [feed, setFeed] = useState([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const [status, setStatus] = useState(null);
  const [speechSupported, setSpeechSupported] = useState(false);
  const [speakReplies, setSpeakReplies] = useState(() => {
    try { return localStorage.getItem("studio.jarvis.speak") !== "0"; } catch (_) { return true; }
  });
  const recognitionRef = useRef(null);
  const feedRef = useRef(null);
  const panelRef = useRef(null);
  const inputRef = useRef(null);
  const openerRef = useRef(null);

  const push = useCallback((role, text, extra = {}) => {
    setFeed((previous) => [...previous.slice(-40), { role, text: String(text || ""), ...extra }]);
  }, []);

  // Jarvis answers out loud when the device has a voice for the studio language.
  const speak = useCallback((text) => {
    if (!speakReplies || typeof window === "undefined" || !window.speechSynthesis) return;
    try {
      const utterance = new SpeechSynthesisUtterance(String(text || "").slice(0, 400));
      utterance.lang = "fr-FR";
      utterance.rate = 1.02;
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(utterance);
    } catch (_) {}
  }, [speakReplies]);

  const toggleVoice = () => {
    setSpeakReplies((previous) => {
      const next = !previous;
      try { localStorage.setItem("studio.jarvis.speak", next ? "1" : "0"); } catch (_) {}
      if (!next && typeof window !== "undefined" && window.speechSynthesis) window.speechSynthesis.cancel();
      return next;
    });
  };

  const refresh = useCallback(async () => {
    try {
      const result = await getJarvisStatus();
      setStatus(result.data || null);
    } catch (_) {}
  }, []);

  // Live counters, refreshed by the panel itself.
  useEffect(() => {
    if (!open) return undefined;
    refresh();
    const timer = setInterval(refresh, 10000);
    return () => clearInterval(timer);
  }, [open, refresh]);

  useEffect(() => {
    if (open && feed.length === 0) {
      push("jarvis", "Jarvis online. Say “status”, “load the best model for code”, or “generate a video of a cat on the moon”.");
    }
  }, [open, feed.length, push]);

  useEffect(() => {
    if (feedRef.current) feedRef.current.scrollTop = feedRef.current.scrollHeight;
  }, [feed]);

  // 1.94.0 — focus starts in the command field, Tab stays in the panel,
  // Escape closes it and focus returns to the button or field that opened it.
  useEffect(() => {
    if (!open) return undefined;
    openerRef.current = typeof document !== "undefined" ? document.activeElement : null;
    const timer = setTimeout(() => inputRef.current?.focus(), 30);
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
      if (document.querySelector(".app-dialog, .sc-modal, .guide-panel, .first-launch-panel, .guided-models, .coach-sheet, .gallery-lightbox, .activity-popover")) return;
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

  useEffect(() => {
    const SpeechRecognition = typeof window !== "undefined"
      ? (window.SpeechRecognition || window.webkitSpeechRecognition)
      : null;
    if (!SpeechRecognition) return;
    setSpeechSupported(true);
    const recognition = new SpeechRecognition();
    recognition.lang = "fr-FR";
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    recognition.onresult = (event) => {
      const text = event.results?.[0]?.[0]?.transcript || "";
      if (text) {
        setDraft(text);
        run(text);
      }
    };
    recognition.onend = () => setListening(false);
    recognition.onerror = () => setListening(false);
    recognitionRef.current = recognition;
    return () => {
      try { recognition.abort(); } catch (_) {}
      recognitionRef.current = null;
    };
  }, []);

  const toggleMic = () => {
    const recognition = recognitionRef.current;
    if (!recognition) return;
    if (listening) {
      try { recognition.stop(); } catch (_) {}
      setListening(false);
      return;
    }
    try {
      recognition.start();
      setListening(true);
    } catch (_) {
      setListening(false);
    }
  };

  const run = async (text) => {
    const command = String(text || "").trim();
    if (!command || busy) return;
    setDraft("");
    push("user", command);
    setBusy(true);
    try {
      const result = await sendJarvisCommand(command);
      push("jarvis", result.reply || "…", { error: result.ok === false });
      if (result.ok !== false) speak(result.reply);
      const action = result.action || {};
      if (action.type === "open_tab" && action.tab) onNavigate(action.tab);
      if (action.type === "open_setup") onOpenSetup();
      if (action.type === "open_migrate" || action.type === "migration_started") onNavigate("control");
      refresh();
    } catch (err) {
      push("jarvis", err.message || String(err), { error: true });
    } finally {
      setBusy(false);
    }
  };

  if (!open) return null;

  const text = status?.runtime?.text;
  const counts = status?.counts || {};
  const hardware = status?.hardware || {};

  return (
    <>
      <div ref={panelRef} id="jarvis-panel" className="jw-panel" role="dialog" aria-modal="true" aria-label="Jarvis">
        <div className="jw-head">
          <div className={`jw-orb ${listening ? "listening" : ""}`}>
            <div className="jw-orb-inner"><Sparkles size={14} /></div>
          </div>
          <div className="jw-title">
            <b>Jarvis</b>
            <span>{text?.loaded ? `Text model: ${text.model}` : "No text model loaded"}</span>
          </div>
          <button type="button" className="sc-btn" onClick={toggleVoice} aria-label={speakReplies ? "Mute spoken replies" : "Speak replies"} title={speakReplies ? "Spoken replies on" : "Spoken replies off"}>
            {speakReplies ? <Volume2 size={15} /> : <VolumeX size={15} />}
          </button>
          <button type="button" className="sc-btn" onClick={onClose} aria-label="Close Jarvis">
            <X size={16} />
          </button>
        </div>

        <div className="jw-stats">
          <div className="jw-stat"><b>{counts.text || 0}</b><span>text</span></div>
          <div className="jw-stat"><b>{counts.image || 0}</b><span>image</span></div>
          <div className="jw-stat"><b>{hardware.vramGb ? gb(hardware.vramGb) : gb(hardware.ramGb)}</b><span>{hardware.vramGb ? "VRAM" : "RAM"}</span></div>
        </div>

        <div className="jw-feed" ref={feedRef} role="log" aria-live="polite" aria-label="Jarvis conversation">
          {feed.map((message, index) => (
            <div key={index} className={`jw-msg ${message.role} ${message.error ? "error" : ""}`}>
              {message.text}
            </div>
          ))}
          {busy && (
            <div className="jw-msg jarvis" style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <LoaderCircle size={14} className="progress-spinner" /> Working…
            </div>
          )}
        </div>

        <div className="jw-chips">
          {QUICK.map((command) => (
            <button key={command} type="button" className="jw-chip" onClick={() => run(command)} disabled={busy}>
              {command}
            </button>
          ))}
        </div>

        <div className="jw-input-row">
          <input
            ref={inputRef}
            className="sc-field"
            placeholder="Ask Jarvis…"
            aria-label="Ask Jarvis"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                run(draft);
              }
            }}
          />
          {speechSupported && (
            <button type="button" className={`sc-btn jw-mic ${listening ? "on" : ""}`} onClick={toggleMic} aria-label="Voice command">
              {listening ? <MicOff size={16} /> : <Mic size={16} />}
            </button>
          )}
          <button type="button" className="sc-btn primary" onClick={() => run(draft)} disabled={busy || !draft.trim()} aria-label="Send command">
            <Send size={15} />
          </button>
        </div>
      </div>
    </>
  );
}

export function JarvisFab({ onClick, open }) {
  return (
    <button type="button" className="jw-fab" onClick={onClick} aria-label="Jarvis" title="Jarvis (Ctrl+J)" aria-haspopup="dialog" aria-expanded={Boolean(open)} aria-controls="jarvis-panel">
      {open ? <X size={22} /> : <Power size={22} />}
    </button>
  );
}
