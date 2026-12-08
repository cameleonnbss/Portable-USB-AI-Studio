/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

import React, { memo, useState, useRef, useEffect } from "react";
import { tr, useLanguage } from "../i18n";
import { Terminal, ChevronRight, Trash2, LoaderCircle, RefreshCw, Square, FolderOpen, Copy, Check, Home, ExternalLink } from "lucide-react";
import { runTerminalCommand, getTerminalStatus, resetTerminalSession, switchTerminalShell, startTerminalSession, stopTerminalSession, streamTerminalCommand, openSystemTarget } from "../services/api";

const HISTORY_KEY = "studio.terminal.history";
const MAX_LINES = 2000;
const MAX_LIVE_CHARS = 200000;

// Shell output arrives with colour escapes; the panel is plain text, so drop
// them instead of showing garbled "[0;32m" fragments.
function stripAnsiText(value) {
  return String(value || "")
    .replace(/\x1b\][^\x07]*\x07/g, "")
    .replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, "")
    .replace(/\r(?!\n)/g, "");
}

function readHistory() {
  try {
    const raw = window.localStorage.getItem(HISTORY_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((item) => typeof item === "string").slice(0, 50) : [];
  } catch (_) {
    return [];
  }
}

const QUICK = [
  { label: "pwd", cmd: "pwd" },
  { label: "ls", cmd: "ls -la" },
  { label: "node -v", cmd: "node -v" },
  { label: "GPU", cmd: "nvidia-smi --query-gpu=name,memory.total --format=csv,noheader" },
];

function TerminalTab({ showAlert = async () => {} }) {
  useLanguage();
  const [input, setInput] = useState("");
  const [lines, setLines] = useState([]);
  const [busy, setBusy] = useState(false);
  const [history, setHistory] = useState(readHistory);
  const [histIdx, setHistIdx] = useState(-1);
  const [shell, setShell] = useState("bash");
  const [shellAlive, setShellAlive] = useState(false);
  const [shellChoice, setShellChoice] = useState("auto");
  const [liveOut, setLiveOut] = useState("");
  const [copied, setCopied] = useState(false);
  const scrollRef = useRef(null);
  const inputRef = useRef(null);
  const liveRef = useRef("");
  const liveTimer = useRef(null);
  const rootRef = useRef("");

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [lines, liveOut]);

  useEffect(() => {
    try { window.localStorage.setItem(HISTORY_KEY, JSON.stringify(history.slice(0, 50))); } catch (_) {}
  }, [history]);

  const addLines = (items) => setLines((prev) => [...prev, ...items].slice(-MAX_LINES));

  useEffect(() => {
    const boot = [
      { kind: "info", text: "Real terminal — a persistent shell session runs on the local server. Output streams live." },
      { kind: "info", text: "State persists between commands: `cd`, `export`, current folder all carry over. `cd` alone returns to your home folder." },
    ];
    setLines(boot);
    // Start the shell right away so the session is live when the tab opens.
    (async () => {
      try {
        let s = await getTerminalStatus();
        if (s.root) rootRef.current = s.root;
        if (!s.alive) {
          await startTerminalSession();
          s = await getTerminalStatus();
        }
        setShell(s.shell); setShellAlive(s.alive); setShellChoice(s.requestedShell || "auto");
      } catch (_) {}
    })();
    return () => { if (liveTimer.current) clearTimeout(liveTimer.current); };
  }, []);

  const restartShell = async () => {
    await resetTerminalSession();
    setLines([{ kind: "info", text: "Terminal session restarted — new shell ready." }]);
    getTerminalStatus().then((s) => { setShell(s.shell); setShellAlive(s.alive); setShellChoice(s.requestedShell || "auto"); }).catch(() => {});
  };

  const applyShell = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await switchTerminalShell(shellChoice);
      addLines([{ kind: "meta", text: `Switched shell to ${shellChoice} — new session ready.` }]);
      const s = await getTerminalStatus();
      setShell(s.shell); setShellAlive(s.alive);
    } catch (err) {
      addLines([{ kind: "err", text: err.message || String(err) }]);
    } finally {
      setBusy(false);
    }
  };

  const flushLive = () => {
    if (liveTimer.current) { clearTimeout(liveTimer.current); liveTimer.current = null; }
    setLiveOut(liveRef.current);
  };

  const run = async (rawCmd) => {
    const cmd = String(rawCmd || "").trim();
    if (!cmd || busy) return;
    setBusy(true);
    const startedAt = Date.now();
    liveRef.current = "";
    addLines([{ kind: "cmd", text: `$ ${cmd}` }]);
    try {
      const res = await streamTerminalCommand(cmd, 60000, (chunk) => {
        const next = stripAnsiText(liveRef.current + chunk);
        liveRef.current = next.length > MAX_LIVE_CHARS ? next.slice(-MAX_LIVE_CHARS) : next;
        if (!liveTimer.current) {
          liveTimer.current = setTimeout(() => { liveTimer.current = null; setLiveOut(liveRef.current); }, 120);
        }
      });
      flushLive();
      if (res.missing) {
        // Old server without the streaming endpoint: fall back to one-shot.
        // (res.streamError is NOT retried — the command may have already started.)
        const r2 = await runTerminalCommand(cmd, 60000);
        const text = [r2.stdout, r2.stderr, r2.error].filter(Boolean).join("\n").replace(/\s+$/g, "");
        liveRef.current = ""; setLiveOut("");
        const chunks = [];
        if (text) chunks.push({ kind: "out", text: stripAnsiText(text) });
        if (r2.shell && r2.shell !== shell) setShell(r2.shell);
        chunks.push({ kind: "meta", text: `exit code: ${r2.exitCode}${r2.timedout ? " (timed out)" : ""} · ${((Date.now() - startedAt) / 1000).toFixed(1)} s` });
        addLines(chunks);
      } else {
        const text = stripAnsiText(liveRef.current).replace(/\s+$/g, "");
        liveRef.current = ""; setLiveOut("");
        if (text) addLines([{ kind: "out", text }]);
        addLines([{ kind: "meta", text: `exit code: ${res.exitCode}${res.timedout ? " (timed out — shell restarted)" : ""} · ${((Date.now() - startedAt) / 1000).toFixed(1)} s` }]);
      }
    } catch (err) {
      liveRef.current = ""; setLiveOut("");
      addLines([{ kind: "err", text: err.message || String(err) }]);
    } finally {
      setBusy(false);
      inputRef.current?.focus();
    }
    if (cmd !== (history[0] || "")) setHistory((h) => [cmd, ...h].slice(0, 50));
    setHistIdx(-1);
    setInput("");
  };

  const stopRun = async () => {
    try { await stopTerminalSession(); } catch (_) {}
    if (liveTimer.current) { clearTimeout(liveTimer.current); liveTimer.current = null; }
    liveRef.current = ""; setLiveOut("");
    setBusy(false);
    addLines([{ kind: "meta", text: "⏹ Command stopped by user." }]);
    try {
      const s = await getTerminalStatus();
      setShell(s.shell); setShellAlive(s.alive);
    } catch (_) {}
  };

  const onKeyDown = (e) => {
    if ((e.ctrlKey || e.metaKey) && (e.key === "c" || e.key === "C") && busy) {
      e.preventDefault();
      stopRun();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && (e.key === "l" || e.key === "L")) {
      e.preventDefault();
      setLines([]);
      return;
    }
    if (e.key === "Enter") {
      e.preventDefault();
      run(input);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      const next = Math.min(histIdx + 1, history.length - 1);
      if (history[next] !== undefined) { setHistIdx(next); setInput(history[next]); }
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      const next = histIdx - 1;
      if (next < 0) { setHistIdx(-1); setInput(""); } else { setHistIdx(next); setInput(history[next]); }
    }
  };

  const copyTranscript = async () => {
    const text = [...lines.map((line) => line.text), liveOut].filter(Boolean).join("\n");
    if (!text) return;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const area = document.createElement("textarea");
        area.value = text;
        document.body.appendChild(area);
        area.select();
        document.execCommand("copy");
        document.body.removeChild(area);
      }
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch (err) {
      addLines([{ kind: "err", text: `Could not copy: ${err.message || err}` }]);
    }
  };

  const color = {
    cmd: "#4fc3f7",
    out: "#c0c0c0",
    err: "#ef9a9a",
    meta: "#8bc34a",
    info: "#888",
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16, padding: 20, height: "100%", overflow: "hidden" }}>
      <div>
        <h2 style={{ margin: 0, display: "flex", alignItems: "center", gap: 8 }}>
          <Terminal size={20} color="var(--md-sys-color-primary)" /> {tr("Terminal")}
        </h2>
        <p style={{ color: "var(--md-sys-color-on-surface-variant)", margin: "4px 0 0" }}>
          {tr("Run shell commands on the local server, in the project folder (Portable-USB-AI-Studio). Great for installing tools or fixing a model.")}
        </p>
      </div>

      <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
        {QUICK.map((q) => (
          <button key={q.label} className="m3-btn m3-btn-outlined" onClick={() => run(q.cmd)} disabled={busy} style={{ height: 30, fontSize: 12 }}>
            {q.label}
          </button>
        ))}
        <span style={{ flex: "1 1 auto" }} />
        <select value={shellChoice} onChange={(e) => setShellChoice(e.target.value)} disabled={busy} title="Pick which shell the terminal uses" style={{ height: 30, fontSize: 12, background: "var(--md-sys-color-surface-container-low)", color: "inherit", border: "1px solid var(--md-sys-color-outline-variant)", borderRadius: 8, padding: "0 8px" }}>
          <option value="auto">Auto (Git Bash)</option>
          <option value="bash">bash</option>
          <option value="powershell">PowerShell</option>
          <option value="cmd">cmd (Windows)</option>
        </select>
        <button className="m3-btn m3-btn-outlined" onClick={applyShell} disabled={busy} title="Start a new terminal session with the selected shell" style={{ display: "flex", gap: 5, alignItems: "center", height: 30, fontSize: 12 }}>
          <RefreshCw size={13} /> Switch
        </button>
        <span style={{ fontSize: 11, fontFamily: "monospace", color: shellAlive ? "var(--md-sys-color-primary)" : "#999", display: "inline-flex", alignItems: "center", gap: 6, marginRight: 8 }}>
          <span style={{ width: 8, height: 8, borderRadius: "50%", background: shellAlive ? "#4caf50" : "#888" }} />
          {shell}{shellAlive ? " · live" : " · not started"}
        </span>
        {rootRef.current && (
          <button className="m3-btn m3-btn-outlined" onClick={() => run(`cd "${rootRef.current}"`)} disabled={busy} title="Go back to the studio project folder" style={{ display: "flex", gap: 5, alignItems: "center", height: 30, fontSize: 12 }}>
            <FolderOpen size={13} /> Project root
          </button>
        )}
        <button className="m3-btn m3-btn-outlined" onClick={() => run("cd ~ && pwd")} disabled={busy} title="Jump to your home folder — this is the real computer, not a sandbox" style={{ display: "flex", gap: 5, alignItems: "center", height: 30, fontSize: 12 }}>
          <Home size={13} /> Home
        </button>
        <button
          className="m3-btn m3-btn-outlined"
          onClick={async () => {
            try { await openSystemTarget("folder", rootRef.current || ""); }
            catch (err) { addLines([{ kind: "err", text: err.message || String(err) }]); }
          }}
          title="Open the current folder in your operating system's file manager"
          style={{ display: "flex", gap: 5, alignItems: "center", height: 30, fontSize: 12 }}
        >
          <FolderOpen size={13} /> OS files
        </button>
        <button
          className="m3-btn m3-btn-outlined"
          onClick={async () => {
            try { await openSystemTarget("terminal", rootRef.current || ""); }
            catch (err) { addLines([{ kind: "err", text: err.message || String(err) }]); }
          }}
          title="Open a native terminal window on this computer (needed for full-screen agent TUIs)"
          style={{ display: "flex", gap: 5, alignItems: "center", height: 30, fontSize: 12 }}
        >
          <ExternalLink size={13} /> OS terminal
        </button>
        <button className="m3-btn m3-btn-outlined" onClick={stopRun} disabled={!busy} title="Interrupt the running command (kills the shell session)" style={{ display: "flex", gap: 5, alignItems: "center", height: 30, fontSize: 12 }}>
          <Square size={13} /> Stop
        </button>
        <button className="m3-btn m3-btn-outlined" onClick={restartShell} title="Reconnect / restart the terminal shell" style={{ display: "flex", gap: 5, alignItems: "center", height: 30, fontSize: 12 }}>
          <RefreshCw size={13} /> Reset
        </button>
        <button className="m3-btn m3-btn-outlined" onClick={copyTranscript} title="Copy the whole transcript" style={{ display: "flex", gap: 5, alignItems: "center", height: 30, fontSize: 12 }}>
          {copied ? <Check size={13} /> : <Copy size={13} />} {copied ? "Copied" : "Copy"}
        </button>
        <button className="m3-btn m3-btn-outlined" onClick={() => setLines([])} title="Clear the screen (Ctrl+L)" style={{ display: "flex", gap: 5, alignItems: "center", height: 30, fontSize: 12 }}>
          <Trash2 size={13} /> Clear
        </button>
      </div>

      <div ref={scrollRef} style={{ flex: 1, overflow: "auto", background: "#111", borderRadius: 10, padding: 12, fontFamily: "monospace", fontSize: 12.5, lineHeight: 1.6, whiteSpace: "pre-wrap", wordBreak: "break-word" }}>
        {lines.map((line, i) => (
          <div key={i} style={{ color: color[line.kind] || "#ccc", whiteSpace: "pre-wrap", wordBreak: "break-word", marginBottom: 2 }}>{line.text}</div>
        ))}
        {liveOut && (
          <div style={{ color: "#c0c0c0", whiteSpace: "pre-wrap", wordBreak: "break-word", marginBottom: 2 }}>{liveOut}</div>
        )}
        {busy && <div style={{ color: "#4fc3f7", whiteSpace: "pre-wrap" }}>▌</div>}
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: 8, background: "var(--md-sys-color-surface-container-low)", border: "1px solid var(--md-sys-color-outline-variant)", borderRadius: 10, padding: "6px 12px" }}>
        <span style={{ color: "var(--md-sys-color-primary)", fontWeight: 700, fontFamily: "monospace" }}>$</span>
        <input
          ref={inputRef}
          autoFocus
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder="Enter a command…"
          disabled={busy}
          style={{ flex: 1, background: "transparent", border: "none", outline: "none", color: "inherit", fontFamily: "monospace", fontSize: 13 }}
        />
        <ChevronRight size={16} style={{ color: "var(--md-sys-color-outline)" }} onClick={() => run(input)} />
        {busy && <LoaderCircle size={15} className="progress-spinner" style={{ color: "var(--md-sys-color-primary)" }} />}
      </div>
    </div>
  );
}

export default memo(TerminalTab);