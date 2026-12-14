/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * When the local server stops answering, the studio waits longer after each
 * failed try. The delay is capped so a returned server is noticed quickly.
 */

export const RETRY_STEPS_SECONDS = Object.freeze([2, 4, 8, 16, 30]);

/** Attempt 0 waits 2 s, then 4, 8, 16, and 30 s for every later attempt. */
export function nextRetryDelay(attempt) {
  const index = Math.max(0, Math.min(
    RETRY_STEPS_SECONDS.length - 1,
    Math.floor(Number(attempt) || 0),
  ));
  return RETRY_STEPS_SECONDS[index];
}

/** Whole seconds, never negative, for the banner countdown. */
export function retrySecondsLeft(deadline, now = Date.now()) {
  return Math.max(0, Math.ceil((Number(deadline) - Number(now)) / 1000));
}
