/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * Light theme contrast (1.92.0): muted labels and placeholders keep 4.5:1,
 * the active sidebar pill is readable on every light palette, and the red
 * health chip uses the readable error container text token.
 */

"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.resolve(__dirname, "..", "..");
const read = (...parts) => fs.readFileSync(path.join(root, ...parts), "utf8");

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

function mix(fg, bg, ratio) {
  return {
    r: fg.r * ratio + bg.r * (1 - ratio),
    g: fg.g * ratio + bg.g * (1 - ratio),
    b: fg.b * ratio + bg.b * (1 - ratio),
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

function themeBlock(css, theme) {
  const start = css.indexOf(`html[data-theme="${theme}"] {`);
  assert.ok(start >= 0, `theme block ${theme} exists`);
  const open = css.indexOf("{", start);
  const end = css.indexOf("}", open);
  const vars = {};
  for (const line of css.slice(open + 1, end).split("\n")) {
    const pair = line.match(/(--md-sys-color-[a-z-]+)\s*:\s*([^;]+);/);
    if (pair) vars[pair[1]] = pair[2].trim();
  }
  return vars;
}

test("light muted labels and placeholders keep at least 4.5:1", () => {
  const css = read("app", "frontend", "src", "App.css");
  const rootBlock = css.match(/:root\s*\{([^}]*)\}/)?.[1] || "";
  assert.match(rootBlock, /--md-sys-color-outline:\s*#526074;/);
  assert.match(rootBlock, /--md-sys-color-on-surface-variant:\s*#475569;/);
  const outline = parseColor("#526074");
  for (const surface of ["#eff1f4", "#f4f7fa", "#ffffff"]) {
    const ratio = contrast(outline, parseColor(surface));
    assert.ok(ratio >= 4.5, `light outline on ${surface} is ${ratio.toFixed(2)}:1`);
  }
  const muted = parseColor("#475569");
  for (const surface of ["#eff1f4", "#f4f7fa"]) {
    const ratio = contrast(muted, parseColor(surface));
    assert.ok(ratio >= 4.5, `light muted text on ${surface} is ${ratio.toFixed(2)}:1`);
  }
  assert.match(css, /input::placeholder,\s*textarea::placeholder,\s*\.chat-composer-textarea::placeholder\s*\{[\s\S]*?color:\s*var\(--md-sys-color-on-surface-variant\);[\s\S]*?opacity:\s*1;/);
  assert.match(css, /\.chat-compare-placeholder\s*\{[^}]*color:\s*var\(--md-sys-color-on-surface-variant\);[^}]*opacity:\s*1;/);
});

test("the active sidebar pill stays readable in every light theme", () => {
  const css = read("app", "frontend", "src", "App.css");
  assert.match(css, /html:not\(\[data-theme\^="dark"\]\) \.app-container > \.sidebar \.nav-item\.active\s*\{\s*background:\s*linear-gradient\(135deg, var\(--md-sys-color-primary\) 0%, color-mix\(in srgb, var\(--md-sys-color-primary\) 74%, #000\) 100%\);/);
  assert.match(css, /html\[data-theme="material-expressive"\] \.app-container > \.sidebar \.nav-item\.active\s*\{\s*background:\s*linear-gradient\(135deg, #ede4ff, #ffe0e9\);\s*color:\s*#3c168f;/);
  const rootBlock = css.match(/:root\s*\{([^}]*)\}/)?.[1] || "";
  const themes = [
    ["light", parseColor(rootBlock.match(/--md-sys-color-primary:\s*(#[0-9a-f]{6});/i)?.[1]), parseColor(rootBlock.match(/--md-sys-color-on-primary:\s*(#[0-9a-f]{6});/i)?.[1])],
    ...["light-nord", "light-sakura", "light-liquid-glass", "light-originos"].map((name) => {
      const vars = themeBlock(css, name);
      return [name, parseColor(vars["--md-sys-color-primary"]), parseColor(vars["--md-sys-color-on-primary"])];
    }),
  ];
  for (const [name, primary, onPrimary] of themes) {
    assert.ok(primary && onPrimary, `${name}: primary colours parse`);
    const darkened = mix(primary, parseColor("#000000"), 0.74);
    for (const [label, behind] of [["start", primary], ["end", darkened]]) {
      const ratio = contrast(onPrimary, behind);
      assert.ok(ratio >= 4.5, `${name}: active pill ${label} is ${ratio.toFixed(2)}:1`);
    }
  }
  for (const behind of ["#ede4ff", "#ffe0e9"]) {
    const ratio = contrast(parseColor("#3c168f"), parseColor(behind));
    assert.ok(ratio >= 4.5, `material-expressive pill on ${behind} is ${ratio.toFixed(2)}:1`);
  }
});

test("light theme filled buttons keep a readable white label on their gradients", () => {
  const css = read("app", "frontend", "src", "App.css");
  assert.match(css, /html\[data-theme="material-expressive"\] \.m3-btn-filled,[\s\S]*?background:\s*linear-gradient\(135deg, #6d3df5, #8a35e0 55%, #b32d5a\);/);
  assert.match(css, /html\[data-theme="light-originos"\] \.m3-btn-filled\s*\{[^}]*background:\s*linear-gradient\(135deg, #2f4fd8, #3b63e8\);/);
  for (const stop of ["#6d3df5", "#8a35e0", "#b32d5a", "#2f4fd8", "#3b63e8"]) {
    const ratio = contrast(parseColor("#ffffff"), parseColor(stop));
    assert.ok(ratio >= 4.5, `white on ${stop} is ${ratio.toFixed(2)}:1`);
  }
});

test("the light red health chip uses readable error container text", () => {
  const css = read("app", "frontend", "src", "App.css");
  assert.match(css, /\.health-chip\.red\s*\{[^}]*color:\s*var\(--md-sys-color-on-error-container\);/);
  assert.match(css, /\.health-chip\.red \.health-state\s*\{\s*color:\s*var\(--md-sys-color-on-error-container\);/);
  const background = parseColor("#f8fafc");
  const surface = blend(parseColor("rgba(255, 255, 255, 0.75)"), background);
  const variant = blend(parseColor("rgba(241, 245, 249, 0.8)"), surface);
  const error = parseColor("#c22f2f");
  const onBackground = parseColor("#0f172a");
  const chip = mix(error, variant, 0.11);
  const onErrorContainer = mix(error, onBackground, 0.8);
  const ratio = contrast(onErrorContainer, chip);
  assert.ok(ratio >= 4.5, `light health chip is ${ratio.toFixed(2)}:1`);
});
