/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * 1.90.0 UI polish: readable drawer filters, compact chat header on tiny and
 * short phones, opaque dialogs, keyboard focus management, Escape in the
 * conversation search and larger touch targets.
 */

"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.resolve(__dirname, "..", "..");
const read = (...parts) => fs.readFileSync(path.join(root, ...parts), "utf8");

test("drawer filters and sort selects stack their labels above full-width values", () => {
  const css = read("app", "frontend", "src", "App.css");
  const mobile = read("app", "frontend", "src", "mobile.css");
  assert.match(css, /\.chat-conversations-search-filter\s*\{[\s\S]*?flex-direction:\s*column;[\s\S]*?flex:\s*1 1 170px;[\s\S]*?min-height:\s*44px;/);
  assert.match(css, /\.chat-conversations-controls\s*\{[\s\S]*?grid-template-columns:\s*repeat\(auto-fit,\s*minmax\(174px,\s*1fr\)\)/);
  assert.match(css, /\.chat-conversations-sort select,\s*\.chat-conversations-model-filter select\s*\{[\s\S]*?grid-column:\s*1 \/ -1;[\s\S]*?width:\s*100%;/);
  assert.match(mobile, /@media \(hover: none\) and \(pointer: coarse\) \{[\s\S]*?\.chat-conversations-search-filter,\s*\.chat-conversations-sort,\s*\.chat-conversations-model-filter\s*\{[\s\S]*?min-height:\s*46px;[\s\S]*?height:\s*auto;/);
});
