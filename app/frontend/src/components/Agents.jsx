/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

import React, { memo, useState, useEffect, useCallback, useRef } from "react";
import { tr, useLanguage } from "../i18n";
import { Bot, Terminal, LoaderCircle, RefreshCw, DownloadCloud, Play, ChevronDown, Zap, Plug, PlugZap } from "lucide-react";
import { getAgents, runAgent, getAgentTasks, installAgent, connectAgent } from "../services/api";
import CliAgentsPanel from "./CliAgentsPanel";

function Agents({ showAlert, plugins = null }) {
  useLanguage();
  const oneClickEnabled = plugins ? plugins.agentOneClick?.enabled !== false : true;
  const connectEnabled = plugins ? plugins.serverConnect?.enabled !== false : true;
  const [agents, setAgents] = useState([]);
  const [tasks, setTasks] = useState([]);
  const [llm, setLlm] = useState({ ready: false, model: "", baseUrl: "" });
  const [localServer, setLocalServer] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busyAgent, setBusyAgent] = useState(null);
  const [installingAgent, setInstallingAgent] = useState(null);
  const [connectingAgent, setConnectingAgent] = useState(null);
  const [prompts, setPrompts] = useState({});
  const [expanded, setExpanded] = useState(null);
  const [selectedTask, setSelectedTask] = useState(null);
  const [showInstall, setShowInstall] = useState(null);
  const [loadError, setLoadError] = useState("");
  const [agenticMode, setAgenticMode] = useState(false);
  const [reasoningMode, setReasoningMode] = useState(false);
  const llmReadyRef = useRef(false);
  const autoConnectedRef = useRef(false);

  const refresh = useCallback(async () => {
    setLoadError("");
    try {
      const res = await getAgents();
      setAgents(res.agents || []);
      setTasks(res.tasks || []);
      setLlm(res.llm || { ready: false, model: "", baseUrl: "" });
      setLocalServer(res.localServer || null);
    } catch (err) {
      // The Agents tab is mounted even when the user is on another screen, and
      // a phone cannot reach host-only endpoints. Keep the message inline, not
      // a modal on every page load.
      setLoadError(err.message || "Failed to load agents. Open this tab on the computer that runs the studio.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
    const t = setInterval(async () => {
      try {
        const res = await getAgentTasks();
        setTasks(res.tasks || []);
      } catch (_) {}
    }, 2000);
    return () => clearInterval(t);
  }, [refresh]);

  // Auto-connect: whenever the local LLM server becomes ready and agents are
  // installed, connect them all to the local server automatically (once per
  // ready episode — so a manual disconnect is respected).
  useEffect(() => {
    if (!llm.ready) {
      llmReadyRef.current = false;
      autoConnectedRef.current = false;
      return;
    }
    llmReadyRef.current = true;
    const installedLocal = agents.filter((a) => a.installed && a.id !== "claude-code");
    const alreadyConnected = Boolean(localServer && localServer.agent);
    if (connectEnabled && installedLocal.length > 0 && !alreadyConnected && !autoConnectedRef.current) {
      autoConnectedRef.current = true;
      handleConnectAll(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [llm.ready, agents, localServer]);

  // Poll until the agent task finishes and return it.
  const waitTaskDone = async (agentId, taskId, maxChecks = 600) => {
    for (let i = 0; i < maxChecks; i++) {
      try {
        const res = await getAgentTasks();
        const task = taskId
          ? res.tasks?.find((t) => t.id === taskId)
          : res.tasks?.find((t) => t.agentId === agentId);
        if (task && (task.status === "done" || task.status === "failed" || task.status === "error")) return task;
      } catch (_) {}
      await new Promise((r) => setTimeout(r, 2000));
    }
    return null;
  };

  const handleRun = async (agentId, useLocalServer = false) => {
    let prompt = (prompts[agentId] || "").trim();
    if (!prompt) return showAlert?.("Enter a prompt for the agent first.");
    if (reasoningMode) {
      prompt = "Think step by step and show your reasoning, then give the final answer.\n\n" + prompt;
    }
    setBusyAgent(agentId);
    const maxIters = agenticMode ? 3 : 1;
    let context = "";
    try {
      for (let i = 0; i < maxIters; i++) {
        const finalPrompt = i === 0
          ? prompt
          : `${prompt}\n\n[Context from previous work:]\n${context.slice(-6000)}\n\nContinue the task and finish it.`;
        const res = await runAgent(agentId, finalPrompt, null, useLocalServer);
        setSelectedTask(res.task?.id || null);
        const task = await waitTaskDone(agentId, res.task?.id);
        const out = (task && (task.output || task.result || task.stdout)) || "";
        if (out) context = out;
        if (!agenticMode || i === maxIters - 1) break;
        if (/done|finished|complete|✅/i.test(out.slice(-900))) break;
        await new Promise((r) => setTimeout(r, 1500));
      }
      setPrompts((p) => ({ ...p, [agentId]: "" }));
    } catch (err) {
      showAlert?.(err.message || "Failed to start agent");
    } finally {
      setBusyAgent(null);
    }
  };

  const handleInstall = async (agentId) => {
    setInstallingAgent(agentId);
    try {
      const res = await installAgent(agentId);
      const installTaskId = res.task?.id || null;
      setSelectedTask(installTaskId);
      showAlert?.({
        title: "Install Started",
        message: "Installing the agent in the background — watch the console below for live progress. The studio will connect it to the local server automatically once it finishes and a local model is loaded.",
      });
    } catch (err) {
      showAlert?.(err.message || "Failed to start install");
      setInstallingAgent(null);
      return;
    }

    // Wait for the install task to complete, then auto-connect to the local
    // server so the user doesn't have to click "Connect" afterwards.
    let checks = 0;
    const poll = setInterval(async () => {
      checks += 1;
      try {
        const res = await getAgentTasks();
        const task = installTaskId
          ? res.tasks?.find((t) => t.id === installTaskId)
          : res.tasks?.find((t) => t.agentId === agentId && t.install === true);
        if (task && (task.status === "done" || task.status === "failed")) {
          clearInterval(poll);
          setInstallingAgent(null);
          await refresh();
          const agentsReady = (await getAgents()).agents || [];
          const installed = agentsReady.find((a) => a.id === agentId)?.installed;
          if (installed && task.status === "done" && llmReadyRef.current) {
            await handleConnect(agentId, true);
          }
          return;
        }
      } catch (_) {}
      if (checks > 900) { // ~30 min safety valve
        clearInterval(poll);
        setInstallingAgent(null);
      }
    }, 2000);
  };

  const handleConnect = async (agentId, connect) => {
    setConnectingAgent(agentId);
    try {
      const res = await connectAgent(agentId, connect);
      setLocalServer(res.connection || null);
      if (connect) {
        showAlert?.({
          title: "Connected to Local Server",
          message: `This agent will now use your local llama.cpp server (${res.connection.model}) at ${res.connection.baseUrl}. Run a prompt and it stays 100% local.`,
        });
      }
    } catch (err) {
      showAlert?.(err.message || "Connection failed");
    } finally {
      setConnectingAgent(null);
      refresh();
    }
  };

  // Connect every installed, local-friendly agent to the running llama.cpp server.
  const handleConnectAll = async (silent = false) => {
    if (!llm.ready) {
      if (!silent) showAlert?.("No local text model is running. Load a GGUF model in Model Manager → Text Models first.");
      return;
    }
    setConnectingAgent("__all__");
    const candidates = agents.filter((a) => a.installed && a.id !== "claude-code");
    let ok = 0;
    let fail = 0;
    for (const a of candidates) {
      try {
        await connectAgent(a.id, true);
        ok += 1;
      } catch (err) {
        fail += 1;
        console.warn("Connect failed:", a.id, err && err.message);
      }
    }
    setConnectingAgent(null);
    await refresh();
    if (!silent) {
      showAlert?.({
        title: ok > 0 ? "Agents Connected" : "Nothing Connected",
        message: fail === 0
          ? `${ok} local agent${ok > 1 ? "s" : ""} connected to your local server (${llm.model}).`
          : `${ok} connected, ${fail} failed. Install them first, or check that a text model is loaded.`,
      });
    }
  };

  const activeTask = selectedTask ? tasks.find((t) => t.id === selectedTask) : null;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16, padding: 20, overflow: "auto", height: "100%" }}>
      <div>
        <h2 style={{ margin: 0, display: "flex", alignItems: "center", gap: 8 }}>
          <Bot size={20} color="var(--md-sys-color-primary)" /> {tr("AI Agents")}
        </h2>
        <p style={{ color: "var(--md-sys-color-on-surface-variant)", margin: "4px 0 0" }}>
          {tr("Install and run real coding agents locally — Qwen Code, Aider, OpenCode, Claude Code, Codex. They talk to your local models or cloud APIs and can edit files in the studio's workspace.")}
        </p>
      </div>

      {loadError && <div className="network-error" role="alert" style={{ margin: 0 }}>{loadError}</div>}

      <CliAgentsPanel showAlert={showAlert} />

      {/* Local server connection banner */}
      {connectEnabled && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 10,
            flexWrap: "wrap",
            padding: "10px 14px",
            borderRadius: 12,
            fontSize: "0.8rem",
            background: llm.ready ? "color-mix(in srgb, var(--md-sys-color-success) 12%, transparent)" : "color-mix(in srgb, #f59e0b 12%, transparent)",
            border: `1px solid ${llm.ready ? "color-mix(in srgb, var(--md-sys-color-success) 35%, transparent)" : "color-mix(in srgb, #f59e0b 35%, transparent)"}`,
            color: llm.ready ? "var(--md-sys-color-success)" : "color-mix(in srgb, #b45309 72%, var(--md-sys-color-on-surface))",
          }}
        >
          <PlugZap size={16} />
          {llm.ready ? (
            <span style={{ flex: 1 }}>
              Local LLM server running: <b>{llm.model}</b> at <code>{llm.baseUrl}</code>
              {localServer ? ` — connected agent: ${agents.find((a) => a.id === localServer.agent)?.name || localServer.agent}` : " — not connected to any agent yet."}
            </span>
          ) : (
            <span style={{ flex: 1 }}>
              No local text model is running. Load a GGUF model in <b>Model Manager → Text Models</b>, then connect an agent below to run it 100% locally.
            </span>
          )}
        </div>
      )}

      <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
        <button className="m3-btn" onClick={refresh} style={{ display: "flex", gap: 6, alignItems: "center" }}>
          <RefreshCw size={14} /> Refresh
        </button>          {connectEnabled && llm.ready && (
          <button
            className="m3-btn m3-btn-filled"
            onClick={() => handleConnectAll(false)}
            disabled={connectingAgent === "__all__"}
            title="Point every installed local agent (Qwen, Aider, OpenCode, Codex) at your running llama.cpp server"
            style={{ display: "flex", gap: 6, alignItems: "center" }}
          >
            {connectingAgent === "__all__" ? <LoaderCircle size={14} className="progress-spinner" /> : <PlugZap size={14} />}
            {connectingAgent === "__all__" ? "Connecting…" : "Connect all to local"}
          </button>
        )}
        <label style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 12, cursor: "pointer" }} title="Autonomous mode: re-runs the task with previous output as context until it's done (max 3 rounds)">
          <input type="checkbox" checked={agenticMode} onChange={(e) => setAgenticMode(e.target.checked)} style={{ width: 15, height: 15, accentColor: "var(--md-sys-color-primary)" }} />
          Agentic (autonomous)
        </label>
        <label style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 12, cursor: "pointer" }} title="Ask the agent to reason step by step before answering">
          <input type="checkbox" checked={reasoningMode} onChange={(e) => setReasoningMode(e.target.checked)} style={{ width: 15, height: 15, accentColor: "var(--md-sys-color-primary)" }} />
          Reasoning
        </label>
        <span style={{ fontSize: 12, color: "var(--md-sys-color-on-surface-variant)" }}>
          Tasks auto-refresh every 2s. Output is captured in the console below.
        </span>
      </div>

      {loading ? (
        <div style={{ display: "flex", alignItems: "center", gap: 8, color: "var(--md-sys-color-on-surface-variant)" }}>
          <LoaderCircle size={16} className="spin" /> Loading agents…
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {agents.map((agent) => {
            // When the local server connection is active, every local-capable agent is
            // available over it (the env is applied per run), so show them all as connected.
            const localGroupOn = Boolean(localServer && localServer.baseUrl && agent.id !== "claude-code");
            const connected = localGroupOn || localServer?.agent === agent.id;
            const canConnect = connectEnabled && agent.id !== "claude-code";
            return (
              <div
                key={agent.id}
                style={{
                  border: "1px solid var(--md-sys-color-outline-variant)",
                  borderRadius: 12,
                  padding: 14,
                  background: "var(--md-sys-color-surface-container-low)",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                  <div style={{ flex: 1, minWidth: 220 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <strong>{agent.name}</strong>
                      {agent.installed ? (
                        <span style={{ fontSize: 11, color: "var(--md-sys-color-success)", background: "color-mix(in srgb, var(--md-sys-color-success) 12%, transparent)", padding: "2px 8px", borderRadius: 10 }}>
                          ● Installed
                        </span>
                      ) : (
                        <span style={{ fontSize: 11, color: "var(--md-sys-color-on-surface-variant)", background: "var(--md-sys-color-surface-variant)", padding: "2px 8px", borderRadius: 10 }}>
                          Not installed
                        </span>
                      )}
                      {connected && (
                        <span style={{ fontSize: 11, color: "var(--md-sys-color-success)", background: "color-mix(in srgb, var(--md-sys-color-success) 12%, transparent)", padding: "2px 8px", borderRadius: 10, display: "flex", alignItems: "center", gap: 4 }}>
                          <Plug size={11} /> Local server
                        </span>
                      )}
                    </div>
                    <div style={{ fontSize: 13, color: "var(--md-sys-color-on-surface-variant)", marginTop: 2 }}>{agent.tagline}</div>
                    <div style={{ fontSize: 12, color: "var(--md-sys-color-primary)", marginTop: 4 }}>💡 {agent.modelHint}</div>
                  </div>

                  <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                    {agent.installed ? (
                      <>
                        <input
                          className="m3-input"
                          placeholder={`Prompt for ${agent.name}…`}
                          value={prompts[agent.id] || ""}
                          onChange={(e) => setPrompts((p) => ({ ...p, [agent.id]: e.target.value }))}
                          onKeyDown={(e) => e.key === "Enter" && handleRun(agent.id, connected)}
                          style={{ width: 260, padding: 8, borderRadius: 8, border: "1px solid var(--md-sys-color-outline-variant)", background: "var(--md-sys-color-surface)" }}
                        />
                        <button className="m3-btn" onClick={() => handleRun(agent.id, connected)} disabled={busyAgent === agent.id} style={{ display: "flex", gap: 6, alignItems: "center" }}>
                          <Play size={14} /> {busyAgent === agent.id ? "Starting…" : "Run"}
                        </button>
                        {canConnect && (
                          <button
                            className={`m3-btn ${connected ? "m3-btn-tonal" : "m3-btn-outlined"}`}
                            onClick={() => handleConnect(agent.id, !connected)}
                            disabled={connectingAgent === agent.id || (!connected && !llm.ready)}
                            title={!llm.ready && !connected ? "Load a text model first (Model Manager → Text Models)" : connected ? "Disconnect from the local server" : "Point this agent at your local llama.cpp server"}
                            style={{ display: "flex", gap: 6, alignItems: "center" }}
                          >
                            {connectingAgent === agent.id ? <LoaderCircle size={14} className="progress-spinner" /> : connected ? <Plug size={14} /> : <PlugZap size={14} />}
                            {connectingAgent === agent.id ? "Connecting…" : connected ? "Disconnect" : "Connect local"}
                          </button>
                        )}
                        {agent.id === "claude-code" && connectEnabled && (
                          <span style={{ fontSize: 11, color: "var(--md-sys-color-outline)" }} title="Claude Code only works with an Anthropic API key">
                            Cloud API only
                          </span>
                        )}
                      </>
                    ) : (
                      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                        {oneClickEnabled && (
                          <button className="m3-btn m3-btn-filled" onClick={() => handleInstall(agent.id)} disabled={installingAgent === agent.id} style={{ display: "flex", gap: 6, alignItems: "center" }}>
                            {installingAgent === agent.id ? <LoaderCircle size={14} className="progress-spinner" /> : <Zap size={14} />}
                            {installingAgent === agent.id ? "Installing…" : "⚡ Auto-install"}
                          </button>
                        )}
                        <button className="m3-btn" onClick={() => setShowInstall(showInstall === agent.id ? null : agent.id)} style={{ display: "flex", gap: 6, alignItems: "center" }}>
                          <DownloadCloud size={14} /> How to install
                        </button>
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => setExpanded(expanded === agent.id ? null : agent.id)}
                      aria-label={expanded === agent.id ? `Hide details for ${agent.name}` : `Show details for ${agent.name}`}
                      aria-expanded={expanded === agent.id}
                      aria-controls={`agent-details-${agent.id}`}
                      title={expanded === agent.id ? "Hide details" : "Show details"}
                      style={{ background: "none", border: "none", cursor: "pointer", color: "var(--md-sys-color-on-surface-variant)", display: "flex", alignItems: "center" }}
                    >
                      <ChevronDown size={16} style={{ transform: expanded === agent.id ? "rotate(180deg)" : "none", transition: "transform .15s" }} />
                    </button>
                  </div>
                </div>

                {showInstall === agent.id && !agent.installed && (
                  <div style={{ marginTop: 12, background: "var(--md-sys-color-surface-variant)", borderRadius: 8, padding: 12 }}>
                    <div style={{ fontSize: 13, marginBottom: 6 }}>Install with (opens a terminal):</div>
                    <code style={{ display: "block", background: "var(--md-sys-color-surface)", padding: 10, borderRadius: 8, fontSize: 12, userSelect: "all" }}>
                      {agent.install}
                    </code>
                    <div style={{ fontSize: 12, color: "var(--md-sys-color-on-surface-variant)", marginTop: 6 }}>
                      ~{agent.size} — or press <b>⚡ Auto-install</b> and the studio installs it for you, with live output in the console below.
                    </div>
                  </div>
                )}

                <div id={`agent-details-${agent.id}`} hidden={expanded !== agent.id} style={{ marginTop: 12, fontSize: 13, color: "var(--md-sys-color-on-surface-variant)", lineHeight: 1.5 }}>
                    <strong style={{ color: "var(--md-sys-color-on-surface)" }}>How to use {agent.name} with this studio:</strong>
                    <ul style={{ margin: "6px 0 0 18px", padding: 0 }}>
                      <li>{agent.modelHint}</li>
                      {agent.id !== "claude-code" && (
                        <li>Press <b>Connect local</b> to run it against your loaded local model — no API key, fully offline.</li>
                      )}
                      <li>Runs against the studio workspace folder by default.</li>
                      <li>Output appears in the console below; tasks stay for 10 minutes.</li>
                    </ul>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 8 }}>
        <Terminal size={16} color="var(--md-sys-color-primary)" />
        <h3 style={{ margin: 0, fontSize: 15 }}>Agent Console</h3>
      </div>

      <div
        style={{
          background: "#0d1117",
          color: "#e6edf3",
          borderRadius: 12,
          padding: 14,
          fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
          fontSize: 12.5,
          lineHeight: 1.6,
          minHeight: 240,
          maxHeight: 420,
          overflow: "auto",
          whiteSpace: "pre-wrap",
          wordBreak: "break-word",
        }}
      >
        {tasks.length === 0 ? (
          <span style={{ color: "#8b949e" }}>
            $ No agent tasks yet. Install an agent, write a prompt, and press Run — output streams here.
          </span>
        ) : (
          <>
            {tasks.map((task) => (
              <div key={task.id} style={{ borderBottom: "1px solid #21262d", paddingBottom: 10, marginBottom: 10 }}>
                <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 6, flexWrap: "wrap" }}>
                  <span style={{ fontWeight: 600 }}>{task.agentName}</span>
                  <span
                    style={{
                      fontSize: 11,
                      padding: "1px 8px",
                      borderRadius: 10,
                      background:
                        task.status === "done" ? "rgba(46,160,67,0.2)" : task.status === "failed" ? "rgba(248,81,73,0.2)" : "rgba(210,153,34,0.2)",
                      color: task.status === "done" ? "#3fb950" : task.status === "failed" ? "#f85149" : "#d29922",
                    }}
                  >
                    {task.status}
                  </span>
                  <span style={{ color: "#8b949e", fontSize: 11 }}>{task.prompt}</span>
                  <button
                    onClick={() => setSelectedTask(task.id)}
                    style={{ marginLeft: "auto", background: "none", border: "none", color: "#58a6ff", cursor: "pointer", fontSize: 11 }}
                  >
                    {selectedTask === task.id ? "shown" : "show"}
                  </button>
                </div>
                {(selectedTask === task.id || task.status === "running") && (
                  <div style={{ color: task.status === "failed" ? "#f85149" : "#c9d1d9" }}>{task.output || "Running…"}</div>
                )}
              </div>
            ))}
          </>
        )}
      </div>

      {activeTask?.status === "running" && (
        <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12, color: "var(--md-sys-color-on-surface-variant)" }}>
          <LoaderCircle size={13} className="spin" /> Agent {activeTask.agentName} is running — output updates live.
        </div>
      )}
    </div>
  );
}

export default memo(Agents);
