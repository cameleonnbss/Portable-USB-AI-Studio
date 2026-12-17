/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

// Setup wizard. Opens from the Control Center. Five steps: what this is, the
// language, the model shelf, what the agent may do, and a checklist you can
// return to later. The first-run chat panel handles the first model or API key.

import React, { useEffect, useRef, useState } from "react";
import {
  Sparkles, ArrowRight, ArrowLeft, X, Download, CheckCircle2, Circle,
  Cpu, HardDrive, ExternalLink, LoaderCircle, ShieldCheck, Rocket, Baby,
  Globe, Layers, KeyRound,
} from "lucide-react";
import { ModelBadge } from "./ModelIcons";
import {
  getSetupWizard,
  getStudioPermissions,
  saveStudioPermissions,
  downloadSuggestedModel,
  downloadAllSuggestedModels,
  completeSetupWizard,
  setSetupLanguage,
  saveSetupApiKeys,
} from "../services/api";
import { tr, useLanguage } from "../i18n";
import { trapFocus } from "../utils/focusTrap.mjs";
import "./StudioControl.css";

const STEPS = ["Welcome", "Language", "Models", "Permissions", "Ready"];

const KEY_CAPABILITIES = [
  "media.image",
  "media.video",
  "models.download",
  "files.write",
  "shell.run",
  "usb.migrate",
];

const API_KEY_FIELDS = [
  ["openai", "OpenAI"],
  ["anthropic", "Anthropic"],
  ["google", "Google"],
  ["openrouter", "OpenRouter"],
  ["groq", "Groq"],
  ["mistral", "Mistral"],
];

function gb(value) {
  const number = Number(value) || 0;
  return number >= 10 ? `${Math.round(number)} GB` : `${Math.round(number * 10) / 10} GB`;
}

export default function SetupWizard({ open = false, onClose = () => {}, showAlert = async () => {} }) {
  useLanguage();
  const [step, setStep] = useState(0);
  const [wizard, setWizard] = useState(null);
  const [capabilities, setCapabilities] = useState([]);
  const [granted, setGranted] = useState([]);
  const [language, setLanguageState] = useState("");
  const [apiKeys, setApiKeys] = useState({});
  const [downloading, setDownloading] = useState("");
  const [downloaded, setDownloaded] = useState([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const modalRef = useRef(null);
  const headingRef = useRef(null);
  const openerRef = useRef(null);

  const load = async () => {
    const [payload, permissions] = await Promise.all([getSetupWizard(), getStudioPermissions()]);
    setWizard(payload);
    setCapabilities(permissions.capabilities || []);
    const saved = permissions.permissions || [];
    setGranted(saved.length ? saved : KEY_CAPABILITIES);
    setLanguageState(payload.language || "en");
    return payload;
  };

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    (async () => {
      try {
        const payload = await load();
        if (!cancelled) {
          setStep(0);
          setError("");
          if (payload.language) setLanguageState(payload.language);
        }
      } catch (err) {
        if (!cancelled) setError(err.message || String(err));
      }
    })();
    return () => { cancelled = true; };
  }, [open]);

  // 1.94.0 — focus starts on the step title, Tab stays in the wizard,
  // Escape closes it and focus returns to the button that opened it.
  useEffect(() => {
    if (!open) return undefined;
    openerRef.current = typeof document !== "undefined" ? document.activeElement : null;
    return () => {
      const opener = openerRef.current;
      openerRef.current = null;
      if (opener && opener !== document.body && typeof opener.focus === "function" && document.contains(opener)) {
        setTimeout(() => {
          if (document.querySelector(".app-dialog")) return;
          try { opener.focus(); } catch (_) {}
        }, 0);
      }
    };
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const timer = setTimeout(() => headingRef.current?.focus(), 30);
    return () => clearTimeout(timer);
  }, [open, step]);

  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (event) => {
      if (document.querySelector(".app-dialog")) return;
      if (event.key === "Tab") {
        trapFocus(event, modalRef.current);
        return;
      }
      if (event.key === "Escape") {
        event.preventDefault();
        onClose?.(false);
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [open, onClose]);

  if (!open) return null;

  const toggle = (id) => {
    setGranted((previous) => (previous.includes(id) ? previous.filter((entry) => entry !== id) : [...previous, id]));
  };

  const chooseLanguage = async (id) => {
    setLanguageState(id);
    try {
      await setSetupLanguage(id);
      const payload = await getSetupWizard();
      setWizard(payload);
    } catch (err) {
      setError(err.message || String(err));
    }
  };

  const download = async (entry) => {
    setDownloading(entry.id);
    try {
      await downloadSuggestedModel(entry.id);
      setDownloaded((previous) => [...previous, entry.id]);
      await showAlert({
        title: tr("Download started"),
        message: `${entry.name} (${gb(entry.sizeGb)})`,
      });
    } catch (err) {
      await showAlert({ title: tr("Download failed"), message: err.message, danger: true });
    } finally {
      setDownloading("");
    }
  };

  const downloadEverything = async () => {
    setDownloading("all");
    try {
      const ids = (wizard?.catalog?.recommended || []).map((entry) => entry.id);
      const result = await downloadAllSuggestedModels(ids);
      setDownloaded((previous) => [...previous, ...ids]);
      await showAlert({
        title: tr("Downloads queued"),
        message: result.message || `${result.queued || 0}`,
      });
    } catch (err) {
      await showAlert({ title: tr("Download failed"), message: err.message, danger: true });
    } finally {
      setDownloading("");
    }
  };

  const finish = async () => {
    setSaving(true);
    try {
      await saveStudioPermissions(granted);
      const filled = Object.fromEntries(Object.entries(apiKeys).filter(([, value]) => String(value || "").trim()));
      if (Object.keys(filled).length) await saveSetupApiKeys(filled);
      await completeSetupWizard("done");
      onClose(true);
    } catch (err) {
      setError(err.message || String(err));
    } finally {
      setSaving(false);
    }
  };

  const hardware = wizard?.hardware || {};
  const catalog = wizard?.catalog || { groups: [], recommended: [], totalGb: 0 };
  const installed = (entry) => entry.installed || downloaded.includes(entry.id);

  return (
    <div className="sc-modal-backdrop" role="presentation" onClick={(event) => { if (event.target === event.currentTarget) onClose(false); }}>
      <div ref={modalRef} className="sc-modal" role="dialog" aria-modal="true" aria-labelledby="setup-title" aria-describedby="setup-description">
        <div className="sc-modal-head">
          <div>
            <h2 ref={headingRef} tabIndex={-1} id="setup-title">
              {step === 0 && <><Baby size={20} /> {tr("Welcome to your studio")}</>}
              {step === 1 && <><Globe size={20} /> {tr("Choose your language")}</>}
              {step === 2 && <><Download size={20} /> {tr("Build your model shelf")}</>}
              {step === 3 && <><ShieldCheck size={20} /> {tr("What the agent may do")}</>}
              {step === 4 && <><Rocket size={20} /> {tr("You're all set")}</>}
            </h2>
            <p id="setup-description">
              {step === 0 && tr("Everything runs on this stick. No account, no cloud, no telemetry.")}
              {step === 1 && tr("The studio proposes models and voice that speak it, and speaks it back to you.")}
              {step === 2 && tr("Chat, code, uncensored, MoE, vision, images, speech and video — download what fits.")}
              {step === 3 && tr("Every permission is reversible in the Control Center.")}
              {step === 4 && tr("The same page stays available under Control Center.")}
            </p>
          </div>
          <button type="button" className="sc-btn" onClick={() => onClose(false)} aria-label={tr("Close setup")}>
            <X size={16} />
          </button>
        </div>

        <div className="sc-steps" aria-hidden="true">
          {STEPS.map((label, index) => (
            <div key={label} className={`sc-step-dot ${index <= step ? "done" : ""}`} title={tr(label)} />
          ))}
        </div>

        <div className="sc-modal-body">
          {error && <p className="sc-error">{tr(error)}</p>}

          {step === 0 && (
            <>
              <div className="sc-hero" style={{ padding: "18px" }}>
                <h2 style={{ fontSize: "1.05rem" }}><Sparkles size={18} /> {tr("This PC")}</h2>
                <p>{tr("Models load and unload automatically, so an 8 GB laptop is not offered a 24B model.")}</p>
                <div className="sc-hero-chips">
                  <span className="sc-chip"><Cpu size={12} /> {hardware.cpu || "CPU"}</span>
                  <span className="sc-chip"><HardDrive size={12} /> {hardware.ramGb ? `${gb(hardware.ramGb)} RAM` : tr("RAM unknown")}</span>
                  <span className="sc-chip">{hardware.vramGb ? `${gb(hardware.vramGb)} VRAM` : tr("CPU inference")}</span>
                  <span className="sc-chip">{wizard?.version ? `v${wizard.version}` : ""}</span>
                </div>
              </div>
              <div className="sc-card">
                <h3><CheckCircle2 size={16} /> {tr("What is already installed")}</h3>
                {(wizard?.components || []).map((component) => (
                  <div key={component.id} className="sc-row">
                    {component.installed ? <CheckCircle2 size={16} style={{ color: "var(--md-sys-color-success)" }} /> : <Circle size={16} style={{ opacity: 0.5 }} />}
                    <div className="sc-row-main"><div className="sc-row-title">{component.label}</div></div>
                  </div>
                ))}
              </div>
              <a className="sc-link" href={wizard?.repoUrl || "https://github.com/cameleonnbss/Portable-USB-AI-Studio"} target="_blank" rel="noreferrer">
                <ExternalLink size={14} style={{ verticalAlign: "-2px" }} /> {tr("Read the project on GitHub")}
              </a>
            </>
          )}

          {step === 1 && (
            <>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))", gap: 8 }}>
                {(wizard?.languages || []).map((entry) => (
                  <button
                    key={entry.id}
                    type="button"
                    className={`sc-btn ${language === entry.id ? "primary" : ""}`}
                    style={{ justifyContent: "flex-start" }}
                    onClick={() => chooseLanguage(entry.id)}
                  >
                    <Globe size={14} /> {entry.label}
                  </button>
                ))}
              </div>
              <p className="sc-sub" style={{ marginTop: 14 }}>
                {tr("This language picks the default chat models, the voice input, the replies, and the language Jarvis answers in. English models stay available.")}
              </p>
            </>
          )}

          {step === 2 && (
            <>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
                <p className="sc-sub" style={{ margin: 0 }}>
                  {wizard ? `${wizard.counts.text} ${tr("text")} / ${wizard.counts.image} ${tr("image")} ${tr("models already on this stick.")}` : ""}
                </p>
                <button type="button" className="sc-btn primary" disabled={downloading === "all" || catalog.recommended.length === 0} onClick={downloadEverything}>
                  {downloading === "all" ? <LoaderCircle size={14} className="progress-spinner" /> : <Layers size={14} />}
                  {tr("Download everything recommended")} ({gb(catalog.totalGb)})
                </button>
              </div>

              {catalog.groups.length === 0 && <p className="sc-empty">{tr("No suggestion fits this machine — import a smaller GGUF from the Model Manager.")}</p>}

              {catalog.groups.map((group) => (
                <div key={group.id} style={{ marginTop: 14 }}>
                  <h3 style={{ display: "flex", alignItems: "center", gap: 8, margin: "0 0 6px" }}>
                    <Download size={14} /> {group.label}
                  </h3>
                  {group.models.slice(0, 4).map((entry) => (
                    <div key={entry.id} className="sc-suggestion">
                      <ModelBadge filename={entry.filename || entry.name} kind={entry.kind} size={15} />
                      <div className="sc-suggestion-main">
                        <b>{entry.name}</b>
                        <span>{entry.why}</span>
                        <span>≈ {gb(entry.sizeGb)} · {tr("needs")} {entry.minRamGb} GB RAM</span>
                      </div>
                      {installed(entry) ? (
                        <span className="sc-ok">{tr("Installed")}</span>
                      ) : (
                        <button type="button" className="sc-btn" disabled={Boolean(downloading)} onClick={() => download(entry)}>
                          {downloading === entry.id ? <LoaderCircle size={14} className="progress-spinner" /> : <Download size={14} />} {tr("Download")}
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              ))}
            </>
          )}

          {step === 3 && (
            <>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                <p className="sc-sub" style={{ margin: 0 }}>{tr("Everything is on by default so the agent can work for a long time without stopping.")}</p>
                <button type="button" className="sc-btn" onClick={() => setGranted(capabilities.filter((entry) => KEY_CAPABILITIES.includes(entry.id)).map((entry) => entry.id))}>
                  {tr("Allow everything")}
                </button>
              </div>
              {capabilities.filter((entry) => KEY_CAPABILITIES.includes(entry.id)).map((entry) => (
                <div className="sc-perm" key={entry.id}>
                  <div className="sc-perm-label">
                    <b>{tr(entry.label)}</b>
                    <span>{tr(entry.description)}</span>
                  </div>
                  <span className={`sc-risk ${entry.risk}`}>{tr(entry.risk)}</span>
                  <label className="sc-switch">
                    <input type="checkbox" checked={granted.includes(entry.id)} onChange={() => toggle(entry.id)} aria-label={entry.label} />
                    <span />
                  </label>
                </div>
              ))}

              <div className="sc-card" style={{ marginTop: 14 }}>
                <h3 style={{ display: "flex", alignItems: "center", gap: 8 }}><KeyRound size={15} /> {tr("Cloud API keys (optional)")}</h3>
                <p className="sc-sub">{tr("Only if you want a cloud model next to the local ones. Keys stay on this stick.")}</p>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(200px, 1fr))", gap: 8 }}>
                  {API_KEY_FIELDS.map(([id, label]) => (
                    <label key={id} className="sc-sub">
                      {label} {(wizard?.apiKeys || {})[id] ? "· set" : ""}
                      <input
                        className="sc-field"
                        style={{ width: "100%" }}
                        type="password"
                        placeholder={(wizard?.apiKeys || {})[id] ? "•••• set" : "sk-…"}
                        value={apiKeys[id] || ""}
                        onChange={(event) => setApiKeys((previous) => ({ ...previous, [id]: event.target.value }))}
                      />
                    </label>
                  ))}
                </div>
              </div>
            </>
          )}

          {step === 4 && (
            <>
              {(wizard?.steps || []).map((entry) => (
                <div key={entry.id} className="sc-row">
                  {entry.done ? <CheckCircle2 size={16} style={{ color: "var(--md-sys-color-success)" }} /> : <Circle size={16} style={{ opacity: 0.5 }} />}
                  <div className="sc-row-main">
                    <div className="sc-row-title">{tr(entry.label)}{entry.optional ? ` (${tr("optional")})` : ""}</div>
                    <div className="sc-row-meta"><span>{entry.detail}</span></div>
                  </div>
                </div>
              ))}
              <p className="sc-sub">
                {tr("Next: open Studio Agent for memory, skills, connectors and the phone link, or Control Center to load the best model automatically.")}
              </p>
            </>
          )}
        </div>

        <div className="sc-modal-foot">
          <button type="button" className="sc-btn" onClick={() => { if (step === 0) onClose(false); else setStep(step - 1); }}>
            <ArrowLeft size={14} /> {step === 0 ? tr("Skip") : tr("Back")}
          </button>
          <span className="sc-sub">{step + 1} / {STEPS.length}</span>
          {step < STEPS.length - 1 ? (
            <button type="button" className="sc-btn primary" onClick={() => setStep(step + 1)}>
              {tr("Continue")} <ArrowRight size={14} />
            </button>
          ) : (
            <button type="button" className="sc-btn primary" onClick={finish} disabled={saving}>
              {saving ? <LoaderCircle size={14} className="progress-spinner" /> : <Rocket size={14} />} {tr("Finish")}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
