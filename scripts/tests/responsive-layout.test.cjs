/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * Phone layout: a long GGUF filename keeps a readable line, and the model
 * actions move under it instead of squeezing the name.
 */

"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.resolve(__dirname, "..", "..");
const read = (...parts) => fs.readFileSync(path.join(root, ...parts), "utf8");

test("a long model name keeps a full line on a 390 px screen", () => {
  const manager = read("app", "frontend", "src", "components", "ModelManager.jsx");
  const mobile = read("app", "frontend", "src", "mobile.css");
  assert.match(manager, /className="local-model-head"/);
  assert.match(manager, /className="local-model-name-block"/);
  assert.match(manager, /className="local-model-name"/);
  assert.match(manager, /className="local-model-actions"/);
  assert.match(mobile, /\.local-model-head\s*\{[\s\S]*?flex-wrap: wrap/);
  assert.match(mobile, /\.local-model-name-block\s*\{[\s\S]*?flex: 1 1 0 !important/);
  assert.match(mobile, /\.local-model-actions\s*\{[\s\S]*?flex: 0 0 100%/);
});
