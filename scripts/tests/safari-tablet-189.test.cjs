/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * Safari and tablet layout (1.89.0): the shell follows the visible viewport,
 * safe areas keep controls out of the notch, touch screens get 16 px fields
 * (no Safari zoom), the phone model picker stays readable, the conversation
 * drawer scrolls on short screens and every dialog fits and scrolls inside
 * the visible height. The search box gets a one-tap Clear button.
 */

"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.resolve(__dirname, "..", "..");
const read = (...parts) => fs.readFileSync(path.join(root, ...parts), "utf8");

test("the shell and the sidebar follow the visible viewport on iPad Safari", () => {
  const css = read("app", "frontend", "src", "App.css");
  const ui = read("app", "frontend", "src", "ui.css");
  assert.match(css, /body\s*\{[\s\S]*?height:\s*var\(--app-visible-height,\s*100dvh\)/);
  assert.match(css, /\.app-container\s*\{[\s\S]*?height:\s*var\(--app-visible-height,\s*100dvh\)/);
  assert.match(css, /\.top-status-bar\s*\{[\s\S]*?height:\s*calc\(64px \+ env\(safe-area-inset-top/);
  assert.match(css, /\.top-status-bar\s*\{[\s\S]*?padding-top:\s*env\(safe-area-inset-top/);
  assert.match(css, /\.chat-conversations-panel\s*\{[\s\S]*?height:\s*var\(--app-visible-height,\s*100dvh\)/);
  assert.match(ui, /height:\s*calc\(var\(--app-visible-height,\s*100dvh\) - 20px - env\(safe-area-inset-top/);
  const mobile = read("app", "frontend", "src", "mobile.css");
  assert.match(mobile, /\.top-status-bar\s*\{[\s\S]*?padding-top:\s*calc\(4px \+ env\(safe-area-inset-top/);
  assert.match(mobile, /\.chat-conversations-header\s*\{[\s\S]*?padding-top:\s*calc\(12px \+ env\(safe-area-inset-top/);
});

test("phones in landscape use the phone shell and the top bar stays on one row", () => {
  const app = read("app", "frontend", "src", "App.jsx");
  const mobile = read("app", "frontend", "src", "mobile.css");
  const query = /const PHONE_LAYOUT_QUERY = "\(max-width: 820px\), \(max-height: 520px\) and \(max-width: 950px\)"/;
  assert.match(app, query);
  assert.match(app, /window\.matchMedia\(PHONE_LAYOUT_QUERY\)/);
  assert.match(mobile, /@media \(max-width: 820px\), \(max-height: 520px\) and \(max-width: 950px\) \{/);
  assert.match(mobile, /@media \(max-height: 520px\) and \(max-width: 950px\) \{[\s\S]*?\.top-status-bar\s*\{[\s\S]*?flex-wrap:\s*nowrap/);
  assert.match(mobile, /\.local-server-info\s*\{[\s\S]*?order:\s*0/);
});

test("touch screens keep fields at 16 px so Safari does not zoom", () => {
  const mobile = read("app", "frontend", "src", "mobile.css");
  const block = mobile.match(/@media \(hover: none\) and \(pointer: coarse\) \{[\s\S]*?\n\}/)?.[0] || "";
  assert.ok(block, "a coarse pointer block exists");
  assert.match(block, /input:not\(\[type="file"\]\)[\s\S]*?select,\s*textarea\s*\{[\s\S]*?font-size:\s*16px !important/);
  const tablet = mobile.match(/@media \(hover: none\) and \(pointer: coarse\) and \(min-width: 821px\) \{[\s\S]*?\n\}/)?.[0] || "";
  assert.ok(tablet, "a touch tablet block exists");
  assert.match(tablet, /\.top-status-bar \.sidebar-toggle-btn,[\s\S]*?min-width:\s*40px/);
  assert.match(tablet, /\.text-chat-header \.m3-btn,[\s\S]*?min-height:\s*40px/);
  assert.match(tablet, /\.chat-conversations-search\s*\{[\s\S]*?height:\s*44px/);
});

test("the phone header keeps the model name visible and Clear stays clear of Jarvis", () => {
  const mobile = read("app", "frontend", "src", "mobile.css");
  assert.match(mobile, /\.chat-model-picker\s*\{[\s\S]*?flex:\s*1 1 150px;[\s\S]*?min-width:\s*140px;[\s\S]*?max-width:\s*none/);
  assert.match(mobile, /\.chat-composer-meta\s*\{[\s\S]*?padding:\s*1px 52px 0 4px/);
  const css = read("app", "frontend", "src", "App.css");
  assert.match(css, /@media \(min-width: 821px\) \{[\s\S]*?\.chat-composer-hint\s*\{\s*padding-right:\s*64px/);
});

test("the conversation drawer is a side sheet on tablets and scrolls on short screens", () => {
  const mobile = read("app", "frontend", "src", "mobile.css");
  const panel = read("app", "frontend", "src", "components", "ConversationPanel.jsx");
  const canvas = panel.match(/const focusSearchOnOpen = [\s\S]*?;/)?.[0] || "";
  assert.match(canvas, /matchMedia\("\(max-width: 820px\), \(max-height: 640px\)"\)/);
  assert.match(panel, /autoFocus=\{focusSearchOnOpen\}/);
  assert.match(mobile, /\.chat-conversations-panel\s*\{[\s\S]*?width:\s*min\(420px,\s*100vw\) !important/);
  assert.match(mobile, /@media \(max-width: 640px\) \{[\s\S]*?\.chat-conversations-panel\s*\{[\s\S]*?width:\s*100% !important/);
  assert.match(mobile, /@media \(max-height: 640px\) \{[\s\S]*?\.chat-conversations-panel\s*\{[\s\S]*?overflow-y:\s*auto !important/);
  assert.match(mobile, /\.chat-conversations-list\s*\{\s*flex:\s*0 0 auto;[\s\S]*?overflow-y:\s*visible/);
  assert.match(mobile, /\.mobile-nav-scrim\s*\{[\s\S]*?-webkit-backdrop-filter:\s*blur\(2px\)/);
});

test("all dialogs fit the visible viewport and scroll their whole content", () => {
  const css = read("app", "frontend", "src", "App.css");
  assert.match(css, /\.app-dialog\s*\{[\s\S]*?max-height:\s*calc\(var\(--app-visible-height,\s*100dvh\) - 48px\);[\s\S]*?overflow-y:\s*auto/);
  assert.match(css, /\.chat-compare-dialog\s*\{[\s\S]*?max-height:\s*calc\(var\(--app-visible-height,\s*100dvh\) - 48px\);[\s\S]*?overflow-y:\s*auto/);
  assert.match(css, /\.chat-compare-dialog\s*\{[\s\S]*?width:\s*min\(980px,\s*100%\)/);
  assert.match(css, /\.guided-models\s*\{[\s\S]*?max-height:\s*calc\(var\(--app-visible-height,\s*100dvh\) - 32px\)/);
  assert.match(css, /\.chat-compare-text\s*\{[\s\S]*?min-height:\s*80px;[\s\S]*?max-height:\s*min\(30dvh,\s*220px\)/);
  assert.match(css, /\.model-compare-dialog \.chat-compare-column\s*\{\s*min-height:\s*160px/);
  assert.match(css, /@media \(max-width: 600px\) \{[\s\S]*?\.app-dialog-backdrop\s*\{[\s\S]*?env\(safe-area-inset-top/);
  assert.match(css, /\.chat-compare-backdrop \{ z-index: 950; \}/, "comparison dialogs cover the floating Jarvis button");
  assert.match(read("app", "frontend", "src", "components", "StudioControl.css"), /\.jw-fab \{[\s\S]*?z-index: 940/);
  const sheet = read("app", "frontend", "src", "components", "ShortcutsSheet.jsx");
  assert.doesNotMatch(sheet, /maxHeight:\s*"calc\(100vh/);
  assert.match(css, /\.shortcuts-sheet\s*\{[\s\S]*?max-height:\s*calc\(var\(--app-visible-height,\s*100dvh\) - 24px\)/);
  const control = read("app", "frontend", "src", "components", "StudioControl.css");
  assert.match(control, /\.sc-modal\s*\{[\s\S]*?max-height:\s*min\(calc\(var\(--app-visible-height,\s*100dvh\) - 48px\),\s*900px\)/);
  assert.match(control, /\.sc-modal-backdrop\s*\{[\s\S]*?-webkit-backdrop-filter:\s*blur\(6px\)/);
  const first = read("app", "frontend", "src", "components", "FirstLaunchCheck.css");
  assert.match(first, /\.first-launch-panel\s*\{[\s\S]*?max-height:\s*min\(88dvh,\s*760px\)/);
  const guide = read("app", "frontend", "src", "components", "GettingStartedGuide.css");
  assert.match(guide, /\.guide-panel\s*\{[\s\S]*?max-height:\s*calc\(100dvh - 48px\)/);
  assert.match(guide, /@media \(max-width: 820px\), \(max-height: 520px\) and \(max-width: 950px\)/);
  const coach = read("app", "frontend", "src", "components", "CoachStudio.css");
  assert.match(coach, /\.coach-sheet-backdrop\s*\{[\s\S]*?-webkit-backdrop-filter:\s*blur\(2px\)/);
});

test("the drawer search clears with one tap and uses the translated Clear label", () => {
  const panel = read("app", "frontend", "src", "components", "ConversationPanel.jsx");
  const css = read("app", "frontend", "src", "App.css");
  assert.match(panel, /\{query && \(\s*<button[\s\S]*?className="chat-conversations-search-clear"[\s\S]*?setQuery\(""\)/);
  assert.match(panel, /aria-label=\{tr\("Clear"\)\}/);
  assert.match(css, /\.chat-conversations-search input::-webkit-search-cancel-button[\s\S]*?display:\s*none !important;[\s\S]*?-webkit-appearance:\s*none/);
  assert.match(css, /\.chat-conversations-search-clear\s*\{[\s\S]*?display:\s*inline-flex/);
});

test("every backdrop blur carries the Safari -webkit- prefix", () => {
  const files = [
    ["app", "frontend", "src", "App.css"],
    ["app", "frontend", "src", "mobile.css"],
    ["app", "frontend", "src", "ui.css"],
    ["app", "frontend", "src", "components", "StudioControl.css"],
    ["app", "frontend", "src", "components", "FirstLaunchCheck.css"],
    ["app", "frontend", "src", "components", "GettingStartedGuide.css"],
    ["app", "frontend", "src", "components", "CoachStudio.css"],
  ];
  for (const parts of files) {
    const lines = read(...parts).split("\n");
    lines.forEach((line, index) => {
      if (!/^\s*backdrop-filter:/.test(line)) return;
      const next = lines[index + 1] || "";
      assert.match(next, /^\s*-webkit-backdrop-filter:/, `${parts.join("/")}:${index + 1} needs -webkit-backdrop-filter`);
    });
  }
});
