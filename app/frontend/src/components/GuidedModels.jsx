/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * The picker shown when a message is sent before any model is loaded. Each row
 * shows the real disk size, an estimated memory need, and a speed only when a
 * benchmark was actually recorded on this computer.
 */

import React, { useEffect, useState } from "react";
import { ArrowRight, Download, Gauge, HardDrive, LoaderCircle, MemoryStick, X } from "lucide-react";
import { benchmarkLlm, getGuidedModels } from "../services/api";
import { tr } from "../i18n";

export default function GuidedModels({ open = false, onClose = () => {}, onLoad = () => {}, onDownload = () => {}, onOpenModels = () => {}, showAlert = async () => {} }) {
  const [models, setModels] = useState([]);
  const [hardware, setHardware] = useState(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return undefined;
    let cancelled = false;
    setLoading(true);
    setError("");
    getGuidedModels()
      .then((payload) => {
        if (cancelled) return;
        setModels(Array.isArray(payload.models) ? payload.models : []);
        setHardware(payload.hardware || null);
      })
      .catch((err) => {
        if (!cancelled) setError(err.message || String(err));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => { cancelled = true; };
  }, [open]);

  const reload = async () => {
    try {
      const payload = await getGuidedModels();
      setModels(Array.isArray(payload.models) ? payload.models : []);
      setHardware(payload.hardware || null);
    } catch (_) {}
  };

  const measure = async (model) => {
    setBusy(model.filename);
    try {
      const result = await benchmarkLlm(model.filename, { includeCpu: true, contextSize: 2048 });
      const winner = result.winner;
      await reload();
      await showAlert({
        title: "Speed measured",
        message: winner?.predicted_per_second
          ? `${model.label}: ${Number(winner.predicted_per_second).toFixed(1)} tokens/s on this machine (${winner.backendMode || "CPU"}).`
          : "The measurement ended without a usable timing. Try again.",
      });
    } catch (err) {
      await showAlert({ title: "Measurement failed", message: err.message || String(err), danger: true });
    } finally {
      setBusy("");
    }
  };

  const use = async (model) => {
    setBusy(model.filename);
    try {
      if (model.installed) {
        await onLoad(model.filename);
        onClose();
      } else {
        await onDownload(model);
      }
    } catch (err) {
      await showAlert({ title: "Could not start", message: err.message || String(err), danger: true });
    } finally {
      setBusy("");
    }
  };

  if (!open) return null;

  return (
    <div className="guided-models-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section className="guided-models" role="dialog" aria-modal="true" aria-label={tr("Choose a model to start")}>
        <header className="guided-models-head">
          <div>
            <h2>{tr("Choose a model to start")}</h2>
            <p>{tr("Three models picked for a first chat. Disk sizes are real, and a speed appears only after a measurement on this machine.")}</p>
          </div>
          <button type="button" className="guided-models-close" onClick={onClose} aria-label={tr("Close")}><X size={18} /></button>
        </header>

        {hardware?.totalBytes > 0 && (
          <div className="guided-models-hardware">
            <MemoryStick size={14} />
            {tr("This machine has")} {hardware.totalLabel} {tr("of memory;")} {String(hardware.availableBytes || 0) > 0 ? `${Math.round(Number(hardware.availableBytes) / 1024 ** 3 * 10) / 10} GB ${tr("free right now.")}` : ""}
          </div>
        )}

        {loading && <div className="guided-models-state"><LoaderCircle size={18} className="progress-spinner" /> {tr("Reading the models…")}</div>}
        {error && <div className="guided-models-state" style={{ color: "var(--md-sys-color-error)" }}>{error}</div>}

        {!loading && models.map((model) => (
          <article key={model.id} className="guided-model-card">
            <div className="guided-model-main">
              <div className="guided-model-title">
                <strong>{model.label}</strong>
                <span className={`guided-model-badge ${model.installed ? "ready" : ""}`}>
                  {model.installed ? tr("On disk") : tr("To download")}
                </span>
              </div>
              <p>{model.why}</p>
              <div className="guided-model-facts">
                <span><HardDrive size={13} /> {model.diskLabel}</span>
                <span><MemoryStick size={13} /> {model.requiredRamLabel}</span>
                <span><Gauge size={13} /> {model.speedLabel}</span>
              </div>
            </div>
            <div className="guided-model-actions">
              {model.installed && (
                <button type="button" className="m3-btn m3-btn-text" disabled={Boolean(busy)} onClick={() => measure(model)}>
                  {busy === model.filename ? <LoaderCircle size={14} className="progress-spinner" /> : <Gauge size={14} />} {tr("Measure")}
                </button>
              )}
              <button type="button" className="m3-btn m3-btn-filled" disabled={Boolean(busy)} onClick={() => use(model)}>
                {busy === model.filename ? <LoaderCircle size={14} className="progress-spinner" /> : model.installed ? <ArrowRight size={14} /> : <Download size={14} />}
                {model.installed ? tr("Load") : tr("Download")}
              </button>
            </div>
          </article>
        ))}

        <footer className="guided-models-foot">
          <button type="button" className="m3-btn m3-btn-outlined" onClick={onOpenModels}>{tr("Open Model Manager")}</button>
          <span>{tr("No speed is invented: a dash means the model was not measured yet.")}</span>
        </footer>
      </section>
    </div>
  );
}
