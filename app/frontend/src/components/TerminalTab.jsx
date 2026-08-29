/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

import React, { memo, useState, useRef, useEffect } from "react";
import { Terminal, ChevronRight, Trash2, LoaderCircle, RefreshCw, Square, FolderOpen } from "lucide-react";
import { runTerminalCommand, getTerminalStatus, resetTerminalSession, switchTerminalShell, startTerminalSession, stopTerminalSession, streamTerminalCommand } from "../services/api";

const QUICK = [
  { label: "pwd", cmd: "pwd" },
  { label: "ls", cmd: "ls -la" },
  { label: "node -v", cmd: "node -v" },
  { label: "GPU", cmd: "nvidia-smi --query-gpu=name,memory.total --format=csv,noheader" },
];

function TerminalTab({ showAlert = async () => {} }) {
  const [input, setInput] = useState("");
  const [lines, setLines] = useState([]);
  const [busy, setBusy] = useState(false);
  const [history, setHistory] = useState([]);
  const [histIdx, setHistIdx] = useState(-1);
  const [shell, setShell] = useState("bash");
  const [shellAlive, setShellAlive] = useState(false);
  const [shellChoice, setShellChoice] = useState("auto");
  const [liveOut, setLiveOut] = useState("");
  const scrollRef = useRef(null);
  const liveRef = useRef("");
  const liveTimer = useRef(null);
  const rootRef = useRef("");

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [lines, liveOut]);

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
      setLines((prev) => [...prev, { kind: "meta", text: `Switched shell to ${shellChoice} — new session ready.` }]);
      const s = await getTerminalStatus();
      setShell(s.shell); setShellAlive(s.alive);
    } catch (err) {
      setLines((prev) => [...prev, { kind: "err", text: err.message || String(err) }]);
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
    liveRef.current = "";
    setLines((prev) => [...prev, { kind: "cmd", text: `$ ${cmd}` }]);
    try {
      const res = await streamTerminalCommand(cmd, 60000, (chunk) => {
        liveRef.current += chunk;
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
        if (text) chunks.push({ kind: "out", text });
        if (r2.shell && r2.shell !== shell) setShell(r2.shell);
        chunks.push({ kind: "meta", text: `exit code: ${r2.exitCode}${r2.timedout ? " (timed out)" : ""}` });
        setLines((prev) => [...prev, ...chunks]);
      } else {
        const text = (liveRef.current || "").replace(/\s+$/g, "");
        liveRef.current = ""; setLiveOut("");
        if (text) setLines((prev) => [...prev, { kind: "out", text }]);
        setLines((prev) => [...prev, { kind: "meta", text: `exit code: ${res.exitCode}${res.timedout ? " (timed out — shell restarted)" : ""}` }]);
      }
    } catch (err) {
      liveRef.current = ""; setLiveOut("");
      setLines((prev) => [...prev, { kind: "err", text: err.message || String(err) }]);
    } finally {
      setBusy(false);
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
    setLines((prev) => [...prev, { kind: "meta", text: "⏹ Command stopped by user." }]);
    try {
      const s = await getTerminalStatus();
      setShell(s.shell); setShellAlive(s.alive);
    } catch (_) {}
  };

  const onKeyDown = (e) => {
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
          <Terminal size={20} color="var(--md-sys-color-primary)" /> Terminal
        </h2>
        <p style={{ color: "var(--md-sys-color-on-surface-variant)", margin: "4px 0 0" }}>
          Run shell commands on the local server, in the project folder (<code>Portable-USB-AI-Studio</code>). Great for installing tools or fixing a model.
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
        <button className="m3-btn m3-btn-outlined" onClick={stopRun} disabled={!busy} title="Interrupt the running command (kills the shell session)" style={{ display: "flex", gap: 5, alignItems: "center", height: 30, fontSize: 12 }}>
          <Square size={13} /> Stop
        </button>
        <button className="m3-btn m3-btn-outlined" onClick={restartShell} title="Reconnect / restart the terminal shell" style={{ display: "flex", gap: 5, alignItems: "center", height: 30, fontSize: 12 }}>
          <RefreshCw size={13} /> Reset
        </button>
        <button className="m3-btn m3-btn-outlined" onClick={() => setLines([])} style={{ display: "flex", gap: 5, alignItems: "center", height: 30, fontSize: 12 }}>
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