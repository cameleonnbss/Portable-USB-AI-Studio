/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

// First-run guide. It shows once per browser profile, then stays available
// from the Help link. Both languages are on screen at the same time so a
// beginner never has to find a language switch first.

import React, { useEffect } from "react";
import { Usb, Play, Download, MessageSquare, X, ArrowRight } from "lucide-react";
import "./GettingStartedGuide.css";

const STEPS_FR = [
  {
    icon: Usb,
    title: "Brancher la clé USB",
    text: "Branchez la clé qui contient le studio. Gardez le dossier sur la clé pour rester portable.",
  },
  {
    icon: Play,
    title: "Lancer le studio",
    text: "Windows : ouvrez windows.bat (ou PortableAIStudio-win-x64.exe). Linux : bash linux.sh. macOS : bash mac.sh. Le navigateur s’ouvre.",
  },
  {
    icon: Download,
    title: "Télécharger un modèle",
    text: "Ouvrez le Gestionnaire de modèles. Choisissez Qwen2.5 0.5B pour un premier essai, puis chargez-le. Attendez la fin du téléchargement.",
  },
  {
    icon: MessageSquare,
    title: "Écrire une question",
    text: "Ouvrez Chat. Écrivez votre question. Appuyez sur Entrée. La réponse arrive dans la conversation.",
  },
];

const STEPS_EN = [
  {
    icon: Usb,
    title: "Plug in the USB drive",
    text: "Plug in the drive that holds the studio. Keep the folder on the drive to stay portable.",
  },
  {
    icon: Play,
    title: "Launch the studio",
    text: "Windows: open windows.bat (or PortableAIStudio-win-x64.exe). Linux: bash linux.sh. macOS: bash mac.sh. Your browser opens.",
  },
  {
    icon: Download,
    title: "Download a model",
    text: "Open Model Manager. Choose Qwen2.5 0.5B for a first test, then load it. Wait for the download to finish.",
  },
  {
    icon: MessageSquare,
    title: "Write a question",
    text: "Open Text Chat. Type your question. Press Enter. The answer appears in the conversation.",
  },
];

function Steps({ language, steps }) {
  return (
    <ol className="guide-steps">
      {steps.map((step, index) => {
        const Icon = step.icon;
        return (
          <li className="guide-step" key={step.title}>
            <span className="guide-step-icon" aria-hidden="true">
              <Icon size={21} />
              <span className="guide-step-number">{index + 1}</span>
            </span>
            <span className="guide-step-copy">
              <span className="guide-step-title">{step.title}</span>
              <span className="guide-step-text">{step.text}</span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

export default function GettingStartedGuide({ open = false, onClose = () => {}, onOpenModels = () => {} }) {
  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (event) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="guide-backdrop" role="presentation">
      <div
        className="guide-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="getting-started-title"
      >
        <div className="guide-header">
          <div>
            <div className="guide-eyebrow">Local AI Studio</div>
            <h2 className="guide-title" id="getting-started-title">
              Bien démarrer <span aria-hidden="true">·</span> Get started
            </h2>
            <p className="guide-intro">
              Quatre étapes, sans connaissance technique. Four steps, no technical knowledge needed.
            </p>
          </div>
          <button className="guide-close" type="button" onClick={onClose} aria-label="Fermer / Close">
            <X size={22} />
          </button>
        </div>

        <div className="guide-columns">
          <section className="guide-column" lang="fr" aria-labelledby="guide-fr">
            <div className="guide-language">
              <span className="guide-language-dot" aria-hidden="true">FR</span>
              <h3 id="guide-fr">Français</h3>
            </div>
            <Steps language="fr" steps={STEPS_FR} />
          </section>

          <section className="guide-column" lang="en" aria-labelledby="guide-en">
            <div className="guide-language">
              <span className="guide-language-dot" aria-hidden="true">EN</span>
              <h3 id="guide-en">English</h3>
            </div>
            <Steps language="en" steps={STEPS_EN} />
          </section>
        </div>

        <section className="guide-shortcuts" aria-labelledby="guide-shortcuts-title">
          <h3 id="guide-shortcuts-title">Raccourcis clavier · Keyboard shortcuts</h3>
          <div className="guide-shortcuts-grid">
            <div><kbd>Entrée</kbd><span>Envoyer le message · Send the message</span></div>
            <div><kbd>Maj + Entrée</kbd><span>Nouvelle ligne · New line</span></div>
            <div><kbd>Ctrl + K</kbd><span>Chercher dans les conversations (dans Chat) · Search conversations (in Text Chat)</span></div>
            <div><kbd>Échap</kbd><span>Arrêter la génération · Stop generation</span></div>
          </div>
          <p>Sur macOS, utilisez <kbd>⌘</kbd> au lieu de Ctrl. En dehors de Chat, Ctrl + K ouvre la palette de commandes.</p>
        </section>

        <div className="guide-footer">
          <p className="guide-help-hint">
            Ce guide reste accessible par le lien <strong>Aide</strong> dans le menu. /
            Open it again from the <strong>Help</strong> link in the menu.
          </p>
          <div className="guide-actions">
            <button className="m3-btn m3-btn-outlined" type="button" onClick={onClose}>
              Fermer / Close
            </button>
            <button className="m3-btn m3-btn-filled" type="button" onClick={onOpenModels}>
              Gestionnaire de modèles / Model Manager
              <ArrowRight size={16} />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
