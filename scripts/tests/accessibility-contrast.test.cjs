/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * Same calculation as the 1.24.0 OriginOS pass: read every theme block in
 * App.css, composite the translucent surfaces, and compare WCAG luminance.
 * Text and secondary buttons must reach 4.5:1 in light and in dark. Focus is
 * visible on every control, and icon-only buttons have a spoken label.
 */

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const SRC = path.resolve(__dirname, "..", "..", "app", "frontend", "src");
const { audit, readThemes } = require("../dev/theme-contrast.cjs");

test("every text and secondary button pair reaches 4.5:1 in light and dark", () => {
  const themes = readThemes();
  const ids = themes.map((theme) => theme.id);
  assert.ok(ids.includes("light"), "the light theme is read from the stylesheet");
  assert.ok(ids.some((id) => id.startsWith("dark")), "the dark theme is read from the stylesheet");

  const rows = audit(true);
  assert.ok(rows.length >= 250, `the audit covers the whole UI (${rows.length} pairs)`);
  const failures = rows.filter((row) => !row.pass);
  assert.deepEqual(failures, [], "no pair falls under its minimum");

  const min = Math.min(...rows.map((row) => row.ratio));
  assert.ok(min >= 4.5, `every pair, including secondary states, is at least 4.5:1 (lowest ${min})`);

  for (const id of ["light", "dark"]) {
    const theme = rows.filter((row) => row.theme === id);
    assert.ok(theme.length > 0, `${id} is audited`);
    assert.ok(theme.every((row) => row.ratio >= 4.5), `${id} passes on its own`);
  }
});

test("focus is visible and icon-only buttons have a spoken label", () => {
  const css = fs.readFileSync(path.join(SRC, "App.css"), "utf8");
  assert.match(css, /:where\(button, \[role="button"\], a, input, select, textarea, \[tabindex\]\):focus-visible\s*\{[^}]*outline: 2px solid var\(--md-sys-color-primary\)/);

  const chat = fs.readFileSync(path.join(SRC, "components", "TextChat.jsx"), "utf8");
  for (const [label, near] of [
    ["Start a new conversation", "Start New Chat"],
    ["Send message", "chat-composer-send-btn"],
    ["Stop generation", "chat-composer-stop-btn"],
    ["Conversation statistics", "chat-stats-wrap"],
  ]) {
    const index = chat.indexOf(near);
    assert.ok(index > -1, `${near} exists`);
    const window = chat.slice(Math.max(0, index - 500), index + 500);
    assert.match(window, new RegExp(`aria-label=\\{tr\\("${label}"\\)\\}`), `${near} has the label "${label}"`);
  }
});
