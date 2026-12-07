/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

// First-run wizard. Opens once on a fresh stick, and any time from the Control
// Center. Four short steps: what this is, which model to get, what the agent may
// do, and a checklist you can return to later.

import React, { useEffect, useState } from "react";
import {
  Sparkles, ArrowRight, ArrowLeft, X, Download, CheckCircle2, Circle,
  Cpu, HardDrive, ExternalLink, LoaderCircle, ShieldCheck, Rocket, Baby,
} from "lucide-react";
import { ModelBadge } from "./ModelIcons";
import {
  getSetupWizard,
  getStudioPermissions,
  saveStudioPermissions,
  downloadSuggestedModel,
  completeSetupWizard,
} from "../services/api";
import "./StudioControl.css";

const STEPS = ["Welcome", "Models", "Permissions", "Ready"];

function gb(value) {
  const number = Number(value) || 0;
  return number >= 10 ? `${Math.round(number)} GB` : `${Math.round(number * 10) / 10} GB`;
}

const KEY_CAPABILITIES = [
  "media.image",
  "media.video",
  "models.download",
  "files.write",
  "shell.run",
  "usb.migrate",
];

export default function SetupWizard({ open = false, onClose = () => {}, showAlert = async () => {} }) {
  const [step, setStep] = useState(0);
  const [wizard, setWizard] = useState(null);
  const [capabilities, setCapabilities] = useState([]);
  const [granted, setGranted] = useState([]);
  const [downloading, setDownloading] = useState("");
  const [downloaded, setDownloaded] = useState([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    (async () => {
      try {
        const [payload, permissions] = await Promise.all([getSetupWizard(), getStudioPermissions()]);
        if (cancelled) return;
        setWizard(payload);
        setCapabilities(permissions.capabilities || []);
        setGranted(permissions.permissions || []);
        setStep(0);
        setError("");
      } catch (err) {
        if (!cancelled) setError(err.message || String(err));
      }
    })();
    return () => { cancelled = true; };
  }, [open]);

  if (!open) return null;

  const toggle = (id) => {
    setGranted((previous) => (previous.includes(id) ? previous.filter((entry) => entry !== id) : [...previous, id]));
  };

  const download = async (entry) => {
    setDownloading(entry.id);
    try {
      await downloadSuggestedModel(entry.id);
      setDownloaded((previous) => [...previous, entry.id]);
      await showAlert({
        title: "Download started",
        message: `${entry.name} (${gb(entry.sizeGb)}) is downloading in the background. You can close this wizard; the Model Manager shows progress.`,
      });
    } catch (err) {
      await showAlert({ title: "Download failed", message: err.message, danger: true });
    } finally {
      setDownloading("");
    }
  };

  const finish = async () => {
    setSaving(true);
    try {
      await saveStudioPermissions(granted);
      await completeSetupWizard("done");
      onClose(true);
    } catch (err) {
      setError(err.message || String(err));
    } finally {
      setSaving(false);
    }
  };

  const hardware = wizard?.hardware || {};
  const suggestions = (wizard?.suggestions || []).filter((entry) => entry.fits);

  return (
    <div className="sc-modal-backdrop" role="presentation" onClick={(event) => { if (event.target === event.currentTarget) onClose(false); }}>
      <div className="sc-modal" role="dialog" aria-modal="true" aria-labelledby="setup-title">
        <div className="sc-modal-head">
          <div>
            <h2 id="setup-title">
              {step === 0 && <><Baby size={20} /> Welcome to your studio</>}
              {step === 1 && <><Download size={20} /> Get a model</>}
              {step === 2 && <><ShieldCheck size={20} /> What the agent may do</>}
              {step === 3 && <><Rocket size={20} /> You're all set</>}
            </h2>
            <p>
              {step === 0 && "Everything runs on this stick. No account, no cloud, no telemetry."}
              {step === 1 && "Pick one that fits this machine; nothing here is required."}
              {step === 2 && "Every permission is reversible in the Control Center."}
              {step === 3 && "The same page stays available under Control Center."}
            </p>
          </div>
          <button type="button" className="sc-btn" onClick={() => onClose(false)} aria-label="Close setup">
            <X size={16} />
          </button>
        </div>

        <div className="sc-steps">
          {STEPS.map((label, index) => (
            <div key={label} className={`sc-step-dot ${index <= step ? "done" : ""}`} title={label} />
          ))}
        </div>

        <div className="sc-modal-body">
          {error && <p className="sc-error">{error}</p>}

          {step === 0 && (
            <>
              <div className="sc-hero" style={{ padding: "18px" }}>
                <h2 style={{ fontSize: "1.05rem" }}><Sparkles size={18} /> This PC</h2>
                <p>Models load and unload automatically, so an 8 GB laptop is not offered a 24B model.</p>
                <div className="sc-hero-chips">
                  <span className="sc-chip"><Cpu size={12} /> {hardware.cpu || "CPU"}</span>
                  <span className="sc-chip"><HardDrive size={12} /> {hardware.ramGb ? `${gb(hardware.ramGb)} RAM` : "RAM unknown"}</span>
                  <span className="sc-chip">{hardware.vramGb ? `${gb(hardware.vramGb)} VRAM` : "CPU inference"}</span>
                  <span className="sc-chip">{wizard?.version ? `v${wizard.version}` : ""}</span>
                </div>
              </div>
              <div className="sc-card">
                <h3><CheckCircle2 size={16} /> What is already installed</h3>
                {(wizard?.components || []).map((component) => (
                  <div key={component.id} className="sc-row">
                    {component.installed ? <CheckCircle2 size={16} style={{ color: "#16a34a" }} /> : <Circle size={16} style={{ opacity: 0.5 }} />}
                    <div className="sc-row-main"><div className="sc-row-title">{component.label}</div></div>
                  </div>
                ))}
              </div>
              <a className="sc-link" href={wizard?.repoUrl || "https://github.com/cameleonnbss/Portable-USB-AI-Studio"} target="_blank" rel="noreferrer">
                <ExternalLink size={14} style={{ verticalAlign: "-2px" }} /> Read the project on GitHub
              </a>
            </>
          )}

          {step === 1 && (
            <>
              <p className="sc-sub">
                {wizard ? `${wizard.counts.text} text and ${wizard.counts.image} image models already on this stick.` : ""}
              </p>
              {suggestions.length === 0 && <p className="sc-empty">No suggestion fits this machine — import a smaller GGUF from the Model Manager.</p>}
              {suggestions.slice(0, 8).map((entry) => (
                <div key={entry.id} className="sc-suggestion">
                  <ModelBadge filename={entry.filename} kind={entry.kind} size={15} />
                  <div className="sc-suggestion-main">
                    <b>{entry.name}</b>
                    <span>{entry.why}</span>
                    <span>{gb(entry.sizeGb)} · needs {entry.minRamGb} GB RAM</span>
                  </div>
                  {entry.installed || downloaded.includes(entry.id) ? (
                    <span className="sc-ok">Installed</span>
                  ) : (
                    <button type="button" className="sc-btn" disabled={Boolean(downloading)} onClick={() => download(entry)}>
                      {downloading === entry.id ? <LoaderCircle size={14} className="progress-spinner" /> : <Download size={14} />} Download
                    </button>
                  )}
                </div>
              ))}
            </>
          )}

          {step === 2 && (
            <>
              {capabilities.filter((entry) => KEY_CAPABILITIES.includes(entry.id)).map((entry) => (
                <div className="sc-perm" key={entry.id}>
                  <div className="sc-perm-label">
                    <b>{entry.label}</b>
                    <span>{entry.description}</span>
                  </div>
                  <span className={`sc-risk ${entry.risk}`}>{entry.risk}</span>
                  <label className="sc-switch">
                    <input type="checkbox" checked={granted.includes(entry.id)} onChange={() => toggle(entry.id)} aria-label={entry.label} />
                    <span />
                  </label>
                </div>
              ))}
              <p className="sc-sub">Loading models is already allowed; these are the ones that cost bandwidth, disk or write access.</p>
            </>
          )}

          {step === 3 && (
            <>
              {(wizard?.steps || []).map((entry) => (
                <div key={entry.id} className="sc-row">
                  {entry.done ? <CheckCircle2 size={16} style={{ color: "#16a34a" }} /> : <Circle size={16} style={{ opacity: 0.5 }} />}
                  <div className="sc-row-main">
                    <div className="sc-row-title">{entry.label}{entry.optional ? " (optional)" : ""}</div>
                    <div className="sc-row-meta"><span>{entry.detail}</span></div>
                  </div>
                </div>
              ))}
              <p className="sc-sub">
                Suggested next step: open <b>Control Center</b> to load the best model automatically, or move everything to another USB stick.
              </p>
            </>
          )}
        </div>

        <div className="sc-modal-foot">
          <button type="button" className="sc-btn" onClick={() => { if (step === 0) onClose(false); else setStep(step - 1); }}>
            <ArrowLeft size={14} /> {step === 0 ? "Skip" : "Back"}
          </button>
          <span className="sc-sub">{step + 1} / {STEPS.length}</span>
          {step < STEPS.length - 1 ? (
            <button type="button" className="sc-btn primary" onClick={() => setStep(step + 1)}>
              Continue <ArrowRight size={14} />
            </button>
          ) : (
            <button type="button" className="sc-btn primary" onClick={finish} disabled={saving}>
              {saving ? <LoaderCircle size={14} className="progress-spinner" /> : <Rocket size={14} />} Finish
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
