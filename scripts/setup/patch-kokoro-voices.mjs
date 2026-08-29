#!/usr/bin/env node
/*
 * Uncensored AI Studio - portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License - see the LICENSE file for details.
 *
 * patch-kokoro-voices.mjs
 * -----------------------
 * kokoro-js 1.2.1 ships voice style .bin files for 9 languages but its
 * _validate_voice() only registers English voices, so French/Spanish/Japanese/
 * Chinese/Korean/Hindi/etc. voices throw "Voice not found" at generation time.
 *
 * This patch rewrites the minified dist (kokoro.js / kokoro.cjs) so the voice
 * registry check is skipped. It is idempotent: running it again on an already
 * patched install is a no-op. The setup scripts run it after `npm install`.
 *
 * Usage: node scripts/setup/patch-kokoro-voices.mjs <tts-runtime-dir>
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const runtimeDir = process.argv[2]
  ? path.resolve(process.argv[2])
  : path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "app", "tts-runtime");

const distDir = path.join(runtimeDir, "node_modules", "kokoro-js", "dist");
const targets = ["kokoro.js", "kokoro.cjs"];
const ANCHOR = "_validate_voice(e){";
const REPLACEMENT = "_validate_voice(e){return e.at(0)}";

let changed = 0;
for (const file of targets) {
  const p = path.join(distDir, file);
  if (!fs.existsSync(p)) {
    console.log(`[patch] skip ${file} (not installed)`);
    continue;
  }
  let s = fs.readFileSync(p, "utf8");
  if (s.includes(REPLACEMENT)) {
    console.log(`[patch] ${file} already patched`);
    continue;
  }
  const i = s.indexOf(ANCHOR);
  if (i < 0) {
    console.log(`[patch] warning: anchor not found in ${file}`);
    continue;
  }
  const j = s.indexOf("return e.at(0)}", i);
  if (j < 0) {
    console.log(`[patch] warning: return not found in ${file}`);
    continue;
  }
  s = s.slice(0, i) + REPLACEMENT + s.slice(j + "return e.at(0)}".length);
  fs.writeFileSync(p, s);
  changed++;
  console.log(`[patch] patched ${file} — all 50+ voices now registered`);
}

if (changed === 0) {
  console.log("[patch] nothing to do (already patched or runtime not installed)");
} else {
  console.log("[patch] done. Multilingual Kokoro voices (fr, es, it, pt, ja, zh, ko, hi) are enabled.");
}
