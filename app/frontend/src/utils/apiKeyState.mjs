/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * Track saved cloud API keys: a key that was present and is gone after a save
 * is shown as removed until a new key is stored for that provider.
 */

export function apiKeyState({ isSet = false, removed = false } = {}) {
  if (isSet) return "set";
  if (removed) return "removed";
  return "empty";
}

/** Provider ids that were set before a save and are missing after it. */
export function removedApiKeyIds(beforeKeys = {}, afterKeys = {}) {
  const before = beforeKeys && typeof beforeKeys === "object" ? beforeKeys : {};
  const after = afterKeys && typeof afterKeys === "object" ? afterKeys : {};
  return Object.keys(before).filter((id) => Boolean(before[id]) && !after[id]);
}

/** Update the removed marker list after a save or a single-key removal. */
export function nextRemovedApiKeys(previous = [], beforeKeys = {}, afterKeys = {}) {
  const next = new Set(Array.isArray(previous) ? previous : []);
  const after = afterKeys && typeof afterKeys === "object" ? afterKeys : {};
  for (const [id, value] of Object.entries(after)) {
    if (value) next.delete(id);
  }
  for (const id of removedApiKeyIds(beforeKeys, after)) next.add(id);
  return [...next];
}
