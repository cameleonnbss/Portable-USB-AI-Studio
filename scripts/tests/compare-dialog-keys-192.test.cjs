/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * Keyboard access in the comparison dialogs (1.92.0): answer panes are
 * focusable, labelled scroll regions; live status is announced; the model
 * dialog points to its description; keep buttons name their answer.
 */

"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.resolve(__dirname, "..", "..");
const read = (...parts) => fs.readFileSync(path.join(root, ...parts), "utf8");

test("model comparison panes are labelled, focusable regions with live status", () => {
  const models = read("app", "frontend", "src", "components", "ModelCompareDialog.jsx");
  assert.match(models, /role="dialog" aria-modal="true" aria-labelledby="model-compare-title" aria-describedby="model-compare-description"/);
  assert.match(models, /<p id="model-compare-description"/);
  assert.match(models, /job\.results\.map\(\(item, index\) => \{/);
  assert.match(models, /const headingId = `model-compare-answer-\$\{index\}`;/);
  assert.match(models, /<h4 id=\{headingId\} title=\{item\.model\}>\{item\.model\}<\/h4>/);
  assert.match(models, /role="status" aria-live="polite" aria-atomic="true"/);
  assert.match(models, /role="region"\s+aria-labelledby=\{headingId\}\s+aria-busy=\{active\}\s+tabIndex=\{0\}/);
  assert.match(models, /role="alert" aria-labelledby=\{headingId\} tabIndex=\{0\}/);
  assert.match(models, /aria-label=\{`\$\{tr\("Keep this answer"\)\}: \$\{item\.model\}`\}/);
  assert.match(models, /const target = opener && document\.contains\(opener\) \? opener : document\.querySelector\("\.chat-composer-textarea"\);/);
});

test("answer comparison panes are labelled, focusable regions and keep buttons name their answer", () => {
  const chat = read("app", "frontend", "src", "components", "TextChat.jsx");
  assert.match(chat, /columns\.map\(\(column, columnIndex\) => \{/);
  assert.match(chat, /const headingId = `chat-compare-answer-\$\{column\.key\}-\$\{columnIndex\}`;/);
  assert.match(chat, /<section className="chat-compare-column" key=\{column\.key\} aria-labelledby=\{headingId\}>/);
  assert.match(chat, /<h4 id=\{headingId\}>\{column\.label\}<\/h4>/);
  assert.match(chat, /<div className="chat-compare-text" role="region" aria-labelledby=\{headingId\} tabIndex=\{0\}>/);
  assert.match(chat, /aria-label=\{`\$\{tr\("Keep this one"\)\}: \$\{column\.label\}`\}/);
  assert.match(chat, /const target = opener && document\.contains\(opener\) \? opener : document\.querySelector\("\.chat-composer-textarea"\);/);
});

test("comparison answer panes show a keyboard focus ring", () => {
  const css = read("app", "frontend", "src", "App.css");
  assert.match(css, /\.chat-compare-text:focus-visible\s*\{\s*outline:\s*2px solid var\(--md-sys-color-primary\);\s*outline-offset:\s*2px;\s*\}/);
});

test("comparison dialogs keep their columns and saved picker inside small screens", () => {
  const css = read("app", "frontend", "src", "App.css");
  assert.match(css, /\.chat-compare-grid\s*\{[\s\S]*?flex-shrink:\s*0;[\s\S]*?\}/);
  assert.match(css, /\.chat-compare-saved-pick\s*\{[\s\S]*?overflow:\s*hidden;[\s\S]*?\}/);
  assert.match(css, /\.chat-compare-saved-pick select\s*\{[\s\S]*?max-width:\s*100%;[\s\S]*?overflow:\s*hidden;[\s\S]*?text-overflow:\s*ellipsis;/);
});
