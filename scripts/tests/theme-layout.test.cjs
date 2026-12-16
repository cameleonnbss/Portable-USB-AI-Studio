/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * Text must stay readable at the largest font size (24 px) and with long
 * translations. These rules make rows grow or wrap instead of drawing over
 * their neighbour. The browser check that measured the real layout is noted in
 * the changelog; this test keeps the safeguards from being removed.
 */

"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const SRC = path.resolve(__dirname, "..", "..", "app", "frontend", "src");
const css = fs.readFileSync(path.join(SRC, "App.css"), "utf8");

function rule(selector) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const matches = [...css.matchAll(new RegExp(`(?:^|\\n)${escaped}\\s*\\{([^}]*)\\}`, "g"))];
  assert.ok(matches.length > 0, `${selector} exists in App.css`);
  return matches[matches.length - 1][1];
}

test("headers, drawers and buttons grow or wrap at the largest font", () => {
  assert.match(rule(".text-chat-header"), /flex-wrap:\s*wrap/);
  assert.match(rule(".text-chat-header-left,\n.text-chat-header-right"), /flex-wrap:\s*wrap/);
  assert.match(rule(".app-container > .sidebar .nav-list"), /flex:\s*1 1 auto/);
  assert.match(rule(".app-container > .sidebar .nav-list"), /min-height:\s*0/);
  const navItem = rule(".app-container > .sidebar .nav-item");
  assert.match(navItem, /height:\s*auto/);
  assert.match(navItem, /min-height:\s*42px/);
  const button = rule(".m3-btn");
  assert.match(button, /min-height:/);
  assert.match(button, /white-space:\s*normal/);
  assert.match(rule(".model-type-tabs"), /flex-wrap:\s*wrap/);
});

test("theme names wrap in cards and in the top-bar menu", () => {
  const themeCard = rule(".theme-name-text,\n.theme-card-btn");
  assert.match(themeCard, /overflow-wrap:\s*anywhere/);
  assert.match(themeCard, /white-space:\s*normal/);
  assert.match(themeCard, /min-width:\s*0/);
  const menu = rule(".theme-dropdown-menu");
  assert.match(menu, /width:\s*min\(290px, calc\(100vw - 24px\)\)/);
  const settings = fs.readFileSync(path.join(SRC, "components", "Settings.jsx"), "utf8");
  assert.match(settings, /minmax\(min\(100%, 200px\), 1fr\)/, "theme cards shrink on a narrow screen");
  assert.match(settings, /overflowWrap: "anywhere"/, "long theme names break instead of pushing the card");
});

test("the composer Send and Stop buttons stay clear of the floating assistant button", () => {
  const desktop = css.match(/@media \(min-width: 821px\)\s*\{[\s\S]*?\.chat-composer-toolbar-right\s*\{([^}]*)\}/);
  assert.ok(desktop, "the desktop gutter rule exists");
  assert.match(desktop[1], /padding-right:\s*52px/, "the chat action button leaves room for the floating button");
  const controlCss = fs.readFileSync(path.join(SRC, "components", "StudioControl.css"), "utf8");
  const fab = controlCss.match(/\.jw-fab\s*\{([^}]*)\}/);
  assert.ok(fab, ".jw-fab exists in StudioControl.css");
  assert.match(fab[1], /right:\s*22px/);
  assert.match(fab[1], /bottom:\s*22px/);
  assert.match(fab[1], /width:\s*58px/);
  const mobileCss = fs.readFileSync(path.join(SRC, "mobile.css"), "utf8");
  assert.match(mobileCss, /\.chat-composer-toolbar-right\s*\{[^}]*padding-right:\s*0/, "the phone layout keeps its own placement");
});

test("long descriptions and section titles can wrap anywhere", () => {
  const titles = rule(".settings-section-title,\n.settings-subsection-title,\n.workspace-title,\n.settings-workspace .workspace-title,\n.chat-start-main h4,\n.chat-start-head h3");
  assert.match(titles, /overflow-wrap:\s*anywhere/);
  assert.match(rule(".settings-option-desc,\n.settings-option-label,\n.chat-settings-summary"), /overflow-wrap:\s*anywhere/);
  assert.match(rule(".settings-tabs-container"), /overflow-x:\s*auto/);
  assert.match(rule(".settings-workspace .settings-section-header"), /flex-wrap:\s*wrap/);
});
