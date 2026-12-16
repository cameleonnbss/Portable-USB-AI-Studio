/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..", "..", "app", "frontend", "src");

test("the model card offers the five context windows with memory estimate and refuses an unsupported one", () => {
  const manager = fs.readFileSync(path.join(root, "components", "ModelManager.jsx"), "utf8");
  const api = fs.readFileSync(path.join(root, "services", "api.js"), "utf8");
  const css = fs.readFileSync(path.join(root, "App.css"), "utf8");
  assert.match(manager, /const LLM_CONTEXT_CHOICES = \[2048, 4096, 8192, 16384, 32768\]/, "all five windows are offered");
  assert.match(manager, /className="chat-settings-select model-context-select"/, "the picker is on the model card");
  assert.match(manager, /LLM_CONTEXT_CHOICES\.map\(\(value\) =>/, "the picker lists every window");
  assert.match(manager, /tr\("Estimated memory"\)/, "the card shows the memory estimate");
  assert.match(manager, /model-context-warning/, "an unsupported value is explained inline");
  assert.match(manager, /contextSize: context,/, "the chosen window is sent before loading");
  assert.match(manager, /disabled=\{isBusy \|\| contextUnsupported\}/, "loading is disabled for an unsupported window");
  assert.match(manager, /Context window not supported/, "the loader refuses with a clear title");
  assert.match(api, /maxContext: Number\(model\?\.maxContext\) \|\| null/, "the API keeps maxContext");
  assert.match(api, /memoryEstimates: Array\.isArray\(model\?\.memoryEstimates\)/, "the API keeps the memory estimates");
  assert.match(css, /\.model-context-row/, "the context row has its own layout");
});

test("model card action labels wrap inside their button in every theme", () => {
  const css = fs.readFileSync(path.join(root, "App.css"), "utf8");
  const block = css.slice(css.indexOf(".local-model-facts .m3-btn {"), css.indexOf(".local-model-facts .m3-btn svg"));
  assert.match(block, /white-space: normal/, "the action button wraps instead of overflowing its column");
  assert.match(block, /max-width: 100%/, "the button cannot exceed its facts column");
  assert.match(block, /min-height: 32px/, "a wrapped button keeps its touch height");
});
