/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * Screen contrast audit (1.93.0): every screen keeps 4.5:1 for its labels in
 * the light and dark themes — generator placeholder, coach chips, control
 * center, model tabs, server log, install badge, agents banner, settings
 * badge and the shared bare button.
 */

"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.resolve(__dirname, "..", "..");
const read = (...parts) => fs.readFileSync(path.join(root, ...parts), "utf8");

function parseColor(raw) {
  let hex = String(raw || "").trim().replace("#", "");
  if (hex.length === 3) hex = hex.split("").map((c) => c + c).join("");
  return { r: parseInt(hex.slice(0, 2), 16), g: parseInt(hex.slice(2, 4), 16), b: parseInt(hex.slice(4, 6), 16) };
}

function mix(fg, bg, ratio) {
  return {
    r: fg.r * ratio + bg.r * (1 - ratio),
    g: fg.g * ratio + bg.g * (1 - ratio),
    b: fg.b * ratio + bg.b * (1 - ratio),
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

function themeBlock(css, theme) {
  const pattern = theme === "light"
    ? /:root\s*\{([^}]*)\}/
    : new RegExp(`html\\[data-theme="${theme}"\\]\\s*\\{([^}]*)\\}`);
  const block = css.match(pattern)?.[1] || "";
  const vars = {};
  for (const line of block.split("\n")) {
    const pair = line.match(/(--md-sys-color-[a-z-]+)\s*:\s*(#[0-9a-fA-F]{3,6});/);
    if (pair) vars[pair[1]] = pair[2];
  }
  return vars;
}

test("generator placeholder, settings descriptions and shared bare buttons keep readable colours", () => {
  const css = read("app", "frontend", "src", "App.css");
  assert.doesNotMatch(css, /\.output-placeholder-text\s*\{[^}]*opacity:\s*0\.8;/);
  assert.match(css, /\.settings-option-desc\s*\{[^}]*font-weight:\s*400;[^}]*\}/);
  assert.doesNotMatch(css, /\.settings-option-desc\s*\{[^}]*opacity:/);
  assert.match(css, /\.m3-btn\s*\{[\s\S]*?border:\s*1px solid var\(--border-color\);\s*background:\s*var\(--md-sys-color-surface\);\s*color:\s*var\(--md-sys-color-on-surface\);/);
  assert.match(css, /\.m3-btn-filled\s*\{[^}]*border:\s*none;/);
  assert.match(css, /\.m3-btn-tonal\s*\{[^}]*border:\s*none;/);
  const ui = read("app", "frontend", "src", "ui.css");
  assert.match(ui, /\.m3-btn-primary\s*\{[^}]*border:\s*none;/);
});

test("coach chips and hero copy stay readable on the tinted hero in every theme", () => {
  const css = read("app", "frontend", "src", "components", "CoachStudio.css");
  assert.match(css, /\.coach-chip--warn\s*\{[^}]*color:\s*color-mix\(in srgb, #b45309 45%, var\(--md-sys-color-on-surface\)\);/);
  assert.match(css, /html\[data-theme\^="dark"\] \.coach-chip--warn\s*\{[^}]*color:\s*color-mix\(in srgb, #f59e0b 45%, var\(--md-sys-color-on-surface\)\);/);
  assert.match(css, /\.coach-chip--good\s*\{[^}]*color:\s*color-mix\(in srgb, #1b7f3a 72%, var\(--md-sys-color-on-surface\)\);/);
  assert.match(css, /\.coach-chip--accent\s*\{[^}]*color:\s*color-mix\(in srgb, #0f766e 72%, var\(--md-sys-color-on-surface\)\);/);
  assert.match(css, /\.coach-eyebrow\s*\{[^}]*color:\s*color-mix\(in srgb, var\(--md-sys-color-primary\) 55%, var\(--md-sys-color-on-surface\)\);/);
  assert.match(css, /\.coach-subtitle\s*\{[^}]*color:\s*var\(--md-sys-color-on-surface\);/);
  assert.match(css, /\.coach-ring-label span\s*\{[^}]*color:\s*var\(--md-sys-color-on-surface\);/);
});

test("control center muted copy, risk badges and disabled suggestions keep full opacity", () => {
  const css = read("app", "frontend", "src", "components", "StudioControl.css");
  const ui = read("app", "frontend", "src", "ui.css");
  assert.match(css, /\.sc-auto \.sc-auto-reason\s*\{[^}]*color:\s*var\(--md-sys-color-on-surface-variant\);/);
  assert.match(css, /\.sc-row-meta\s*\{[^}]*color:\s*var\(--md-sys-color-on-surface-variant\);/);
  assert.match(css, /\.sc-perm-label span\s*\{[^}]*color:\s*var\(--md-sys-color-on-surface-variant\);/);
  assert.match(css, /\.sc-risk\.high\s*\{[^}]*color:\s*color-mix\(in srgb, var\(--md-sys-color-error\) 82%, var\(--md-sys-color-on-surface\)\);/);
  assert.match(css, /\.sc-risk\.low\s*\{[^}]*color:\s*color-mix\(in srgb, var\(--md-sys-color-success\) 82%, var\(--md-sys-color-on-surface\)\);/);
  assert.match(css, /html\[data-theme\^="dark"\] \.sc-risk\.medium\s*\{[^}]*color:\s*color-mix\(in srgb, #f59e0b 78%, var\(--md-sys-color-on-surface\)\);/);
  assert.match(css, /\.sc-suggestion-main span\s*\{[^}]*color:\s*var\(--md-sys-color-on-surface-variant\);/);
  assert.match(css, /\.sc-suggestion\.disabled\s*\{[^}]*border-style:\s*dashed;/);
  assert.doesNotMatch(css, /\.sc-suggestion\.disabled\s*\{[^}]*opacity:/);
  assert.match(css, /\.sc-hero p\s*\{[^}]*color:\s*var\(--md-sys-color-on-surface\);/);
  assert.match(css, /\.sc-chip\.off\s*\{[^}]*color:\s*var\(--md-sys-color-on-surface\);/);
  assert.match(ui, /\.sc-hero p\s*\{\s*opacity:\s*1;\s*color:\s*var\(--md-sys-color-on-surface\);\s*\}/);
});

test("model type tabs keep a readable label on their gradient in all 13 themes", () => {
  const css = read("app", "frontend", "src", "App.css");
  const ui = read("app", "frontend", "src", "ui.css");
  assert.match(ui, /\.model-type-tabs \.m3-btn-filled\s*\{[\s\S]*?background:\s*linear-gradient\(135deg,\s*var\(--md-sys-color-primary\),\s*color-mix\(in srgb, var\(--md-sys-color-primary\) 82%, var\(--md-sys-color-on-surface\)\)\) !important;[\s\S]*?color:\s*var\(--md-sys-color-on-primary\) !important;/);
  const themes = [
    "light", "light-nord", "light-sakura", "light-liquid-glass", "light-originos", "material-expressive",
    "dark", "dark-dracula", "dark-cyberpunk", "dark-forest", "dark-oled", "dark-liquid-glass", "dark-originos",
  ];
  for (const name of themes) {
    const vars = themeBlock(css, name);
    const primary = parseColor(vars["--md-sys-color-primary"]);
    const onPrimary = parseColor(vars["--md-sys-color-on-primary"]);
    const onSurface = parseColor(vars["--md-sys-color-on-surface"]);
    assert.ok(vars["--md-sys-color-primary"] && vars["--md-sys-color-on-primary"] && vars["--md-sys-color-on-surface"], `${name}: tokens exist`);
    const end = mix(primary, onSurface, 0.82);
    for (const [label, behind] of [["start", primary], ["end", end]]) {
      const ratio = contrast(onPrimary, behind);
      assert.ok(ratio >= 4.5, `${name}: model tab ${label} is ${ratio.toFixed(2)}:1`);
    }
  }
});

test("server log colours stay readable on the fixed dark log background", () => {
  const server = read("app", "frontend", "src", "components", "ServerTab.jsx");
  assert.match(server, /llm:\s*"#7cc4ff"/);
  assert.match(server, /term:\s*"#e0aaff"/);
  assert.match(server, /info:\s*"#e5e7eb"/);
  assert.match(server, /color:\s*"#9ca3af"/);
  const background = parseColor("#111111");
  for (const color of ["#7cc4ff", "#e0aaff", "#e5e7eb", "#9ca3af"]) {
    const ratio = contrast(parseColor(color), background);
    assert.ok(ratio >= 4.5, `${color} on #111 is ${ratio.toFixed(2)}:1`);
  }
});

test("install badge, agents banner and settings badge use theme tokens", () => {
  const install = read("app", "frontend", "src", "components", "Install.jsx");
  assert.match(install, /background:\s*status\.ready \? "color-mix\(in srgb, var\(--md-sys-color-success\) 12%, transparent\)" : "color-mix\(in srgb, var\(--md-sys-color-error\) 12%, transparent\)"/);
  assert.match(install, /color:\s*status\.ready \? "color-mix\(in srgb, var\(--md-sys-color-success\) 85%, var\(--md-sys-color-on-surface\)\)" : "color-mix\(in srgb, var\(--md-sys-color-error\) 82%, var\(--md-sys-color-on-surface\)\)"/);
  const agents = read("app", "frontend", "src", "components", "Agents.jsx");
  assert.match(agents, /color:\s*llm\.ready \? "var\(--md-sys-color-success\)" : "color-mix\(in srgb, #b45309 72%, var\(--md-sys-color-on-surface\)\)"/);
  assert.match(agents, /background:\s*llm\.ready \? "color-mix\(in srgb, var\(--md-sys-color-success\) 12%, transparent\)" : "color-mix\(in srgb, #f59e0b 12%, transparent\)"/);
  const ui = read("app", "frontend", "src", "ui.css");
  assert.match(ui, /\.settings-workspace \.settings-value-badge\s*\{[\s\S]*?color:\s*var\(--md-sys-color-on-surface\);/);
});
