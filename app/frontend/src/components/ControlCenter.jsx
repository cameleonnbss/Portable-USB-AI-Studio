/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

// Control Center — one page for the parts of the studio that run themselves:
// which model is loaded, what the agent may touch, first-run setup, and moving
// everything to another USB stick.

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Gauge, Cpu, RefreshCw, Zap, Power, ShieldCheck, HardDrive, Sparkles,
  Download, CheckCircle2, Circle, AlertTriangle, ArrowRightLeft, FolderInput,
  ExternalLink, Wand2, Eye, Baby, LoaderCircle,
} from "lucide-react";
import { ModelBadge } from "./ModelIcons";
import { tr, useLanguage } from "../i18n";
import {
  getOrchestratorState,
  autoLoadModel,
  loadOrchestratedModel,
  unloadOrchestratedModel,
  saveStudioPermissions,
  getSetupWizard,
  downloadSuggestedModel,
  getMigrationPlan,
  startMigration,
  getMigrationStatus,
  cancelMigration,
  verifyMigration,
} from "../services/api";
import "./StudioControl.css";

const TASK_BUTTONS = [
  { task: "agent", label: "Code agent", icon: Wand2 },
  { task: "chat", label: "Chat", icon: Sparkles },
  { task: "vision", label: "Vision", icon: Eye },
  { task: "image", label: "Images", icon: Sparkles },
  { task: "video", label: "Video", icon: Sparkles },
];

function gb(value) {
  const number = Number(value) || 0;
  if (number >= 100) return `${Math.round(number)} GB`;
  if (number >= 10) return `${Math.round(number)} GB`;
  return `${Math.round(number * 10) / 10} GB`;
}

function fitClass(verdict) {
  const label = String(verdict?.label || "").toLowerCase();
  if (label.includes("vram")) return "gpu";
  if (label.includes("ram")) return "ram";
  if (label.includes("tight")) return "swap";
  return "no";
}

export default function ControlCenter({ showAlert = async () => {}, onOpenWizard = () => {} }) {
  useLanguage();
  const [state, setState] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [wizard, setWizard] = useState(null);
  const [downloading, setDownloading] = useState("");
  const [target, setTarget] = useState("");
  const [scopes, setScopes] = useState(["data", "skills"]);
  const [plan, setPlan] = useState(null);
  const [migration, setMigration] = useState(null);
  const [migrationError, setMigrationError] = useState("");
  const [verification, setVerification] = useState(null);
  const pollRef = useRef(null);

  const refresh = useCallback(async () => {
    try {
      const next = await getOrchestratorState();
      setState(next);
      setError("");
    } catch (err) {
      setError(err.message || String(err));
    }
  }, []);

  const refreshWizard = useCallback(async () => {
    try { setWizard(await getSetupWizard()); } catch (_) {}
  }, []);

  useEffect(() => { refresh(); refreshWizard(); }, [refresh, refreshWizard]);

  // Counters keep themselves current: the dashboard is never stale by hand.
  useEffect(() => {
    const timer = setInterval(() => { refresh(); }, 15000);
    return () => clearInterval(timer);
  }, [refresh]);

  const loadBest = async (task) => {
    setBusy(`auto-${task}`);
    try {
      const result = await autoLoadModel(task);
      await refresh();
      if (result.result?.already) {
        await showAlert({ title: "Already loaded", message: `${result.result.model} is already in memory.` });
      }
    } catch (err) {
      await showAlert({ title: "Could not load a model", message: err.message, danger: true });
    } finally {
      setBusy("");
    }
  };

  const loadExact = async (model) => {
    setBusy(`load-${model.filename}`);
    try {
      await loadOrchestratedModel(model.filename, model.kind);
      await refresh();
    } catch (err) {
      await showAlert({ title: "Load failed", message: err.message, danger: true });
    } finally {
      setBusy("");
    }
  };

  const unload = async (kind) => {
    setBusy(`unload-${kind}`);
    try {
      await unloadOrchestratedModel(kind);
      await refresh();
    } catch (err) {
      await showAlert({ title: "Unload failed", message: err.message, danger: true });
    } finally {
      setBusy("");
    }
  };

  const togglePermission = async (capability) => {
    if (!state) return;
    const current = state.permissions?.granted || [];
    const next = capability.granted
      ? current.filter((id) => id !== capability.id)
      : [...current, capability.id];
    setState({
      ...state,
      permissions: {
        granted: next,
        capabilities: state.permissions.capabilities.map((entry) => (
          entry.id === capability.id ? { ...entry, granted: !capability.granted } : entry
        )),
      },
    });
    try {
      const saved = await saveStudioPermissions(next);
      setState((previous) => previous && ({
        ...previous,
        permissions: { granted: saved.permissions, capabilities: saved.capabilities },
      }));
    } catch (err) {
      await refresh();
      await showAlert({ title: "Permission not saved", message: err.message, danger: true });
    }
  };

  const download = async (entry) => {
    setDownloading(entry.id);
    try {
      await downloadSuggestedModel(entry.id);
      await showAlert({ title: "Download started", message: `${entry.name} is downloading (${gb(entry.sizeGb)}). Progress is shown in the Model Manager.` });
    } catch (err) {
      await showAlert({ title: "Download failed", message: err.message, danger: true });
    } finally {
      setDownloading("");
    }
  };

  const previewPlan = async () => {
    setMigrationError("");
    setVerification(null);
    try {
      const result = await getMigrationPlan(target, scopes);
      setPlan(result.plan);
    } catch (err) {
      setPlan(null);
      setMigrationError(err.message);
    }
  };

  const copyNow = async () => {
    setMigrationError("");
    try {
      const result = await startMigration(target, scopes);
      setPlan(result.plan);
      setMigration({ ...result.state, active: true, percent: 0, phase: "Preparing" });
    } catch (err) {
      setMigrationError(err.message);
    }
  };

  // Follow the copy while it runs, then stop polling.
  useEffect(() => {
    if (!migration || !migration.active) return undefined;
    pollRef.current = setInterval(async () => {
      try {
        const result = await getMigrationStatus();
        setMigration(result.state);
        if (!result.state.active) {
          clearInterval(pollRef.current);
          pollRef.current = null;
        }
      } catch (_) {}
    }, 1200);
    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
      pollRef.current = null;
    };
  }, [migration && migration.startedAt, migration && migration.active]);

  const toggleScope = (scope) => {
    setScopes((previous) => (previous.includes(scope) ? previous.filter((item) => item !== scope) : [...previous, scope]));
    setPlan(null);
  };

  const models = state?.models || [];
  const loadedText = state?.runtime?.text;
  const loadedImage = state?.runtime?.image;

  const recommendations = useMemo(() => state?.recommendations || [], [state]);

  return (
    <div className="sc-shell">
      <div className="sc-hero">
        <h2><Gauge size={22} /> {tr("Control Center")}</h2>
        <p>{tr("Models load themselves, the agent stays inside the permissions you grant, and the whole studio can move to another USB stick.")}</p>
        <div className="sc-hero-chips">
          <span className={`sc-chip ${loadedText?.loaded ? "live" : "off"}`}>
            <Power size={12} /> {loadedText?.loaded ? `Text: ${loadedText.model}` : "No text model"}
          </span>
          <span className={`sc-chip ${loadedImage?.loaded ? "live" : "off"}`}>
            <Power size={12} /> {loadedImage?.loaded ? `Image: ${loadedImage.model}` : "No image model"}
          </span>
          <span className="sc-chip"><Cpu size={12} /> {state ? `${gb(state.hardware.ramGb)} RAM${state.hardware.vramGb ? ` · ${gb(state.hardware.vramGb)} VRAM` : ""}` : "Detecting…"}</span>
          <span className="sc-chip"><HardDrive size={12} /> {state ? `${state.counts.text} text · ${state.counts.image} image · ${gb(state.counts.totalGb)}` : "Scanning…"}</span>
          <button type="button" className="sc-btn" onClick={refresh} disabled={Boolean(busy)}>
            <RefreshCw size={14} className={busy ? "progress-spinner" : ""} /> Refresh
          </button>
        </div>
        {error && <p className="sc-error" style={{ marginTop: 10 }}>{error}</p>}
      </div>

      <div className="sc-grid">
        <section className="sc-card">
          <h3><Zap size={18} /> Auto-pilot</h3>
          <p className="sc-sub">One click picks the best model that actually fits this machine and loads it.</p>
          <div className="sc-auto-grid">
            {TASK_BUTTONS.map(({ task, label }) => {
              const rec = recommendations.find((entry) => entry.task === task);
              const model = rec?.model ? models.find((entry) => entry.filename === rec.model) : null;
              const isBusy = busy === `auto-${task}`;
              return (
                <div className="sc-auto" key={task}>
                  <strong>{label}</strong>
                  {rec?.model ? (
                    <>
                      <div className="sc-auto-model">{rec.model}</div>
                      <div className="sc-auto-reason">{rec.reason}</div>
                      <div className="sc-score">Score {rec.score}/100{model?.loaded ? " · loaded" : ""}</div>
                      <button
                        type="button"
                        className="sc-btn primary"
                        disabled={isBusy}
                        onClick={() => loadBest(task)}
                      >
                        {isBusy ? <LoaderCircle size={14} className="progress-spinner" /> : <Zap size={14} />}
                        {model?.loaded ? "Reload" : "Load best"}
                      </button>
                    </>
                  ) : (
                    <div className="sc-auto-reason">Nothing downloaded for this task yet.</div>
                  )}
                </div>
              );
            })}
          </div>
          <div className="sc-actions">
            <button type="button" className="sc-btn" onClick={() => unload("text")} disabled={!loadedText?.loaded || Boolean(busy)}>
              <Power size={14} /> Unload text
            </button>
            <button type="button" className="sc-btn" onClick={() => unload("image")} disabled={!loadedImage?.loaded || Boolean(busy)}>
              <Power size={14} /> Unload image
            </button>
            <button type="button" className="sc-btn danger" onClick={() => unload("all")} disabled={(!loadedText?.loaded && !loadedImage?.loaded) || Boolean(busy)}>
              Free all memory
            </button>
          </div>
        </section>

        <section className="sc-card">
          <h3><ShieldCheck size={18} /> Agent permissions</h3>
          <p className="sc-sub">What the Code Agent and Jarvis are allowed to do. Everything off by default that costs time or touches your files.</p>
          <div>
            {(state?.permissions?.capabilities || []).map((capability) => (
              <div className="sc-perm" key={capability.id}>
                <div className="sc-perm-label">
                  <b>{capability.label}</b>
                  <span>{capability.description}</span>
                </div>
                <span className={`sc-risk ${capability.risk}`}>{capability.risk}</span>
                <label className="sc-switch">
                  <input
                    type="checkbox"
                    checked={capability.granted}
                    onChange={() => togglePermission(capability)}
                    aria-label={capability.label}
                  />
                  <span />
                </label>
              </div>
            ))}
          </div>
        </section>

        <section className="sc-card" style={{ gridColumn: "1 / -1" }}>
          <h3><HardDrive size={18} /> Downloaded models ({models.length})</h3>
          <p className="sc-sub">Every model on this stick, with where it can run and one-click load.</p>
          {models.length === 0 ? (
            <p className="sc-empty">No model yet. The setup suggestions below are a good starting point.</p>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {models.map((model) => (
                <div key={`${model.kind}-${model.filename}`} className={`sc-row ${model.loaded ? "is-loaded" : ""}`}>
                  <ModelBadge filename={model.filename} kind={model.kind} size={15} />
                  <div className="sc-row-main">
                    <div className="sc-row-title" title={model.filename}>{model.filename}</div>
                    <div className="sc-row-meta">
                      <span>{gb(model.sizeGb)}</span>
                      <span>{model.family.label}</span>
                      {model.quant && <span>{model.quant.label}</span>}
                      {model.vision && <span>vision</span>}
                      <span className={`sc-fit ${fitClass(model.verdict)}`}>{model.verdict.label}</span>
                      {model.loaded && <span style={{ color: "var(--md-sys-color-success)", fontWeight: 700 }}>loaded</span>}
                    </div>
                  </div>
                  {model.loaded ? (
                    <button type="button" className="sc-btn" onClick={() => unload(model.kind)} disabled={Boolean(busy)}>
                      <Power size={14} /> Unload
                    </button>
                  ) : (
                    <button type="button" className="sc-btn" onClick={() => loadExact(model)} disabled={Boolean(busy)}>
                      {busy === `load-${model.filename}` ? <LoaderCircle size={14} className="progress-spinner" /> : <Zap size={14} />} Load
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="sc-card">
          <h3><Baby size={18} /> Setup & suggested models</h3>
          <p className="sc-sub">{wizard ? `${wizard.doneCount}/${wizard.stepCount} steps done — first launch ${wizard.completed ? "completed" : "not completed"}.` : "Loading setup…"}</p>
          {(wizard?.steps || []).map((step) => (
            <div key={step.id} className="sc-row">
              {step.done ? <CheckCircle2 size={16} style={{ color: "var(--md-sys-color-success)" }} /> : <Circle size={16} style={{ opacity: 0.5 }} />}
              <div className="sc-row-main">
                <div className="sc-row-title">{step.label}{step.optional ? " (optional)" : ""}</div>
                <div className="sc-row-meta"><span>{step.detail}</span></div>
              </div>
            </div>
          ))}
          <div className="sc-actions">
            <button type="button" className="sc-btn primary" onClick={onOpenWizard}>
              <Sparkles size={14} /> Open setup wizard
            </button>
            <a className="sc-btn" href="https://github.com/cameleonnbss/Portable-USB-AI-Studio" target="_blank" rel="noreferrer">
              <ExternalLink size={14} /> Repository
            </a>
          </div>
        </section>

        <section className="sc-card">
          <h3><Download size={18} /> Suggested downloads</h3>
          <p className="sc-sub">Curated models with known-good links, sized for this machine.</p>
          {(wizard?.suggestions || []).slice(0, 6).map((entry) => (
            <div key={entry.id} className={`sc-suggestion ${entry.fits ? "" : "disabled"}`}>
              <ModelBadge filename={entry.filename} kind={entry.kind} size={14} />
              <div className="sc-suggestion-main">
                <b>{entry.name}</b>
                <span>{entry.why}</span>
                <span>{gb(entry.sizeGb)} · needs {entry.minRamGb} GB RAM{entry.fits ? "" : " · too large for this PC"}</span>
              </div>
              {entry.installed ? (
                <span className="sc-ok">Installed</span>
              ) : (
                <button
                  type="button"
                  className="sc-btn"
                  disabled={Boolean(downloading) || !entry.fits}
                  onClick={() => download(entry)}
                >
                  {downloading === entry.id ? <LoaderCircle size={14} className="progress-spinner" /> : <Download size={14} />} Get
                </button>
              )}
            </div>
          ))}
        </section>

        <section className="sc-card" style={{ gridColumn: "1 / -1" }}>
          <h3><ArrowRightLeft size={18} /> Move to another USB stick</h3>
          <p className="sc-sub">Copies settings, conversations, coach data, outputs and (optionally) models to another drive. Nothing is ever deleted from this stick.</p>
          <div className="sc-actions">
            <input
              className="sc-field"
              style={{ flex: 1, minWidth: 240 }}
              placeholder={"Destination folder — e.g. E:\\Studio or /media/usb/Studio"}
              value={target}
              onChange={(event) => { setTarget(event.target.value); setPlan(null); }}
            />
            <button type="button" className="sc-btn" onClick={previewPlan} disabled={!target.trim()}>
              <FolderInput size={14} /> Check destination
            </button>
          </div>
          <div className="sc-actions">
            {[
              { id: "data", label: "Settings, chats & outputs" },
              { id: "skills", label: "Skills" },
              { id: "models", label: "Models (large)" },
            ].map((scope) => (
              <label key={scope.id} className="sc-chip" style={{ cursor: "pointer" }}>
                <input
                  type="checkbox"
                  checked={scopes.includes(scope.id)}
                  onChange={() => toggleScope(scope.id)}
                />
                {scope.label}
              </label>
            ))}
          </div>

          {migrationError && <p className="sc-error">{migrationError}</p>}

          {plan && !migration?.active && (
            <div className="sc-row">
              <div className="sc-row-main">
                <div className="sc-row-title">{plan.files} files · {gb(plan.sizeGb)}</div>
                <div className="sc-row-meta">
                  <span>{plan.target}</span>
                  {plan.freeBytes !== null && <span>{gb(plan.freeBytes / (1024 ** 3))} free</span>}
                  {plan.enoughSpace === false && <span style={{ color: "var(--md-sys-color-error)" }}>Not enough space</span>}
                  {plan.willOverwrite && <span style={{ color: "color-mix(in srgb, #d97706 55%, var(--md-sys-color-on-surface))" }}>Existing studio data will be replaced</span>}
                </div>
              </div>
              <button type="button" className="sc-btn primary" onClick={copyNow} disabled={plan.enoughSpace === false}>
                <ArrowRightLeft size={14} /> Start copy
              </button>
            </div>
          )}

          {migration && (
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <div className="sc-row">
                <div className="sc-row-main">
                  <div className="sc-row-title">
                    {migration.active ? `${migration.phase} — ${migration.files}/${migration.totalFiles} files` : (migration.summary?.complete ? "Copy complete" : migration.summary?.cancelled ? "Copy cancelled" : migration.phase || "Idle")}
                  </div>
                  <div className="sc-row-meta">
                    <span>{migration.percent || 0}%</span>
                    {migration.current && <span>{migration.current}</span>}
                    {migration.summary?.failureCount > 0 && <span style={{ color: "var(--md-sys-color-error)" }}>{migration.summary.failureCount} failures</span>}
                  </div>
                </div>
                {migration.active ? (
                  <button type="button" className="sc-btn danger" onClick={async () => { await cancelMigration(); }}>
                    Cancel
                  </button>
                ) : (
                  <button
                    type="button"
                    className="sc-btn"
                    onClick={async () => {
                      try {
                        const result = await verifyMigration(migration.target || target);
                        setVerification(result);
                      } catch (err) {
                        setVerification({ ok: false, error: err.message });
                      }
                    }}
                  >
                    <CheckCircle2 size={14} /> Verify
                  </button>
                )}
              </div>
              <div className="sc-progress"><div style={{ width: `${migration.percent || 0}%` }} /></div>
              {verification && (
                <p className={verification.ok ? "sc-ok" : "sc-error"}>
                  {verification.ok
                    ? `Verified: ${verification.found.files} files, ${gb(verification.found.sizeGb)} on the destination.`
                    : verification.error || "Verification failed."}
                </p>
              )}
            </div>
          )}

          <p className="sc-sub" style={{ display: "flex", gap: 6, alignItems: "center" }}>
            <AlertTriangle size={14} /> Copy the studio program itself with your file manager; this tool moves your data and models.
          </p>
        </section>
      </div>
    </div>
  );
}
