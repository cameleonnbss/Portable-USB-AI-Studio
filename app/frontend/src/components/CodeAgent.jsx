/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

import React, { memo, useCallback, useEffect, useRef, useState } from "react";
import { t, tr } from "../i18n";
import {
  Bot, Send, Square, RotateCcw, FolderOpen, ShieldCheck, ShieldAlert,
  Terminal, FileText, Search, Globe, CheckCircle2, XCircle, LoaderCircle, Sparkles,
  FolderTree, ChevronRight, X, RefreshCw, ArrowUp, Server, Save, PlugZap,
} from "lucide-react";
import {
  getAgentInfo,
  createAgentSession,
  sendAgentMessage,
  getAgentSession,
  stopAgentSession,
  resetAgentSession,
  approveAgentSession,
  getAgentDir,
  getAgentFile,
  getAgentSettings,
  saveAgentSettings,
  getStudioPermissions,
  saveStudioPermissions,
  setAgentSessionPermissions,
} from "../services/api";

function formatSize(bytes) {
  const value = Number(bytes);
  if (!Number.isFinite(value) || value < 0) return "";
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
  return `${(value / (1024 * 1024)).toFixed(1)} MB`;
}

const TOOL_ICONS = {
  list_files: FolderOpen,
  read_file: FileText,
  write_file: FileText,
  edit_file: FileText,
  search: Search,
  run_command: Terminal,
  fetch_url: Globe,
  web_search: Globe,
  finish: CheckCircle2,
};

const EXAMPLES = [
  "List the project structure and explain what this codebase does.",
  "Find the tests and run them, then summarise any failures.",
  "Add a small CLI flag and update the docs.",
];

// Model replies usually contain the raw tool block; the tool cards already
// show it in a readable form, so hide the fence from the assistant bubble.
function stripToolBlocks(text) {
  return String(text || "")
    .replace(/```(?:tool|json)[\s\S]*?```/gi, "")
    .replace(/^\s*\{[\s\S]*"tool"[\s\S]*\}\s*$/m, "")
    .trim();
}

const statusLabel = {
  idle: "Ready",
  running: "Working…",
  stopping: "Stopping…",
  awaiting: "Waiting for approval",
  done: "Done",
  stopped: "Stopped",
  error: "Error",
};

const StepCard = memo(function StepCard({ message }) {
  const [open, setOpen] = useState(false);
  const Icon = TOOL_ICONS[message.name] || Sparkles;
  const preview = String(message.text || "").split("\n").slice(0, 2).join(" ").slice(0, 140);
  return (
    <div
      style={{
        border: "1px solid var(--md-sys-color-outline-variant)",
        borderRadius: "var(--md-shape-corner-medium)",
        background: "var(--md-sys-color-surface-variant)",
        marginBottom: "8px",
        overflow: "hidden",
      }}
    >
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        style={{
          width: "100%", display: "flex", alignItems: "center", gap: "10px",
          padding: "8px 12px", background: "none", border: "none", cursor: "pointer",
          color: "inherit", textAlign: "left", font: "inherit",
        }}
      >
        <Icon size={15} style={{ flexShrink: 0, opacity: 0.8 }} />
        <code style={{ fontSize: "0.78rem", fontWeight: 600 }}>{message.name}</code>
        {message.ok === false
          ? <XCircle size={14} style={{ color: "var(--md-sys-color-error)", flexShrink: 0 }} />
          : <CheckCircle2 size={14} style={{ color: "var(--md-sys-color-primary)", flexShrink: 0 }} />}
        <span style={{ flex: 1, fontSize: "0.74rem", color: "var(--md-sys-color-on-surface-variant)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {preview}
        </span>
        <span style={{ fontSize: "0.7rem", color: "var(--md-sys-color-on-surface-variant)" }}>{open ? "hide" : "show"}</span>
      </button>
      {open && (
        <pre
          style={{
            margin: 0, padding: "10px 12px", maxHeight: "260px", overflow: "auto",
            fontSize: "0.72rem", lineHeight: 1.45, whiteSpace: "pre-wrap",
            borderTop: "1px solid var(--md-sys-color-outline-variant)",
            background: "var(--md-sys-color-surface)",
          }}
        >
          {String(message.text || "").split("\n").map((line, index) => {
            if (line.startsWith("+") && !line.startsWith("+++")) {
              return <div key={index} style={{ color: "var(--md-sys-color-success)" }}>{line}</div>;
            }
            if (line.startsWith("-") && !line.startsWith("---")) {
              return <div key={index} style={{ color: "var(--md-sys-color-error)" }}>{line}</div>;
            }
            return <div key={index}>{line || " "}</div>;
          })}
        </pre>
      )}
    </div>
  );
});

// Artefacts the agent produced: every /videos/<file> link found in a tool
// result is a real file on disk (image, clip or sound).
function collectArtifacts(messages) {
  const found = [];
  const seen = new Set();
  const pattern = /\/videos\/([A-Za-z0-9._-]+\.(?:png|jpe?g|webp|gif|mp4|webm|wav|mp3))/g;
  for (const message of messages) {
    const text = String(message.text || "");
    let match = pattern.exec(text);
    while (match) {
      if (!seen.has(match[1])) {
        seen.add(match[1]);
        found.push({ file: match[1], url: "/videos/" + match[1] });
      }
      match = pattern.exec(text);
    }
  }
  return found;
}

function stepLabel(message) {
  const name = String(message.name || "tool");
  const firstLine = String(message.text || "").split("\n")[0];
  return { name, detail: firstLine.length > 140 ? firstLine.slice(0, 137) + "..." : firstLine };
}

// Manus-style run panel: what the agent planned and executed, and what it made.
function ExecutionPanel({ messages, running }) {
  const steps = messages.filter((message) => message.role === "tool");
  const artifacts = collectArtifacts(messages);
  if (!steps.length && !artifacts.length) return null;
  const stateLabel = running ? "en cours" : "terminé";
  return (
    <div
      style={{
        border: "1px solid var(--md-sys-color-outline-variant)",
        borderRadius: "var(--md-shape-corner-large)",
        padding: "12px 14px",
        display: "flex",
        flexDirection: "column",
        gap: "10px",
        fontSize: "0.78rem",
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
        <strong>Exécution</strong>
        <span style={{ color: "var(--md-sys-color-on-surface-variant)" }}>{steps.length + " étape(s) · " + stateLabel}</span>
      </div>
      {steps.length ? (
        <ol style={{ margin: 0, paddingLeft: "18px", display: "flex", flexDirection: "column", gap: "4px" }}>
          {steps.map((message, index) => {
            const label = stepLabel(message);
            return (
              <li key={"plan-" + index}>
                <span style={{ fontWeight: 600 }}>{label.name}</span>
                <span style={{ color: "var(--md-sys-color-on-surface-variant)" }}>{" — " + label.detail}</span>
              </li>
            );
          })}
        </ol>
      ) : null}
      {artifacts.length ? (
        <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
          <span style={{ color: "var(--md-sys-color-on-surface-variant)" }}>{"Artefacts (" + artifacts.length + ")"}</span>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
            {artifacts.map((artifact) => (
              <a
                key={artifact.file}
                href={artifact.url}
                target="_blank"
                rel="noreferrer"
                style={{
                  border: "1px solid var(--md-sys-color-outline-variant)",
                  borderRadius: "var(--md-shape-corner-medium)",
                  padding: "6px 10px",
                  textDecoration: "none",
                  color: "var(--md-sys-color-primary)",
                  background: "var(--md-sys-color-surface-variant)",
                }}
              >
                {artifact.file}
              </a>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}

function CodeAgent({ showAlert = async () => {}, setActiveTab = () => {}, workFolder = null, onWorkFolderChange = null }) {
  const [info, setInfo] = useState(null);
  const [workspaceState, setWorkspaceState] = useState(() => workFolder || "");
  const workspace = workFolder !== null && workFolder !== undefined ? workFolder : workspaceState;
  const setWorkspace = useCallback((value) => {
    if (typeof onWorkFolderChange === "function") onWorkFolderChange(value);
    else setWorkspaceState(value);
  }, [onWorkFolderChange]);
  const [autoApprove, setAutoApprove] = useState(false);
  const [reviewChanges, setReviewChanges] = useState(true);
  const [session, setSession] = useState(null);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [explorerOpen, setExplorerOpen] = useState(false);
  const [browse, setBrowse] = useState(null);
  const [browsePath, setBrowsePath] = useState(".");
  const [browseError, setBrowseError] = useState("");
  const [browseLoading, setBrowseLoading] = useState(false);
  const [previewFile, setPreviewFile] = useState(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [serverOpen, setServerOpen] = useState(false);
  const [serverStatus, setServerStatus] = useState(null);
  const [serverKeyRemoved, setServerKeyRemoved] = useState(false);
  const [serverForm, setServerForm] = useState({ baseUrl: "", model: "", apiKey: "" });
  const [serverSaving, setServerSaving] = useState(false);
  const [serverError, setServerError] = useState("");
  const [permsOpen, setPermsOpen] = useState(false);
  const [capabilities, setCapabilities] = useState([]);

  const loadPermissions = useCallback(async () => {
    try {
      const result = await getStudioPermissions();
      setCapabilities(result.capabilities || []);
    } catch (_) {}
  }, []);

  useEffect(() => { loadPermissions(); }, [loadPermissions]);

  const toggleCapability = async (capability) => {
    const next = !capability.granted;
    setCapabilities((previous) => previous.map((entry) => (
      entry.id === capability.id ? { ...entry, granted: next } : entry
    )));
    try {
      if (session?.id) {
        await setAgentSessionPermissions(session.id, { [capability.id]: next }, "merge");
      } else {
        await saveStudioPermissions(
          capabilities.filter((entry) => (entry.id === capability.id ? next : entry.granted)).map((entry) => entry.id),
        );
      }
    } catch (err) {
      await loadPermissions();
      showAlert({ title: "Permission not saved", message: err.message, danger: true });
    }
  };

  const grantedCount = capabilities.filter((entry) => entry.granted).length;
  const bottomRef = useRef(null);

  // The model shown at the top must be the one the agent really uses, even
  // when a model is loaded in the studio while this screen stays open.
  useEffect(() => {
    let cancelled = false;
    const refresh = async () => {
      try {
        const data = await getAgentInfo();
        if (!cancelled && data?.ok !== false) setInfo(data);
      } catch (_) {}
      if (serverOpen) return;
      try {
        const settings = await getAgentSettings();
        if (!cancelled && settings?.ok !== false) setServerStatus(settings);
      } catch (_) {}
    };
    const timer = setInterval(refresh, 8000);
    return () => { cancelled = true; clearInterval(timer); };
  }, [serverOpen]);

  useEffect(() => {
    let cancelled = false;
    getAgentInfo().then((data) => { if (!cancelled && data?.ok !== false) setInfo(data); });
    getAgentSettings().then((data) => {
      if (cancelled || data?.ok === false) return;
      setServerStatus(data);
      setServerForm({ baseUrl: data?.config?.baseUrl || "", model: data?.config?.model || "", apiKey: "" });
    }).catch(() => {});
    return () => { cancelled = true; };
  }, []);

  // Poll while the agent works: the server runs the tool loop in the
  // background, so the UI reads the session until it reaches a final state.
  useEffect(() => {
    if (!session || (session.status !== "running" && session.status !== "stopping")) return undefined;
    const timer = setTimeout(async () => {
      try {
        const data = await getAgentSession(session.id);
        if (data?.session) setSession(data.session);
      } catch (err) {
        setError(err.message);
      }
    }, 1200);
    return () => clearTimeout(timer);
  }, [session]);

  useEffect(() => {
    if (bottomRef.current?.scrollIntoView) bottomRef.current.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [session?.messages?.length, session?.status]);

  const waiting = session?.status === "awaiting";
  const running = session?.status === "running" || session?.status === "stopping" || waiting;
  const llmReady = info?.llm?.ready !== false;

  const ensureSession = async () => {
    if (session) return session;
    const created = await createAgentSession({ workspace, autoApprove, requireApproval: reviewChanges });
    setSession(created.session);
    return created.session;
  };

  const handleSend = async (textOverride) => {
    const text = String(textOverride ?? draft).trim();
    if (!text || busy || running) return;
    setBusy(true);
    setError("");
    try {
      const current = await ensureSession();
      const result = await sendAgentMessage(current.id, text);
      setSession(result.session);
      setDraft("");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleStop = async () => {
    if (!session) return;
    try {
      const result = await stopAgentSession(session.id);
      if (result?.session) setSession(result.session);
    } catch (err) {
      setError(err.message);
    }
  };

  const handleReset = async () => {
    if (!session) return;
    if (running) await handleStop();
    try {
      const result = await resetAgentSession(session.id);
      if (result?.session) setSession(result.session);
      setError("");
    } catch (err) {
      setError(err.message);
    }
  };

  const handleApprove = async (approved, allowSession = false) => {
    if (!session) return;
    setBusy(true);
    setError("");
    try {
      const result = await approveAgentSession(session.id, approved, allowSession);
      if (result?.session) setSession(result.session);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleNew = async () => {
    if (running) await handleStop();
    setSession(null);
    setDraft("");
    setError("");
  };

  const loadDirectory = async (target = ".") => {
    setBrowseLoading(true);
    setBrowseError("");
    try {
      const current = await ensureSession();
      const data = await getAgentDir(current.id, target);
      setBrowse(data);
      setBrowsePath(data.path);
    } catch (err) {
      setBrowseError(err.message);
    } finally {
      setBrowseLoading(false);
    }
  };

  const openExplorer = async () => {
    setExplorerOpen(true);
    if (!browse) await loadDirectory(".");
  };

  const openFile = async (entry) => {
    setPreviewLoading(true);
    setPreviewFile({ path: entry.path, name: entry.name, content: "Loading…", size: entry.size });
    try {
      const current = await ensureSession();
      const data = await getAgentFile(current.id, entry.path);
      setPreviewFile({ ...data, name: entry.name });
    } catch (err) {
      setPreviewFile({ path: entry.path, name: entry.name, content: err.message, error: true });
    } finally {
      setPreviewLoading(false);
    }
  };

  const askAboutFile = (path) => {
    setDraft(`Look at ${path} and explain what it does, then point out anything that looks wrong.`);
    setPreviewFile(null);
    setExplorerOpen(false);
  };

  const handleSaveServer = async (patch = null) => {
    setServerSaving(true);
    setServerError("");
    try {
      const hadKey = Boolean(serverStatus?.config?.apiKeySet);
      const payload = patch || {
        baseUrl: serverForm.baseUrl,
        model: serverForm.model,
        ...(serverForm.apiKey ? { apiKey: serverForm.apiKey } : {}),
      };
      const data = await saveAgentSettings(payload);
      setServerStatus(data);
      if (data?.config?.apiKeySet) setServerKeyRemoved(false);
      else if (hadKey) setServerKeyRemoved(true);
      setServerForm({ baseUrl: data?.config?.baseUrl || "", model: data?.config?.model || "", apiKey: "" });
      const refreshed = await getAgentInfo();
      if (refreshed?.ok !== false) setInfo(refreshed);
    } catch (err) {
      setServerError(err.message);
    } finally {
      setServerSaving(false);
    }
  };

  const messages = session?.messages || [];
  const hasTranscript = messages.length > 0;
  const effective = serverStatus?.effective || {};
  const usedModel = effective.model || info?.llm?.model || "";
  const modelOrigin = effective.origin || info?.llm?.origin || "studio";
  const serverHost = effective.url ? String(effective.url).replace(/^https?:\/\//, "") : "";
  const modelOriginLabel = modelOrigin === "env"
    ? "Agent server (from environment)"
    : modelOrigin === "settings"
      ? `Agent server${serverHost ? ` · ${serverHost}` : ""}`
      : "Model loaded in the studio";
  const skippedServer = effective.skippedConfig || null;

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", padding: "24px", gap: "16px", overflow: "hidden", boxSizing: "border-box" }}>
      <div className="m3-card" style={{ flexShrink: 0, padding: "14px 16px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
          <Bot size={20} style={{ color: "var(--md-sys-color-primary)", flexShrink: 0 }} />
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: "0.95rem", fontWeight: 600, lineHeight: 1.25 }}>{t("agent.title")}</div>
            <div style={{ display: "flex", alignItems: "center", gap: "6px", fontSize: "0.72rem", color: "var(--md-sys-color-outline)", marginTop: "2px", flexWrap: "wrap" }}>
              <span
                style={{
                  width: "7px", height: "7px", borderRadius: "999px", flexShrink: 0,
                  background: llmReady && usedModel ? "var(--md-sys-color-success)" : "var(--md-sys-color-error)",
                }}
              />
              {usedModel ? (
                <>
                  <span>{modelOriginLabel}</span>
                  <span style={{ opacity: 0.5 }}>·</span>
                  <strong
                    style={{ color: "var(--md-sys-color-on-surface)", fontWeight: 600, wordBreak: "break-all" }}
                    title={effective.modelPath || usedModel}
                  >
                    {usedModel}
                  </strong>
                </>
              ) : (
                <span>No text model loaded</span>
              )}
            </div>
          </div>
          <span style={{ flex: 1, minWidth: "12px" }} />
          <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
            <button type="button" className="m3-btn m3-btn-secondary" style={{ height: "30px" }} onClick={openExplorer} disabled={busy}>
              <FolderTree size={14} />
              <span>Files</span>
            </button>
            <button
              type="button"
              className="m3-btn m3-btn-secondary"
              style={{ height: "30px" }}
              onClick={() => setPermsOpen((open) => !open)}
              title="What this agent may do: models, media, files, shell, network"
            >
              <ShieldCheck size={14} />
              <span>{t("agent.permissions")} {grantedCount}/{capabilities.length}</span>
            </button>
            <button
              type="button"
              className="m3-btn m3-btn-secondary"
              style={{ height: "30px", borderColor: serverOpen ? "var(--md-sys-color-primary)" : undefined }}
              onClick={() => setServerOpen((open) => !open)}
              title="Choose the model server the agent thinks with"
            >
              <Server size={14} />
              <span>{t("agent.modelSource")}</span>
            </button>
            <button type="button" className="m3-btn m3-btn-secondary" style={{ height: "30px" }} onClick={handleNew} disabled={busy}>
              <RotateCcw size={14} />
              <span>New session</span>
            </button>
          </div>
        </div>

        {!hasTranscript && (
          <div style={{ display: "flex", alignItems: "center", gap: "12px", marginTop: "10px", flexWrap: "wrap" }}>
            <label
              style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "0.76rem", color: "var(--md-sys-color-outline)", flex: "1 1 240px", minWidth: "200px" }}
              title="Folder the agent reads, edits and runs commands in"
            >
              <FolderOpen size={14} />
              <input
                className="m3-input"
                value={workspace}
                onChange={(event) => setWorkspace(event.target.value)}
                placeholder={info?.workspace || "Studio folder (default)"}
                disabled={running || Boolean(session)}
                style={{ height: "30px", fontSize: "0.76rem", padding: "0 8px" }}
              />
            </label>
            <label
              style={{
                display: "flex", alignItems: "center", gap: "6px", fontSize: "0.76rem",
                cursor: session ? "not-allowed" : "pointer", opacity: session ? 0.6 : 1,
              }}
            >
              <input
                type="checkbox"
                checked={autoApprove}
                disabled={Boolean(session)}
                onChange={(event) => setAutoApprove(event.target.checked)}
              />
              {autoApprove ? <ShieldAlert size={14} /> : <ShieldCheck size={14} />}
              Allow shell commands
            </label>
            <label
              style={{
                display: "flex", alignItems: "center", gap: "6px", fontSize: "0.76rem",
                cursor: session ? "not-allowed" : "pointer", opacity: session ? 0.6 : 1,
              }}
              title="Pause on every write, edit and command so you can approve or reject it"
            >
              <input
                type="checkbox"
                checked={reviewChanges}
                disabled={Boolean(session)}
                onChange={(event) => setReviewChanges(event.target.checked)}
              />
              Review changes
            </label>
          </div>
        )}

        <div style={{ marginTop: "10px" }}>
          {permsOpen && (
            <div
              style={{
                marginTop: "10px", padding: "12px 14px", borderRadius: "var(--md-shape-corner-medium)",
                border: "1px solid var(--md-sys-color-outline-variant)",
                background: "var(--md-sys-color-surface-variant)",
                display: "flex", flexDirection: "column", gap: "2px",
              }}
            >
              <div style={{ fontSize: "0.72rem", color: "var(--md-sys-color-outline)", marginBottom: "6px" }}>
                The agent can only use what is granted here. Loading models stays inside the studio; downloads,
                media generation, file writes and shell access are opt-in.
              </div>
              {capabilities.map((capability) => (
                <label
                  key={capability.id}
                  style={{ display: "flex", alignItems: "center", gap: "10px", padding: "6px 0", fontSize: "0.8rem", cursor: "pointer" }}
                >
                  <input
                    type="checkbox"
                    checked={capability.granted}
                    onChange={() => toggleCapability(capability)}
                  />
                  <span style={{ flex: 1 }}>
                    {capability.label}
                    <span style={{ display: "block", fontSize: "0.71rem", color: "var(--md-sys-color-outline)" }}>
                      {capability.description}
                    </span>
                  </span>
                  <span style={{ fontSize: "0.64rem", textTransform: "uppercase", letterSpacing: "0.04em", color: "var(--md-sys-color-on-surface-variant)" }}>
                    {capability.risk}
                  </span>
                </label>
              ))}
            </div>
          )}
        </div>
        {serverOpen && (
          <div style={{ marginTop: "12px", padding: "12px", borderRadius: "var(--md-shape-corner-medium)", border: "1px solid var(--md-sys-color-outline-variant)", background: "var(--md-sys-color-surface-variant)", display: "flex", flexDirection: "column", gap: "10px" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "0.82rem", fontWeight: 600, flexWrap: "wrap" }}>
              <PlugZap size={15} />
              <span>{t("agent.server")}</span>
              <span style={{ flex: 1 }} />
              <span style={{ fontSize: "0.71rem", fontWeight: 400, color: "var(--md-sys-color-outline)" }}>
                {usedModel ? `${t("agent.inUse")}: ${usedModel}` : t("agent.nothingLoaded")}
              </span>
            </div>
            <div style={{ fontSize: "0.73rem", color: "var(--md-sys-color-outline)" }}>
              By default the agent thinks with the model loaded in the studio. Set a server here only to use a model that runs
              elsewhere (Ollama, LM Studio, vLLM…); a URL ending in <code>/v1</code> is what you want.
              {serverStatus?.env?.baseUrlSet ? " STUDIO_AGENT_LLM_URL is set in the environment and overrides these fields." : ""}
            </div>
            {skippedServer && (
              <div style={{ padding: "8px 10px", borderRadius: "var(--md-shape-corner-small)", background: "var(--md-sys-color-surface)", fontSize: "0.74rem", display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" }}>
                <span style={{ flex: 1, minWidth: "180px" }}>
                  The saved server <code>{skippedServer.baseUrl}</code> ({skippedServer.model || "no model"}) is ignored
                  while a studio model is loaded.
                </span>
                <button
                  type="button"
                  className="m3-btn m3-btn-secondary"
                  style={{ height: "26px", fontSize: "0.72rem" }}
                  onClick={() => handleSaveServer({ baseUrl: "", model: "", clearApiKey: true })}
                  disabled={serverSaving}
                >
                  {t("agent.forgetIt")}
                </button>
              </div>
            )}
            <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
              <div className="m3-text-field" style={{ flex: 1, minWidth: "240px", margin: 0 }}>
                <label className="m3-text-field-label">Base URL</label>
                <input
                  className="m3-input"
                  value={serverForm.baseUrl}
                  onChange={(event) => setServerForm({ ...serverForm, baseUrl: event.target.value })}
                  placeholder="http://127.0.0.1:11434/v1"
                  disabled={serverSaving}
                />
              </div>
              <div className="m3-text-field" style={{ flex: 1, minWidth: "180px", margin: 0 }}>
                <label className="m3-text-field-label">Model</label>
                <input
                  className="m3-input"
                  value={serverForm.model}
                  onChange={(event) => setServerForm({ ...serverForm, model: event.target.value })}
                  placeholder="qwen2.5-coder:7b"
                  disabled={serverSaving}
                />
              </div>
            </div>
            <div style={{ display: "flex", gap: "10px", flexWrap: "wrap", alignItems: "flex-end" }}>
              <div className="m3-text-field" style={{ flex: 1, minWidth: "240px", margin: 0 }}>
                <label className="m3-text-field-label">
                  API key {serverStatus?.config?.apiKeySet ? `(saved ${serverStatus.config.apiKeyHint})` : serverKeyRemoved ? `(${tr("Key removed")})` : "(optional)"}
                </label>
                <input
                  className="m3-input"
                  type="password"
                  value={serverForm.apiKey}
                  onChange={(event) => setServerForm({ ...serverForm, apiKey: event.target.value })}
                  placeholder={serverStatus?.config?.apiKeySet ? "Leave blank to keep the saved key" : "sk-…"}
                  disabled={serverSaving}
                />
              </div>
              <button type="button" className="m3-btn m3-btn-primary" onClick={() => handleSaveServer()} disabled={serverSaving}>
                <Save size={15} />
                <span>{serverSaving ? "Saving…" : "Save"}</span>
              </button>
              <button
                type="button"
                className="m3-btn m3-btn-secondary"
                onClick={() => handleSaveServer({ baseUrl: "", model: "", clearApiKey: true })}
                disabled={serverSaving}
              >
                <RotateCcw size={15} />
                <span>Use studio model</span>
              </button>
            </div>
            {serverError && (
              <div style={{ fontSize: "0.76rem", color: "var(--md-sys-color-error)" }}>{serverError}</div>
            )}
          </div>
        )}
        {!llmReady && (
          <div style={{ marginTop: "12px", padding: "10px 12px", borderRadius: "var(--md-shape-corner-medium)", background: "var(--md-sys-color-error-container)", color: "var(--md-sys-color-on-error-container)", fontSize: "0.82rem", display: "flex", gap: "10px", alignItems: "center", flexWrap: "wrap" }}>
            <span>{t("agent.loadModelWarning")}</span>
            <button type="button" className="m3-btn m3-btn-secondary" onClick={() => setActiveTab("models")}>
              <FolderOpen size={14} />
              <span>{t("agent.openModels")}</span>
            </button>
          </div>
        )}
      </div>

      <div
        className="m3-card"
        role="region"
        aria-label={`${t("agent.title")} transcript`}
        tabIndex={0}
        style={{ flex: 1, overflowY: "auto", display: "flex", flexDirection: "column", gap: "12px", minHeight: 0 }}
      >
        <ExecutionPanel messages={messages} running={running} />

        {messages.length === 0 && (
          <div style={{ display: "flex", flexDirection: "column", gap: "12px", alignItems: "flex-start", justifyContent: "center", height: "100%", opacity: 0.9 }}>
            <div style={{ fontSize: "0.9rem", fontWeight: 600 }}>{t("agent.emptyTitle")}</div>
            <div style={{ fontSize: "0.8rem", color: "var(--md-sys-color-outline)", maxWidth: "560px" }}>
              {t("agent.emptyBody")}
            </div>
            <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
              {EXAMPLES.map((example) => (
                <button
                  key={example}
                  type="button"
                  className="m3-btn m3-btn-secondary"
                  style={{ textAlign: "left", whiteSpace: "normal", height: "auto", minHeight: "30px", padding: "6px 12px" }}
                  onClick={() => handleSend(example)}
                  disabled={busy || running || !llmReady}
                >
                  {example}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((message, index) => {
          if (message.role === "tool") {
            return <StepCard key={`tool-${index}`} message={message} />;
          }
          if (message.role === "assistant") {
            const visible = stripToolBlocks(message.text);
            if (!visible) return null;
            return (
              <div key={`assistant-${index}`} style={{ alignSelf: "flex-start", maxWidth: "92%" }}>
                <div style={{ fontSize: "0.7rem", color: "var(--md-sys-color-on-surface-variant)", marginBottom: "4px" }}>{t("agent.roleAgent")}</div>
                {message.reasoning ? (
                  <details style={{ marginBottom: "6px", fontSize: "0.75rem", opacity: 0.85 }}>
                    <summary style={{ cursor: "pointer" }}>{t("agent.reasoning")}</summary>
                    <div style={{ whiteSpace: "pre-wrap", padding: "6px 10px", borderLeft: "2px solid var(--md-sys-color-outline)", marginTop: "4px" }}>
                      {message.reasoning}
                    </div>
                  </details>
                ) : null}
                <div
                  style={{
                    padding: "10px 14px", borderRadius: "var(--md-shape-corner-large)",
                    background: "var(--md-sys-color-surface-variant)", whiteSpace: "pre-wrap",
                    overflowWrap: "anywhere", minWidth: 0,
                    fontSize: "0.85rem", lineHeight: 1.5,
                  }}
                >
                  {visible}
                </div>
              </div>
            );
          }
          return (
            <div key={`user-${index}`} style={{ alignSelf: "flex-end", maxWidth: "92%" }}>
              <div style={{ fontSize: "0.7rem", color: "var(--md-sys-color-on-surface-variant)", marginBottom: "4px", textAlign: "right" }}>{t("agent.roleYou")}</div>
              <div
                style={{
                  padding: "10px 14px", borderRadius: "var(--md-shape-corner-large)",
                  background: "var(--md-sys-color-primary-container)",
                  color: "var(--md-sys-color-on-primary-container)",
                  whiteSpace: "pre-wrap", fontSize: "0.85rem", lineHeight: 1.5,
                }}
              >
                {message.text}
              </div>
            </div>
          );
        })}

        {waiting && session?.pending && (
          <div
            style={{
              border: "1px solid var(--md-sys-color-primary)",
              borderRadius: "var(--md-shape-corner-medium)",
              padding: "12px",
              background: "var(--md-sys-color-surface-variant)",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "8px", flexWrap: "wrap" }}>
              <strong style={{ fontSize: "0.85rem" }}>Approve {session.pending.tool}?</strong>
              <span style={{ flex: 1 }} />
              <button type="button" className="m3-btn m3-btn-primary" onClick={() => handleApprove(true)} disabled={busy} style={{ height: "30px" }}>
                <CheckCircle2 size={14} />
                <span>Approve</span>
              </button>
              <button type="button" className="m3-btn m3-btn-secondary" onClick={() => handleApprove(true, true)} disabled={busy} style={{ height: "30px" }}>
                <span>Always allow this session</span>
              </button>
              <button type="button" className="m3-btn m3-btn-error" onClick={() => handleApprove(false)} disabled={busy} style={{ height: "30px" }}>
                <XCircle size={14} />
                <span>Reject</span>
              </button>
            </div>
            <pre
              style={{
                margin: 0, maxHeight: "240px", overflow: "auto", fontSize: "0.72rem",
                lineHeight: 1.45, whiteSpace: "pre-wrap", background: "var(--md-sys-color-surface)",
                padding: "8px 10px", borderRadius: "var(--md-shape-corner-small)",
              }}
            >
              {String(session.pending.preview || "").split("\n").map((line, index) => {
                if (line.startsWith("+") && !line.startsWith("+++")) return <div key={index} style={{ color: "var(--md-sys-color-success)" }}>{line}</div>;
                if (line.startsWith("-") && !line.startsWith("---")) return <div key={index} style={{ color: "var(--md-sys-color-error)" }}>{line}</div>;
                return <div key={index}>{line || " "}</div>;
              })}
            </pre>
          </div>
        )}

        {running && !waiting && (
          <div style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "0.8rem", color: "var(--md-sys-color-outline)" }}>
            <LoaderCircle size={15} style={{ animation: "spin 1.2s linear infinite" }} />
            {session.steps?.length ? `Step ${session.steps.length + 1}…` : "Thinking…"}
          </div>
        )}

        {error && (
          <div style={{ padding: "10px 12px", borderRadius: "var(--md-shape-corner-medium)", background: "var(--md-sys-color-error-container)", color: "var(--md-sys-color-on-error-container)", fontSize: "0.82rem" }}>
            {error}
          </div>
        )}
        {session?.status === "error" && session.error && (
          <div style={{ padding: "10px 12px", borderRadius: "var(--md-shape-corner-medium)", background: "var(--md-sys-color-error-container)", color: "var(--md-sys-color-on-error-container)", fontSize: "0.82rem" }}>
            {session.error}
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      <div className="m3-card ca-composer" style={{ flexShrink: 0 }}>
        <div style={{ display: "flex", gap: "10px", alignItems: "flex-end" }}>
          <textarea
            className="m3-textarea"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) handleSend();
            }}
            placeholder={llmReady ? "Describe the change you want (Ctrl+Enter to send)…" : "Load a text model to start…"}
            disabled={running || !llmReady}
            rows={2}
            style={{ flex: 1, resize: "vertical" }}
          />
          <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
            <button
              type="button"
              className="m3-btn m3-btn-primary"
              onClick={() => handleSend()}
              disabled={busy || running || !draft.trim() || !llmReady}
              style={{ height: "40px" }}
            >
              <Send size={15} />
              <span>Send</span>
            </button>
            <button
              type="button"
              className="m3-btn m3-btn-error"
              onClick={handleStop}
              disabled={!running}
              style={{ height: "34px" }}
            >
              <Square size={14} />
              <span>Stop</span>
            </button>
          </div>
        </div>
        <div style={{ display: "flex", gap: "12px", rowGap: "6px", flexWrap: "wrap", alignItems: "center", marginTop: "8px", fontSize: "0.72rem", color: "var(--md-sys-color-outline)" }}>
          <span>{statusLabel[session?.status] || "Ready"}</span>
          {session && <span>· {session.steps?.length || 0} tool call{session.steps?.length === 1 ? "" : "s"}</span>}
          {session && <span className="ca-workspace" style={{ minWidth: 0, maxWidth: "100%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={session.workspace}>· {session.workspace}</span>}
          {session && (
            <button type="button" className="m3-btn m3-btn-secondary" onClick={handleReset} style={{ fontSize: "0.72rem", height: "28px", marginLeft: "auto" }}>
              Clear transcript
            </button>
          )}
        </div>
      </div>
      {explorerOpen && (
        <div style={{ position: "fixed", inset: 0, zIndex: 60, display: "flex", justifyContent: "flex-end" }}>
          <div style={{ flex: 1, background: "rgba(0,0,0,0.35)" }} onClick={() => setExplorerOpen(false)} />
          <aside
            style={{
              width: "min(420px, 92vw)", background: "var(--md-sys-color-surface)",
              borderLeft: "1px solid var(--md-sys-color-outline-variant)", display: "flex",
              flexDirection: "column", padding: "16px", gap: "10px", minHeight: 0,
            }}
            aria-label="Workspace files"
          >
            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <FolderTree size={18} />
              <strong style={{ flex: 1, fontSize: "0.9rem" }}>Workspace files</strong>
              <button type="button" className="m3-btn m3-btn-secondary" style={{ height: "28px" }} onClick={() => loadDirectory(browsePath)} disabled={browseLoading}>
                <RefreshCw size={13} />
              </button>
              <button type="button" className="m3-btn m3-btn-secondary" style={{ height: "28px" }} onClick={() => setExplorerOpen(false)}>
                <X size={13} />
              </button>
            </div>

            <div style={{ fontSize: "0.73rem", color: "var(--md-sys-color-outline)", wordBreak: "break-all" }}>
              {session?.workspace || info?.workspace}
              {browse?.path && browse.path !== "." ? `/${browse.path}` : ""}
            </div>

            {browse?.parent !== null && browse?.parent !== undefined && (
              <button
                type="button"
                className="m3-btn m3-btn-secondary"
                style={{ height: "28px", justifyContent: "flex-start", fontSize: "0.76rem" }}
                onClick={() => loadDirectory(browse.parent)}
              >
                <ArrowUp size={13} />
                <span>Up one folder</span>
              </button>
            )}

            {browseError && (
              <div style={{ fontSize: "0.78rem", color: "var(--md-sys-color-error)" }}>{browseError}</div>
            )}

            <div style={{ flex: 1, overflowY: "auto", display: "flex", flexDirection: "column", gap: "2px", minHeight: 0 }}>
              {browseLoading && !browse && <LoaderCircle size={16} className="progress-spinner" />}
              {browse?.entries?.length === 0 && (
                <div style={{ fontSize: "0.78rem", color: "var(--md-sys-color-outline)" }}>This folder is empty.</div>
              )}
              {browse?.entries?.map((entry) => (
                <button
                  key={entry.path}
                  type="button"
                  onClick={() => (entry.type === "dir" ? loadDirectory(entry.path) : openFile(entry))}
                  style={{
                    display: "flex", alignItems: "center", gap: "8px", width: "100%", textAlign: "left",
                    background: "none", border: "none", color: "inherit", cursor: "pointer",
                    padding: "6px 8px", borderRadius: "var(--md-shape-corner-small)", font: "inherit",
                    fontSize: "0.8rem",
                  }}
                  onMouseEnter={(event) => { event.currentTarget.style.background = "var(--md-sys-color-surface-variant)"; }}
                  onMouseLeave={(event) => { event.currentTarget.style.background = "none"; }}
                >
                  {entry.type === "dir" ? <FolderOpen size={14} /> : <FileText size={14} />}
                  <span style={{ flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{entry.name}</span>
                  {entry.type === "dir" ? <ChevronRight size={13} /> : <span style={{ fontSize: "0.68rem", color: "var(--md-sys-color-on-surface-variant)" }}>{formatSize(entry.size)}</span>}
                </button>
              ))}
              {browse?.truncated && (
                <div style={{ fontSize: "0.72rem", color: "var(--md-sys-color-on-surface-variant)", padding: "4px 8px" }}>Showing the first 500 entries.</div>
              )}
            </div>

            <div style={{ fontSize: "0.7rem", color: "var(--md-sys-color-outline)" }}>
              Read-only view. Ask the agent to change a file, or open it to see its contents.
            </div>
          </aside>
        </div>
      )}

      {previewFile && (
        <div
          style={{ position: "fixed", inset: 0, zIndex: 70, background: "rgba(0,0,0,0.5)", display: "flex", alignItems: "center", justifyContent: "center", padding: "24px" }}
          onClick={() => setPreviewFile(null)}
        >
          <div
            className="m3-card"
            style={{ width: "min(920px, 100%)", maxHeight: "86vh", display: "flex", flexDirection: "column", margin: 0 }}
            onClick={(event) => event.stopPropagation()}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
              <FileText size={16} />
              <strong style={{ fontSize: "0.86rem", wordBreak: "break-all" }}>{previewFile.name || previewFile.path}</strong>
              {previewFile.size != null && <span style={{ fontSize: "0.72rem", color: "var(--md-sys-color-on-surface-variant)" }}>{formatSize(previewFile.size)}</span>}
              {previewFile.truncated && <span style={{ fontSize: "0.7rem", color: "var(--md-sys-color-error)" }}>truncated preview</span>}
              <span style={{ flex: 1 }} />
              <button type="button" className="m3-btn m3-btn-secondary" style={{ height: "28px" }} onClick={() => askAboutFile(previewFile.path)}>
                <Bot size={13} />
                <span>Ask the agent</span>
              </button>
              <button type="button" className="m3-btn m3-btn-secondary" style={{ height: "28px" }} onClick={() => setPreviewFile(null)}>
                <X size={13} />
              </button>
            </div>
            <pre
              style={{
                margin: "10px 0 0", overflow: "auto", maxHeight: "70vh", fontSize: "0.73rem",
                lineHeight: 1.5, whiteSpace: "pre-wrap", background: "var(--md-sys-color-surface-variant)",
                padding: "10px 12px", borderRadius: "var(--md-shape-corner-small)",
              }}
            >
              {previewLoading ? "Loading…" : previewFile.content}
            </pre>
          </div>
        </div>
      )}

    </div>
  );
}

export default memo(CodeAgent);
