/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

import React, { memo, useCallback, useEffect, useRef, useState } from "react";
import { Terminal, Play, LoaderCircle, DownloadCloud, RefreshCw, X, CornerDownLeft, Circle } from "lucide-react";
import {
  getCliAgents,
  getCliSessions,
  installCliAgent,
  killCliSession,
  openAgentTerminal,
  pollCliSession,
  sendCliSessionInput,
} from "../services/api";

function stripAnsi(value) {
  return String(value || "")
    .replace(/\x1b\][^\x07]*\x07/g, "")
    .replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, "")
    .replace(/\r(?!\n)/g, "");
}

const MAX_OUTPUT = 120000;

/**
 * The coding agents that are already installed on this computer (Claude Code,
 * Codex, Qwen Code, OpenCode, Aider, Gemini CLI…) with one button each that
 * opens a real terminal running that agent.
 */
function CliAgentsPanel({ showAlert = () => {} }) {
  const [agents, setAgents] = useState([]);
  const [summary, setSummary] = useState({ installed: 0, total: 0 });
  const [sessions, setSessions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [installing, setInstalling] = useState("");
  const [activeId, setActiveId] = useState("");
  const [output, setOutput] = useState("");
  const [input, setInput] = useState("");
  const [status, setStatus] = useState("");
  const [useLocal, setUseLocal] = useState(true);
  const [localServer, setLocalServer] = useState(null);
  const cursorRef = useRef(0);
  const outputRef = useRef(null);

  const refresh = useCallback(async () => {
    try {
      const res = await getCliAgents();
      setAgents(res.agents || []);
      setSummary(res.summary || { installed: 0, total: 0 });
      setSessions(res.sessions || []);
      setLocalServer(res.localServer || null);
    } catch (err) {
      showAlert({ title: "Agent scan failed", message: err.message || String(err), danger: true });
    } finally {
      setLoading(false);
    }
  }, [showAlert]);

  useEffect(() => {
    refresh();
    const timer = setInterval(async () => {
      try {
        const res = await getCliSessions();
        setSessions(res.sessions || []);
      } catch (_) {}
    }, 4000);
    return () => clearInterval(timer);
  }, [refresh]);

  // Poll the selected terminal for new bytes.
  useEffect(() => {
    if (!activeId) return undefined;
    let cancelled = false;
    const timer = setInterval(async () => {
      try {
        const res = await pollCliSession(activeId, cursorRef.current);
        if (cancelled) return;
        if (res.chunk) {
          const next = stripAnsi(outputRef.current + res.chunk);
          outputRef.current = next.length > MAX_OUTPUT ? next.slice(-MAX_OUTPUT) : next;
          setOutput(outputRef.current);
        }
        cursorRef.current = res.cursor || cursorRef.current;
        setStatus(res.status || "");
        if (res.status && res.status !== "running") {
          setSessions((prev) => prev.map((session) => (session.id === activeId ? { ...session, status: res.status } : session)));
        }
      } catch (_) {}
    }, 900);
    return () => { cancelled = true; clearInterval(timer); };
  }, [activeId]);

  useEffect(() => {
    if (outputRef.current !== output) outputRef.current = output;
    const node = document.getElementById("cli-agent-output");
    if (node) node.scrollTop = node.scrollHeight;
  }, [output]);

  const openTerminal = async (agent, prompt = "") => {
    setBusy(agent.id);
    try {
      const res = await openAgentTerminal(agent.id, { useLocal, prompt });
      const session = res.session;
      cursorRef.current = 0;
      outputRef.current = "";
      setOutput("");
      setActiveId(session.id);
      setStatus(session.status);
      setSessions((prev) => [session, ...prev.filter((entry) => entry.id !== session.id)]);
      showAlert?.({
        title: `${agent.name} terminal opened`,
        message: `${res.launched}${useLocal && localServer ? ` — connected to your local server (${localServer.model}).` : ""}`,
      });
    } catch (err) {
      showAlert?.({ title: "Could not open the terminal", message: err.message || String(err), danger: true });
    } finally {
      setBusy("");
    }
  };

  const install = async (agent) => {
    setInstalling(agent.id);
    try {
      const res = await installCliAgent(agent.id);
      showAlert?.({
        title: `Installing ${agent.name}`,
        message: `Running in the background (task ${res.task?.id || ""}). Watch the Agent Console above for live output, then press Refresh.`,
      });
    } catch (err) {
      showAlert?.({ title: "Install failed", message: err.message || String(err), danger: true });
    } finally {
      setInstalling("");
    }
  };

  const send = async () => {
    if (!activeId || !input.trim()) return;
    try {
      await sendCliSessionInput(activeId, `${input}\r`);
      setInput("");
    } catch (err) {
      showAlert?.({ title: "Input refused", message: err.message || String(err), danger: true });
    }
  };

  const stop = async (id) => {
    try {
      await killCliSession(id, true);
      if (id === activeId) {
        setStatus("killed");
        setActiveId("");
      }
      const res = await getCliSessions();
      setSessions(res.sessions || []);
    } catch (err) {
      showAlert?.({ title: "Could not close", message: err.message || String(err), danger: true });
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12, border: "1px solid var(--md-sys-color-outline-variant)", borderRadius: 14, padding: 14, background: "var(--md-sys-color-surface-container-low)" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <Terminal size={17} color="var(--md-sys-color-primary)" />
        <strong style={{ fontSize: "0.92rem" }}>Installed on this computer</strong>
        <span style={{ fontSize: "0.74rem", color: "var(--md-sys-color-on-surface-variant)" }}>
          {loading ? "Scanning PATH…" : `${summary.installed} of ${summary.total} coding agents detected`}
        </span>
        <span style={{ flex: 1 }} />
        <label style={{ display: "flex", alignItems: "center", gap: 5, fontSize: "0.72rem", cursor: "pointer" }} title="Point OpenAI-compatible agents at the studio's local llama.cpp server">
          <input type="checkbox" checked={useLocal} onChange={(e) => setUseLocal(e.target.checked)} style={{ width: 14, height: 14, accentColor: "var(--md-sys-color-primary)" }} />
          Use local model{localServer ? ` (${localServer.model})` : ""}
        </label>
        <button className="m3-btn m3-btn-outlined" onClick={refresh} style={{ display: "flex", gap: 5, alignItems: "center", height: 28, fontSize: "0.72rem" }}>
          <RefreshCw size={12} /> Rescan
        </button>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))", gap: 8 }}>
        {agents.map((agent) => (
          <div
            key={agent.id}
            style={{
              display: "flex",
              flexDirection: "column",
              gap: 6,
              padding: 10,
              borderRadius: 10,
              border: `1px solid ${agent.installed ? "rgba(46,125,50,0.4)" : "var(--md-sys-color-outline-variant)"}`,
              background: agent.installed ? "rgba(46,125,50,0.07)" : "var(--md-sys-color-surface)",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <Circle size={8} fill={agent.installed ? "#2e7d32" : "#9e9e9e"} color="transparent" />
              <strong style={{ fontSize: "0.8rem", flex: 1 }}>{agent.name}</strong>
              <span style={{ fontSize: "0.66rem", color: "var(--md-sys-color-outline)" }}>{agent.vendor}</span>
            </div>
            <div style={{ fontSize: "0.68rem", color: "var(--md-sys-color-on-surface-variant)", lineHeight: 1.4, minHeight: 30 }}>
              {agent.blurb}
            </div>
            {agent.path && (
              <code style={{ fontSize: "0.62rem", color: "var(--md-sys-color-outline)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={agent.path}>
                {agent.path}
              </code>
            )}
            <div style={{ display: "flex", gap: 6 }}>
              {agent.installed ? (
                <button
                  className="m3-btn m3-btn-filled"
                  onClick={() => openTerminal(agent)}
                  disabled={busy === agent.id}
                  style={{ display: "flex", gap: 5, alignItems: "center", height: 28, fontSize: "0.72rem" }}
                >
                  {busy === agent.id ? <LoaderCircle size={12} className="progress-spinner" /> : <Play size={12} />}
                  Open terminal
                </button>
              ) : (
                <button
                  className="m3-btn m3-btn-outlined"
                  onClick={() => install(agent)}
                  disabled={installing === agent.id}
                  title={agent.install}
                  style={{ display: "flex", gap: 5, alignItems: "center", height: 28, fontSize: "0.72rem" }}
                >
                  {installing === agent.id ? <LoaderCircle size={12} className="progress-spinner" /> : <DownloadCloud size={12} />}
                  Install
                </button>
              )}
              <button
                className="m3-btn m3-btn-outlined"
                onClick={() => navigator.clipboard?.writeText(agent.install)}
                title={`Copy: ${agent.install}`}
                style={{ height: 28, fontSize: "0.7rem" }}
              >
                Copy command
              </button>
            </div>
          </div>
        ))}
      </div>

      {sessions.length > 0 && (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
            <span style={{ fontSize: "0.74rem", fontWeight: 600 }}>Agent terminals</span>
            {sessions.map((session) => (
              <button
                key={session.id}
                className={`m3-btn ${activeId === session.id ? "m3-btn-filled" : "m3-btn-outlined"}`}
                onClick={() => {
                  if (activeId !== session.id) {
                    cursorRef.current = 0;
                    outputRef.current = "";
                    setOutput("");
                  }
                  setActiveId(session.id);
                  setStatus(session.status);
                }}
                title={`${session.command} ${(session.args || []).join(" ")}`}
                style={{ height: 26, fontSize: "0.68rem", display: "flex", gap: 5, alignItems: "center" }}
              >
                {session.label} · {session.status}
                <X
                  size={11}
                  onClick={(event) => { event.stopPropagation(); stop(session.id); }}
                />
              </button>
            ))}
          </div>

          {activeId && (
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <div
                id="cli-agent-output"
                style={{
                  background: "#0d1117",
                  color: "#e6edf3",
                  borderRadius: 10,
                  padding: 10,
                  fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
                  fontSize: 11.5,
                  lineHeight: 1.45,
                  minHeight: 180,
                  maxHeight: 320,
                  overflow: "auto",
                  whiteSpace: "pre-wrap",
                  wordBreak: "break-word",
                }}
              >
                {output || "Waiting for the agent…"}
              </div>
              <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                <input
                  className="m3-input"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter") send(); }}
                  placeholder={status === "running" ? "Type into the agent terminal…" : "This terminal has ended — open a new one."}
                  disabled={status !== "running"}
                  style={{ flex: 1, padding: 7, borderRadius: 8, border: "1px solid var(--md-sys-color-outline-variant)", background: "var(--md-sys-color-surface)", fontFamily: "monospace", fontSize: "0.76rem" }}
                />
                <button className="m3-btn m3-btn-filled" onClick={send} disabled={status !== "running"} style={{ height: 30, fontSize: "0.72rem", display: "flex", gap: 5, alignItems: "center" }}>
                  <CornerDownLeft size={13} /> Send
                </button>
                <button className="m3-btn m3-btn-outlined" onClick={() => stop(activeId)} style={{ height: 30, fontSize: "0.72rem" }}>Close</button>
              </div>
              <span style={{ fontSize: "0.66rem", color: "var(--md-sys-color-outline)" }}>
                Full-screen agent TUIs render best in a real terminal window: the studio streams their output here and forwards your keys,
                but a native terminal gives better redraws. Status: {status || "unknown"}.
              </span>
            </div>
          )}
        </div>
      )}

      {!loading && summary.installed === 0 && (
        <div style={{ fontSize: "0.72rem", color: "var(--md-sys-color-on-surface-variant)" }}>
          None of the coding agents were found on your PATH. Use <b>Install</b> on one of the cards above, or install it with your own
          package manager and press <b>Rescan</b>. Anything installed in <code>~/.local/bin</code>, <code>~/.bun/bin</code>,
          <code> ~/.cargo/bin</code> or the studio&apos;s <code>app/agents/bin</code> is picked up automatically.
        </div>
      )}
    </div>
  );
}

export default memo(CliAgentsPanel);
