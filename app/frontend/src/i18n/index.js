// UI translations — the browser side.
//
// The language list, the catalogs and the lookups live in `catalog.mjs`, which
// has no browser or React dependency so a test can check every language. This
// module adds the two things that need a browser: remembering the choice in
// localStorage and telling the mounted components when it changes.

import { useEffect, useState } from "react";
import {
  DICT,
  LANGUAGES,
  hasLanguage,
  languageIds,
  phraseFor,
  translateFor,
} from "./catalog.mjs";

export { LANGUAGES, hasLanguage, languageIds };

const listeners = new Set();

export function currentLanguage() {
  try {
    const saved = localStorage.getItem("ui_language");
    if (saved && DICT[saved]) return saved;
  } catch (err) { /* private mode: fall through to the browser language */ }
  const browser = String((typeof navigator !== "undefined" && navigator.language) || "en").slice(0, 2).toLowerCase();
  return DICT[browser] ? browser : "en";
}

export function setLanguage(id) {
  if (!DICT[id]) return false;
  try {
    localStorage.setItem("ui_language", id);
    localStorage.setItem("ui_language_explicit", "1");
  } catch (err) { /* ignore */ }
  listeners.forEach((listener) => {
    try { listener(id); } catch (err) { /* a broken listener must not block the rest */ }
  });
  return true;
}

export function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Text for `key` in `language` (defaults to the active one). */
export function translate(key, language = currentLanguage()) {
  return translateFor(language, key);
}

/** Translate a key for the active language. */
export function t(key) {
  return translate(key);
}

/**
 * Translate an English label written inline in a component. Unknown sentences
 * come back unchanged, so a screen can be translated one label at a time.
 */
export function tr(text) {
  return phraseFor(currentLanguage(), text);
}

/** Language of the interface, re-rendering the caller when it changes. */
export function useLanguage() {
  const [language, setLanguageState] = useState(() => currentLanguage());
  useEffect(() => subscribe((next) => setLanguageState(next || currentLanguage())), []);
  return language;
}

export default { LANGUAGES, currentLanguage, setLanguage, subscribe, translate, t, tr, useLanguage };
