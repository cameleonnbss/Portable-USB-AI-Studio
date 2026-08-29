/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

import React, { memo, useState, useEffect, useCallback } from "react";
import { Puzzle, Save, RefreshCw, Globe2, Video, Sparkles, Wifi, Bot, Mic, Palette, MonitorSmartphone, Link2, Image as ImageIcon, Wand2, Film, AudioLines, MessageSquareText, BrainCircuit, Search, TerminalSquare, FolderDown, Cpu, Apple, Volume2, Languages, Archive, History, MessageSquarePlus, FileAudio, TvMinimalPlay, Zap, PlugZap, ListChecks, Play, PackagePlus } from "lucide-react";
import { getPlugins, savePlugins, runExternalPlugin } from "../services/api";

const PLUGIN_ICONS = {
  // Generation
  uncensoredLibrary: Sparkles,
  imageGeneration: ImageIcon,
  img2img: Wand2,
  videoGeneration: Video,
  gifFrames: Film,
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
  const [plugins, setPlugins] = useState(null);
  const [busy, setBusy] = useState(false);
  const [isLocalMode, setIsLocalMode] = useState(false);
  const [runningPlugin, setRunningPlugin] = useState(null);
  const [pluginOutputs, setPluginOutputs] = useState({});

  useEffect(() => {
    const isTauriDesktop = typeof window !== "undefined" && window.__TAURI_INTERNALS__ !== undefined;
    setIsLocalMode(!isTauriDesktop);
  }, []);

  const refresh = useCallback(async () => {
    setBusy(true);
    try {
      const res = await getPlugins();
      setPlugins(res.plugins || {});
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
    setRunningPlugin(key);
    try {
      const res = await runExternalPlugin(key, { requestedBy: "plugins-tab" });
      setPluginOutputs((prev) => ({ ...prev, [key]: res.result || { output: res.output } }));
    } catch (err) {
      setPluginOutputs((prev) => ({ ...prev, [key]: { error: err.message || String(err) } }));
    } finally {
      setRunningPlugin(null);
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
          <h2 style={{ fontWeight: 700, margin: 0, flex: 1 }}>Plugins</h2>
          <button className="m3-btn m3-btn-outlined" onClick={refresh} disabled={busy} style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <RefreshCw size={15} className={busy ? "progress-spinner" : ""} /> Refresh
          </button>
          <button className="m3-btn m3-btn-filled" onClick={handleSave} disabled={busy || !plugins} style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <Save size={15} /> Save Changes
          </button>
        </div>

        <div style={{ fontSize: "0.75rem", color: "var(--md-sys-color-on-surface-variant)", background: "rgba(98,0,238,0.06)", border: "1px solid var(--md-sys-color-outline-variant)", borderRadius: "var(--md-shape-corner-medium)", padding: "10px 12px" }}>
          Built-in features (image, chat, voice, video, model library…) are <b>core</b> and always on — they are intentionally hidden here.<br />
          This tab only shows <b>real external plugins</b> from the <code>plugins/</code> folder. Add yours with a <code>plugin.json</code> (+ optional <code>run.cjs</code>).
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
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
                          {plugin.version && <span style={{ fontSize: "0.68rem", color: "var(--md-sys-color-outline)" }}>v{plugin.version}</span>}
                        </div>
                        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                          {plugin.script && (
                            <button className="m3-btn m3-btn-tonal" onClick={() => handleRun(key)} disabled={runningPlugin !== null} style={{ display: "flex", gap: 6, alignItems: "center", height: 32, fontSize: "0.75rem" }}>
                              {runningPlugin === key ? <RefreshCw size={14} className="progress-spinner" /> : <Play size={14} />}
                              {runningPlugin === key ? "Running…" : "Run"}
                            </button>
                          )}
                          <label style={{ display: "flex", alignItems: "center", gap: 6, cursor: "pointer", fontSize: "0.78rem" }}>
                            <input type="checkbox" checked={plugin.enabled} onChange={() => toggle(key)} style={{ width: 17, height: 17, accentColor: "var(--md-sys-color-primary)" }} />
                            {plugin.enabled ? "Enabled" : "Disabled"}
                          </label>
                        </div>
                      </div>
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

      <div style={{ fontSize: "0.72rem", color: "var(--md-sys-color-outline)" }}>
        <b>Note:</b> Every built-in feature is a <b>core</b> capability of the studio — image/text/voice generation, chat, model downloads, history… they are always installed and cannot be turned off, so they don't clutter this tab.<br />
        The listed plugins are real external plugins from the <code>plugins/</code> folder (see plugins/README.md). Their on/off state is saved to app/config/plugins.json. LAN access is always served on 0.0.0.0 — check the launch terminal for your network URL.
      </div>
    </div>
  );
}

export default memo(Plugins);
