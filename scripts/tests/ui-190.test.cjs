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

test("tiny and short phones use the compact scrollable chat header", () => {
  const mobile = read("app", "frontend", "src", "mobile.css");
  assert.match(mobile, /@media \(max-height: 520px\) and \(max-width: 950px\), \(max-width: 360px\), \(max-width: 820px\) and \(max-height: 680px\) \{[\s\S]*?\.text-chat-header\s*\{[\s\S]*?flex-wrap:\s*nowrap !important;[\s\S]*?overflow-x:\s*auto;/);
  assert.match(mobile, /@media \(max-width: 820px\) and \(max-height: 560px\) \{\s*\.text-chat-header\s*\{\s*display:\s*none !important;/);
});

test("the 320 px phone keeps the whole model selector on screen", () => {
  const mobile = read("app", "frontend", "src", "mobile.css");
  assert.match(mobile, /@media \(max-width: 340px\) \{\s*\.chat-model-picker\s*\{[\s\S]*?flex:\s*0 0 140px;[\s\S]*?width:\s*140px;[\s\S]*?min-width:\s*140px;/);
});

test("dialog and sheet surfaces are opaque over the theme background", () => {
  const layers = /background-color:\s*var\(--md-sys-color-background[^;]*;\s*background-image:\s*linear-gradient\(var\(--md-sys-color-surface[^;]*\)/;
  for (const parts of [
    ["app", "frontend", "src", "App.css"],
    ["app", "frontend", "src", "components", "FirstLaunchCheck.css"],
    ["app", "frontend", "src", "components", "GettingStartedGuide.css"],
    ["app", "frontend", "src", "components", "CoachStudio.css"],
    ["app", "frontend", "src", "components", "StudioControl.css"],
  ]) {
    assert.match(read(...parts), layers, `${parts.join("/")} needs opaque dialog layers`);
  }
  const css = read("app", "frontend", "src", "App.css");
  assert.match(css, /\.app-dialog\s*\{[\s\S]*?background-color:\s*var\(--md-sys-color-background\);\s*background-image:/);
  assert.match(css, /\.guided-models\s*\{[\s\S]*?background-color:\s*var\(--md-sys-color-background\);\s*background-image:/);
  const control = read("app", "frontend", "src", "components", "StudioControl.css");
  assert.match(control, /\.sc-modal\s*\{[\s\S]*?background-color:\s*var\(--md-sys-color-background\);\s*background-image:/);
  assert.match(control, /\.jw-panel\s*\{[\s\S]*?background-color:\s*var\(--md-sys-color-background\);\s*background-image:/);
});

test("Escape in the drawer search clears the text before closing the drawer", () => {
  const panel = read("app", "frontend", "src", "components", "ConversationPanel.jsx");
  assert.match(panel, /onKeyDown=\{\(event\) => \{\s*\/\/ 1\.90\.0[\s\S]*?if \(event\.key !== "Escape" \|\| !query\) return;\s*event\.preventDefault\(\);\s*event\.stopPropagation\(\);\s*setQuery\(""\);\s*\}\}/);
});

test("remaining touch targets reach 40 px on tablets and the drawer close button reaches 44 px on phones", () => {
  const mobile = read("app", "frontend", "src", "mobile.css");
  const tablet = mobile.match(/@media \(hover: none\) and \(pointer: coarse\) and \(min-width: 821px\) \{[\s\S]*?\n\}/)?.[0] || "";
  assert.ok(tablet, "a touch tablet block exists");
  assert.match(tablet, /\.top-status-bar \.local-server-action,\s*\.top-status-bar \.activity-btn\s*\{[\s\S]*?min-width:\s*40px;[\s\S]*?min-height:\s*40px;/);
  assert.match(tablet, /\.chat-composer \.chat-composer-attach-btn\s*\{\s*min-width:\s*40px;/);
  assert.match(tablet, /\.chat-conversation-settings-toggle\s*\{\s*min-height:\s*40px;/);
  assert.match(tablet, /\.chat-messages \.chat-message-actions button,\s*\.chat-messages \.chat-bubble-actions button\s*\{\s*min-height:\s*40px;/);
  assert.match(tablet, /\.chat-conversation-actions button\s*\{[\s\S]*?width:\s*40px;[\s\S]*?height:\s*40px;[\s\S]*?min-width:\s*40px;/);
  assert.match(mobile, /@media \(hover: none\) and \(pointer: coarse\) \{[\s\S]*?\.chat-export-md-btn\s*\{\s*min-height:\s*40px !important;/);
  assert.match(mobile, /\.chat-conversations-close\s*\{\s*width:\s*44px;\s*min-width:\s*44px;/);
});
