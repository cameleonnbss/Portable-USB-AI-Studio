/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

// First-run guide. It shows once per browser profile, then stays available
// from the Help link. It follows the interface language: French or English.

import React, { useEffect, useRef } from "react";
import { Usb, Play, Download, MessageSquare, X, ArrowRight } from "lucide-react";
import { useLanguage } from "../i18n";
import { trapFocus } from "../utils/focusTrap.mjs";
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

const COPY = {
  en: {
    eyebrow: "Local AI Studio",
    title: "Get started",
    intro: "Four steps, no technical knowledge needed.",
    close: "Close",
    language: "English",
    shortcutsTitle: "Keyboard shortcuts",
    shortcutSend: "Send the message",
    shortcutLine: "New line",
    shortcutSearch: "Search every message, from any tab",
    shortcutNew: "New conversation",
    shortcutStop: "Stop generation and keep the text",
    shortcutExport: "Export the conversation as Markdown",
    shortcutSidebar: "Show or hide the sidebar",
    shortcutHelp: "Show all keyboard shortcuts",
    mac: "On macOS, use ⌘ instead of Ctrl. Ctrl + Shift + K opens the command palette. If the browser keeps Ctrl + N, use Alt + N.",
    help: "Open this guide again from the Help link in the menu.",
    closeBtn: "Close",
    modelsBtn: "Model Manager",
  },
  fr: {
    eyebrow: "Studio IA local",
    title: "Bien démarrer",
    intro: "Quatre étapes, sans connaissance technique.",
    close: "Fermer",
    language: "Français",
    shortcutsTitle: "Raccourcis clavier",
    shortcutSend: "Envoyer le message",
    shortcutLine: "Nouvelle ligne",
    shortcutSearch: "Chercher dans tous les messages, depuis n'importe quel onglet",
    shortcutNew: "Nouvelle conversation",
    shortcutStop: "Arrêter la génération et garder le texte",
    shortcutExport: "Exporter la conversation en Markdown",
    shortcutSidebar: "Afficher ou masquer le menu latéral",
    shortcutHelp: "Afficher tous les raccourcis clavier",
    mac: "Sur macOS, utilisez ⌘ au lieu de Ctrl. Ctrl + Maj + K ouvre la palette de commandes. Si le navigateur garde Ctrl + N, utilisez Alt + N.",
    help: "Ce guide reste accessible par le lien Aide dans le menu.",
    closeBtn: "Fermer",
    modelsBtn: "Gestionnaire de modèles",
  },
};

function Steps({ steps }) {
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
  const language = useLanguage();
  const french = language === "fr";
  const copy = french ? COPY.fr : COPY.en;
  const panelRef = useRef(null);
  const closeRef = useRef(null);
  const openerRef = useRef(null);

  // 1.94.0 — focus starts on Close, Tab stays in the guide, Escape closes it
  // and focus returns to the Help link or shortcut that opened it.
  useEffect(() => {
    if (!open) return undefined;
    openerRef.current = typeof document !== "undefined" ? document.activeElement : null;
    const timer = setTimeout(() => closeRef.current?.focus(), 30);
    return () => {
      clearTimeout(timer);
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
    const onKeyDown = (event) => {
      if (document.querySelector(".app-dialog")) return;
      if (event.key === "Tab") {
        trapFocus(event, panelRef.current);
        return;
      }
      if (event.key === "Escape") {
        event.preventDefault();
        onClose?.();
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="guide-backdrop" role="presentation">
      <div
        ref={panelRef}
        className="guide-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="getting-started-title"
        aria-describedby="getting-started-intro"
      >
        <div className="guide-header">
          <div>
            <div className="guide-eyebrow">{copy.eyebrow}</div>
            <h2 className="guide-title" id="getting-started-title">{copy.title}</h2>
            <p className="guide-intro" id="getting-started-intro">{copy.intro}</p>
          </div>
          <button ref={closeRef} className="guide-close" type="button" onClick={onClose} aria-label={copy.close}>
            <X size={22} />
          </button>
        </div>

        <div className="guide-columns">
          <section className="guide-column" lang={french ? "fr" : "en"} aria-labelledby="guide-language">
            <div className="guide-language">
              <span className="guide-language-dot" aria-hidden="true">{french ? "FR" : "EN"}</span>
              <h3 id="guide-language">{copy.language}</h3>
            </div>
            <Steps steps={french ? STEPS_FR : STEPS_EN} />
          </section>
        </div>

        <section className="guide-shortcuts" aria-labelledby="guide-shortcuts-title">
          <h3 id="guide-shortcuts-title">{copy.shortcutsTitle}</h3>
          <div className="guide-shortcuts-grid">
            <div><kbd>{french ? "Entrée / Ctrl + Entrée" : "Enter / Ctrl + Enter"}</kbd><span>{copy.shortcutSend}</span></div>
            <div><kbd>{french ? "Maj + Entrée" : "Shift + Enter"}</kbd><span>{copy.shortcutLine}</span></div>
            <div><kbd>Ctrl + K</kbd><span>{copy.shortcutSearch}</span></div>
            <div><kbd>{french ? "Ctrl + N / Alt + N" : "Ctrl + N / Alt + N"}</kbd><span>{copy.shortcutNew}</span></div>
            <div><kbd>{french ? "Échap" : "Escape"}</kbd><span>{copy.shortcutStop}</span></div>
            <div><kbd>Ctrl + E</kbd><span>{copy.shortcutExport}</span></div>
            <div><kbd>Ctrl + B</kbd><span>{copy.shortcutSidebar}</span></div>
            <div><kbd>Ctrl + /</kbd><span>{copy.shortcutHelp}</span></div>
          </div>
          <p>{copy.mac}</p>
        </section>

        <div className="guide-footer">
          <p className="guide-help-hint">{copy.help}</p>
          <div className="guide-actions">
            <button className="m3-btn m3-btn-outlined" type="button" onClick={onClose}>
              {copy.closeBtn}
            </button>
            <button className="m3-btn m3-btn-filled" type="button" onClick={onOpenModels}>
              {copy.modelsBtn}
              <ArrowRight size={16} />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
