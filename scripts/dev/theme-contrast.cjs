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
 * The second half covers interaction states — hover, selected/active and
 * disabled — because a button that only becomes unreadable under the pointer is
 * still a broken button.
 *
 * Usage: node scripts/dev/theme-contrast.cjs [--json] [--base]
 * Exit code 1 when a pair falls under 4.5:1 (3:1 for large/UI-only tokens).
 */

const fs = require("node:fs");
const path = require("node:path");

const CSS = path.join(__dirname, "../../app/frontend/src/App.css");
const MIN_TEXT = 4.5;

const BLACK = { r: 0, g: 0, b: 0, a: 1 };
const WHITE = { r: 255, g: 255, b: 255, a: 1 };

function parseColor(value) {
  const v = String(value || "").trim();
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

// color-mix(in srgb, a <weight>, b): the share is of `a`.
function mix(a, b, weight = 0.5) {
  return {
    r: a.r * weight + b.r * (1 - weight),
    g: a.g * weight + b.g * (1 - weight),
    b: a.b * weight + b.b * (1 - weight),
    a: a.a * weight + b.a * (1 - weight),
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

// The base pairs the UI really paints. `min` follows WCAG: 4.5 for body text,
// 3 for large text and non-text UI edges.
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
  // The activity panel is opaque over page content, and its rows sit on the
  // variant surface when hovered.
  ["Activity panel text", "--md-sys-color-on-surface", "--md-sys-color-background", MIN_TEXT],
  ["Activity meta text", "--md-sys-color-on-surface-variant", "--md-sys-color-background", MIN_TEXT],
  ["Activity row title", "--md-sys-color-on-surface", "--md-sys-color-surface-variant", MIN_TEXT],
  // Gallery cards: the caption and the model/seed line sit on the variant surface.
  ["Gallery caption", "--md-sys-color-on-surface-variant", "--md-sys-color-surface-variant", MIN_TEXT],
];

// Interaction states. Each entry returns the colours the stylesheet paints:
//   fg(v, page, id) / bg(v, page, id)
// `page` is the composited page background, `id` the theme id.
function token(v, key) {
  return parseColor(v[key]);
}

function surf(v, key, page) {
  const raw = token(v, key);
  return raw ? over(raw, page) : page;
}

const isDark = (id) => id.startsWith("dark");

const STATES = [
  {
    // ui.css darkens the fill by 12 % in light themes and lifts it by 12 % in
    // dark ones, where the label is near-black.
    label: "Hover: filled action",
    fg: (v) => token(v, "--md-sys-color-on-primary"),
    bg: (v, page, id) => mix(token(v, "--md-sys-color-primary"), isDark(id) ? WHITE : BLACK, 0.88),
  },
  {
    label: "Hover: primary action",
    fg: (v) => token(v, "--md-sys-color-on-primary"),
    bg: (v, page, id) => mix(token(v, "--md-sys-color-primary"), isDark(id) ? WHITE : BLACK, 0.88),
  },
  {
    label: "Hover: tonal action",
    fg: (v) => token(v, "--md-sys-color-on-primary"),
    bg: (v) => token(v, "--md-sys-color-primary"),
  },
  {
    label: "Hover: outlined action",
    fg: (v) => token(v, "--md-sys-color-primary"),
    bg: (v, page) => surf(v, "--md-sys-color-surface-variant", page),
  },
  {
    label: "Hover: secondary chip",
    fg: (v) => token(v, "--md-sys-color-primary"),
    bg: (v, page) => surf(v, "--md-sys-color-surface-variant", page),
  },
  {
    // App.css uses the error token in light themes and a softer pink literal in
    // dark ones, where the token red is too dim on the pink wash.
    label: "Hover: error action",
    fg: (v, page, id) => (isDark(id) ? parseColor("#fda4af") : token(v, "--md-sys-color-error")),
    bg: (v, page, id) => {
      const tint = parseColor(isDark(id) ? "rgba(251,113,133,0.16)" : "rgba(244,63,94,0.15)");
      return over(tint, surf(v, "--md-sys-color-surface", page));
    },
  },
  {
    label: "Hover: nav item",
    fg: (v) => token(v, "--md-sys-color-primary"),
    bg: (v, page) => surf(v, "--md-sys-color-surface-variant", page),
  },
  {
    label: "Selected: nav item",
    fg: (v) => token(v, "--md-sys-color-primary"),
    bg: (v, page) => surf(v, "--md-sys-color-primary-container", page),
  },
  {
    label: "Disabled: filled action",
    fg: (v) => token(v, "--md-sys-color-on-surface-variant"),
    bg: (v, page) => surf(v, "--md-sys-color-surface-variant", page),
  },
  {
    // Disabled is neutral for every action; the red stays in the border.
    label: "Disabled: error action",
    fg: (v) => token(v, "--md-sys-color-on-surface-variant"),
    bg: (v, page) => surf(v, "--md-sys-color-surface-variant", page),
  },
  {
    label: "Disabled: secondary chip",
    fg: (v) => token(v, "--md-sys-color-on-surface-variant"),
    bg: (v, page) => surf(v, "--md-sys-color-surface-variant", page),
  },
  {
    label: "Hover: control center button",
    fg: (v) => token(v, "--md-sys-color-on-surface"),
    bg: (v, page) => over(mix(token(v, "--md-sys-color-primary"), token(v, "--md-sys-color-surface"), 0.1), page),
  },
  {
    label: "Disabled: control center button",
    fg: (v) => token(v, "--md-sys-color-on-surface-variant"),
    bg: (v, page) => surf(v, "--md-sys-color-surface", page),
  },
  {
    label: "Active: deep-think chip",
    fg: (v) => token(v, "--md-sys-color-primary"),
    bg: (v, page) => over(mix(token(v, "--md-sys-color-primary"), token(v, "--md-sys-color-surface"), 0.12), page),
  },
  {
    label: "Selected: theme item",
    fg: (v) => token(v, "--md-sys-color-on-secondary-container"),
    bg: (v, page) => surf(v, "--md-sys-color-secondary-container", page),
  },
  {
    // Agents and Server tab paint a 14 % success wash behind the token green.
    label: "Success chip",
    fg: (v) => token(v, "--md-sys-color-success"),
    bg: (v, page) => over(mix(token(v, "--md-sys-color-success"), token(v, "--md-sys-color-surface"), 0.12), page),
  },
  {
    // Amber has no token; Control Center mixes it towards the body text.
    label: "Warning text (mixed amber)",
    fg: (v) => mix(parseColor("#d97706"), token(v, "--md-sys-color-on-surface"), 0.55),
    bg: (v, page) => surf(v, "--md-sys-color-surface", page),
  },
];

function audit(includeStates = true) {
  const themes = readThemes();
  const rows = [];
  for (const theme of themes) {
    const v = theme.vars;
    const page = parseColor(v["--md-sys-color-background"]);
    if (!page) continue;
    for (const [label, fgKey, bgKey, min] of PAIRS) {
      const fgRaw = parseColor(v[fgKey]);
      const bgRaw = parseColor(v[bgKey]);
      if (!fgRaw || !bgRaw) continue;
      const surface = over(bgRaw, page);
      const text = over(fgRaw, surface);
      const value = ratio(text, surface);
      rows.push({ theme: theme.id, label, ratio: Number(value.toFixed(2)), min, pass: value >= min });
    }
    if (!includeStates) continue;
    for (const state of STATES) {
      const fgRaw = state.fg(v, page, theme.id);
      const bgRaw = state.bg(v, page, theme.id);
      if (!fgRaw || !bgRaw) {
        rows.push({ theme: theme.id, label: state.label, ratio: 0, min: MIN_TEXT, pass: false, missing: true });
        continue;
      }
      const background = over(bgRaw, page);
      const text = over(fgRaw, background);
      const value = ratio(text, background);
      rows.push({ theme: theme.id, label: state.label, ratio: Number(value.toFixed(2)), min: MIN_TEXT, pass: value >= MIN_TEXT });
    }
  }
  return rows;
}

module.exports = { audit, parseColor, ratio, readThemes, PAIRS, STATES, MIN_TEXT };

if (require.main === module) {
  const rows = audit(!process.argv.includes("--base"));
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
      const note = row.missing ? " (unresolved colour)" : "";
      console.log(`  ${mark} ${row.ratio.toFixed(2).padStart(6)}:1  ${row.label}${note}`);
    }
    console.log(`\n${rows.length - failures.length}/${rows.length} pairs pass, ${failures.length} fail`);
  }

  process.exit(failures.length ? 1 : 0);
}
