/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

import React, { memo, useState, useEffect, useRef, useCallback } from "react";
import { Clapperboard, Play, Trash2, Settings2, LoaderCircle, KeyRound, Video } from "lucide-react";
import { VIDEO_PRESETS, LOCAL_SIZES, LOOP_MODES, videoDuration, framePlanLength, applyVideoPreset } from "../data/videoPresets";
import {
  getVideoConfig,
  saveVideoConfig,
  generateVideo,
  getVideoTasks,
  listVideoHistory,
  deleteVideo,
} from "../services/api";

const RATIOS = ["16:9", "9:16", "4:3", "3:4", "1:1", "21:9"];

function VideoGen({ showAlert = async () => {}, showConfirm = async () => {}, plugins = null }) {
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
  });
  const [prompt, setPrompt] = useState("");
  const [configOpen, setConfigOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [tasks, setTasks] = useState([]);
  const [videos, setVideos] = useState([]);
  const [busy, setBusy] = useState(false);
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
  }, []);

  useEffect(() => {
    if (!isLocalMode) return;
    (async () => {
      try {
        const res = await getVideoConfig();
        setConfig((prev) => ({ ...prev, ...(res.config || {}) }));
      } catch (_) {}
      await refreshVideos();
    })();
    pollRef.current = setInterval(refreshVideos, 8000);
    return () => clearInterval(pollRef.current);
  }, [isLocalMode, refreshVideos]);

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

  const planLength = framePlanLength(config.frames, config.localMode, config.localSmooth, config.localFade);
  const playedDuration = videoDuration(planLength, config.fps);
  const localSizeLabel = `${config.width}×${config.height}`;
  const estimatedMinutes = Math.max(1, Math.ceil((Number(config.frames) || 8) * 0.8));

  const handleGenerate = async () => {
    if (!prompt.trim()) {
      showAlert({ title: "Prompt Required", message: "Write a prompt describing the video you want.", danger: true });
      return;
    }
    const isLocal = config.provider === "local";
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
      // Pass the full form config so Generate uses current settings even if not saved.
      const res = await generateVideo({
        prompt,
        ratio: config.ratio,
        provider: config.provider,
        model: config.model,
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
      showAlert({
        title: isLocal ? "Local Video Started" : "Video Task Started",
        message: isLocal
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
          <h2 style={{ fontWeight: 700, margin: 0, flex: 1 }}>Video Generation</h2>
          <button
            className="m3-btn m3-btn-outlined"
            onClick={() => setConfigOpen(!configOpen)}
            aria-expanded={configOpen}
            style={{ display: "flex", alignItems: "center", gap: 6 }}
          >
            <Settings2 size={15} /> Provider Settings
          </button>
        </div>

        {configOpen && (
          <div style={{ display: "flex", flexDirection: "column", gap: 12, padding: 14, background: "var(--md-sys-color-surface-variant)", borderRadius: "var(--md-shape-corner-medium)", marginBottom: 12 }}>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 12 }}>
              <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: "0.78rem" }}>
                Provider
                <select className="m3-input" value={config.provider} onChange={(e) => setConfig({ ...config, provider: e.target.value })} style={{ padding: 8, borderRadius: 8, border: "1px solid var(--md-sys-color-outline-variant)", background: "var(--md-sys-color-surface)" }}>
                  <option value="local">🖥️ Local (Stable Diffusion — offline, no key)</option>
                  <option value="minimax">MiniMax Hailuo (H3)</option>
                  <option value="custom">Custom / Generic Endpoint</option>
                </select>
              </label>
              {config.provider !== "local" && (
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
            {busy ? "Starting..." : "Generate Video"}
          </button>
          <span style={{ fontSize: "0.72rem", color: "var(--md-sys-color-outline)" }}>
            {config.provider === "local"
              ? "100% local — generates animated frames with your installed image model, no internet, no API key."
              : config.provider === "minimax"
                ? `Uses MiniMax ${config.model} — requires internet and your API key.`
                : `Uses custom endpoint ${config.model || "(no model)"} — requires internet and your API key.`}
          </span>
        </div>
      </div>

      {activeTasks.length > 0 && (
        <div className="m3-card" style={{ margin: 0 }}>
          <h3 style={{ fontWeight: 700, marginBottom: 10 }}>Active Tasks</h3>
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
          <h3 style={{ fontWeight: 700, marginBottom: 10 }}>Failed Tasks</h3>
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
        <h3 style={{ fontWeight: 700, marginBottom: 10 }}>Video History</h3>
        {videos.length === 0 ? (
          <div style={{ fontSize: "0.8rem", color: "var(--md-sys-color-outline)" }}>
            No videos yet. Generated videos are saved to app/videos/ on your drive.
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
        <Video size={12} /> Local: offline animated frames via Stable Diffusion (GIF output). MiniMax H3: text-to-video, image-to-video, reference-to-video at 768P / 2K. Custom: any API accepting a model + prompt payload.
      </div>
    </div>
  );
}

export default memo(VideoGen);
