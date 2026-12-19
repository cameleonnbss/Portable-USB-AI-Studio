/*
 * A small install offer. It appears only after the browser reports that the
 * app can be installed, and never in standalone or already-installed mode.
 */

import React, { useEffect, useState } from "react";
import { Download, X } from "lucide-react";
import { tr, useLanguage } from "../i18n";
import {
  isStandaloneDisplay,
  markPwaInstalled,
  PWA_DISMISS_KEY,
  PWA_INSTALLED_KEY,
  readPwaFlag,
  shouldHideInstallPrompt,
} from "../utils/pwa.mjs";

export default function PwaInstall() {
  useLanguage();
  const [installEvent, setInstallEvent] = useState(null);
  const [hidden, setHidden] = useState(() => shouldHideInstallPrompt({
    standalone: isStandaloneDisplay(),
    installed: readPwaFlag(PWA_INSTALLED_KEY, typeof localStorage !== "undefined" ? localStorage : null),
    dismissed: readPwaFlag(PWA_DISMISS_KEY, typeof localStorage !== "undefined" ? localStorage : null),
  }));
  const [installing, setInstalling] = useState(false);

  useEffect(() => {
    const onBeforeInstall = (event) => {
      event.preventDefault();
      if (shouldHideInstallPrompt({
        standalone: isStandaloneDisplay(),
        installed: readPwaFlag(PWA_INSTALLED_KEY, localStorage),
        dismissed: readPwaFlag(PWA_DISMISS_KEY, localStorage),
      })) return;
      setInstallEvent(event);
    };
    const onInstalled = () => {
      markPwaInstalled(localStorage);
      setInstallEvent(null);
      setHidden(true);
    };
    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (!installEvent || hidden) return null;

  const install = async () => {
    setInstalling(true);
    try {
      await installEvent.prompt();
      const choice = await installEvent.userChoice;
      if (choice?.outcome === "accepted") {
        markPwaInstalled(localStorage);
        setHidden(true);
      }
    } catch (_) {
      // The browser can withdraw the prompt. Leave the app as it is.
    } finally {
      setInstallEvent(null);
      setInstalling(false);
    }
  };

  const dismiss = () => {
    try { localStorage.setItem(PWA_DISMISS_KEY, "1"); } catch (_) {}
    setInstallEvent(null);
    setHidden(true);
  };

  return (
    <aside className="pwa-install-banner" role="status" aria-live="polite">
      <Download size={17} aria-hidden="true" />
      <div className="pwa-install-copy">
        <strong>{tr("Install this app")}</strong>
        <span>{tr("Opens like an app. The local server stays the source of truth.")}</span>
      </div>
      <button type="button" className="pwa-install-action" onClick={install} disabled={installing}>
        {installing ? tr("Opening…") : tr("Install")}
      </button>
      <button type="button" className="pwa-install-dismiss" onClick={dismiss} aria-label={tr("Not now")} title={tr("Not now")}>
        <X size={16} />
      </button>
    </aside>
  );
}
