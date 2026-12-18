/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * Accessibility audit fixes (1.95.0): axe-core found nested controls in the
 * sidebar, unlabelled chevrons and selects, mismatched button names, and a
 * see-through First steps card. These tests keep the structure in place.
 */

"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { pathToFileURL } = require("node:url");

const root = path.resolve(__dirname, "..", "..");
const read = (...parts) => fs.readFileSync(path.join(root, ...parts), "utf8");
const tabKeysUrl = pathToFileURL(path.join(root, "app", "frontend", "src", "utils", "tabKeys.mjs")).href;

test("nextTabIndex moves through tabs with wrap-around, Home and End, and ignores other keys", async () => {
  const { nextTabIndex } = await import(tabKeysUrl);
  assert.equal(nextTabIndex("ArrowRight", 0, 3), 1);
  assert.equal(nextTabIndex("ArrowRight", 2, 3), 0);
  assert.equal(nextTabIndex("ArrowLeft", 0, 3), 2);
  assert.equal(nextTabIndex("ArrowLeft", 2, 3), 1);
  assert.equal(nextTabIndex("ArrowDown", 0, 3), 1);
  assert.equal(nextTabIndex("ArrowUp", 0, 3), 2);
  assert.equal(nextTabIndex("Home", 2, 3), 0);
  assert.equal(nextTabIndex("End", 0, 3), 2);
  assert.equal(nextTabIndex("Enter", 1, 3), null);
  assert.equal(nextTabIndex("a", 1, 3), null);
  assert.equal(nextTabIndex("ArrowRight", 0, 0), null);
  assert.equal(nextTabIndex("ArrowRight", 0, -1), null);
  assert.equal(nextTabIndex("ArrowRight", -1, 3), 0);
  assert.equal(nextTabIndex("ArrowLeft", -1, 3), 2);
});

test("sidebar rows split the history toggle from the navigation button", () => {
  const sidebar = read("app", "frontend", "src", "components", "Sidebar.jsx");
  const css = read("app", "frontend", "src", "App.css");
  const uiCss = read("app", "frontend", "src", "ui.css");
  const mobileCss = read("app", "frontend", "src", "mobile.css");

  assert.equal((sidebar.match(/nav-item nav-item-with-action/g) || []).length, 3);
  assert.equal((sidebar.match(/className="nav-item-main"/g) || []).length, 3);
  assert.equal((sidebar.match(/className="history-toggle-arrow"/g) || []).length, 3);
  assert.doesNotMatch(sidebar, /role="button"[\s\S]{0,700}className="history-toggle-arrow"/);
  for (const id of ["sidebar-chat-history", "sidebar-speech-history", "sidebar-tts-history"]) {
    assert.match(sidebar, new RegExp(`id="${id}"`));
    assert.match(sidebar, new RegExp(`aria-controls="${id}"`));
  }
  assert.equal((sidebar.match(/className="sidebar-history-open"/g) || []).length, 3);
  assert.equal((sidebar.match(/className="sidebar-history-delete"/g) || []).length, 3);
  assert.match(sidebar, /aria-label=\{`\$\{tr\("Delete Conversation"\)\} \$\{conv\.title\}`\}/);
  assert.match(sidebar, /aria-label=\{showHistory \? tr\("Hide chat history"\) : tr\("Show chat history"\)\}/);

  assert.match(css, /\.nav-item-with-action\s*\{\s*padding:\s*0 6px 0 0;\s*\}/);
  assert.match(css, /\.nav-item-main\s*\{[\s\S]*?flex:\s*1 1 auto;[\s\S]*?min-width:\s*0;/);
  assert.match(uiCss, /\.app-container > \.sidebar \.nav-item\.nav-item-with-action\.active::after\s*\{\s*right:\s*40px;\s*\}/);
  assert.match(mobileCss, /\.nav-item\.nav-item-with-action\s*\{\s*padding:\s*0 6px 0 0 !important;\s*\}/);
});

test("Coach tabs form a real tablist with keyboard navigation and labelled panels", () => {
  const coach = read("app", "frontend", "src", "components", "CoachStudio.jsx");
  const css = read("app", "frontend", "src", "components", "CoachStudio.css");
  assert.match(coach, /import \{ nextTabIndex \} from "\.\.\/utils\/tabKeys\.mjs";/);
  assert.match(coach, /const COACH_TABS = \[\s*\{ id: "plan", label: "Plan" \},\s*\{ id: "skills", label: "Skills" \},\s*\{ id: "toolkit", label: "Tools" \},\s*\];/);
  assert.match(coach, /const coachTabRefs = useRef\(\{\}\);/);
  assert.match(coach, /onKeyDown=\{\(event\) => onCoachTabKeyDown\(event, tab\.id\)\}/);
  assert.match(coach, /role="tablist" aria-label="Coach sections"/);
  assert.match(coach, /role="tab"[\s\S]*?id=\{`coach-tab-\$\{tab\.id\}`\}/);
  assert.match(coach, /aria-selected=\{panel === tab\.id\}/);
  assert.match(coach, /aria-controls=\{`coach-panel-\$\{tab\.id\}`\}/);
  assert.match(coach, /tabIndex=\{panel === tab\.id \? 0 : -1\}/);
  for (const id of ["plan", "skills", "toolkit"]) {
    assert.match(coach, new RegExp(`role="tabpanel" id="coach-panel-${id}" aria-labelledby="coach-tab-${id}" tabIndex=\\{0\\} hidden=\\{panel !== "${id}"\\} className="coach-panel"`));
  }
  assert.match(coach, /<select className="coach-input" aria-label="Focus"/);
  assert.match(coach, /<select className="coach-input" aria-label="Memory kind"/);
  assert.match(coach, /<select className="coach-input" aria-label="MCP transport"/);
  assert.match(css, /\.coach-panel:not\(\[hidden\]\)\s*\{\s*display:\s*flex;\s*flex-direction:\s*column;\s*gap:\s*10px;\s*\}/);
});

test("Agents IA chevron buttons have names, state and a details target", () => {
  const agents = read("app", "frontend", "src", "components", "Agents.jsx");
  assert.match(agents, /aria-label=\{expanded === agent\.id \? `Hide details for \$\{agent\.name\}` : `Show details for \$\{agent\.name\}`\}/);
  assert.match(agents, /aria-expanded=\{expanded === agent\.id\}/);
  assert.match(agents, /aria-controls=\{`agent-details-\$\{agent\.id\}`\}/);
  assert.match(agents, /<div id=\{`agent-details-\$\{agent\.id\}`\} hidden=\{expanded !== agent\.id\}/);
  assert.doesNotMatch(agents, /expanded === agent\.id && \(/);
});

test("Chat buttons name matches their visible text and Code Agent exposes its transcript", () => {
  const chatStart = read("app", "frontend", "src", "components", "ChatStart.jsx");
  const textChat = read("app", "frontend", "src", "components", "TextChat.jsx");
  const codeAgent = read("app", "frontend", "src", "components", "CodeAgent.jsx");
  assert.match(chatStart, /aria-label=\{`\$\{isDownloading \? tr\("Downloading"\) : tr\("Download"\)\} \$\{entry\.name\}, \$\{formatModelSize\(entry\.sizeGb\)\}`\}/);
  assert.match(textChat, /disabled=\{messages\.length === 0 \|\| isBusy\}\s*title=\{tr\("Export this conversation as Markdown"\)\}/);
  assert.doesNotMatch(textChat, /aria-label=\{tr\("Export this conversation as Markdown"\)\}/);
  assert.match(codeAgent, /role="region"\s*aria-label=\{`\$\{t\("agent\.title"\)\} transcript`\}\s*tabIndex=\{0\}/);
});

test("First steps is an opaque aside, not a modal dialog", () => {
  const firstSteps = read("app", "frontend", "src", "components", "FirstSteps.jsx");
  const css = read("app", "frontend", "src", "App.css");
  assert.match(firstSteps, /<aside className="first-steps-card" aria-labelledby="first-steps-title">/);
  assert.doesNotMatch(firstSteps, /className="first-steps-card" role="dialog"/);
  assert.match(css, /\.first-steps-card\s*\{[\s\S]*?background-color:\s*var\(--md-sys-color-background\);\s*background-image:\s*linear-gradient\(var\(--md-sys-color-surface\), var\(--md-sys-color-surface\)\);/);
});
