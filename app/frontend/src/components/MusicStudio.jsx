/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * Music Studio: offline procedural tracks (no model, no download) with a small
 * set of audio tools that produce new WAV files on the local drive.
 */

import React, { memo, useCallback, useEffect, useRef, useState } from "react";
import { Music, Play, Square, RefreshCw, Trash2, Download, Wand2, LoaderCircle, Scissors } from "lucide-react";
import { getMusic, generateMusic, processMusic, deleteMusic } from "../services/api";

const STYLE_INFO = {
  lofi: { label: "Lo-fi", note: "Soft chords, slow bass, dusty beat" },
  synthwave: { label: "Synthwave", note: "Saw pads, driving bass, arpeggio" },
  ambient: { label: "Ambient", note: "Slow pads, no drums" },
  chiptune: { label: "Chiptune", note: "Square leads, 8-bit energy" },
};

const KEYS = ["c", "d", "e", "f", "g", "a", "b", "c#", "eb", "f#", "ab", "bb"];
const SCALES = ["minor", "major", "dorian", "pentatonic", "minorPentatonic"];

function formatDuration(seconds) {
  const value = Number(seconds) || 0;
  if (value < 60) return `${value.toFixed(1)} s`;
  const minutes = Math.floor(value / 60);
  return `${minutes}:${String(Math.round(value - minutes * 60)).padStart(2, "0")}`;
}

function MusicStudio({ showAlert = async () => {}, showConfirm = async () => {} }) {
  const [styles, setStyles] = useState(STYLE_INFO);
  const [tracks, setTracks] = useState([]);
  const [form, setForm] = useState({ style: "lofi", key: "a", scale: "minor", tempo: 84, bars: 4, seed: 7 });
  const [edit, setEdit] = useState({ trim: true, fadeInMs: 0, fadeOutMs: 400, speed: 1, normalize: true });
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState(null);
  const [playingId, setPlayingId] = useState(null);
  const audioRef = useRef(null);

  const refresh = useCallback(async () => {
    try {
      const res = await getMusic();
      setTracks(res.tracks || []);
      if (res.styles && Object.keys(res.styles).length) {
        setStyles((prev) => ({ ...prev, ...Object.fromEntries(Object.entries(res.styles).map(([id, label]) => [id, { ...(prev[id] || {}), label }])) }));
      }
    } catch (err) {
      setError(err.message || String(err));
    }
  }, []);

  useEffect(() => { refresh(); }, [refresh]);

  const handleGenerate = async () => {
    setBusy(true);
    setError("");
    try {
      const res = await generateMusic(form);
      if (!res.ok) throw new Error(res.error || "Generation failed");
      setTracks(res.tracks || []);
      setSelected(res.track);
      showAlert({ title: "Track generated", message: `${STYLE_INFO[res.track.style]?.label || res.track.style} · ${res.track.key} ${res.track.scale} · ${formatDuration(res.track.durationSeconds)} — saved as WAV.` });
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
      setSelected(res.track);
      showAlert({ title: "Audio processed", message: `New file: ${formatDuration(res.track.durationSeconds)} at speed ${edit.speed}×.` });
    } catch (err) {
      setError(err.message || String(err));
    } finally {
      setEditing(false);
    }
  };

  const handleDelete = async (track) => {
    const ok = await showConfirm({ title: "Delete track", message: `Delete ${track.id}? The WAV file is removed too.` });
    if (!ok) return;
    try {
      const res = await deleteMusic(track.id);
      setTracks(res.tracks || []);
      if (selected?.id === track.id) setSelected(null);
    } catch (err) {
      setError(err.message || String(err));
    }
  };

  const togglePlay = (track) => {
    const player = audioRef.current;
    if (!player) return;
    if (playingId === track.id) {
      player.pause();
      setPlayingId(null);
      return;
    }
    player.src = track.url;
    player.play().then(() => setPlayingId(track.id)).catch((err) => setError(err.message || String(err)));
  };

  const duration = (Number(form.bars) * 4 * 60) / (Number(form.tempo) || 84);

  return (
    <div style={{ padding: 24, display: "flex", flexDirection: "column", gap: 16, height: "100%", overflowY: "auto", boxSizing: "border-box" }}>
      <div className="m3-card" style={{ margin: 0 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <Music size={22} style={{ color: "var(--md-sys-color-primary)" }} />
          <div style={{ flex: 1, minWidth: 200 }}>
            <h2 style={{ margin: 0, fontSize: "1.1rem" }}>Music Studio</h2>
            <div style={{ fontSize: "0.78rem", color: "var(--md-sys-color-outline)" }}>
              Procedural tracks generated on your machine — no model, no key. Each render is a 24 kHz WAV.
            </div>
          </div>
          <span style={{ fontSize: "0.76rem", fontWeight: 600 }}>
            {formatDuration(duration)} · {form.bars} bars at {form.tempo} BPM
          </span>
        </div>

        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 14 }}>
          {Object.entries(styles).map(([id, info]) => (
            <button
              key={id}
              type="button"
              className={form.style === id ? "m3-btn m3-btn-filled" : "m3-btn m3-btn-secondary"}
              onClick={() => setForm({ ...form, style: id })}
              title={info.note || STYLE_INFO[id]?.note || ""}
              style={{ fontSize: "0.76rem", height: 32 }}
            >
              {info.label || id}
            </button>
          ))}
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 12, marginTop: 14 }}>
          <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: "0.76rem" }}>
            Root note
            <select
              className="m3-input"
              value={form.key}
              onChange={(e) => setForm({ ...form, key: e.target.value })}
              style={{ padding: 8, borderRadius: 8, border: "1px solid var(--md-sys-color-outline-variant)", background: "var(--md-sys-color-surface)" }}
            >
              {KEYS.map((key) => <option key={key} value={key}>{key.toUpperCase()}</option>)}
            </select>
          </label>
          <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: "0.76rem" }}>
            Scale
            <select
              className="m3-input"
              value={form.scale}
              onChange={(e) => setForm({ ...form, scale: e.target.value })}
              style={{ padding: 8, borderRadius: 8, border: "1px solid var(--md-sys-color-outline-variant)", background: "var(--md-sys-color-surface)" }}
            >
              {SCALES.map((scale) => <option key={scale} value={scale}>{scale}</option>)}
            </select>
          </label>
          <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: "0.76rem" }}>
            Tempo: {form.tempo} BPM
            <input type="range" min={50} max={160} step={2} value={form.tempo} onChange={(e) => setForm({ ...form, tempo: Number(e.target.value) })} />
          </label>
          <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: "0.76rem" }}>
            Bars: {form.bars}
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
            {busy ? "Rendering…" : "Generate track"}
          </button>
          <span style={{ fontSize: "0.73rem", color: "var(--md-sys-color-outline)" }}>
            Same seed and settings give the same track, so you can tweak one value and compare.
          </span>
        </div>

        {error && <div style={{ marginTop: 10, fontSize: "0.78rem", color: "var(--md-sys-color-error)" }}>{error}</div>}
      </div>

      <div className="m3-card" style={{ margin: 0 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10 }}>
          <Scissors size={18} />
          <strong style={{ fontSize: "0.9rem" }}>Audio tools</strong>
          <span style={{ fontSize: "0.73rem", color: "var(--md-sys-color-outline)" }}>
            {selected ? `Selected: ${selected.id} (${formatDuration(selected.durationSeconds)})` : "Select a track below first"}
          </span>
          <span style={{ flex: 1 }} />
          <button className="m3-btn m3-btn-outlined" onClick={refresh} style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <RefreshCw size={14} /> Refresh
          </button>
        </div>
        <div style={{ display: "flex", gap: 14, flexWrap: "wrap", alignItems: "flex-end" }}>
          <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: "0.76rem" }}>
            Speed: {edit.speed}×
            <input type="range" min={0.5} max={2} step={0.25} value={edit.speed} onChange={(e) => setEdit({ ...edit, speed: Number(e.target.value) })} />
          </label>
          <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: "0.76rem" }}>
            Fade in: {edit.fadeInMs} ms
            <input type="range" min={0} max={2000} step={100} value={edit.fadeInMs} onChange={(e) => setEdit({ ...edit, fadeInMs: Number(e.target.value) })} />
          </label>
          <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: "0.76rem" }}>
            Fade out: {edit.fadeOutMs} ms
            <input type="range" min={0} max={4000} step={100} value={edit.fadeOutMs} onChange={(e) => setEdit({ ...edit, fadeOutMs: Number(e.target.value) })} />
          </label>
          <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: "0.78rem" }}>
            <input type="checkbox" checked={edit.trim} onChange={(e) => setEdit({ ...edit, trim: e.target.checked })} /> Trim silence
          </label>
          <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: "0.78rem" }}>
            <input type="checkbox" checked={edit.normalize} onChange={(e) => setEdit({ ...edit, normalize: e.target.checked })} /> Normalise
          </label>
          <button className="m3-btn m3-btn-tonal" onClick={handleProcess} disabled={!selected || editing} style={{ display: "flex", alignItems: "center", gap: 8 }}>
            {editing ? <LoaderCircle size={15} className="progress-spinner" /> : <Scissors size={15} />}
            {editing ? "Processing…" : "Apply to copy"}
          </button>
        </div>
      </div>

      <div className="m3-card" style={{ margin: 0 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
          <strong style={{ fontSize: "0.9rem" }}>Tracks</strong>
          <span style={{ fontSize: "0.73rem", color: "var(--md-sys-color-outline)" }}>{tracks.length} saved in app/music</span>
        </div>
        <audio ref={audioRef} onEnded={() => setPlayingId(null)} style={{ display: "none" }} />
        {tracks.length === 0 && (
          <div style={{ fontSize: "0.8rem", color: "var(--md-sys-color-outline)" }}>No tracks yet — pick a style and press Generate track.</div>
        )}
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {tracks.map((track) => (
            <div
              key={track.id}
              onClick={() => setSelected(track)}
              style={{
                display: "flex", alignItems: "center", gap: 10, padding: "10px 12px", cursor: "pointer",
                borderRadius: "var(--md-shape-corner-medium)",
                border: `1px solid ${selected?.id === track.id ? "var(--md-sys-color-primary)" : "var(--md-sys-color-outline-variant)"}`,
                background: "var(--md-sys-color-surface-variant)",
              }}
            >
              <button
                className="m3-btn m3-btn-tonal"
                onClick={(event) => { event.stopPropagation(); togglePlay(track); }}
                title={playingId === track.id ? "Stop" : "Play"}
                style={{ width: 34, height: 34, padding: 0, display: "flex", alignItems: "center", justifyContent: "center" }}
              >
                {playingId === track.id ? <Square size={14} /> : <Play size={14} />}
              </button>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: "0.82rem", fontWeight: 600 }}>
                  {STYLE_INFO[track.style]?.label || track.style} · {String(track.key || "").toUpperCase()} {track.scale}
                  {track.kind === "edited" ? " · edit" : ""}
                </div>
                <div style={{ fontSize: "0.71rem", color: "var(--md-sys-color-outline)" }}>
                  {formatDuration(track.durationSeconds)} · {track.tempo} BPM · {track.bars} bars · seed {track.seed}
                  {Array.isArray(track.chords) ? ` · chords ${track.chords.map((chord) => chord.degree).join("-")}` : ""}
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
