/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * Dark theme contrast (1.91.0): every dark palette keeps at least 4.5:1 for
 * its body, muted, outline, primary and error text, including the raised
 * container surfaces used by cards, filters and menus. Native controls use a
 * dark color scheme and every Material color token used in the CSS is defined.
 */

"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.resolve(__dirname, "..", "..");
const read = (...parts) => fs.readFileSync(path.join(root, ...parts), "utf8");

const DARK_THEMES = [
  "dark",
  "dark-cyberpunk",
  "dark-forest",
  "dark-dracula",
  "dark-oled",
  "dark-liquid-glass",
  "dark-originos",
];

function parseColor(raw) {
  const value = String(raw || "").trim();
  if (value.startsWith("#")) {
    let hex = value.slice(1);
    if (hex.length === 3) hex = hex.split("").map((c) => c + c).join("");
    return { r: parseInt(hex.slice(0, 2), 16), g: parseInt(hex.slice(2, 4), 16), b: parseInt(hex.slice(4, 6), 16), a: 1 };
  }
  const match = value.match(/rgba?\(([^)]+)\)/);
  if (!match) return null;
  const parts = match[1].split(/[,\s/]+/).filter(Boolean).map(Number);
  return { r: parts[0], g: parts[1], b: parts[2], a: parts.length > 3 ? parts[3] : 1 };
}

function blend(top, bottom) {
  return {
    r: top.r * top.a + bottom.r * (1 - top.a),
    g: top.g * top.a + bottom.g * (1 - top.a),
    b: top.b * top.a + bottom.b * (1 - top.a),
    a: 1,
  };
}

function luminance(color) {
  const channel = (v) => {
    const n = v / 255;
    return n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(color.r) + 0.7152 * channel(color.g) + 0.0722 * channel(color.b);
}

function contrast(a, b) {
  const l1 = luminance(a);
  const l2 = luminance(b);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

function mix(fg, bg, ratio) {
  return {
    r: fg.r * ratio + bg.r * (1 - ratio),
    g: fg.g * ratio + bg.g * (1 - ratio),
    b: fg.b * ratio + bg.b * (1 - ratio),
    a: 1,
  };
}

function themeVariables(css, theme) {
  const match = css.match(new RegExp(`html\\[data-theme="${theme}"\\]\\s*\\{([^}]*)\\}`));
  assert.ok(match, `theme block ${theme} exists`);
  const vars = {};
  for (const line of match[1].split("\n")) {
    const pair = line.match(/(--md-sys-color-[a-z-]+)\s*:\s*([^;]+);/);
    if (pair) vars[pair[1]] = pair[2].trim();
  }
  return vars;
}

test("every dark theme keeps 4.5:1 on text, muted text, primary and error colors", () => {
  const css = read("app", "frontend", "src", "App.css");
  for (const theme of DARK_THEMES) {
    const vars = themeVariables(css, theme);
    const background = parseColor(vars["--md-sys-color-background"]);
    const surface = blend(parseColor(vars["--md-sys-color-surface"]), background);
    const variant = blend(parseColor(vars["--md-sys-color-surface-variant"]), surface);
    const primary = parseColor(vars["--md-sys-color-primary"]);
    const onBackground = parseColor(vars["--md-sys-color-on-background"]);
    // Raised surfaces in dark themes use at most 5% of the text color, and
    // menus show 88% of that container.
    const container = mix(onBackground, background, 0.03);
    const high = mix(onBackground, background, 0.05);
    const menu = mix(high, container, 0.88);
    const onPrimary = parseColor(vars["--md-sys-color-on-primary"]);
    const error = parseColor(vars["--md-sys-color-error"]);
    const healthChip = mix(error, variant, 0.11);
    const avatarEnd = mix(primary, onBackground, 0.78);
    const checks = [
      ["on-background on background", parseColor(vars["--md-sys-color-on-background"]), background],
      ["on-surface on surface", parseColor(vars["--md-sys-color-on-surface"]), surface],
      ["on-surface-variant on surface variant", parseColor(vars["--md-sys-color-on-surface-variant"]), variant],
      ["on-surface-variant on container", parseColor(vars["--md-sys-color-on-surface-variant"]), container],
      ["on-surface-variant on menu", parseColor(vars["--md-sys-color-on-surface-variant"]), menu],
      ["outline on background", parseColor(vars["--md-sys-color-outline"]), background],
      ["outline on container", parseColor(vars["--md-sys-color-outline"]), container],
      ["outline-variant on surface variant", parseColor(vars["--md-sys-color-outline-variant"]), variant],
      ["primary on surface", primary, surface],
      ["primary on container", primary, container],
      ["on-primary on primary", onPrimary, primary],
      ["on-primary on avatar gradient end", onPrimary, avatarEnd],
      ["error on background", error, background],
      ["error on container", error, container],
      ["error on health chip", error, healthChip],
      ["error on menu", error, menu],
      ["success on background", parseColor(vars["--md-sys-color-success"]), background],
    ];
    for (const [label, foreground, behind] of checks) {
      assert.ok(foreground && behind, `${theme}: ${label} colors parse`);
      const ratio = contrast(foreground, behind);
      assert.ok(ratio >= 4.5, `${theme}: ${label} is ${ratio.toFixed(2)}:1, expected at least 4.5:1`);
    }
  }
});

test("dark themes use a dark color scheme and define solid surface containers", () => {
  const css = read("app", "frontend", "src", "App.css");
  const darkBlock = css.match(/html\[data-theme\^="dark"\]\s*\{([^}]*)\}/)?.[1] || "";
  assert.match(darkBlock, /color-scheme:\s*dark;/);
  assert.match(css, /:root\s*\{[\s\S]*?--md-sys-color-surface-container-low:\s*color-mix\([\s\S]*?--md-sys-color-surface-container:\s*color-mix\([\s\S]*?--md-sys-color-surface-container-high:\s*color-mix\(/);
  assert.match(css, /:root\s*\{[\s\S]*?--md-sys-color-error-container:\s*color-mix\([\s\S]*?--md-sys-color-on-error-container:\s*color-mix\(/);
  assert.match(darkBlock, /--md-sys-color-surface-container:\s*color-mix\(in srgb, var\(--md-sys-color-on-background\) 3%, var\(--md-sys-color-background\)\);/);
  assert.match(darkBlock, /--md-sys-color-surface-container-high:\s*color-mix\(in srgb, var\(--md-sys-color-on-background\) 5%, var\(--md-sys-color-background\)\);/);
  assert.match(css, /:root\s*\{[\s\S]*?color-scheme:\s*light;/);
  assert.match(css, /html\[data-theme\^="dark"\] \.chat-avatar\.ai\s*\{[\s\S]*?color-mix\(in srgb, var\(--md-sys-color-primary\) 78%, var\(--md-sys-color-on-background\)\)/);
});

test("every Material color token used by the CSS is defined", () => {
  const src = path.join(root, "app", "frontend", "src");
  const files = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith(".css")) files.push(full);
    }
  };
  walk(src);
  const used = new Set();
  const defined = new Set();
  for (const file of files) {
    const text = fs.readFileSync(file, "utf8");
    for (const match of text.matchAll(/var\((--md-sys-color-[a-z0-9-]+)/g)) used.add(match[1]);
    for (const match of text.matchAll(/(--md-sys-color-[a-z0-9-]+)\s*:/g)) defined.add(match[1]);
  }
  const missing = [...used].filter((name) => !defined.has(name)).sort();
  assert.deepEqual(missing, [], `undefined Material color tokens: ${missing.join(", ")}`);
});

test("the cleanup age field has a readable theme style and stats separators are not too dim", () => {
  const css = read("app", "frontend", "src", "App.css");
  const panel = read("app", "frontend", "src", "components", "ConversationPanel.jsx");
  const chat = read("app", "frontend", "src", "components", "TextChat.jsx");
  assert.match(css, /\.chat-cleanup-age-input\s*\{[\s\S]*?height:\s*34px;[\s\S]*?background:\s*var\(--md-sys-color-surface-container\);[\s\S]*?color:\s*var\(--md-sys-color-on-surface\);/);
  assert.match(panel, /<input\s+className="chat-cleanup-age-input"[\s\S]*?aria-label=\{tr\("Cleanup age in days"\)\}\s*\/>/);
  assert.doesNotMatch(panel, /style=\{\{ width: "64px", padding: "6px 4px", textAlign: "center" \}\}/);
  assert.doesNotMatch(chat, /<span style=\{\{ opacity: 0\.5 \}\}>•<\/span>/);
  assert.match(chat, /<span style=\{\{ opacity: 0\.92 \}\}>•<\/span>/);
});

test("cyberpunk stats pill keeps at least 4.5:1 with its 0.92 separators", () => {
  const css = read("app", "frontend", "src", "App.css");
  assert.match(css, /html\[data-theme="dark-cyberpunk"\] \.chat-generation-stats\.complete,\s*html\[data-theme="dark-cyberpunk"\] \.chat-generation-stats\.streaming\s*\{\s*color:\s*#ff5ca8;\s*\}/);
  const bg = { r: 29, g: 13, b: 42, a: 1 };
  const sep = blend({ ...parseColor("#ff5ca8"), a: 0.92 }, bg);
  assert.ok(contrast(sep, bg) >= 4.5, `Cyberpunk stats separator is ${contrast(sep, bg).toFixed(2)}:1`);
});
