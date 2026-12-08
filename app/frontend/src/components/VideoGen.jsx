/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

import React, { memo, useState, useEffect, useRef, useCallback } from "react";
import { Clapperboard, Play, Trash2, Settings2, LoaderCircle, KeyRound, Video, Download, RefreshCw, Music2, Volume2, Wand2 } from "lucide-react";
import { VIDEO_PRESETS, LOCAL_SIZES, LOOP_MODES, videoDuration, framePlanLength, applyVideoPreset } from "../data/videoPresets";
import { tr, useLanguage } from "../i18n";
import {
  getVideoConfig,
  saveVideoConfig,
  generateVideo,
  getVideoTasks,
  listVideoHistory,
  deleteVideo,
  getVideoCatalog,
  getVideoBackend,
  installVideoBackend,
  getVideoBackendInstall,
  cancelVideoBackendInstall,
  cancelVideoModelDownload,
  downloadVideoModel,
  getVideoModelDownloads,
  generateSoundtrack,
  generateSoundEffect,
  renderMotionVideo,
} from "../services/api";

const RATIOS = ["16:9", "9:16", "4:3", "3:4", "1:1", "21:9"];

function VideoGen({ showAlert = async () => {}, showConfirm = async () => {}, plugins = null }) {
  // Subscribes to the interface language, so these labels switch instantly.
  useLanguage();
  const videoHistoryEnabled = plugins ? plugins.videoHistory?.enabled !== false : true;
  const [config, setConfig] = useState({
    provider: "local",
    apiKey: "",
    apiKeySet: false,
    apiKeyHint: "",
    baseUrl: "https://api.minimax.io",
    model: "MiniMax-H3",
    resolution: "768P",
    duration: 5,
    ratio: "16:9",
    frames: 8,
    fps: 4,
    width: 512,
    height: 512,
    steps: 20,
    seed: 42,
    negativePrompt: "",
    localMode: "forward",
    localSmooth: 0,
    localFade: 4,
    motionFps: 24,
  });
  const [prompt, setPrompt] = useState("");
  const [configOpen, setConfigOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [tasks, setTasks] = useState([]);
  const [videos, setVideos] = useState([]);
  const [busy, setBusy] = useState(false);
  const [catalog, setCatalog] = useState({ models: [], soundtrackStyles: [], soundEffects: [] });
  const [backend, setBackend] = useState(null);
  const [selectedModelId, setSelectedModelId] = useState("");
  const [downloads, setDownloads] = useState([]);
  const [install, setInstall] = useState(null);
  const [audioMode, setAudioMode] = useState("none");
  const [audioStyle, setAudioStyle] = useState("cinematic");
  const [audioPreview, setAudioPreview] = useState("");
  const [audioBusy, setAudioBusy] = useState(false);
  const [sfxBusy, setSfxBusy] = useState("");
  const [sfxUrl, setSfxUrl] = useState("");
  const [sfxLabel, setSfxLabel] = useState("");
  const [motionStill, setMotionStill] = useState("");
  const [stillBusy, setStillBusy] = useState(false);
  // Decided on the first render so the "requires the local server" notice never
  // flashes before the check runs.
  const [isLocalMode] = useState(() => {
    if (typeof window === "undefined") return false;
    return window.__TAURI_INTERNALS__ === undefined;
  });
  const pollRef = useRef(null);

  const refreshVideos = useCallback(async () => {
    try {
      const [tasksRes, videosRes] = await Promise.all([getVideoTasks(), listVideoHistory()]);
      setTasks(tasksRes.tasks || []);
      setVideos(videosRes.videos || []);
    } catch (err) {
      console.warn("Could not load video state:", err.message);
    }
    try {
      const res = await getVideoModelDownloads();
      setDownloads(res.downloads || []);
    } catch (_) {}
  }, []);

  const refreshCatalog = useCallback(async (refreshBackend = false) => {
    try {
      const cat = await getVideoCatalog();
      setCatalog(cat);
      const models = (cat.models || []).filter((model) => model.local);
      const preferred = models.find((model) => model.id === cat.recommendation) || models[0];
      setSelectedModelId((current) => current || (preferred ? preferred.id : ""));
      const status = await getVideoBackend(refreshBackend);
      setBackend(status);
    } catch (err) {
      console.warn("Could not load the video catalog:", err.message);
    }
  }, []);

  // The backend install runs as long as the server does; follow its progress
  // here and refresh the probe the moment it succeeds.
  useEffect(() => {
    if (install?.status !== "running") return undefined;
    const timer = setInterval(async () => {
      try {
        const res = await getVideoBackendInstall();
        setInstall(res.install);
        if (res.install?.status !== "running") await refreshCatalog(true);
      } catch (_) {}
    }, 2500);
    return () => clearInterval(timer);
  }, [install?.status, refreshCatalog]);

  useEffect(() => {
    if (!isLocalMode) return;
    (async () => {
      try {
        const res = await getVideoConfig();
        setConfig((prev) => ({ ...prev, ...(res.config || {}) }));
      } catch (_) {}
      await refreshCatalog();
      await refreshVideos();
    })();
    pollRef.current = setInterval(refreshVideos, 8000);
    return () => clearInterval(pollRef.current);
  }, [isLocalMode, refreshVideos, refreshCatalog]);

  const handleSaveConfig = async () => {
    setSaving(true);
    try {
      const res = await saveVideoConfig(config);
      const saved = res.config || {};
      setConfig((prev) => ({ ...prev, ...saved, apiKey: "", apiKeySet: Boolean(saved.apiKeySet), apiKeyHint: saved.apiKeyHint || "" }));
      showAlert({ title: "Settings Saved", message: "Video provider settings saved." });
    } catch (err) {
      showAlert({ title: "Save Failed", message: err.message || String(err), danger: true });
    } finally {
      setSaving(false);
    }
  };

  const applyPreset = (preset) => setConfig((prev) => applyVideoPreset(prev, preset));

  const localModels = (catalog.models || []).filter((model) => model.local);
  const selectedModel = localModels.find((model) => model.id === selectedModelId) || null;
  const selectedDownload = downloads.find((entry) => entry.id === selectedModelId) || selectedModel?.download?.download || null;

  const handleDownloadModel = async () => {
    if (!selectedModel) return;
    try {
      const res = await downloadVideoModel(selectedModel.id);
      setDownloads((prev) => [res.download, ...prev.filter((entry) => entry.id !== res.download.id)]);
      showAlert({
        title: "Download started",
        message: `${selectedModel.label}: ${selectedModel.sizeGb} GB from Hugging Face, three files in parallel. Track progress right here — it keeps going if you close this tab.`,
      });
    } catch (err) {
      showAlert({ title: "Download failed", message: err.message || String(err), danger: true });
    }
  };

  const handleCancelDownload = async () => {
    if (!selectedModel) return;
    try {
      const res = await cancelVideoModelDownload(selectedModel.id);
      setDownloads((prev) => prev.map((entry) => (entry.id === res.download.id ? res.download : entry)));
    } catch (err) {
      showAlert({ title: "Could not stop the download", message: err.message || String(err), danger: true });
    }
  };

  const handleInstallBackend = async () => {
    try {
      const res = await installVideoBackend();
      setInstall(res.install);
    } catch (err) {
      showAlert({ title: "Install failed to start", message: err.message || String(err), danger: true });
    }
  };

  const handleCancelInstall = async () => {
    try {
      const res = await cancelVideoBackendInstall();
      setInstall(res.install);
    } catch (err) {
      showAlert({ title: "Could not stop the install", message: err.message || String(err), danger: true });
    }
  };

  const handlePreviewSoundtrack = async () => {
    setAudioBusy(true);
    try {
      const res = await generateSoundtrack({ style: audioStyle, seconds: Number(config.duration) || 5 });
      setAudioPreview(res.audio?.url || "");
    } catch (err) {
      showAlert({ title: "Soundtrack failed", message: err.message || String(err), danger: true });
    } finally {
      setAudioBusy(false);
    }
  };

  const playSfx = async (effect) => {
    setSfxBusy(effect.id);
    try {
      const res = await generateSoundEffect({ id: effect.id });
      setSfxUrl(res.effect?.url || "");
      setSfxLabel(`${res.effect?.label || effect.label} · ${res.effect?.seconds || effect.seconds}s`);
    } catch (err) {
      showAlert({ title: "Sound effect failed", message: err.message || String(err), danger: true });
    } finally {
      setSfxBusy("");
    }
  };

  const planLength = framePlanLength(config.frames, config.localMode, config.localSmooth, config.localFade);
  const playedDuration = videoDuration(planLength, config.fps);
  const localSizeLabel = `${config.width}×${config.height}`;
  const estimatedMinutes = Math.max(1, Math.ceil((Number(config.frames) || 8) * 0.8));

  const handleGenerate = async () => {
    if (!prompt.trim()) {
      showAlert({ title: "Prompt Required", message: "Write a prompt describing the video you want.", danger: true });
      return;
    }
    const isLocal = config.provider === "local" || config.provider === "local-model" || config.provider === "motion";
    if (!isLocal && !config.apiKey.trim() && !config.apiKeySet) {
      showAlert({
        title: "API Key Required",
        message: "Open the provider settings (gear icon) and add your MiniMax API key first. Or switch to the Local provider — no key needed.",
        danger: true,
      });
      return;
    }
    setBusy(true);
    try {
      // The offline renderer draws its own frames: no model, no GPU, no key.
      if (config.provider === "motion") {
        const res = await renderMotionVideo({
          prompt,
          seconds: Math.max(1, Math.min(12, Number(config.duration) || 4)),
          fps: Math.max(6, Math.min(30, Number(config.motionFps) || 24)),
          ratio: config.ratio,
          seed: Number(config.seed) || 7,
          soundtrack: audioMode === "none" ? null : { mode: audioMode, style: audioStyle },
        });
        if (!res.ok) throw new Error(res.error || "The offline render failed");
        showAlert({
          title: "Offline Render Started",
          message: `${res.task?.model || "Motion renderer"} is drawing ${Math.max(1, Number(config.duration) || 4)}s at ${Math.max(6, Number(config.motionFps) || 24)} fps on the CPU — no model and no GPU needed. The finished clip appears in the video history below.`,
        });
        await refreshVideos();
        return;
      }
      // Pass the full form config so Generate uses current settings even if not saved.
      const res = await generateVideo({
        prompt,
        ratio: config.ratio,
        provider: config.provider,
        model: config.model,
        modelId: selectedModelId,
        lowVram: config.lowVram === true,
        soundtrack: audioMode === "none" ? null : { mode: audioMode, style: audioStyle },
        resolution: config.resolution,
        duration: config.duration,
        baseUrl: config.baseUrl,
        frames: config.frames,
        fps: config.fps,
        width: config.width,
        height: config.height,
        steps: config.steps,
        seed: config.seed,
        negativePrompt: config.negativePrompt,
        localMode: config.localMode,
        localSmooth: config.localSmooth,
        localFade: config.localFade,
      });
      if (!res.ok) throw new Error(res.error || "Generation failed");
      const selectedModel = catalog.models?.find((model) => model.id === selectedModelId);
      showAlert({
        title: isLocal ? "Local Video Started" : "Video Task Started",
        message:
          config.provider === "local-model"
            ? `${selectedModel?.label || config.model} is rendering ${config.duration || 5}s of video with ${audioMode === "none" ? "no soundtrack" : "a generated soundtrack"}. First run loads the weights; progress shows in Active Tasks.`
            : config.provider === "local"
              ? `Generating ${config.frames || 8} local frames with your image model — 100% offline, no API key. This takes a minute per frame.`
              : `Task ${res.task?.id || ""} queued with ${res.task?.model || config.model}. Videos usually take a few minutes. Progress shows below.`,
      });
      await refreshVideos();
    } catch (err) {
      showAlert({ title: "Generation Failed", message: err.message || String(err), danger: true });
    } finally {
      setBusy(false);
    }
  };

  // One frame of the offline renderer, so the scene and colours are visible
  // before committing to a full render.
  const handlePreviewFrame = async () => {
    setStillBusy(true);
    try {
      const params = new URLSearchParams({
        prompt,
        ratio: config.ratio,
        seed: String(config.seed ?? 7),
        at: "0.45",
        t: String(Date.now()),
      });
      setMotionStill(`/api/video/motion/preview?${params.toString()}`);
    } finally {
      setStillBusy(false);
    }
  };

  const formatVideoDate = (value) => {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? "" : date.toLocaleString();
  };

  const handleDelete = async (video) => {
    const ok = await showConfirm({
      title: "Delete Video",
      message: `Delete \"${video.prompt || video.id}\"? This cannot be undone.`,
      confirmLabel: "Delete",
      danger: true,
    });
    if (!ok) return;
    try {
      await deleteVideo(video.id);
      await refreshVideos();
    } catch (err) {
      showAlert({ title: "Delete Failed", message: err.message || String(err), danger: true });
    }
  };

  if (!isLocalMode) {
    return (
      <div style={{ padding: 24 }}>
        <div className="m3-card">
          Video generation requires the local server. Launch the studio via windows.bat / linux.sh / mac.sh.
        </div>
      </div>
    );
  }

  const activeTasks = tasks.filter((t) => t.status === "starting" || t.status === "running");
  const failedTasks = tasks.filter((t) => t.status === "failed" || t.status === "error");

  return (
    <div style={{ padding: 24, display: "flex", flexDirection: "column", gap: 16, overflowY: "auto" }}>
      <div className="m3-card" style={{ margin: 0 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 12 }}>
          <Clapperboard size={22} />
          <h2 style={{ fontWeight: 700, margin: 0, flex: 1 }}>{tr("Video Generation")}</h2>
          <button
            className="m3-btn m3-btn-outlined"
            onClick={() => setConfigOpen(!configOpen)}
            aria-expanded={configOpen}
            style={{ display: "flex", alignItems: "center", gap: 6 }}
          >
            <Settings2 size={15} /> {tr("Provider Settings")}
          </button>
        </div>

        {configOpen && (
          <div style={{ display: "flex", flexDirection: "column", gap: 12, padding: 14, background: "var(--md-sys-color-surface-variant)", borderRadius: "var(--md-shape-corner-medium)", marginBottom: 12 }}>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 12 }}>
              <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: "0.78rem" }}>
                Provider
                <select className="m3-input" value={config.provider} onChange={(e) => setConfig({ ...config, provider: e.target.value })} style={{ padding: 8, borderRadius: 8, border: "1px solid var(--md-sys-color-outline-variant)", background: "var(--md-sys-color-surface)" }}>
                  <option value="local-model">🎬 Local video model (Wan / LTX / CogVideoX — real text-to-video)</option>
                  <option value="motion">🎨 Offline motion renderer (no model, no GPU, no key)</option>
                  <option value="local">🖼️ Animate a still image (Stable Diffusion frames → Gif/MP4)</option>
                  <option value="minimax">MiniMax Hailuo (H3)</option>
                  <option value="custom">Custom / Generic Endpoint</option>
                </select>
              </label>
              {config.provider !== "local" && config.provider !== "motion" && (
                <>
              <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: "0.78rem" }}>
                API Key
                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <KeyRound size={14} />
                  <input className="m3-input" type="password" value={config.apiKey} placeholder={config.apiKeySet ? `${config.apiKeyHint} (saved — leave blank to keep)` : "sk-..."} onChange={(e) => setConfig({ ...config, apiKey: e.target.value })} style={{ flex: 1, padding: 8, borderRadius: 8, border: "1px solid var(--md-sys-color-outline-variant)", background: "var(--md-sys-color-surface)" }} />
                </div>
              </label>
                  <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: "0.78rem" }}>
                    Model
                    <input className="m3-input" value={config.model} placeholder="MiniMax-H3" onChange={(e) => setConfig({ ...config, model: e.target.value })} style={{ padding: 8, borderRadius: 8, border: "1px solid var(--md-sys-color-outline-variant)", background: "var(--md-sys-color-surface)" }} />
                  </label>
                  <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: "0.78rem" }}>
                    Base URL {config.provider === "custom" ? "(required)" : ""}
                    <input className="m3-input" value={config.baseUrl} onChange={(e) => setConfig({ ...config, baseUrl: e.target.value })} style={{ padding: 8, borderRadius: 8, border: "1px solid var(--md-sys-color-outline-variant)", background: "var(--md-sys-color-surface)" }} />
                  </label>
                  <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: "0.78rem" }}>
                    Resolution
                    <select className="m3-input" value={config.resolution} onChange={(e) => setConfig({ ...config, resolution: e.target.value })} style={{ padding: 8, borderRadius: 8, border: "1px solid var(--md-sys-color-outline-variant)", background: "var(--md-sys-color-surface)" }}>
                      <option value="768P">768P</option>
                      <option value="2K">2K</option>
                      <option value="1080P">1080P</option>
                    </select>
                  </label>
                  <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: "0.78rem" }}>
                    Duration (seconds)
                    <input className="m3-input" type="number" min={1} max={15} value={config.duration} onChange={(e) => setConfig({ ...config, duration: Number(e.target.value) || 5 })} style={{ padding: 8, borderRadius: 8, border: "1px solid var(--md-sys-color-outline-variant)", background: "var(--md-sys-color-surface)" }} />
                  </label>
                </>
              )}

              {config.provider === "local" && (
                <div style={{ gridColumn: "1 / -1", fontSize: "0.74rem", color: "var(--md-sys-color-outline)" }}>
                  Frames, FPS, size and steps live in the <strong>Local animation</strong> card below, so they stay visible.
                </div>
              )}
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              <button className="m3-btn m3-btn-filled" onClick={handleSaveConfig} disabled={saving}>
                {saving ? "Saving..." : "Save Settings"}
              </button>
              <span style={{ fontSize: "0.72rem", alignSelf: "center", color: "var(--md-sys-color-outline)" }}>
                Keys are stored locally in app/config/video-config.json on your drive.
              </span>
            </div>
          </div>
        )}

        {config.provider === "motion" && (
          <div
            style={{
              display: "flex", flexDirection: "column", gap: 12, padding: 14, marginBottom: 12,
              background: "var(--md-sys-color-surface-variant)", borderRadius: "var(--md-shape-corner-medium)",
              border: "1px solid var(--md-sys-color-outline-variant)",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <Wand2 size={16} />
              <strong style={{ fontSize: "0.85rem" }}>{tr("Offline motion renderer")}</strong>
              <span style={{ fontSize: "0.74rem", color: "var(--md-sys-color-outline)" }}>
                {tr("Draws every frame on the CPU, then encodes a real MP4. No weights, no GPU, no key.")}
              </span>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 12 }}>
              <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: "0.78rem" }}>
                {tr("Seconds")}
                <input
                  className="m3-input"
                  type="number"
                  min={1}
                  max={12}
                  value={config.duration}
                  onChange={(e) => setConfig({ ...config, duration: Number(e.target.value) || 4 })}
                  style={{ padding: 8, borderRadius: 8, border: "1px solid var(--md-sys-color-outline-variant)", background: "var(--md-sys-color-surface)" }}
                />
              </label>
              <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: "0.78rem" }}>
                {tr("Frames per second")}
                <select
                  className="m3-input"
                  value={config.motionFps || 24}
                  onChange={(e) => setConfig({ ...config, motionFps: Number(e.target.value) })}
                  style={{ padding: 8, borderRadius: 8, border: "1px solid var(--md-sys-color-outline-variant)", background: "var(--md-sys-color-surface)" }}
                >
                  <option value={12}>12 fps</option>
                  <option value={24}>24 fps</option>
                  <option value={30}>30 fps</option>
                </select>
              </label>
              <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: "0.78rem" }}>
                {tr("Seed")}
                <input
                  className="m3-input"
                  type="number"
                  value={config.seed}
                  onChange={(e) => setConfig({ ...config, seed: Number(e.target.value) || 0 })}
                  style={{ padding: 8, borderRadius: 8, border: "1px solid var(--md-sys-color-outline-variant)", background: "var(--md-sys-color-surface)" }}
                />
              </label>
            </div>
            <div style={{ fontSize: "0.74rem", color: "var(--md-sys-color-on-surface-variant)", display: "flex", gap: 6, flexWrap: "wrap" }}>
              <span>{tr("The prompt picks the scene:")}</span>
              {(catalog.motionScenes || []).map((scene) => (
                <code key={scene.id} style={{ fontSize: "0.7rem", padding: "1px 5px", borderRadius: 4, background: "var(--md-sys-color-surface)" }}>{scene.label}</code>
              ))}
              <span>— {tr("Add night, neon, winter, autumn or fog to change the mood.")}</span>
            </div>
            <div style={{ display: "flex", alignItems: "flex-start", gap: 12, flexWrap: "wrap" }}>
              <button
                className="m3-btn m3-btn-outlined"
                onClick={handlePreviewFrame}
                disabled={stillBusy}
                style={{ height: 30, fontSize: "0.74rem", display: "flex", gap: 6, alignItems: "center" }}
              >
                {stillBusy ? <LoaderCircle size={13} className="progress-spinner" /> : <RefreshCw size={13} />} {tr("Preview frame")}
              </button>
              {motionStill && (
                <img
                  src={motionStill}
                  alt={tr("Preview frame")}
                  style={{ width: 320, maxWidth: "100%", borderRadius: 8, border: "1px solid var(--md-sys-color-outline-variant)", background: "#000" }}
                />
              )}
            </div>
          </div>
        )}

        {config.provider === "local" && (
          <div
            style={{
              display: "flex", flexDirection: "column", gap: 12, padding: 14, marginBottom: 12,
              background: "var(--md-sys-color-surface-variant)", borderRadius: "var(--md-shape-corner-medium)",
              border: "1px solid var(--md-sys-color-outline-variant)",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              <strong style={{ fontSize: "0.85rem" }}>Local animation</strong>
              <span style={{ fontSize: "0.74rem", color: "var(--md-sys-color-outline)" }}>
                Animated frames from your installed image model — GIF output, no key.
              </span>
              <span style={{ flex: 1 }} />
              <span style={{ fontSize: "0.76rem", fontWeight: 600 }}>
                {planLength} played frames · {config.fps} fps · {playedDuration.toFixed(1)} s · {localSizeLabel} · {config.steps} steps
              </span>
            </div>

            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {VIDEO_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  className="m3-btn m3-btn-secondary"
                  title={`${preset.note} (${preset.frames} frames, ${preset.fps} fps, ${preset.width}×${preset.height}, ${preset.steps} steps, ${preset.mode})`}
                  onClick={() => applyPreset(preset)}
                  style={{ height: "28px", fontSize: "0.74rem", padding: "0 10px" }}
                >
                  {preset.label}
                </button>
              ))}
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 12 }}>
              <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: "0.76rem" }}>
                Rendered frames: {config.frames} (plays {planLength} frames, {playedDuration.toFixed(1)} s at {config.fps} fps)
                <input
                  type="range" min={2} max={48} step={1} value={config.frames}
                  onChange={(e) => setConfig({ ...config, frames: Number(e.target.value) })}
                />
              </label>
              <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: "0.76rem" }}>
                FPS: {config.fps}
                <input
                  type="range" min={1} max={12} step={1} value={config.fps}
                  onChange={(e) => setConfig({ ...config, fps: Number(e.target.value) })}
                />
              </label>
              <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: "0.76rem" }}>
                Steps per frame: {config.steps}
                <input
                  type="range" min={4} max={40} step={2} value={config.steps}
                  onChange={(e) => setConfig({ ...config, steps: Number(e.target.value) })}
                />
              </label>
              <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: "0.76rem" }}>
                Loop
                <select
                  className="m3-input" value={config.localMode}
                  onChange={(e) => setConfig({ ...config, localMode: e.target.value })}
                  style={{ padding: 8, borderRadius: 8, border: "1px solid var(--md-sys-color-outline-variant)", background: "var(--md-sys-color-surface)" }}
                >
                  {LOOP_MODES.map((mode) => (
                    <option key={mode.id} value={mode.id} title={mode.note}>{mode.label}</option>
                  ))}
                </select>
              </label>
              <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: "0.76rem" }}>
                Motion smoothing: {config.localSmooth === 0 ? "off" : `${config.localSmooth} blended frame${config.localSmooth > 1 ? "s" : ""} between each`}
                <input
                  type="range" min={0} max={3} step={1} value={config.localSmooth}
                  onChange={(e) => setConfig({ ...config, localSmooth: Number(e.target.value) })}
                />
              </label>
              <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: "0.76rem", opacity: config.localMode === "crossfade" ? 1 : 0.55 }}>
                Crossfade frames: {config.localFade}
                <input
                  type="range" min={2} max={12} step={1} value={config.localFade}
                  disabled={config.localMode !== "crossfade"}
                  onChange={(e) => setConfig({ ...config, localFade: Number(e.target.value) })}
                />
              </label>
              <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: "0.76rem" }}>
                Size
                <select
                  className="m3-input" value={localSizeLabel}
                  onChange={(e) => {
                    const size = LOCAL_SIZES.find((entry) => `${entry.width}×${entry.height}` === e.target.value);
                    if (size) setConfig({ ...config, width: size.width, height: size.height });
                  }}
                  style={{ padding: 8, borderRadius: 8, border: "1px solid var(--md-sys-color-outline-variant)", background: "var(--md-sys-color-surface)" }}
                >
                  {LOCAL_SIZES.map((size) => (
                    <option key={size.label} value={`${size.width}×${size.height}`}>{size.label}</option>
                  ))}
                  {!LOCAL_SIZES.some((size) => size.width === config.width && size.height === config.height) && (
                    <option value={localSizeLabel}>{localSizeLabel} (custom)</option>
                  )}
                </select>
              </label>
              <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: "0.76rem" }}>
                Start seed (same seed = reproducible motion)
                <input
                  className="m3-input" type="number" value={config.seed}
                  onChange={(e) => setConfig({ ...config, seed: Number(e.target.value) || 0 })}
                  style={{ padding: 8, borderRadius: 8, border: "1px solid var(--md-sys-color-outline-variant)", background: "var(--md-sys-color-surface)" }}
                />
              </label>
              <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: "0.76rem", gridColumn: "1 / -1" }}>
                Negative prompt
                <input
                  className="m3-input" value={config.negativePrompt} placeholder="blurry, jitter, flicker, distortion"
                  onChange={(e) => setConfig({ ...config, negativePrompt: e.target.value })}
                  style={{ padding: 8, borderRadius: 8, border: "1px solid var(--md-sys-color-outline-variant)", background: "var(--md-sys-color-surface)" }}
                />
              </label>
            </div>

            <div style={{ fontSize: "0.72rem", color: "var(--md-sys-color-outline)" }}>
              Blended and crossfade frames are computed locally in milliseconds — only the {config.frames} real frames use the model.
              Rough time: about {estimatedMinutes} min on a GPU with the current model ({config.frames} frames, {config.steps} steps each).
              Lower frames and steps first if it feels slow. Motion between frames is guided by the prompt, so describe movement
              (“camera pans left”, “hair moves in the wind”) rather than a still scene.
            </div>
          </div>
        )}

        {config.provider === "local-model" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 12, padding: 14, marginBottom: 12, background: "var(--md-sys-color-surface-variant)", borderRadius: "var(--md-shape-corner-medium)", border: "1px solid var(--md-sys-color-outline-variant)" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              <strong style={{ fontSize: "0.85rem" }}>Local video model</strong>
              <span style={{ fontSize: "0.74rem", color: "var(--md-sys-color-outline)" }}>
                Real text-to-video through diffusers — Wan 2.1/2.2, LTX-Video, CogVideoX, HunyuanVideo, Mochi, AnimateDiff.
              </span>
              <span style={{ flex: 1 }} />
              <button
                className="m3-btn m3-btn-outlined"
                onClick={() => refreshCatalog(true)}
                style={{ height: 28, fontSize: "0.72rem", display: "flex", gap: 5, alignItems: "center" }}
              >
                <RefreshCw size={12} /> Re-check
              </button>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 12 }}>
              <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: "0.78rem" }}>
                Model
                <select
                  className="m3-input"
                  value={selectedModelId}
                  onChange={(e) => setSelectedModelId(e.target.value)}
                  style={{ padding: 8, borderRadius: 8, border: "1px solid var(--md-sys-color-outline-variant)", background: "var(--md-sys-color-surface)" }}
                >
                  {localModels.map((model) => (
                    <option key={model.id} value={model.id}>
                      {model.label} · {model.sizeGb} GB · {model.vramGb} GB VRAM
                    </option>
                  ))}
                </select>
              </label>
              <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: "0.78rem" }}>
                Duration: {config.duration}s
                <input
                  type="range" min={1} max={selectedModel?.maxSeconds || 10} step={1}
                  value={Math.min(config.duration, selectedModel?.maxSeconds || 10)}
                  onChange={(e) => setConfig({ ...config, duration: Number(e.target.value) })}
                />
              </label>
              <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: "0.76rem", alignSelf: "end", paddingBottom: 6 }}>
                <input
                  type="checkbox"
                  checked={config.lowVram === true}
                  onChange={(e) => setConfig({ ...config, lowVram: e.target.checked })}
                  style={{ width: 15, height: 15, accentColor: "var(--md-sys-color-primary)" }}
                />
                Low VRAM (CPU offload — slower, fits smaller cards)
              </label>
            </div>

            {selectedModel && (
              <div style={{ fontSize: "0.74rem", lineHeight: 1.5, color: "var(--md-sys-color-on-surface-variant)" }}>
                <div>
                  <b>{selectedModel.resolution}</b> at {selectedModel.fps} fps · {selectedModel.steps} steps · {(selectedModel.capabilities || []).join(" + ")} · {selectedModel.license}
                </div>
                <div>{selectedModel.note}</div>
                <div style={{ color: ["too-big", "cpu-only"].includes(selectedModel.fit?.verdict) ? "var(--md-sys-color-error)" : "inherit" }}>
                  {selectedModel.fit?.reason}
                </div>
              </div>
            )}

            <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
              {selectedModel?.download?.installed ? (
                <span style={{ fontSize: "0.74rem", color: "#2e7d32" }}>● Weights present ({selectedModel.download.downloadedGb} GB)</span>
              ) : (
                <button className="m3-btn m3-btn-filled" onClick={handleDownloadModel} style={{ height: 30, fontSize: "0.74rem", display: "flex", gap: 6, alignItems: "center" }}>
                  <Download size={14} /> Download weights ({selectedModel?.sizeGb || "?"} GB)
                </button>
              )}
              {selectedDownload && selectedDownload.status === "running" && (
                <>
                  <span style={{ fontSize: "0.72rem", flex: 1, minWidth: 180 }}>
                    <span style={{ display: "block", height: 6, borderRadius: 3, background: "var(--md-sys-color-surface)", overflow: "hidden", marginBottom: 3 }}>
                      <span style={{ display: "block", width: `${selectedDownload.progress || 0}%`, height: "100%", background: "var(--md-sys-color-primary)" }} />
                    </span>
                    {selectedDownload.filesDone}/{selectedDownload.filesTotal} files · {selectedDownload.progress}%{selectedDownload.phase ? ` · ${selectedDownload.phase}` : ""}
                  </span>
                  <button className="m3-btn m3-btn-outlined" onClick={handleCancelDownload} style={{ height: 28, fontSize: "0.72rem" }}>
                    Stop
                  </button>
                </>
              )}
              {selectedDownload && selectedDownload.status === "cancelled" && (
                <span style={{ fontSize: "0.72rem", color: "var(--md-sys-color-outline)", flex: 1, minWidth: 200 }}>
                  Stopped — starting again downloads that model from the beginning.
                </span>
              )}
              {selectedDownload && selectedDownload.status === "failed" && (
                <span style={{ fontSize: "0.72rem", color: "var(--md-sys-color-error)", flex: 1, minWidth: 200 }}>{selectedDownload.error}</span>
              )}
            </div>

            <div style={{ fontSize: "0.72rem", color: backend?.backend?.ok ? "#2e7d32" : "var(--md-sys-color-error)", lineHeight: 1.5 }}>
              {backend?.backend?.ok
                ? `Python ${backend.backend.python} · torch ${backend.backend.torch} · diffusers ${backend.backend.diffusers} · ${backend.backend.device}${backend.backend.gpu ? ` (${backend.backend.gpu})` : ""}`
                : `Backend not ready: ${backend?.backend?.hint || "checking…"}`}
              <br />
              {backend?.ffmpeg?.available
                ? `ffmpeg ${backend.ffmpeg.version} found — MP4 with soundtrack enabled.`
                : `ffmpeg missing — ${backend?.ffmpeg?.hint || "install it to get MP4 with audio"}.`}
            </div>

            {(!backend?.backend?.ok || install) && (
              <div style={{ display: "flex", flexDirection: "column", gap: 8, padding: 10, borderRadius: 10, border: "1px solid var(--md-sys-color-outline-variant)", background: "var(--md-sys-color-surface)" }}>
                {install?.status === "running" ? (
                  <>
                    <div style={{ fontSize: "0.76rem" }}>{install.phase}</div>
                    <div style={{ height: 6, borderRadius: 3, background: "var(--md-sys-color-surface-variant)", overflow: "hidden" }}>
                      <div style={{ width: `${install.progress || 0}%`, height: "100%", background: "var(--md-sys-color-primary)", transition: "width 0.3s" }} />
                    </div>
                    <div style={{ fontSize: "0.7rem", color: "var(--md-sys-color-outline)" }}>
                      {install.packages?.length ? `pip: ${install.packages.join(", ")}` : "pip is resolving packages…"}
                    </div>
                    <button className="m3-btn m3-btn-outlined" onClick={handleCancelInstall} style={{ alignSelf: "flex-start", height: 28, fontSize: "0.72rem" }}>
                      Stop the install
                    </button>
                  </>
                ) : (
                  <>
                    <div style={{ fontSize: "0.74rem", lineHeight: 1.5 }}>
                      {install?.status === "failed"
                        ? install.error
                        : install?.status === "done"
                          ? "torch and diffusers are installed — pick a model and download its weights."
                          : "One click builds app/video-runtime with torch, diffusers, transformers and accelerate (about 2 GB, needs internet once). Nothing is installed system-wide."}
                    </div>
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                      <button className="m3-btn m3-btn-filled" onClick={handleInstallBackend} style={{ height: 30, fontSize: "0.74rem", display: "flex", gap: 6, alignItems: "center" }}>
                        <Download size={14} /> {install?.status === "failed" ? "Retry the backend install" : "Install the video backend"}
                      </button>
                      <button className="m3-btn m3-btn-outlined" onClick={() => refreshCatalog(true)} style={{ height: 30, fontSize: "0.74rem" }}>
                        Re-check
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        )}

        <div style={{ display: "flex", flexDirection: "column", gap: 10, padding: 14, marginBottom: 12, background: "var(--md-sys-color-surface-variant)", borderRadius: "var(--md-shape-corner-medium)", border: "1px solid var(--md-sys-color-outline-variant)" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <Music2 size={16} />
            <strong style={{ fontSize: "0.85rem" }}>Soundtrack</strong>
            <span style={{ fontSize: "0.74rem", color: "var(--md-sys-color-outline)" }}>
              Music is generated offline and muxed into the clip with ffmpeg.
            </span>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 12 }}>
            <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: "0.78rem" }}>
              Audio
              <select
                className="m3-input"
                value={audioMode}
                onChange={(e) => setAudioMode(e.target.value)}
                style={{ padding: 8, borderRadius: 8, border: "1px solid var(--md-sys-color-outline-variant)", background: "var(--md-sys-color-surface)" }}
              >
                <option value="none">Silent (no audio track)</option>
                <option value="soundtrack">Generate a music bed</option>
                <option value="music">Use the newest Music Studio track</option>
              </select>
            </label>
            {audioMode === "soundtrack" && (
              <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: "0.78rem" }}>
                Style
                <select
                  className="m3-input"
                  value={audioStyle}
                  onChange={(e) => setAudioStyle(e.target.value)}
                  style={{ padding: 8, borderRadius: 8, border: "1px solid var(--md-sys-color-outline-variant)", background: "var(--md-sys-color-surface)" }}
                >
                  {(catalog.soundtrackStyles || []).map((style) => (
                    <option key={style.id} value={style.id}>{style.label} · {style.bpm} BPM</option>
                  ))}
                </select>
              </label>
            )}
            <div style={{ display: "flex", alignItems: "flex-end", gap: 8 }}>
              <button
                className="m3-btn m3-btn-outlined"
                onClick={handlePreviewSoundtrack}
                disabled={audioBusy || audioMode !== "soundtrack"}
                style={{ height: 30, fontSize: "0.74rem", display: "flex", gap: 5, alignItems: "center" }}
              >
                {audioBusy ? <LoaderCircle size={13} className="progress-spinner" /> : <Volume2 size={13} />} Preview bed
              </button>
              {audioPreview && <audio src={audioPreview} controls style={{ height: 32, flex: 1, minWidth: 160 }} />}
            </div>
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 10, padding: 14, marginBottom: 12, background: "var(--md-sys-color-surface-variant)", borderRadius: "var(--md-shape-corner-medium)", border: "1px solid var(--md-sys-color-outline-variant)" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <Wand2 size={16} />
            <strong style={{ fontSize: "0.85rem" }}>Sound effects</strong>
            <span style={{ fontSize: "0.74rem", color: "var(--md-sys-color-outline)" }}>
              {(catalog.soundEffects || []).length} synthesised effects — whooshes, impacts, rain, engines, UI clicks… no model, no network.
            </span>
          </div>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {(catalog.soundEffects || []).map((effect) => (
              <button
                key={effect.id}
                className="m3-btn m3-btn-outlined"
                onClick={() => playSfx(effect)}
                disabled={sfxBusy === effect.id}
                title={`${effect.group} · ${effect.seconds}s`}
                style={{ height: 28, fontSize: "0.72rem" }}
              >
                {sfxBusy === effect.id ? "…" : effect.label}
              </button>
            ))}
          </div>
          {sfxUrl && (
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <audio src={sfxUrl} controls autoPlay style={{ height: 32 }} />
              <span style={{ fontSize: "0.72rem" }}>{sfxLabel}</span>
              <a href={sfxUrl} download style={{ fontSize: "0.72rem" }}>Download WAV</a>
            </div>
          )}
        </div>

        <textarea
          className="m3-input"
          rows={4}
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder="Describe the video. Example: A cinematic drone shot flying over a misty mountain valley at sunrise, 4k, smooth motion..."
          style={{ width: "100%", padding: 12, borderRadius: "var(--md-shape-corner-medium)", border: "1px solid var(--md-sys-color-outline-variant)", background: "var(--md-sys-color-surface)", resize: "vertical", boxSizing: "border-box" }}
        />
        <div style={{ display: "flex", alignItems: "center", gap: 12, marginTop: 10, flexWrap: "wrap" }}>
          <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: "0.78rem" }}>
            Aspect ratio
            <select className="m3-input" value={config.ratio} onChange={(e) => setConfig({ ...config, ratio: e.target.value })} style={{ padding: 6, borderRadius: 8, border: "1px solid var(--md-sys-color-outline-variant)", background: "var(--md-sys-color-surface)" }}>
              {RATIOS.map((r) => <option key={r} value={r}>{r}</option>)}
            </select>
          </label>
          <button className="m3-btn m3-btn-filled" onClick={handleGenerate} disabled={busy} style={{ display: "flex", alignItems: "center", gap: 8 }}>
            {busy ? <LoaderCircle size={16} className="progress-spinner" /> : <Play size={16} />}
            {busy ? tr("Starting...") : tr("Generate Video")}
          </button>
          <span style={{ fontSize: "0.72rem", color: "var(--md-sys-color-outline)" }}>
            {config.provider === "motion"
              ? `100% local — ${config.duration || 4}s at ${config.motionFps || 24} fps is drawn on the CPU and encoded with ${catalog.ffmpeg?.available ? "ffmpeg (MP4)" : "the built-in GIF encoder — install ffmpeg for MP4"}.`
              : config.provider === "local"
              ? "100% local — generates animated frames with your installed image model, no internet, no API key."
              : config.provider === "minimax"
                ? `Uses MiniMax ${config.model} — requires internet and your API key.`
                : `Uses custom endpoint ${config.model || "(no model)"} — requires internet and your API key.`}
          </span>
        </div>
      </div>

      {activeTasks.length > 0 && (
        <div className="m3-card" style={{ margin: 0 }}>
          <h3 style={{ fontWeight: 700, marginBottom: 10 }}>{tr("Active Tasks")}</h3>
          {activeTasks.map((task) => (
            <div key={task.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 0", borderBottom: "1px solid var(--md-sys-color-outline-variant)" }}>
              <LoaderCircle size={16} className="progress-spinner" />
              <span style={{ flex: 1, fontSize: "0.82rem" }}>{task.prompt?.slice(0, 80) || task.id}</span>
              <span style={{ fontSize: "0.72rem", color: "var(--md-sys-color-outline)", textTransform: "capitalize" }}>{task.status} ({task.model})</span>
            </div>
          ))}
        </div>
      )}

      {/* Failed tasks used to disappear silently — they are surfaced with their error. */}
      {failedTasks.length > 0 && (
        <div className="m3-card" style={{ margin: 0 }}>
          <h3 style={{ fontWeight: 700, marginBottom: 10 }}>{tr("Failed Tasks")}</h3>
          {failedTasks.map((task) => (
            <div key={task.id} style={{ display: "flex", flexDirection: "column", gap: 2, padding: "8px 0", borderBottom: "1px solid var(--md-sys-color-outline-variant)", fontSize: "0.78rem" }}>
              <span style={{ fontWeight: 600 }}>{task.prompt?.slice(0, 80) || task.id}</span>
              <span style={{ color: "var(--md-sys-color-error)", wordBreak: "break-word" }}>{task.error || "Generation failed"}</span>
            </div>
          ))}
        </div>
      )}

      {videoHistoryEnabled && (
      <div className="m3-card" style={{ margin: 0 }}>
        <h3 style={{ fontWeight: 700, marginBottom: 10 }}>{tr("Video History")}</h3>
        {videos.length === 0 ? (
          <div style={{ fontSize: "0.8rem", color: "var(--md-sys-color-outline)" }}>
            {tr("No videos yet. Generated videos are saved to app/videos/ on your drive.")}
          </div>
        ) : (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))", gap: 14 }}>
            {videos.map((video) => (
              <div key={video.id} style={{ display: "flex", flexDirection: "column", gap: 8, padding: 12, background: "var(--md-sys-color-surface-variant)", borderRadius: "var(--md-shape-corner-medium)", border: "1px solid var(--md-sys-color-outline-variant)" }}>
                {!video.url ? (
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: 120, borderRadius: 8, background: "#000", color: "#888", fontSize: "0.75rem" }}>
                    Video file not found
                  </div>
                ) : String(video.url).toLowerCase().endsWith(".gif") ? (
                  <img src={video.url} alt={video.prompt || "Local animated video"} style={{ width: "100%", borderRadius: 8, background: "#000" }} />
                ) : (
                  <video src={video.url} controls preload="metadata" style={{ width: "100%", borderRadius: 8, background: "#000" }} />
                )}
                <span style={{ fontSize: "0.74rem", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: "var(--md-sys-color-on-surface-variant)" }} title={video.prompt}>
                  {video.prompt || video.id}
                </span>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                  <span style={{ fontSize: "0.68rem", color: "var(--md-sys-color-outline)" }}>{[video.model, formatVideoDate(video.createdAt)].filter(Boolean).join(" • ")}</span>
                  <a className="m3-btn m3-btn-outlined" href={video.url} download={video.video || true} style={{ display: "flex", alignItems: "center", gap: 4, padding: "4px 8px", fontSize: "0.72rem", textDecoration: "none" }}>
                    <Download size={12} /> {tr("Download")}
                  </a>
                  <button className="m3-btn m3-btn-outlined" onClick={() => handleDelete(video)} style={{ display: "flex", alignItems: "center", gap: 4, padding: "4px 8px", fontSize: "0.72rem" }}>
                    <Trash2 size={13} /> Delete
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
      )}

      <div style={{ fontSize: "0.7rem", color: "var(--md-sys-color-outline)", display: "flex", alignItems: "center", gap: 6 }}>
        <Video size={12} /> Offline motion renderer: a real MP4 drawn from your prompt on the CPU, no model and no GPU. Local model: Wan / LTX / CogVideoX with installed weights. Local animation: Stable Diffusion frames. MiniMax H3 and Custom: hosted APIs.
      </div>
    </div>
  );
}

export default memo(VideoGen);
