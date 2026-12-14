/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * One automatic model reload after the llama.cpp process stops unexpectedly.
 * A second failure keeps the clear error instead of retrying forever.
 */

"use strict";

function isBackendCrashError(error) {
  const text = String(error?.message || error || "");
  return /ECONNREFUSED|ECONNRESET|EPIPE|socket hang up|fetch failed|network error|lost this answer|llama\.cpp exited|backend is not ready/i.test(text);
}

/**
 * @param {object} options
 * @param {() => Promise<void>} options.reload  Load the last model again.
 * @param {() => boolean} options.isReady
 * @param {() => number} [options.now]
 */
function createModelRecovery({ reload, isReady, now = Date.now } = {}) {
  if (typeof reload !== "function") throw new Error("A reload function is required.");
  if (typeof isReady !== "function") throw new Error("An isReady function is required.");
  let attempted = false;
  let running = null;

  function reset() {
    attempted = false;
    running = null;
  }

  async function recover({ reason = "" } = {}) {
    if (isReady()) {
      return { ok: true, reloaded: false, alreadyReady: true, message: "" };
    }
    // A second caller joins the reload already in flight instead of treating
    // it as the forbidden second attempt.
    if (running) return running;
    if (attempted) {
      return {
        ok: false,
        reloaded: false,
        alreadyAttempted: true,
        message: "The local model server stopped. Automatic reload was already tried once. Load the model again from the chat.",
      };
    }

    attempted = true;
    const startedAt = now();
    running = (async () => {
      try {
        await reload();
        if (!isReady()) throw new Error("The model did not answer after the reload.");
        const seconds = Math.max(0, Math.round((now() - startedAt) / 100) / 10);
        return {
          ok: true,
          reloaded: true,
          alreadyAttempted: false,
          seconds,
          message: `The local model server stopped. The model was reloaded automatically in ${seconds} s.`,
        };
      } catch (err) {
        const detail = String(err?.message || err || "unknown error").slice(0, 500);
        return {
          ok: false,
          reloaded: false,
          alreadyAttempted: false,
          error: detail,
          message: `The local model server stopped. Automatic reload failed: ${detail}. Load the model again from the chat.`,
        };
      } finally {
        running = null;
      }
    })();
    return running;
  }

  return {
    recover,
    reset,
    isAttempted: () => attempted,
  };
}

module.exports = { createModelRecovery, isBackendCrashError };
