/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

import React, { memo, useState, useEffect, useCallback } from "react";
import { tr, useLanguage } from "../i18n";
import { Puzzle, Save, RefreshCw, AlertTriangle, Plus, Music, Globe2, Video, Sparkles, Wifi, Bot, Mic, Palette, MonitorSmartphone, Link2, Image as ImageIcon, Wand2, Film, AudioLines, MessageSquareText, BrainCircuit, Search, TerminalSquare, FolderDown, Cpu, Apple, Volume2, Languages, Archive, History, MessageSquarePlus, FileAudio, TvMinimalPlay, Zap, PlugZap, ListChecks, Play, PackagePlus } from "lucide-react";
import { getPlugins, savePlugins, runExternalPlugin, scaffoldPlugin, installPlugin, runPluginAction } from "../services/api";

const PLUGIN_ICONS = {
  // Generation
  uncensoredLibrary: Sparkles,
  imageGeneration: ImageIcon,
  img2img: Wand2,
  videoGeneration: Video,
  gifFrames: Film,
  musicGeneration: Music,
  ttsSpeech: AudioLines,
  // Conversation & Agents
  textChat: MessageSquareText,
  deepThink: BrainCircuit,
  webSearch: Globe2,
  voiceChat: Mic,
  agents: Bot,
  agentTasks: TerminalSquare,
  agentOneClick: Zap,
  serverConnect: PlugZap,
  // Internet & Models
  externalApis: Link2,
  hfImport: Link2,
  hfSearch: Search,
  modelDownloader: FolderDown,
  batchDownloader: ListChecks,
  // Hardware & Backends
  openvino: Cpu,
  coreml: Apple,
  lanAccess: Wifi,
  systemVoices: Volume2,
  speechRecognition: FileAudio,
  // Interface & UX
  appearance: Palette,
  multiLanguage: Languages,
  desktopLauncher: MonitorSmartphone,
  backup: Archive,
  modelHistory: History,
  chatHistory: MessageSquarePlus,
  speechHistory: FileAudio,
  ttsHistory: AudioLines,
  videoHistory: TvMinimalPlay,
};

const CATEGORY_ORDER = ["Generation", "Conversation & Agents", "Internet & Models", "Hardware & Backends", "Interface & UX", "External Plugins"];

const CATEGORY_DESCRIPTIONS = {
  "Generation": "Create images, videos, GIFs and speech with local models.",
  "Conversation & Agents": "Chat, reason, search the web and run coding agents.",
  "Internet & Models": "Import, search and download models from the internet.",
  "Hardware & Backends": "Acceleration, device access and speech recognition.",
  "Interface & UX": "Themes, history, backups and desktop integration.",
};

function Plugins({ showAlert = async () => {}, onPluginsChange = null }) {
  useLanguage();
  const [plugins, setPlugins] = useState(null);
  const [busy, setBusy] = useState(false);
  const [isLocalMode, setIsLocalMode] = useState(false);
  const [runningPlugin, setRunningPlugin] = useState(null);
  const [pluginOutputs, setPluginOutputs] = useState({});
  const [errors, setErrors] = useState([]);
  const [payloads, setPayloads] = useState({});
  const [scaffold, setScaffold] = useState({ key: "", label: "", description: "" });
  const [creating, setCreating] = useState(false);
  const [installSource, setInstallSource] = useState("");
  const [installing, setInstalling] = useState(false);
  const [installNotes, setInstallNotes] = useState("");

  useEffect(() => {
    const isTauriDesktop = typeof window !== "undefined" && window.__TAURI_INTERNALS__ !== undefined;
    setIsLocalMode(!isTauriDesktop);
  }, []);

  const refresh = useCallback(async () => {
    setBusy(true);
    try {
      const res = await getPlugins();
      setPlugins(res.plugins || {});
      setErrors(Array.isArray(res.errors) ? res.errors : []);
    } catch (err) {
      console.warn("Could not load plugins:", err.message);
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    if (isLocalMode) refresh();
  }, [isLocalMode, refresh]);

  const toggle = (key) => {
    setPlugins((prev) => {
      if (!prev || !prev[key]) return prev;
      return { ...prev, [key]: { ...prev[key], enabled: !prev[key].enabled } };
    });
  };

  const handleSave = async () => {
    setBusy(true);
    try {
      const res = await savePlugins(plugins);
      const next = res.plugins || plugins;
      setPlugins(next);
      if (onPluginsChange) onPluginsChange(next);
      showAlert({ title: "Plugins Saved", message: "Plugins saved on your drive (app/config/plugins.json). Built-in features always stay on." });
    } catch (err) {
      showAlert({ title: "Save Failed", message: err.message || String(err), danger: true });
    } finally {
      setBusy(false);
    }
  };

  const handleRun = async (key) => {
    if (runningPlugin) return;
    let payload = { requestedBy: "plugins-tab" };
    const raw = String(payloads[key] || "").trim();
    if (raw) {
      try {
        payload = JSON.parse(raw);
      } catch (err) {
        setPluginOutputs((prev) => ({ ...prev, [key]: { error: `Payload is not valid JSON: ${err.message}` } }));
        return;
      }
    }
    setRunningPlugin(key);
    try {
      const started = Date.now();
      const res = await runExternalPlugin(key, payload);
      const result = res.result || { output: res.output };
      setPluginOutputs((prev) => ({ ...prev, [key]: { ...result, _ms: Date.now() - started } }));
    } catch (err) {
      setPluginOutputs((prev) => ({ ...prev, [key]: { error: err.message || String(err) } }));
    } finally {
      setRunningPlugin(null);
    }
  };

  const handleInstall = async () => {
    const source = installSource.trim();
    if (!source) return;
    setInstalling(true);
    setInstallNotes("");
    try {
      const res = await installPlugin(source);
      const next = res.plugins || plugins;
      setPlugins(next);
      setErrors(Array.isArray(res.errors) ? res.errors : []);
      setInstallSource("");
      setInstallNotes(`Installed into ${res.plan?.target || "plugins/"}. ${(res.plan?.notes || []).join(" ")}`);
      showAlert({ title: "Plugin installed", message: `${res.plan?.source?.kind || "plugin"} → ${res.plan?.target || "plugins/"}. Reload the list with Refresh if it does not appear yet.` });
    } catch (err) {
      setInstallNotes(err.message || String(err));
      showAlert({ title: "Install failed", message: err.message || String(err), danger: true });
    } finally {
      setInstalling(false);
    }
  };

  const handleAction = async (key, action) => {
    if (runningPlugin) return;
    let payload = { requestedBy: "plugins-tab", action: action.id };
    const raw = String(payloads[key] || "").trim();
    if (raw) {
      try { payload = JSON.parse(raw); } catch (err) {
        setPluginOutputs((prev) => ({ ...prev, [key]: { error: `Payload is not valid JSON: ${err.message}` } }));
        return;
      }
    }
    setRunningPlugin(`${key}:${action.id}`);
    try {
      const started = Date.now();
      const res = await runPluginAction(key, action.id, payload);
      setPluginOutputs((prev) => ({ ...prev, [key]: { action: action.id, exitCode: res.exitCode, stdout: res.stdout, stderr: res.stderr, json: res.json, error: res.ok ? undefined : res.error || `Exited with code ${res.exitCode}`, _ms: Date.now() - started } }));
    } catch (err) {
      setPluginOutputs((prev) => ({ ...prev, [key]: { error: err.message || String(err) } }));
    } finally {
      setRunningPlugin(null);
    }
  };

  const handleScaffold = async () => {
    if (!scaffold.label.trim() && !scaffold.key.trim()) return;
    setCreating(true);
    try {
      const res = await scaffoldPlugin({
        key: scaffold.key.trim() || scaffold.label.trim(),
        label: scaffold.label.trim() || scaffold.key.trim(),
        description: scaffold.description.trim(),
      });
      setScaffold({ key: "", label: "", description: "" });
      const next = res.plugins || plugins;
      setPlugins(next);
      setErrors(Array.isArray(res.errors) ? res.errors : []);
      showAlert({ title: "Plugin created", message: `plugins/${res.created?.folder || "?"}/ is ready — it has plugin.json, run.cjs and README.md. Press Run to try it.` });
    } catch (err) {
      showAlert({ title: "Could not create plugin", message: err.message || String(err), danger: true });
    } finally {
      setCreating(false);
    }
  };

  if (!isLocalMode) {
    return (
      <div style={{ padding: 24 }}>
        <div className="m3-card">Plugins require the local server. Launch the studio via windows.bat / linux.sh / mac.sh.</div>
      </div>
    );
  }

  return (
    <div style={{ padding: 24, display: "flex", flexDirection: "column", gap: 16, overflowY: "auto" }}>
      <div className="m3-card" style={{ margin: 0 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 12 }}>
          <Puzzle size={22} />
          <h2 style={{ fontWeight: 700, margin: 0, flex: 1 }}>{tr("Plugins")}</h2>
          <button className="m3-btn m3-btn-outlined" onClick={refresh} disabled={busy} style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <RefreshCw size={15} className={busy ? "progress-spinner" : ""} /> Refresh
          </button>
          <button className="m3-btn m3-btn-filled" onClick={handleSave} disabled={busy || !plugins} style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <Save size={15} /> {tr("Save Changes")}
          </button>
        </div>

        <div style={{ fontSize: "0.75rem", color: "var(--md-sys-color-on-surface-variant)", background: "rgba(98,0,238,0.06)", border: "1px solid var(--md-sys-color-outline-variant)", borderRadius: "var(--md-shape-corner-medium)", padding: "10px 12px" }}>
          Built-in features (image, chat, voice, video, model library…) are <b>core</b> and always on — they are intentionally hidden here.<br />
          This tab only shows <b>real external plugins</b> from the <code>plugins/</code> folder. Add yours with a <code>plugin.json</code> (+ optional <code>run.cjs</code>).
        </div>

        {errors.length > 0 && (
          <div style={{ marginTop: 10, padding: "10px 12px", borderRadius: "var(--md-shape-corner-medium)", background: "var(--md-sys-color-error-container)", color: "var(--md-sys-color-on-error-container)", fontSize: "0.75rem", display: "flex", flexDirection: "column", gap: 4 }}>
            <span style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 700 }}>
              <AlertTriangle size={15} /> {errors.length} plugin folder{errors.length > 1 ? "s" : ""} could not be loaded
            </span>
            {errors.map((entry) => (
              <code key={entry.folder} style={{ fontSize: "0.72rem" }}>plugins/{entry.folder}: {entry.error}</code>
            ))}
          </div>
        )}

        <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 12, padding: 12, borderRadius: "var(--md-shape-corner-medium)", border: "1px dashed var(--md-sys-color-outline)" }}>
          <span style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 700, fontSize: "0.8rem" }}>
            <Globe2 size={15} /> Install a plugin from the internet
          </span>
          <span style={{ fontSize: "0.72rem", color: "var(--md-sys-color-on-surface-variant)" }}>
            Paste a git repository URL (it must contain a <code>plugin.json</code> at its root) or an npm package. The studio clones it into
            <code> plugins/</code> and it appears below with its actions.
          </span>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <input
              className="m3-input"
              value={installSource}
              onChange={(event) => setInstallSource(event.target.value)}
              onKeyDown={(event) => { if (event.key === "Enter") handleInstall(); }}
              placeholder="https://github.com/user/studio-plugin  or  npm:my-studio-plugin"
              style={{ flex: "1 1 320px" }}
            />
            <button className="m3-btn m3-btn-filled" onClick={handleInstall} disabled={installing || !installSource.trim()} style={{ display: "flex", gap: 6, alignItems: "center" }}>
              {installing ? <RefreshCw size={15} className="progress-spinner" /> : <PackagePlus size={15} />}
              {installing ? "Installing…" : "Install"}
            </button>
          </div>
          {installNotes && <span style={{ fontSize: "0.72rem", color: "var(--md-sys-color-on-surface-variant)", wordBreak: "break-word" }}>{installNotes}</span>}
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 10, marginTop: 12 }}>
          {plugins && CATEGORY_ORDER.map((cat) => {
            // Built-in (core) features are always installed and always on — they
            // are hidden here on purpose. Only real, toggleable external plugins
            // from the plugins/ folder are shown in this tab.
            const toggleable = Object.entries(plugins).filter(([, p]) => (p.category || "Interface & UX") === cat && p.core === false);
            if (toggleable.length === 0) return null;
            const isExternal = cat === "External Plugins";
            return (
              <div key={cat} style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                <div style={{ display: "flex", flexDirection: "column", gap: 2, padding: "4px 2px" }}>
                  <span style={{ fontWeight: 700, fontSize: "0.8rem", textTransform: "uppercase", letterSpacing: "0.04em", color: "var(--md-sys-color-primary)", display: "flex", alignItems: "center", gap: 6 }}>
                    {isExternal && <PackagePlus size={15} />}
                    {cat}
                  </span>
                  <span style={{ fontSize: "0.72rem", color: "var(--md-sys-color-outline)" }}>
                    {isExternal
                      ? "Third-party plugins from the plugins/ folder — optional and toggleable."
                      : `${CATEGORY_DESCRIPTIONS[cat] || ""} These are core studio features — always installed and always on.`}
                  </span>
                </div>
                {toggleable.map(([key, plugin]) => {
                  const Icon = PLUGIN_ICONS[key] || PackagePlus;
                  const output = pluginOutputs[key];
                  return (
                    <div key={key} style={{ display: "flex", flexDirection: "column", gap: 6, padding: "12px 14px", borderRadius: "var(--md-shape-corner-medium)", background: "var(--md-sys-color-surface-variant)", border: "1px solid var(--md-sys-color-outline-variant)" }}>
                      <div style={{ display: "flex", alignItems: "flex-start", gap: 12 }}>
                        <Icon size={20} style={{ marginTop: 2, color: "var(--md-sys-color-primary)" }} />
                        <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 2 }}>
                          <span style={{ fontWeight: 600, fontSize: "0.84rem" }}>{plugin.label}</span>
                          <span style={{ fontSize: "0.74rem", color: "var(--md-sys-color-on-surface-variant)" }}>{plugin.description}</span>
                          <span style={{ fontSize: "0.68rem", color: "var(--md-sys-color-outline)" }}>
                            v{plugin.version}{plugin.folder ? ` · plugins/${plugin.folder}` : ""}{plugin.author ? ` · ${plugin.author}` : ""}{plugin.hasScript === false ? " · no run.cjs" : ""}
                          </span>
                        </div>
                        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                          {plugin.script && (
                            <button className="m3-btn m3-btn-tonal" onClick={() => handleRun(key)} disabled={runningPlugin !== null} style={{ display: "flex", gap: 6, alignItems: "center", height: 32, fontSize: "0.75rem" }}>
                              {runningPlugin === key ? <RefreshCw size={14} className="progress-spinner" /> : <Play size={14} />}
                              {runningPlugin === key ? "Running…" : "Run"}
                            </button>
                          )}
                          {(plugin.actions || [])
                            .filter((action) => !(action.id === "run" && plugin.script))
                            .map((action) => (
                              <button
                                key={action.id}
                                className="m3-btn m3-btn-outlined"
                                onClick={() => handleAction(key, action)}
                                disabled={runningPlugin !== null || plugin.enabled === false}
                                title={action.description || action.command || `Run ${action.label}`}
                                style={{ display: "flex", gap: 5, alignItems: "center", height: 32, fontSize: "0.73rem" }}
                              >
                                {runningPlugin === `${key}:${action.id}` ? <RefreshCw size={13} className="progress-spinner" /> : <Zap size={13} />}
                                {action.label}
                              </button>
                            ))}
                          <label style={{ display: "flex", alignItems: "center", gap: 6, cursor: "pointer", fontSize: "0.78rem" }}>
                            <input type="checkbox" checked={plugin.enabled} onChange={() => toggle(key)} style={{ width: 17, height: 17, accentColor: "var(--md-sys-color-primary)" }} />
                            {plugin.enabled ? "Enabled" : "Disabled"}
                          </label>
                        </div>
                      </div>
                      {plugin.hasScript && (
                        <div style={{ display: "flex", gap: 8, alignItems: "flex-start" }}>
                          <textarea
                            value={payloads[key] || ""}
                            onChange={(event) => setPayloads((prev) => ({ ...prev, [key]: event.target.value }))}
                            placeholder='Optional JSON payload, e.g. {"query":"hello"}'
                            rows={2}
                            style={{ flex: 1, fontFamily: "monospace", fontSize: "0.72rem", padding: "6px 8px", borderRadius: 8, border: "1px solid var(--md-sys-color-outline-variant)", background: "var(--md-sys-color-surface)", color: "inherit", resize: "vertical" }}
                          />
                        </div>
                      )}
                      {output && (
                        <pre style={{ margin: 0, padding: "8px 10px", borderRadius: 8, background: "var(--md-sys-color-surface)", fontSize: "0.72rem", whiteSpace: "pre-wrap", wordBreak: "break-word", maxHeight: 160, overflow: "auto" , color: "var(--md-sys-color-on-surface)" }}>
                          {output.error ? `⚠ ${output.error}` : JSON.stringify(output, null, 2)}
                        </pre>
                      )}
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>

      <div className="m3-card" style={{ margin: 0 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
          <Plus size={18} />
          <strong style={{ fontSize: "0.86rem" }}>Create a plugin</strong>
          <span style={{ fontSize: "0.73rem", color: "var(--md-sys-color-outline)" }}>Writes plugins/&lt;key&gt;/plugin.json, run.cjs and README.md — no restart needed.</span>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <input
            className="m3-input"
            value={scaffold.key}
            onChange={(event) => setScaffold({ ...scaffold, key: event.target.value })}
            placeholder="key (my-plugin)"
            style={{ flex: "1 1 160px" }}
          />
          <input
            className="m3-input"
            value={scaffold.label}
            onChange={(event) => setScaffold({ ...scaffold, label: event.target.value })}
            placeholder="Display name"
            style={{ flex: "1 1 180px" }}
          />
          <input
            className="m3-input"
            value={scaffold.description}
            onChange={(event) => setScaffold({ ...scaffold, description: event.target.value })}
            placeholder="What it does"
            style={{ flex: "2 1 260px" }}
          />
          <button
            className="m3-btn m3-btn-filled"
            onClick={handleScaffold}
            disabled={creating || (!scaffold.key.trim() && !scaffold.label.trim())}
            style={{ display: "flex", gap: 6, alignItems: "center" }}
          >
            {creating ? <RefreshCw size={15} className="progress-spinner" /> : <Plus size={15} />}
            {creating ? "Creating…" : "Create plugin"}
          </button>
        </div>
      </div>

      <div style={{ fontSize: "0.72rem", color: "var(--md-sys-color-outline)" }}>
        <b>Note:</b> Every built-in feature is a <b>core</b> capability of the studio — image/text/voice generation, chat, model downloads, history… they are always installed and cannot be turned off, so they don't clutter this tab.<br />
        The listed plugins are real external plugins from the <code>plugins/</code> folder (see plugins/README.md). Their on/off state is saved to app/config/plugins.json. Phone access is off by default; turn it on in Settings → Phone & Network Access to get the URL and a 6-digit code.
      </div>
    </div>
  );
}

export default memo(Plugins);
