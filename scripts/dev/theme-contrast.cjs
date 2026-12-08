#!/usr/bin/env node
/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * theme-contrast.cjs — WCAG 2.1 contrast audit for every theme in App.css.
 *
 * Reads the theme blocks straight out of app/frontend/src/App.css so the audit
 * can never drift from the stylesheet, composites the translucent surfaces over
 * their background, and reports the text/surface pairs the UI actually uses.
 *
 * Usage: node scripts/dev/theme-contrast.cjs [--json]
 * Exit code 1 when a pair falls under 4.5:1 (3:1 for large/UI-only tokens).
 */

const fs = require("node:fs");
const path = require("node:path");

const CSS = path.join(__dirname, "../../app/frontend/src/App.css");
const MIN_TEXT = 4.5;

function parseColor(value) {
  const v = String(value).trim();
  const hex = v.match(/^#([0-9a-f]{3,8})$/i);
  if (hex) {
    let h = hex[1];
    if (h.length === 3) h = h.split("").map((c) => c + c).join("");
    if (h.length === 6) h += "ff";
    if (h.length !== 8) return null;
    return {
      r: parseInt(h.slice(0, 2), 16),
      g: parseInt(h.slice(2, 4), 16),
      b: parseInt(h.slice(4, 6), 16),
      a: parseInt(h.slice(6, 8), 16) / 255,
    };
  }
  const rgb = v.match(/^rgba?\(([^)]+)\)$/i);
  if (rgb) {
    const parts = rgb[1].split(/[,/\s]+/).filter(Boolean).map(Number);
    if (parts.length < 3 || parts.some(Number.isNaN)) return null;
    return { r: parts[0], g: parts[1], b: parts[2], a: parts.length > 3 ? parts[3] : 1 };
  }
  return null;
}

function over(fg, bg) {
  const a = fg.a + bg.a * (1 - fg.a);
  if (a === 0) return { r: 0, g: 0, b: 0, a: 1 };
  return {
    r: (fg.r * fg.a + bg.r * bg.a * (1 - fg.a)) / a,
    g: (fg.g * fg.a + bg.g * bg.a * (1 - fg.a)) / a,
    b: (fg.b * fg.a + bg.b * bg.a * (1 - fg.a)) / a,
    a: 1,
  };
}

function luminance({ r, g, b }) {
  const channel = (c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

function ratio(fg, bg) {
  const a = luminance(fg);
  const b = luminance(bg);
  const [hi, lo] = a > b ? [a, b] : [b, a];
  return (hi + 0.05) / (lo + 0.05);
}

function readThemes() {
  const css = fs.readFileSync(CSS, "utf8");
  const themes = [];
  const rootMatch = css.match(/:root\s*\{([\s\S]*?)\n\}/);
  if (rootMatch) {
    themes.push({ id: "light", vars: readVars(rootMatch[1], null) });
  }
  const blockRe = /html\[data-theme(?:="([^"]+)")?\]\s*\{([\s\S]*?)\n\}/g;
  let m;
  while ((m = blockRe.exec(css))) {
    const id = m[1] || "light";
    if (themes.some((t) => t.id === id)) continue;
    themes.push({ id, vars: readVars(m[2], themes[0]?.vars || {}) });
  }
  return themes;
}

function readVars(block, base) {
  const vars = { ...(base || {}) };
  const re = /(--[a-z0-9-]+)\s*:\s*([^;]+);/gi;
  let m;
  while ((m = re.exec(block))) vars[m[1]] = m[2].trim();
  return vars;
}

// The pairs the UI really paints. `min` follows WCAG: 4.5 for body text, 3 for
// large text and non-text UI edges.
const PAIRS = [
  ["Body text", "--md-sys-color-on-surface", "--md-sys-color-surface", MIN_TEXT],
  ["Secondary text", "--md-sys-color-on-surface-variant", "--md-sys-color-surface", MIN_TEXT],
  ["Secondary on variant surface", "--md-sys-color-on-surface-variant", "--md-sys-color-surface-variant", MIN_TEXT],
  ["Descriptions (outline)", "--md-sys-color-outline", "--md-sys-color-background", MIN_TEXT],
  ["Sub-descriptions (outline-variant)", "--md-sys-color-outline-variant", "--md-sys-color-surface", MIN_TEXT],
  ["Page text", "--md-sys-color-on-background", "--md-sys-color-background", MIN_TEXT],
  ["Filled button label", "--md-sys-color-on-primary", "--md-sys-color-primary", MIN_TEXT],
  ["Outlined button label", "--md-sys-color-primary", "--md-sys-color-surface", MIN_TEXT],
  ["Error text", "--md-sys-color-error", "--md-sys-color-surface", MIN_TEXT],
  ["Success text", "--md-sys-color-success", "--md-sys-color-surface-variant", MIN_TEXT],
];

function audit() {
  const themes = readThemes();
  const rows = [];
  for (const theme of themes) {
    const v = theme.vars;
    const bg = parseColor(v["--md-sys-color-background"]);
    if (!bg) continue;
    for (const [label, fgKey, bgKey, min] of PAIRS) {
      const fgRaw = parseColor(v[fgKey]);
      const bgRaw = parseColor(v[bgKey]);
      if (!fgRaw || !bgRaw) continue;
      const surface = over(bgRaw, bg);
      const text = over(fgRaw, surface);
      const value = ratio(text, surface);
      rows.push({ theme: theme.id, label, ratio: Number(value.toFixed(2)), min, pass: value >= min });
    }
  }
  return rows;
}

const rows = audit();
const failures = rows.filter((r) => !r.pass);

if (process.argv.includes("--json")) {
  console.log(JSON.stringify({ rows, failures }, null, 2));
} else {
  let theme = "";
  for (const row of rows) {
    if (row.theme !== theme) {
      theme = row.theme;
      console.log(`\n${theme}`);
    }
    const mark = row.pass ? "ok  " : "FAIL";
    console.log(`  ${mark} ${row.ratio.toFixed(2).padStart(6)}:1  ${row.label}`);
  }
  console.log(`\n${rows.length - failures.length}/${rows.length} pairs pass, ${failures.length} fail`);
}

process.exit(failures.length ? 1 : 0);
