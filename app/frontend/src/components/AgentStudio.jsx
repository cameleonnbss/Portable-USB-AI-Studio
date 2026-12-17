/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

// Studio Agent — the human side of the agent: what it remembers, the playbooks it
// can load, the accounts it may speak through, the phone link, its autonomy
// budget, and how data moves to another USB stick.

import React, { useCallback, useEffect, useState } from "react";
import {
  Brain, BookOpen, Plug, Smartphone, Timer, ArrowLeftRight, Plus, Trash2,
  Play, LoaderCircle, KeyRound, Search, Star, Send, Network, Monitor, Mouse,
} from "lucide-react";
import {
  getAgentStudioOverview,
  getAgentMemory,
  addAgentMemory,
  deleteAgentMemory,
  searchAgentSkills,
  getAgentSkill,
  saveAgentConnector,
  deleteAgentConnector,
  runAgentConnector,
  startTelegramRemote,
  stopTelegramRemote,
  testTelegramRemote,
  saveStudioPrefs,
  setSetupLanguage,
  saveSetupApiKeys,
  getAutonomyDecision,
  startStudioTransfer,
  getLinkedDevices,
  createPairingCode,
  removeLinkedDevice,
  getCluster,
  saveClusterNode,
  deleteClusterNode,
  probeCluster,
  chatOnCluster,
  runDesktopAction,
} from "../services/api";
import { tr } from "../i18n";
import { nextRemovedApiKeys } from "../utils/apiKeyState.mjs";
import "./StudioControl.css";

const TABS = [
  { id: "memory", label: "Memory", icon: Brain },
  { id: "skills", label: "Skills", icon: BookOpen },
  { id: "connectors", label: "Connectors", icon: Plug },
  { id: "remote", label: "Phone", icon: Smartphone },
  { id: "cluster", label: "Cluster", icon: Network },
  { id: "autonomy", label: "Autonomy", icon: Timer },
  { id: "transfer", label: "Transfer", icon: ArrowLeftRight },
];

const LANGUAGE_OPTIONS = [
  ["fr", "Français"], ["en", "English"], ["es", "Español"], ["de", "Deutsch"],
  ["it", "Italiano"], ["pt", "Português"], ["ar", "العربية"], ["zh", "中文"],
  ["ja", "日本語"], ["ru", "Русский"],
];

const API_KEY_FIELDS = [
  ["openai", "OpenAI"], ["anthropic", "Anthropic"], ["google", "Google"],
  ["openrouter", "OpenRouter"], ["groq", "Groq"], ["mistral", "Mistral"],
];

function Section({ title, subtitle, children, actions = null }) {
  return (
    <div className="sc-card">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
        <div>
          <h3 style={{ margin: 0 }}>{title}</h3>
          {subtitle && <p className="sc-sub" style={{ marginTop: 4 }}>{subtitle}</p>}
        </div>
        {actions}
      </div>
      <div style={{ marginTop: 12 }}>{children}</div>
    </div>
  );
}

export default function AgentStudio({ showAlert = async () => {} }) {
  const [overview, setOverview] = useState(null);
  const [tab, setTab] = useState("memory");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notes, setNotes] = useState([]);
  const [memoryQuery, setMemoryQuery] = useState("");
  const [noteText, setNoteText] = useState("");
  const [noteTags, setNoteTags] = useState("");
  const [skills, setSkills] = useState([]);
  const [skillQuery, setSkillQuery] = useState("");
  const [openSkill, setOpenSkill] = useState(null);
  const [connectorType, setConnectorType] = useState("github");
  const [connectorName, setConnectorName] = useState("");
  const [connectorFields, setConnectorFields] = useState({});
  const [runPayload, setRunPayload] = useState("");
  const [telegramToken, setTelegramToken] = useState("");
  const [telegramChats, setTelegramChats] = useState("");
  const [apiKeys, setApiKeys] = useState({});
  const [removedApiKeys, setRemovedApiKeys] = useState([]);
  const [maxSteps, setMaxSteps] = useState(8);
  const [maxMinutes, setMaxMinutes] = useState(45);
  const [goal, setGoal] = useState("Ship the next studio release");
  const [lastOutput, setLastOutput] = useState("Built the Agent tab and the memory store.");
  const [decision, setDecision] = useState(null);
  const [target, setTarget] = useState("");
  const [mode, setMode] = useState("copy");
  const [scopes, setScopes] = useState(["data", "skills"]);
  const [cluster, setCluster] = useState({ nodes: [], health: {}, summary: {} });
  const [devices, setDevices] = useState([]);
  const [pairing, setPairing] = useState(null);
  const [nodeForm, setNodeForm] = useState({ name: "", baseUrl: "", model: "", apiKey: "" });
  const [clusterPrompt, setClusterPrompt] = useState("");
  const [clusterReply, setClusterReply] = useState("");

  const load = useCallback(async () => {
    try {
      const data = await getAgentStudioOverview();
      setOverview(data);
      const prefs = data.prefs || {};
      setMaxSteps(prefs.autonomy?.maxSteps || 8);
      setMaxMinutes(prefs.autonomy?.maxMinutes || 45);
      setTelegramChats((prefs.telegram?.allowedChatIds || []).join(", "));
      setSkills(data.skills?.items || []);
      setError("");
    } catch (err) {
      setError(err.message || String(err));
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (tab !== "memory") return;
    (async () => {
      try {
        const data = await getAgentMemory(memoryQuery);
        setNotes(data.notes || []);
      } catch (_) {}
    })();
  }, [tab, memoryQuery]);

  useEffect(() => {
    if (tab !== "cluster") return;
    (async () => {
      try { setCluster(await getCluster()); } catch (_) {}
      try { setDevices((await getLinkedDevices()).devices || []); } catch (_) {}
    })();
  }, [tab]);

  useEffect(() => {
    if (tab !== "skills") return;
    (async () => {
      try {
        const data = await searchAgentSkills(skillQuery);
        setSkills(data.skills || []);
      } catch (_) {}
    })();
  }, [tab, skillQuery]);

  const act = async (key, fn, success = "") => {
    setBusy(key);
    setError("");
    try {
      const result = await fn();
      if (success) await showAlert({ title: "Studio Agent", message: success });
      await load();
      return result;
    } catch (err) {
      setError(err.message || String(err));
      return null;
    } finally {
      setBusy("");
    }
  };

  const saveApiKeys = async () => {
    const before = overview?.apiKeys || {};
    const payload = { ...apiKeys };
    const result = await act("keys", () => saveSetupApiKeys(payload), tr("Keys saved locally."));
    if (!result) return;
    const after = result.keys && typeof result.keys === "object" ? result.keys : {};
    setRemovedApiKeys((previous) => nextRemovedApiKeys(previous, before, after));
    setApiKeys({});
  };

  const removeApiKey = async (id) => {
    const before = overview?.apiKeys || {};
    const result = await act(`key-${id}`, () => saveSetupApiKeys({ [id]: "" }), tr("Key removed"));
    if (!result) return;
    const after = result.keys && typeof result.keys === "object" ? result.keys : {};
    setRemovedApiKeys((previous) => nextRemovedApiKeys(previous, before, after));
    setApiKeys((previous) => {
      const next = { ...previous };
      delete next[id];
      return next;
    });
  };

  const saveNote = async () => {
    if (!noteText.trim()) return;
    const created = await act("note", () => addAgentMemory({ text: noteText, tags: noteTags }));
    if (created) {
      setNoteText("");
      setNoteTags("");
      setNotes((previous) => [created.note, ...previous]);
    }
  };

  const connectorTypeDef = (overview?.connectorTypes || []).find((entry) => entry.id === connectorType);
  const connectors = overview?.connectors || [];
  const telegram = overview?.telegram || {};
  const memory = overview?.memory || {};

  return (
    <div style={{ flex: 1, overflowY: "auto", padding: "clamp(14px, 4vw, 24px) clamp(14px, 4vw, 24px) 76px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 16, flexWrap: "wrap" }}>
        <div>
          <h1 style={{ margin: 0, fontSize: "1.4rem", display: "flex", alignItems: "center", gap: 10 }}>
            <Brain size={22} /> Studio Agent
          </h1>
          <p className="sc-sub" style={{ marginTop: 4 }}>
            Memory, skills, connectors, remote control and the autonomy budget — one place for the agent's real setup.
          </p>
        </div>
        <label style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <span className="sc-sub">Studio language</span>
          <select
            className="sc-field"
            value={overview?.prefs?.language || "en"}
            onChange={(event) => act("language", async () => {
              await setSetupLanguage(event.target.value);
              await saveStudioPrefs({ language: event.target.value });
            })}
          >
            {LANGUAGE_OPTIONS.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select>
        </label>
      </div>

      <div className="sc-chips" style={{ margin: "14px 0 18px", display: "flex", gap: 8, flexWrap: "wrap" }}>
        {TABS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            className={`sc-btn ${tab === id ? "primary" : ""}`}
            onClick={() => setTab(id)}
          >
            <Icon size={14} /> {label}
          </button>
        ))}
      </div>

      {error && <p className="sc-error">{error}</p>}

      {tab === "memory" && (
        <>
          <Section
            title="Long-term memory"
            subtitle={`${memory.count || 0} note(s). The agent saves decisions and preferences here and recalls them in later sessions.`}
          >
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <input
                className="sc-field"
                style={{ flex: "2 1 320px" }}
                placeholder="Something the studio should remember…"
                value={noteText}
                onChange={(event) => setNoteText(event.target.value)}
                onKeyDown={(event) => { if (event.key === "Enter") saveNote(); }}
              />
              <input
                className="sc-field"
                style={{ flex: "1 1 140px" }}
                placeholder="tags: project, github"
                value={noteTags}
                onChange={(event) => setNoteTags(event.target.value)}
              />
              <button type="button" className="sc-btn primary" onClick={saveNote} disabled={busy === "note" || !noteText.trim()}>
                {busy === "note" ? <LoaderCircle size={14} className="progress-spinner" /> : <Plus size={14} />} Save
              </button>
            </div>
            <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
              <input
                className="sc-field"
                placeholder="Search the memory…"
                value={memoryQuery}
                onChange={(event) => setMemoryQuery(event.target.value)}
              />
              <button type="button" className="sc-btn" onClick={() => setMemoryQuery("")}><Search size={14} /> All</button>
            </div>
          </Section>

          {notes.map((note) => (
            <div key={note.id} className="sc-card" style={{ marginTop: 10 }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 10 }}>
                <b>{note.title}</b>
                <button
                  type="button"
                  className="sc-btn"
                  title="Forget this note"
                  onClick={() => act(`del-${note.id}`, async () => {
                    await deleteAgentMemory(note.id);
                    setNotes((previous) => previous.filter((entry) => entry.id !== note.id));
                  })}
                >
                  <Trash2 size={13} />
                </button>
              </div>
              <p className="sc-sub" style={{ whiteSpace: "pre-wrap", margin: "6px 0" }}>{note.text}</p>
              <div className="sc-chips" style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                <span className="sc-chip"><Star size={11} /> {note.importance}</span>
                {(note.tags || []).map((tag) => <span key={tag} className="sc-chip">{tag}</span>)}
                <span className="sc-chip">{note.source}</span>
              </div>
            </div>
          ))}
          {notes.length === 0 && <p className="sc-empty" style={{ marginTop: 12 }}>Nothing saved yet.</p>}
        </>
      )}

      {tab === "skills" && (
        <>
          <Section title="Skill playbooks" subtitle={`${overview?.skills?.count || 0} skills discovered under skills/. The agent lists them, matches your request and loads the full playbook itself.`}>
            <input
              className="sc-field"
              placeholder="What are you working on? (release, sleep, deep work…)"
              value={skillQuery}
              onChange={(event) => setSkillQuery(event.target.value)}
            />
          </Section>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))", gap: 10, marginTop: 10 }}>
            {(skills || []).map((skill) => (
              <button
                key={skill.slug}
                type="button"
                className="sc-card"
                style={{ textAlign: "left", cursor: "pointer" }}
                onClick={() => act(`skill-${skill.slug}`, async () => {
                  const data = await getAgentSkill(skill.slug);
                  setOpenSkill(data.skill);
                  return data;
                })}
              >
                <b>{skill.title}</b>
                <p className="sc-sub" style={{ margin: "6px 0" }}>{skill.description}</p>
                <div className="sc-chips" style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  {(skill.tags || []).map((tag) => <span key={tag} className="sc-chip">{tag}</span>)}
                </div>
              </button>
            ))}
          </div>
          {openSkill && (
            <div className="sc-card" style={{ marginTop: 12 }}>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <b>{openSkill.title}</b>
                <button type="button" className="sc-btn" onClick={() => setOpenSkill(null)}>Close</button>
              </div>
              <pre style={{ whiteSpace: "pre-wrap", fontSize: "0.8rem", marginTop: 8, maxHeight: 320, overflow: "auto" }}>{openSkill.body}</pre>
            </div>
          )}
        </>
      )}

      {tab === "connectors" && (
        <>
          <Section title="Add a connector" subtitle="GitHub, Telegram, Discord or any HTTP endpoint. Secrets stay on this stick and are never sent back to the browser.">
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <select
                className="sc-field"
                value={connectorType}
                onChange={(event) => { setConnectorType(event.target.value); setConnectorFields({}); }}
              >
                {(overview?.connectorTypes || []).map((type) => <option key={type.id} value={type.id}>{type.label}</option>)}
              </select>
              <input
                className="sc-field"
                placeholder={connectorTypeDef?.label || "Name"}
                value={connectorName}
                onChange={(event) => setConnectorName(event.target.value)}
              />
            </div>
            <p className="sc-sub" style={{ margin: "6px 0" }}>{connectorTypeDef?.description}</p>
            {(connectorTypeDef?.fields || []).map((field) => (
              <div key={field.key} style={{ marginTop: 8 }}>
                <label className="sc-sub">{field.label}{field.required ? " *" : ""}</label>
                <input
                  className="sc-field"
                  style={{ width: "100%" }}
                  type={field.secret ? "password" : "text"}
                  placeholder={field.hint || ""}
                  value={connectorFields[field.key] || ""}
                  onChange={(event) => setConnectorFields((previous) => ({ ...previous, [field.key]: event.target.value }))}
                />
              </div>
            ))}
            <button
              type="button"
              className="sc-btn primary"
              style={{ marginTop: 12 }}
              disabled={busy === "connector"}
              onClick={() => act("connector", () => saveAgentConnector({ type: connectorType, name: connectorName, config: connectorFields }), "Connector saved.")}
            >
              {busy === "connector" ? <LoaderCircle size={14} className="progress-spinner" /> : <Plus size={14} />} Save connector
            </button>
          </Section>

          {connectors.map((connector) => (
            <div key={connector.id} className="sc-card" style={{ marginTop: 10 }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 10, alignItems: "center" }}>
                <div style={{ minWidth: 0 }}>
                  <b>{connector.name}</b>
                  <p className="sc-sub" style={{ margin: "4px 0" }}>
                    {connector.type} · {Object.entries(connector.config || {}).map(([key, value]) => `${key}: ${value || "—"}`).join(" · ")}
                  </p>
                </div>
                <button
                  type="button"
                  className="sc-btn"
                  onClick={() => act(`delc-${connector.id}`, async () => {
                    await deleteAgentConnector(connector.id);
                  })}
                >
                  <Trash2 size={13} />
                </button>
              </div>
              <div style={{ display: "flex", gap: 8, marginTop: 8, flexWrap: "wrap" }}>
                <input
                  className="sc-field"
                  style={{ flex: "1 1 240px" }}
                  placeholder='Payload JSON, e.g. {"text":"hello"}'
                  value={runPayload}
                  onChange={(event) => setRunPayload(event.target.value)}
                />
                <button
                  type="button"
                  className="sc-btn"
                  onClick={() => act(`run-${connector.id}`, async () => {
                    let payload = {};
                    if (runPayload.trim()) {
                      try { payload = JSON.parse(runPayload); } catch (err) { throw new Error(`Invalid JSON: ${err.message}`); }
                    }
                    const action = connector.type === "github" ? "repo" : "send";
                    const result = await runAgentConnector(connector.id, action, payload);
                    await showAlert({ title: "Connector answered", message: JSON.stringify(result.result || result).slice(0, 900) });
                  })}
                >
                  <Play size={13} /> Test
                </button>
              </div>
            </div>
          ))}
          {connectors.length === 0 && <p className="sc-empty" style={{ marginTop: 12 }}>No connector yet. The agent can list them and call them once you add one.</p>}
        </>
      )}

      {tab === "remote" && (
        <>
          <Section title="Telegram remote" subtitle="Talk to Jarvis from your phone. Only chat ids you list are answered; every action still uses the agent permissions.">
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <input
                className="sc-field"
                type="password"
                placeholder="Bot token from @BotFather"
                value={telegramToken}
                onChange={(event) => setTelegramToken(event.target.value)}
              />
              <input
                className="sc-field"
                placeholder="Allowed chat ids, comma separated (e.g. 123456789)"
                value={telegramChats}
                onChange={(event) => setTelegramChats(event.target.value)}
              />
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button
                  type="button"
                  className="sc-btn primary"
                  disabled={busy === "tg"}
                  onClick={() => act("tg", () => startTelegramRemote(telegramToken, telegramChats), "Bot started. Send /start from an allowed chat.")}
                >
                  {busy === "tg" ? <LoaderCircle size={14} className="progress-spinner" /> : <Smartphone size={14} />} Start bot
                </button>
                <button type="button" className="sc-btn" disabled={busy === "tg"} onClick={() => act("tg", () => testTelegramRemote(), "Test message sent.")}>
                  <Send size={14} /> Test message
                </button>
                <button type="button" className="sc-btn" disabled={busy === "tg"} onClick={() => act("tg", () => stopTelegramRemote(), "Bot stopped.")}>
                  Stop
                </button>
              </div>
            </div>
          </Section>
          <div className="sc-card" style={{ marginTop: 10 }}>
            <div className="sc-chips" style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <span className={`sc-chip ${telegram.running ? "ok" : ""}`}>{telegram.running ? "Running" : "Stopped"}</span>
              <span className="sc-chip">Received: {telegram.received || 0}</span>
              <span className="sc-chip">Answered: {telegram.answered || 0}</span>
              <span className="sc-chip">Rejected: {telegram.rejected || 0}</span>
              {telegram.allowedChats ? <span className="sc-chip">{telegram.allowedChats} allowed chat(s)</span> : null}
            </div>
            {telegram.lastError && <p className="sc-error" style={{ marginTop: 8 }}>{telegram.lastError}</p>}
          </div>
        </>
      )}

      {tab === "cluster" && (
        <>
          <Section
            title="Link a device"
            subtitle="Generate a code here, enter it on the phone, Mac or PC (Android app, or the studio on another machine). It expires after 10 minutes and works once."
          >
            <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
              <button type="button" className="sc-btn primary" disabled={busy === "pair"} onClick={() => act("pair", async () => {
                const result = await createPairingCode();
                setPairing(result);
              })}>
                {busy === "pair" ? <LoaderCircle size={14} className="progress-spinner" /> : <Smartphone size={14} />} Generate pairing code
              </button>
              {pairing && (
                <div className="sc-chips" style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <span className="sc-chip"><b>{pairing.code}</b></span>
                  {(pairing.urls || []).map((url) => <span key={url} className="sc-chip">{url}</span>)}
                </div>
              )}
            </div>
            {(devices || []).length > 0 && (
              <div style={{ marginTop: 10 }}>
                {devices.map((device) => (
                  <div key={device.id} className="sc-row">
                    <div className="sc-row-main">
                      <div className="sc-row-title">{device.name} · {device.platform}</div>
                      <div className="sc-row-meta"><span>joined {new Date(device.joinedAt).toLocaleString()}</span></div>
                    </div>
                    <button type="button" className="sc-btn" onClick={() => act("unlink-" + device.id, async () => {
                      const result = await removeLinkedDevice(device.id);
                      setDevices(result.devices || []);
                    })}>
                      <Trash2 size={13} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </Section>
          <Section
            title="GPU cluster"
            subtitle={(cluster.summary?.nodes || 0) + " node(s), " + (cluster.summary?.online || 0) + " online. Any llama.cpp, Ollama, LM Studio or vLLM server on your network becomes extra VRAM."}
            actions={(
              <button type="button" className="sc-btn" disabled={busy === "probe"} onClick={() => act("probe", async () => setCluster(await probeCluster()), "Nodes probed.")}>
                {busy === "probe" ? <LoaderCircle size={14} className="progress-spinner" /> : <Network size={14} />} Probe all
              </button>
            )}
          >
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(180px, 1fr))", gap: 8 }}>
              <input className="sc-field" placeholder="Name (Studio PC)" value={nodeForm.name} onChange={(event) => setNodeForm({ ...nodeForm, name: event.target.value })} />
              <input className="sc-field" placeholder="http://192.168.1.30:8080" value={nodeForm.baseUrl} onChange={(event) => setNodeForm({ ...nodeForm, baseUrl: event.target.value })} />
              <input className="sc-field" placeholder="Model id (optional)" value={nodeForm.model} onChange={(event) => setNodeForm({ ...nodeForm, model: event.target.value })} />
              <input className="sc-field" type="password" placeholder="API key (optional)" value={nodeForm.apiKey} onChange={(event) => setNodeForm({ ...nodeForm, apiKey: event.target.value })} />
            </div>
            <button
              type="button"
              className="sc-btn primary"
              style={{ marginTop: 10 }}
              disabled={busy === "node" || !nodeForm.baseUrl.trim()}
              onClick={() => act("node", async () => {
                const saved = await saveClusterNode(nodeForm);
                setCluster(await getCluster());
                setNodeForm({ name: "", baseUrl: "", model: "", apiKey: "" });
                return saved;
              }, "Node saved and probed.")}
            >
              {busy === "node" ? <LoaderCircle size={14} className="progress-spinner" /> : <Plus size={14} />} Add node
            </button>
          </Section>

          {(cluster.nodes || []).map((node) => {
            const health = cluster.health?.[node.id] || {};
            const nodeLabel = node.baseUrl + (node.model ? " - " + node.model : "");
            const chipClass = "sc-chip" + (health.online ? " ok" : "");
            const statusLabel = health.online ? "Online" : "Offline";
            const deleteKey = "deln-" + node.id;
            return (
              <div key={node.id} className="sc-card" style={{ marginTop: 10 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
                  <div style={{ minWidth: 0 }}>
                    <b>{node.name}</b>
                    <p className="sc-sub" style={{ margin: "4px 0", overflowWrap: "anywhere" }}>{nodeLabel}</p>
                    <div className="sc-chips" style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                      <span className={chipClass}>{statusLabel}</span>
                      {health.latencyMs != null && <span className="sc-chip">{health.latencyMs + " ms"}</span>}
                      {(health.models || []).slice(0, 3).map((model) => <span key={model} className="sc-chip">{model}</span>)}
                      {health.error && <span className="sc-chip">{health.error}</span>}
                    </div>
                  </div>
                  <button type="button" className="sc-btn" onClick={() => act(deleteKey, async () => {
                    await deleteClusterNode(node.id);
                    setCluster(await getCluster());
                  })}>
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
            );
          })}

          <Section title="Remote completion" subtitle="Sends a prompt to the least busy node and shows the answer — a quick way to check that a machine serves your model.">
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <input className="sc-field" style={{ flex: "1 1 320px" }} placeholder="Ask the cluster…" value={clusterPrompt} onChange={(event) => setClusterPrompt(event.target.value)} />
              <button type="button" className="sc-btn primary" disabled={busy === "chat" || !clusterPrompt.trim()} onClick={() => act("chat", async () => {
                const result = await chatOnCluster(clusterPrompt);
                const info = result.result || {};
                setClusterReply(String(info.text || "") + "\n- " + String(info.node || "") + " - " + String(info.latencyMs || 0) + " ms");
              })}>
                {busy === "chat" ? <LoaderCircle size={14} className="progress-spinner" /> : <Send size={14} />} Send
              </button>
            </div>
            {clusterReply && <pre style={{ whiteSpace: "pre-wrap", fontSize: "0.8rem", marginTop: 10 }}>{clusterReply}</pre>}
          </Section>

          <Section
            title="Desktop control"
            subtitle={overview?.desktop?.available
              ? "This machine can drive the mouse and keyboard (" + ((overview.desktop.tools || []).join(", ") || "system tools") + "). The agent's computer tool uses the shell.run permission."
              : "No desktop tool detected on this machine - install xdotool and scrot (Linux), or use Windows/macOS."}
          >
            <div className="sc-chips" style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <span className={`sc-chip ${overview?.desktop?.available ? "ok" : ""}`}><Monitor size={11} /> {overview?.desktop?.platform || "unknown"}</span>
              <span className="sc-chip"><Mouse size={11} /> mouse: {overview?.desktop?.mouse ? "yes" : "no"}</span>
              <span className="sc-chip">keyboard: {overview?.desktop?.keyboard ? "yes" : "no"}</span>
              <span className="sc-chip">screenshot: {overview?.desktop?.screenshot ? "yes" : "no"}</span>
            </div>
            <button type="button" className="sc-btn" style={{ marginTop: 10 }} disabled={busy === "shot"} onClick={() => act("shot", async () => {
              const result = await runDesktopAction("screenshot");
              await showAlert({ title: "Screenshot saved", message: result.result?.path || "Saved." });
            })}>
              {busy === "shot" ? <LoaderCircle size={14} className="progress-spinner" /> : <Monitor size={14} />} Take a screenshot
            </button>
          </Section>
        </>
      )}

      {tab === "autonomy" && (
        <>
          <Section title="Long-horizon budget" subtitle="How long the agent may keep going on one goal before it stops. Every extra round is another model call.">
            <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
              <label className="sc-sub">Max steps
                <input className="sc-field" type="number" min="1" max="50" value={maxSteps}
                  onChange={(event) => setMaxSteps(Number(event.target.value))} />
              </label>
              <label className="sc-sub">Max minutes
                <input className="sc-field" type="number" min="1" max="480" value={maxMinutes}
                  onChange={(event) => setMaxMinutes(Number(event.target.value))} />
              </label>
              <button type="button" className="sc-btn primary" style={{ alignSelf: "flex-end" }}
                onClick={() => act("autonomy", () => saveStudioPrefs({ autonomy: { maxSteps, maxMinutes } }), "Autonomy budget saved.")}>
                Save
              </button>
            </div>
          </Section>
          <Section title="Planner preview" subtitle="What the run loop would send next for this goal — the same decision the API returns.">
            <input className="sc-field" style={{ width: "100%" }} value={goal} onChange={(event) => setGoal(event.target.value)} />
            <textarea className="sc-field" style={{ width: "100%", minHeight: 70, marginTop: 8 }} value={lastOutput} onChange={(event) => setLastOutput(event.target.value)} />
            <button type="button" className="sc-btn" style={{ marginTop: 8 }}
              onClick={() => act("plan", async () => {
                const result = await getAutonomyDecision({ goal, step: 0, maxSteps, maxMinutes, lastOutput });
                setDecision(result.decision);
              })}>
              <Timer size={14} /> Preview next round
            </button>
            {decision && (
              <div style={{ marginTop: 12 }}>
                <div className="sc-chips" style={{ display: "flex", gap: 8 }}>
                  <span className={`sc-chip ${decision.continue ? "ok" : ""}`}>{decision.continue ? "Continue" : "Stop"}</span>
                  <span className="sc-chip">{decision.reason}</span>
                </div>
                {decision.prompt && <pre style={{ whiteSpace: "pre-wrap", fontSize: "0.78rem", marginTop: 8 }}>{decision.prompt}</pre>}
              </div>
            )}
          </Section>
        </>
      )}

      {tab === "transfer" && (
        <>
          <Section title="Move or copy to another USB stick" subtitle="Copy keeps the source untouched. Move deletes the data and model folders here — only after the copy verified as complete. Built-in skills are never deleted.">
            <input
              className="sc-field"
              style={{ width: "100%" }}
              placeholder="Destination folder, e.g. E:\Studio or /media/usb/Studio"
              value={target}
              onChange={(event) => setTarget(event.target.value)}
            />
            <div style={{ display: "flex", gap: 16, marginTop: 10, flexWrap: "wrap" }}>
              <label className="sc-sub"><input type="radio" checked={mode === "copy"} onChange={() => setMode("copy")} /> Copy</label>
              <label className="sc-sub"><input type="radio" checked={mode === "move"} onChange={() => setMode("move")} /> Move</label>
              {["data", "skills", "models"].map((scope) => (
                <label key={scope} className="sc-sub">
                  <input
                    type="checkbox"
                    checked={scopes.includes(scope)}
                    onChange={() => setScopes((previous) => (previous.includes(scope) ? previous.filter((entry) => entry !== scope) : [...previous, scope]))}
                  /> {scope}
                </label>
              ))}
            </div>
            <button
              type="button"
              className="sc-btn primary"
              style={{ marginTop: 12 }}
              disabled={busy === "transfer" || !target.trim()}
              onClick={() => act("transfer", async () => {
                const result = await startStudioTransfer(target, scopes, mode);
                await showAlert({ title: "Transfer started", message: `${mode === "move" ? "Moving" : "Copying"} ${result.plan?.files || 0} files. Progress is shown in the Control Center.` });
              })}
            >
              {busy === "transfer" ? <LoaderCircle size={14} className="progress-spinner" /> : <ArrowLeftRight size={14} />} Start {mode}
            </button>
          </Section>
        </>
      )}

      <Section title="API keys" subtitle="Optional cloud providers. Keys are stored locally, applied to the server environment, and never shown again.">
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))", gap: 8 }}>
          {API_KEY_FIELDS.map(([id, label]) => {
            const isSet = Boolean((overview?.apiKeys || {})[id]);
            const removed = !isSet && removedApiKeys.includes(id);
            return (
              <div key={id} className="sc-key-field">
                <label className="sc-sub">
                  <span className="sc-key-field-head">
                    <span>{label} {isSet ? "· set" : ""}</span>
                    {removed && <span className="sc-key-removed" role="status">{tr("Key removed")}</span>}
                  </span>
                  <input
                    className="sc-field"
                    style={{ width: "100%" }}
                    type="password"
                    placeholder={isSet ? "•••• set" : "sk-…"}
                    value={apiKeys[id] || ""}
                    onChange={(event) => setApiKeys((previous) => ({ ...previous, [id]: event.target.value }))}
                  />
                </label>
                {isSet && (
                  <button
                    type="button"
                    className="sc-btn sc-key-remove"
                    onClick={() => removeApiKey(id)}
                    disabled={busy === `key-${id}`}
                    title={`${tr("Remove key")} ${label}`}
                    aria-label={`${tr("Remove key")} ${label}`}
                  >
                    {busy === `key-${id}` ? <LoaderCircle size={13} className="progress-spinner" /> : <Trash2 size={13} />} {tr("Remove")}
                  </button>
                )}
              </div>
            );
          })}
        </div>
        <button
          type="button"
          className="sc-btn primary"
          style={{ marginTop: 10 }}
          onClick={saveApiKeys}
          disabled={busy === "keys"}
        >
          <KeyRound size={14} /> Save keys
        </button>
      </Section>
    </div>
  );
}
