/*
 * Install-prompt decisions for the PWA. Kept pure so a test can prove that an
 * installed or standalone app never asks again.
 */

export const PWA_DISMISS_KEY = "studio.pwa.install-dismissed";
export const PWA_INSTALLED_KEY = "studio.pwa.installed";

export function isStandaloneDisplay({ matchMedia, navigator } = {}) {
  try {
    if (typeof navigator !== "undefined" && navigator.standalone === true) return true;
    const query = matchMedia || (typeof window !== "undefined" ? window.matchMedia : null);
    return Boolean(query?.("(display-mode: standalone)")?.matches);
  } catch (_) {
    return false;
  }
}

export function readPwaFlag(key, storage) {
  try {
    return storage?.getItem(key) === "1";
  } catch (_) {
    return false;
  }
}

export function shouldHideInstallPrompt({ standalone = false, installed = false, dismissed = false } = {}) {
  return Boolean(standalone || installed || dismissed);
}

export function markPwaInstalled(storage) {
  try {
    storage?.setItem(PWA_INSTALLED_KEY, "1");
    storage?.removeItem(PWA_DISMISS_KEY);
  } catch (_) {}
}
