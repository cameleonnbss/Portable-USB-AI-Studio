/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * At the 834 px tablet width the composer token counter stays compact on one
 * line: the count can shrink with an ellipsis and the clear button keeps its
 * room without pushing past the composer edge.
 */

"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.resolve(__dirname, "..", "..");
const read = (...parts) => fs.readFileSync(path.join(root, ...parts), "utf8");

test("the 834 px tablet layout keeps the token counter and clear button inside the composer", () => {
  const mobile = read("app", "frontend", "src", "mobile.css");
  const blockMatch = mobile.match(/@media \(min-width: 821px\) and \(max-width: 900px\) \{[\s\S]*?\n\}/);
  assert.ok(blockMatch, "a tablet width block covers 834 px");
  const block = blockMatch[0];
  assert.match(block, /\.chat-composer-meta \{[\s\S]*?flex-wrap: nowrap;[\s\S]*?min-width: 0;[\s\S]*?max-width: 100%;/);
  assert.match(block, /\.chat-composer-token-count \{[\s\S]*?min-width: 0;[\s\S]*?overflow: hidden;[\s\S]*?text-overflow: ellipsis;/);
  assert.match(block, /\.chat-composer-clear-btn \{[\s\S]*?flex: 0 0 auto;[\s\S]*?padding: 1px 5px;/);
  assert.match(block, /\.chat-composer-hint \{[\s\S]*?font-size: 0\.62rem !important;/);
});
