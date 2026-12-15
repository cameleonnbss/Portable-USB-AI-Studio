/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const test = require("node:test");

const FILE = path.join(__dirname, "..", "..", "app", "frontend", "src", "themes.js");
const CSS = path.join(__dirname, "..", "..", "app", "frontend", "src", "App.css");
const load = () => import(pathToFileURL(FILE).href);

test("the three signature looks are offered with their brand names", async () => {
  const { THEMES } = await load();
  assert.equal(new Set(THEMES.map((theme) => theme.id)).size, THEMES.length);
  const glass = THEMES.find((theme) => theme.id === "light-liquid-glass");
  const glassDark = THEMES.find((theme) => theme.id === "dark-liquid-glass");
  const origin = THEMES.find((theme) => theme.id === "light-originos");
  const originDark = THEMES.find((theme) => theme.id === "dark-originos");
  const expressive = THEMES.find((theme) => theme.id === "material-expressive");
  assert.equal(glass.name, "Liquid Glass (Apple)");
  assert.equal(glassDark.name, "Liquid Glass Dark (Apple)");
  assert.equal(origin.name, "OriginOS (vivo)");
  assert.equal(originDark.name, "OriginOS Dark (vivo)");
  assert.equal(expressive.name, "Material 3 Expressive (Google)");
  assert.equal(glass.type, "light");
  assert.equal(glassDark.type, "dark");
  assert.equal(origin.type, "light");
  assert.equal(originDark.type, "dark");
  assert.equal(expressive.type, "light");
  assert.ok(origin.primary === "#2f4fd8");
  assert.ok(THEMES.every((theme) => /^#[0-9a-f]{6}$/i.test(theme.bg)));
});

test("every offered theme has its own complete colour block in the stylesheet", async () => {
  const { THEMES } = await load();
  const css = fs.readFileSync(CSS, "utf8");
  for (const theme of THEMES) {
    if (theme.id === "light") {
      assert.match(css, /:root\s*\{/, "the default light theme is the root block");
      continue;
    }
    const block = css.match(new RegExp(`html\\[data-theme="${theme.id}"\\]\\s*\\{([\\s\\S]*?)\\n\\}`));
    assert.ok(block, `${theme.id} has its own CSS variable block`);
    for (const token of ["--md-sys-color-primary", "--md-sys-color-background", "--md-sys-color-surface", "--md-sys-color-on-surface", "--md-sys-color-outline"]) {
      assert.match(block[1], new RegExp(`${token}\\s*:`), `${theme.id} defines ${token}`);
    }
  }
});

test("each signature theme stores its own surfaces and shapes", () => {
  const css = fs.readFileSync(CSS, "utf8");
  for (const id of ["light-liquid-glass", "dark-liquid-glass", "light-originos", "dark-originos", "material-expressive"]) {
    assert.match(css, new RegExp(`html\\[data-theme="${id}"\\] body\\s*\\{`), `${id} styles the page background`);
  }
  assert.match(css, /html\[data-theme="light-originos"\] \.m3-card/);
  assert.match(css, /html\[data-theme="dark-originos"\] \.m3-card/);
  assert.match(css, /html\[data-theme="light-liquid-glass"\] \.m3-card/);
  assert.match(css, /html\[data-theme="dark-liquid-glass"\] \.m3-card/);
  assert.match(css, /html\[data-theme="material-expressive"\] \.m3-card/);
  assert.match(css, /html\[data-theme="light-originos"\] \.m3-btn-filled/);
});

test("a theme choice survives a full server restart", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "studio-theme-restart-"));
  try {
    const ui = require("../server/ui-settings.cjs");
    for (const id of ["light-originos", "dark-originos", "light-liquid-glass", "dark-liquid-glass", "material-expressive"]) {
      ui.writeUiSettings(root, { theme: id });
      delete require.cache[require.resolve("../server/ui-settings.cjs")];
      const restarted = require("../server/ui-settings.cjs");
      assert.equal(restarted.readUiSettings(root).theme, id, `${id} is read back after a restart`);
    }
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
