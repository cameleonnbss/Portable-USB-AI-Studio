/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * One word for what the local engine is doing. The top bar shows it on every
 * tab, so the user never has to guess between idle, loading, ready, writing
 * and a real error.
 */

"use strict";

const STATES = ["idle", "loading", "ready", "generating", "error"];

function buildEngineState({ ready = false, running = false, error = "", generating = false, model = "" } = {}) {
  let state = "idle";
  if (String(error || "").trim()) state = "error";
  else if (generating) state = "generating";
  else if (running) state = ready ? "ready" : "loading";
  return {
    state,
    model: String(model || ""),
    error: state === "error" ? String(error) : "",
  };
}

module.exports = { buildEngineState, ENGINE_STATES: STATES };
