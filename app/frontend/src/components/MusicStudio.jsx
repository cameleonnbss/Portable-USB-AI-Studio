/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * Music Studio: offline procedural tracks (no model, no download) with a
 * waveform view and audio tools that always produce a new WAV file.
 */

import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Music, Play, Square, RefreshCw, Trash2, Download, Wand2, LoaderCircle, Scissors, FileMusic,
  Dices, Shuffle, Search, Gauge, Volume2, Filter, Repeat, RotateCcw, Timer,
} from "lucide-react";
import { getMusic, generateMusic, processMusic, deleteMusic } from "../services/api";
import { tr, useLanguage } from "../i18n";

const STYLE_META = {
  lofi: { label: "Lo-fi", note: "Detuned pad, slow bass, swung dusty beat", tempo: 84 },
  synthwave: { label: "Synthwave", note: "Wide saw pads, pulsing bass, arpeggio", tempo: 104 },
  ambient: { label: "Ambient", note: "Slow evolving pads, no drums", tempo: 66 },
  chiptune: { label: "Chiptune", note: "Square leads, triangle bass, 8-bit drums", tempo: 138 },
};

const KEYS = ["c", "c#", "d", "d#", "e", "f", "f#", "g", "g#", "a", "a#", "b"];
const SCALES = ["minor", "major", "dorian", "pentatonic", "minorPentatonic"];
const FADE_CURVES = ["linear", "exponential", "logarithmic"];

function formatDuration(seconds) {
  const value = Number(seconds) || 0;
  if (value < 60) return `${value.toFixed(1)} s`;
  const minutes = Math.floor(value / 60);
  return `${minutes}:${String(Math.round(value - minutes * 60)).padStart(2, "0")}`;
}

function formatDb(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return "—";
  return `${number > 0 ? "+" : ""}${number.toFixed(1)} dB`;
}

function waveformPath(peaks, width = 600, height = 70) {
  if (!Array.isArray(peaks) || peaks.length === 0) return "";
  const middle = height / 2;
  const barWidth = width / peaks.length;
  const bars = peaks.map((pair, index) => {
    const [min, max] = Array.isArray(pair) ? pair : [0, 0];
    const x = index * barWidth + barWidth * 0.15;
    const top = middle - Math.min(1, Math.abs(max)) * middle;
    const bottom = middle + Math.min(1, Math.abs(min)) * middle;
    return `<rect x="${x.toFixed(2)}" y="${top.toFixed(2)}" width="${Math.max(0.6, barWidth * 0.7).toFixed(2)}" height="${Math.max(1, bottom - top).toFixed(2)}" rx="0.6" />`;
  });
  return bars.join("");
}

function Waveform({ track, playing, progress, onSeek }) {
  const path = useMemo(() => waveformPath(track?.peaks), [track?.peaks]);
  const color = playing ? "var(--md-sys-color-primary)" : "var(--md-sys-color-outline)";
  return (
    <svg
      viewBox="0 0 600 70"
      preserveAspectRatio="none"
      role="img"
      aria-label="Waveform"
      onClick={(event) => {
        if (!onSeek) return;
        const rect = event.currentTarget.getBoundingClientRect();
        onSeek(Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)));
      }}
      style={{ width: "100%", height: 64, display: "block", cursor: onSeek ? "pointer" : "default" }}
    >
      <line x1="0" y1="35" x2="600" y2="35" stroke="var(--md-sys-color-outline-variant)" strokeWidth="0.5" />
      <g fill={color} opacity={playing ? 0.95 : 0.55}>{path && <g dangerouslySetInnerHTML={{ __html: path }} />}</g>
      {progress > 0 && (
        <line x1={progress * 600} y1="0" x2={progress * 600} y2="70" stroke="var(--md-sys-color-primary)" strokeWidth="1.6" />
      )}
    </svg>
  );
}

function MusicStudio({ showAlert = async () => {}, showConfirm = async () => {} }) {
  // Subscribes to the interface language, so these labels switch instantly.
  useLanguage();
  const [styles, setStyles] = useState(STYLE_META);
  const [tracks, setTracks] = useState([]);
  const [form, setForm] = useState({ style: "lofi", key: "a", scale: "minor", tempo: 84, bars: 4, seed: 7 });
  const [edit, setEdit] = useState({
    trim: true, fadeInMs: 150, fadeOutMs: 500, fadeCurve: "linear", speed: 1,
    gainDb: 0, lowpassHz: 0, highpassHz: 0, reverse: false, loopSeconds: 0, normalize: true,
  });
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState("");
  const [selectedId, setSelectedId] = useState(null);
  const [playingId, setPlayingId] = useState(null);
  const [progress, setProgress] = useState(0);
  const [query, setQuery] = useState("");
  const [showTools, setShowTools] = useState(false);
  const audioRef = useRef(null);

  const selected = useMemo(() => tracks.find((track) => track.id === selectedId) || null, [tracks, selectedId]);

  const refresh = useCallback(async () => {
    try {
      const res = await getMusic();
      setTracks(res.tracks || []);
      if (res.styles && Object.keys(res.styles).length) {
        setStyles((prev) => ({ ...prev, ...Object.fromEntries(Object.entries(res.styles).map(([id, label]) => [id, { ...(prev[id] || {}), label }])) }));
      }
      setError("");
    } catch (err) {
      setError(err.message || String(err));
    }
  }, []);

  useEffect(() => { refresh(); }, [refresh]);

  const play = useCallback((track) => {
    const player = audioRef.current;
    if (!player || !track) return;
    player.src = track.url;
    player.currentTime = 0;
    player.play().then(() => setPlayingId(track.id)).catch((err) => setError(err.message || String(err)));
  }, []);

  const stop = useCallback(() => {
    const player = audioRef.current;
    if (!player) return;
    player.pause();
    setPlayingId(null);
    setProgress(0);
  }, []);

  const toggle = useCallback((track) => {
    if (playingId === track.id) stop();
    else play(track);
  }, [playingId, play, stop]);

  useEffect(() => {
    const onKey = (event) => {
      if (event.target instanceof HTMLElement && ["INPUT", "TEXTAREA", "SELECT"].includes(event.target.tagName)) return;
      if (event.code === "Space" && selected) {
        event.preventDefault();
        toggle(selected);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selected, toggle]);

  const handleGenerate = async () => {
    setBusy(true);
    setError("");
    try {
      const res = await generateMusic(form);
      if (!res.ok) throw new Error(res.error || "Generation failed");
      setTracks(res.tracks || []);
      setSelectedId(res.track.id);
      play(res.track);
    } catch (err) {
      setError(err.message || String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleProcess = async () => {
    if (!selected) return;
    setEditing(true);
    setError("");
    try {
      const res = await processMusic({ id: selected.id, ...edit });
      if (!res.ok) throw new Error(res.error || "Processing failed");
      setTracks(res.tracks || []);
      setSelectedId(res.track.id);
      play(res.track);
    } catch (err) {
      setError(err.message || String(err));
    } finally {
      setEditing(false);
    }
  };

  const handleDelete = async (track) => {
    const ok = await showConfirm({ title: "Delete track", message: `Delete ${track.id}? Its WAV and metadata are removed.` });
    if (!ok) return;
    try {
      const res = await deleteMusic(track.id);
      setTracks(res.tracks || []);
      if (selectedId === track.id) {
        setSelectedId(null);
        stop();
      }
    } catch (err) {
      setError(err.message || String(err));
    }
  };

  const surprise = () => {
    const styleIds = Object.keys(styles);
    const style = styleIds[Math.floor(Math.random() * styleIds.length)];
    setForm({
      style,
      key: KEYS[Math.floor(Math.random() * KEYS.length)],
      scale: SCALES[Math.floor(Math.random() * SCALES.length)],
      tempo: (styles[style]?.tempo || 90) + Math.round((Math.random() - 0.5) * 16),
      bars: 2 + Math.floor(Math.random() * 7),
      seed: 1 + Math.floor(Math.random() * 9999),
    });
  };

  const variation = () => setForm((prev) => ({ ...prev, seed: (Number(prev.seed) || 1) + 1 }));

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return tracks;
    return tracks.filter((track) => `${track.id} ${track.style} ${track.key} ${track.scale} ${track.kind || ""}`.toLowerCase().includes(needle));
  }, [tracks, query]);

  const estimated = (Number(form.bars) * 4 * 60) / (Number(form.tempo) || 84);

  return (
    <div style={{ padding: 24, display: "flex", flexDirection: "column", gap: 16, height: "100%", overflowY: "auto", boxSizing: "border-box" }}>
      <div className="m3-card" style={{ margin: 0 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <Music size={22} style={{ color: "var(--md-sys-color-primary)" }} />
          <div style={{ flex: 1, minWidth: 220 }}>
            <h2 style={{ margin: 0, fontSize: "1.1rem" }}>{tr("Music Studio")}</h2>
            <div style={{ fontSize: "0.78rem", color: "var(--md-sys-color-outline)" }}>
              {tr("Stereo procedural tracks rendered locally — no model, no key. 44.1 kHz / 16-bit WAV.")}
            </div>
          </div>
          <span style={{ fontSize: "0.78rem", fontWeight: 600 }}>
            {formatDuration(estimated)} · {form.bars} bars · {form.tempo} BPM
          </span>
          <button className="m3-btn m3-btn-secondary" onClick={surprise} title="Random style, key, scale and seed" style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <Dices size={15} /> {tr("Surprise me")}
          </button>
          <button className="m3-btn m3-btn-secondary" onClick={variation} title="Same settings, next seed" style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <Shuffle size={15} /> {tr("Variation")}
          </button>
        </div>

        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 14 }}>
          {Object.entries(styles).map(([id, info]) => (
            <button
              key={id}
              type="button"
              className={form.style === id ? "m3-btn m3-btn-filled" : "m3-btn m3-btn-secondary"}
              onClick={() => setForm({ ...form, style: id, tempo: info.tempo || form.tempo })}
              title={info.note || STYLE_META[id]?.note || ""}
              style={{ fontSize: "0.76rem", height: 32 }}
            >
              {info.label || id}
            </button>
          ))}
        </div>
        <div style={{ fontSize: "0.73rem", color: "var(--md-sys-color-outline)", marginTop: 6 }}>
          {styles[form.style]?.note || STYLE_META[form.style]?.note || ""}
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 12, marginTop: 12 }}>
          <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: "0.76rem" }}>
            {tr("Root note")}
            <select
              className="m3-input" value={form.key}
              onChange={(e) => setForm({ ...form, key: e.target.value })}
              style={{ padding: 8, borderRadius: 8, border: "1px solid var(--md-sys-color-outline-variant)", background: "var(--md-sys-color-surface)" }}
            >
              {KEYS.map((key) => <option key={key} value={key}>{key.toUpperCase()}</option>)}
            </select>
          </label>
          <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: "0.76rem" }}>
            {tr("Scale")}
            <select
              className="m3-input" value={form.scale}
              onChange={(e) => setForm({ ...form, scale: e.target.value })}
              style={{ padding: 8, borderRadius: 8, border: "1px solid var(--md-sys-color-outline-variant)", background: "var(--md-sys-color-surface)" }}
            >
              {SCALES.map((scale) => <option key={scale} value={scale}>{scale}</option>)}
            </select>
          </label>
          <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: "0.76rem" }}>
            <span style={{ display: "flex", alignItems: "center", gap: 4 }}><Gauge size={12} /> Tempo: {form.tempo} BPM</span>
            <input type="range" min={50} max={180} step={2} value={form.tempo} onChange={(e) => setForm({ ...form, tempo: Number(e.target.value) })} />
          </label>
          <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: "0.76rem" }}>
            {tr("Bars")}: {form.bars}
            <input type="range" min={1} max={16} step={1} value={form.bars} onChange={(e) => setForm({ ...form, bars: Number(e.target.value) })} />
          </label>
          <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: "0.76rem" }}>
            Seed
            <input
              className="m3-input" type="number" value={form.seed}
              onChange={(e) => setForm({ ...form, seed: Number(e.target.value) || 1 })}
              style={{ padding: 8, borderRadius: 8, border: "1px solid var(--md-sys-color-outline-variant)", background: "var(--md-sys-color-surface)" }}
            />
          </label>
        </div>

        <div style={{ display: "flex", gap: 10, alignItems: "center", marginTop: 14, flexWrap: "wrap" }}>
          <button className="m3-btn m3-btn-filled" onClick={handleGenerate} disabled={busy} style={{ display: "flex", alignItems: "center", gap: 8 }}>
            {busy ? <LoaderCircle size={16} className="progress-spinner" /> : <Wand2 size={16} />}
            {busy ? tr("Rendering…") : tr("Generate track")}
          </button>
          <span style={{ fontSize: "0.73rem", color: "var(--md-sys-color-outline)" }}>
            Same seed and settings give the same track. Space plays the selected one.
          </span>
        </div>
        {error && <div style={{ marginTop: 10, fontSize: "0.78rem", color: "var(--md-sys-color-error)" }}>{error}</div>}
      </div>

      {selected && (
        <div className="m3-card" style={{ margin: 0 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 6 }}>
            <strong style={{ fontSize: "0.9rem" }}>
              {styles[selected.style]?.label || selected.style} · {String(selected.key || "").toUpperCase()} {selected.scale}
            </strong>
            <span style={{ fontSize: "0.73rem", color: "var(--md-sys-color-outline)" }}>
              {formatDuration(selected.durationSeconds)} · {selected.tempo} BPM · {selected.sampleRate} Hz ·{" "}
              {selected.channels === 2 ? "stereo" : "mono"}
              {selected.analysis ? ` · peak ${formatDb(selected.analysis.peakDb)} · RMS ${formatDb(selected.analysis.rmsDb)}` : ""}
            </span>
            <span style={{ flex: 1 }} />
            <button className="m3-btn m3-btn-tonal" onClick={() => toggle(selected)} style={{ display: "flex", alignItems: "center", gap: 6 }}>
              {playingId === selected.id ? <Square size={14} /> : <Play size={14} />}
              {playingId === selected.id ? tr("Stop") : tr("Play")}
            </button>
            <a className="m3-btn m3-btn-outlined" href={selected.url} download={`${selected.id}.wav`} style={{ display: "flex", alignItems: "center", gap: 6, textDecoration: "none" }}>
              <Download size={14} /> WAV
            </a>
            <a
              className="m3-btn m3-btn-outlined"
              href={`/api/music/midi?id=${encodeURIComponent(selected.id)}`}
              download={`${selected.id}.mid`}
              title="Download the chord progression as a MIDI file (opens in any DAW)"
              style={{ display: "flex", alignItems: "center", gap: 6, textDecoration: "none" }}
            >
              <FileMusic size={14} /> MIDI
            </a>
          </div>
          <Waveform
            track={selected}
            playing={playingId === selected.id}
            progress={playingId === selected.id ? progress : 0}
            onSeek={(ratio) => {
              const player = audioRef.current;
              if (!player || !selected) return;
              if (playingId !== selected.id) play(selected);
              const apply = () => { player.currentTime = ratio * (player.duration || selected.durationSeconds || 0); };
              if (player.readyState >= 1) apply();
              else player.addEventListener("loadedmetadata", apply, { once: true });
            }}
          />
          <div style={{ fontSize: "0.71rem", color: "var(--md-sys-color-outline)", marginTop: 2 }}>
            Chords: {Array.isArray(selected.chords) ? selected.chords.map((chord) => `${chord.notes?.join(" ")}`).join(" → ") : "—"}
          </div>
        </div>
      )}

      <div className="m3-card" style={{ margin: 0 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <Scissors size={18} />
          <strong style={{ fontSize: "0.9rem" }}>{tr("Audio tools")}</strong>
          <span style={{ fontSize: "0.73rem", color: "var(--md-sys-color-outline)" }}>
            {selected ? `On ${selected.id}` : "Select a track first"} — always writes a copy
          </span>
          <span style={{ flex: 1 }} />
          <button className="m3-btn m3-btn-outlined" onClick={() => setShowTools((open) => !open)} style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <Filter size={14} /> {showTools ? "Hide" : "More controls"}
          </button>
          <button className="m3-btn m3-btn-outlined" onClick={refresh} style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <RefreshCw size={14} /> {tr("Refresh")}
          </button>
        </div>

        <div style={{ display: "flex", gap: 14, flexWrap: "wrap", alignItems: "flex-end", marginTop: 10 }}>
          <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: "0.76rem" }}>
            Speed: {edit.speed}×
            <input type="range" min={0.5} max={2} step={0.25} value={edit.speed} onChange={(e) => setEdit({ ...edit, speed: Number(e.target.value) })} />
          </label>
          <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: "0.76rem" }}>
            <span style={{ display: "flex", alignItems: "center", gap: 4 }}><Volume2 size={12} /> Gain: {edit.gainDb} dB</span>
            <input type="range" min={-12} max={12} step={1} value={edit.gainDb} onChange={(e) => setEdit({ ...edit, gainDb: Number(e.target.value) })} />
          </label>
          <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: "0.76rem" }}>
            Fade in: {edit.fadeInMs} ms
            <input type="range" min={0} max={3000} step={50} value={edit.fadeInMs} onChange={(e) => setEdit({ ...edit, fadeInMs: Number(e.target.value) })} />
          </label>
          <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: "0.76rem" }}>
            Fade out: {edit.fadeOutMs} ms
            <input type="range" min={0} max={4000} step={50} value={edit.fadeOutMs} onChange={(e) => setEdit({ ...edit, fadeOutMs: Number(e.target.value) })} />
          </label>
          <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: "0.76rem" }}>
            Fade curve
            <select
              className="m3-input" value={edit.fadeCurve}
              onChange={(e) => setEdit({ ...edit, fadeCurve: e.target.value })}
              style={{ padding: 8, borderRadius: 8, border: "1px solid var(--md-sys-color-outline-variant)", background: "var(--md-sys-color-surface)" }}
            >
              {FADE_CURVES.map((curve) => <option key={curve} value={curve}>{curve}</option>)}
            </select>
          </label>
          <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: "0.78rem" }}>
            <input type="checkbox" checked={edit.trim} onChange={(e) => setEdit({ ...edit, trim: e.target.checked })} /> Trim
          </label>
          <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: "0.78rem" }}>
            <input type="checkbox" checked={edit.normalize} onChange={(e) => setEdit({ ...edit, normalize: e.target.checked })} /> Normalise
          </label>
          <button className="m3-btn m3-btn-tonal" onClick={handleProcess} disabled={!selected || editing} style={{ display: "flex", alignItems: "center", gap: 8 }}>
            {editing ? <LoaderCircle size={15} className="progress-spinner" /> : <Scissors size={15} />}
            {editing ? "Processing…" : "Apply to copy"}
          </button>
        </div>

        {showTools && (
          <div style={{ display: "flex", gap: 14, flexWrap: "wrap", alignItems: "flex-end", marginTop: 12, paddingTop: 12, borderTop: "1px solid var(--md-sys-color-outline-variant)" }}>
            <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: "0.76rem" }}>
              Low-pass: {edit.lowpassHz ? `${edit.lowpassHz} Hz` : "off"}
              <input type="range" min={0} max={12000} step={250} value={edit.lowpassHz} onChange={(e) => setEdit({ ...edit, lowpassHz: Number(e.target.value) })} />
            </label>
            <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: "0.76rem" }}>
              High-pass: {edit.highpassHz ? `${edit.highpassHz} Hz` : "off"}
              <input type="range" min={0} max={4000} step={50} value={edit.highpassHz} onChange={(e) => setEdit({ ...edit, highpassHz: Number(e.target.value) })} />
            </label>
            <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: "0.76rem" }}>
              <span style={{ display: "flex", alignItems: "center", gap: 4 }}><Repeat size={12} /> Loop to: {edit.loopSeconds ? `${edit.loopSeconds} s` : "off"}</span>
              <input type="range" min={0} max={60} step={2} value={edit.loopSeconds} onChange={(e) => setEdit({ ...edit, loopSeconds: Number(e.target.value) })} />
            </label>
            <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: "0.78rem" }}>
              <input type="checkbox" checked={edit.reverse} onChange={(e) => setEdit({ ...edit, reverse: e.target.checked })} /> <RotateCcw size={13} /> Reverse
            </label>
            <span style={{ fontSize: "0.72rem", color: "var(--md-sys-color-outline)", display: "flex", alignItems: "center", gap: 4 }}>
              <Timer size={12} /> Order: filter → reverse → fade → speed → gain → loop → normalise
            </span>
          </div>
        )}
      </div>

      <div className="m3-card" style={{ margin: 0 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8, flexWrap: "wrap" }}>
          <strong style={{ fontSize: "0.9rem" }}>{tr("Tracks")}</strong>
          <span style={{ fontSize: "0.73rem", color: "var(--md-sys-color-outline)" }}>{tracks.length} saved in app/music</span>
          <span style={{ flex: 1 }} />
          <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: "0.75rem" }}>
            <Search size={13} />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Filter…"
              style={{ padding: "4px 8px", borderRadius: 8, border: "1px solid var(--md-sys-color-outline-variant)", background: "var(--md-sys-color-surface)", color: "inherit", fontSize: "0.75rem" }}
            />
          </label>
        </div>
        <audio
          ref={audioRef}
          onEnded={() => { setPlayingId(null); setProgress(0); }}
          onTimeUpdate={() => {
            const player = audioRef.current;
            if (!player || !Number.isFinite(player.duration) || !player.duration) return;
            setProgress(player.currentTime / player.duration);
          }}
          style={{ display: "none" }}
        />
        {filtered.length === 0 && (
          <div style={{ fontSize: "0.8rem", color: "var(--md-sys-color-outline)" }}>
            {tracks.length === 0 ? "No tracks yet — pick a style and press Generate track." : "No track matches that filter."}
          </div>
        )}
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {filtered.map((track) => (
            <div
              key={track.id}
              onClick={() => setSelectedId(track.id)}
              style={{
                display: "flex", alignItems: "center", gap: 10, padding: "10px 12px", cursor: "pointer",
                borderRadius: "var(--md-shape-corner-medium)",
                border: `1px solid ${selectedId === track.id ? "var(--md-sys-color-primary)" : "var(--md-sys-color-outline-variant)"}`,
                background: "var(--md-sys-color-surface-variant)",
              }}
            >
              <button
                className="m3-btn m3-btn-tonal"
                onClick={(event) => { event.stopPropagation(); toggle(track); }}
                title={playingId === track.id ? tr("Stop") : tr("Play")}
                style={{ width: 34, height: 34, padding: 0, display: "flex", alignItems: "center", justifyContent: "center" }}
              >
                {playingId === track.id ? <Square size={14} /> : <Play size={14} />}
              </button>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: "0.82rem", fontWeight: 600 }}>
                  {styles[track.style]?.label || track.style} · {String(track.key || "").toUpperCase()} {track.scale}
                  {track.kind === "edited" ? " · edit" : ""}
                </div>
                <div style={{ fontSize: "0.71rem", color: "var(--md-sys-color-outline)" }}>
                  {formatDuration(track.durationSeconds)} · {track.tempo} BPM · {track.bars} bars · seed {track.seed}
                  {track.channels ? ` · ${track.channels === 2 ? "stereo" : "mono"}` : ""}
                  {track.analysis ? ` · ${formatDb(track.analysis.rmsDb)} RMS` : ""}
                </div>
              </div>
              <a
                className="m3-btn m3-btn-outlined"
                href={track.url}
                download={`${track.id}.wav`}
                onClick={(event) => event.stopPropagation()}
                title="Download WAV"
                style={{ display: "flex", alignItems: "center", gap: 6, textDecoration: "none" }}
              >
                <Download size={14} /> WAV
              </a>
              <a
                className="m3-btn m3-btn-outlined"
                href={`/api/music/midi?id=${encodeURIComponent(track.id)}`}
                download={`${track.id}.mid`}
                onClick={(event) => event.stopPropagation()}
                title="Download MIDI"
                style={{ display: "flex", alignItems: "center" }}
              >
                <FileMusic size={14} />
              </a>
              <button
                className="m3-btn m3-btn-outlined"
                onClick={(event) => { event.stopPropagation(); handleDelete(track); }}
                title="Delete track"
                style={{ display: "flex", alignItems: "center" }}
              >
                <Trash2 size={14} />
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export default memo(MusicStudio);
