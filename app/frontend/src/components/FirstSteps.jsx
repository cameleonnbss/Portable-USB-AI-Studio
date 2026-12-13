/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * The first-run guide, five lines in the language of the interface. The choice
 * "do not show again" lives on the server, so it survives a closed tab, a new
 * browser and a copied studio folder.
 */

import React from "react";
import { X, ArrowRight, FolderDown, MessageSquare } from "lucide-react";
import { t, useLanguage } from "../i18n";

const STEP_KEYS = [
  "firstSteps.step1",
  "firstSteps.step2",
  "firstSteps.step3",
  "firstSteps.step4",
  "firstSteps.step5",
];

export default function FirstSteps({ onDismiss = () => {}, onOpenModels = () => {}, onOpenChat = () => {} }) {
  // Re-render at once when the language changes.
  useLanguage();

  return (
    <aside className="first-steps-card" role="dialog" aria-labelledby="first-steps-title">
      <button
        type="button"
        className="first-steps-close"
        onClick={onDismiss}
        aria-label={t("common.close")}
      >
        <X size={18} />
      </button>
      <h2 className="first-steps-title" id="first-steps-title">{t("firstSteps.title")}</h2>
      <ol className="first-steps-list">
        {STEP_KEYS.map((key) => (
          <li key={key}>{t(key)}</li>
        ))}
      </ol>
      <div className="first-steps-actions">
        <button type="button" className="m3-btn m3-btn-text" onClick={onDismiss}>
          {t("firstSteps.dismiss")}
        </button>
        <button type="button" className="m3-btn m3-btn-outlined" onClick={onOpenModels}>
          <FolderDown size={15} /> {t("firstSteps.openModels")}
        </button>
        <button type="button" className="m3-btn m3-btn-filled" onClick={onOpenChat}>
          <MessageSquare size={15} /> {t("firstSteps.openChat")} <ArrowRight size={15} />
        </button>
      </div>
    </aside>
  );
}
