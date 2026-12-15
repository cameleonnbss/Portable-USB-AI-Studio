/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * Zero-dependency project lint: every JavaScript/CJS/MJS file must parse and
 * every JSON file must be valid. JSX components are checked by `npm run build`
 * (Vite/Rolldown); this script catches syntax slips in the server, tests,
 * scripts and plain frontend modules without installing a toolchain.
 *
 *   npm run lint
 *   node scripts/lint.cjs
 */

"use strict";

const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { spawnSync } = require("node:child_process");

const EXCLUDED_DIRS = new Set([
  ".git",
  ".freebuff",
  "node_modules",
  "dist",
  "dist-release",
  "dist-exe",
  "shots",
  "backups",
  "updates",
  "exports",
  "outputs",
  "videos",
  "transcriptions",
  "tts-outputs",
  "tts-cache",
  "tts-runtime",
  "llm-models",
  "speech-models",
  "tts-models",
  "openvino-models",
  "llm-backend",
  "speech-backend",
  "tts-backend",
  "backend",
  "cache",
  "chat-history",
  "profiles",
  "coach",
  "music",
  "agents",
  "tools",
  "ffmpeg",
  "config",
]);

const SCRIPT_EXTENSIONS = new Set([".js", ".cjs", ".mjs"]);
const packageTypeCache = new Map();

function nearestPackageType(file) {
  let dir = path.dirname(path.resolve(file));
  const visited = [];
  while (true) {
    if (packageTypeCache.has(dir)) {
      const type = packageTypeCache.get(dir);
      for (const item of visited) packageTypeCache.set(item, type);
      return type;
    }
    visited.push(dir);
    const packageFile = path.join(dir, "package.json");
    if (fs.existsSync(packageFile)) {
      let type = "commonjs";
      try {
        const pkg = JSON.parse(fs.readFileSync(packageFile, "utf8"));
        if (pkg && pkg.type === "module") type = "module";
      } catch (_) {}
      for (const item of visited) packageTypeCache.set(item, type);
      return type;
    }
    const parent = path.dirname(dir);
    if (parent === dir) return "commonjs";
    dir = parent;
  }
}

function checkEsm(code) {
  const result = spawnSync(process.execPath, ["--input-type=module", "--check"], {
    input: code,
    encoding: "utf8",
    timeout: 10000,
  });
  if (result.status === 0) return null;
  const message = String(result.stderr || result.error?.message || "Invalid module syntax").trim().split("\n").slice(0, 4).join(" ");
  return message;
}

function checkScript(code, file) {
  const extension = path.extname(file).toLowerCase();
  const type = extension === ".mjs" ? "module" : extension === ".cjs" ? "commonjs" : nearestPackageType(file);
  if (type === "module") {
    return checkEsm(code);
  }
  try {
    new vm.Script(code, { filename: file });
    return null;
  } catch (err) {
    return err.message || String(err);
  }
}

function checkJson(code, file) {
  try {
    JSON.parse(code);
    return null;
  } catch (err) {
    return err.message || String(err);
  }
}

function walk(root) {
  const scripts = [];
  const jsons = [];
  const walkDir = (dir) => {
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch (_) {
      return;
    }
    for (const entry of entries) {
      if (entry.name.startsWith(".") && entry.name !== ".github") continue;
      const absolute = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (EXCLUDED_DIRS.has(entry.name)) continue;
        if (entry.name === "node_modules") continue;
        walkDir(absolute);
        continue;
      }
      if (!entry.isFile()) continue;
      const extension = path.extname(entry.name).toLowerCase();
      if (SCRIPT_EXTENSIONS.has(extension)) scripts.push(absolute);
      else if (extension === ".json") jsons.push(absolute);
    }
  };
  walkDir(path.resolve(root));
  return { scripts: scripts.sort(), jsons: jsons.sort() };
}

function runLint(root = path.resolve(__dirname, "..")) {
  const { scripts, jsons } = walk(root);
  const errors = [];
  for (const file of scripts) {
    let code;
    try {
      code = fs.readFileSync(file, "utf8");
    } catch (err) {
      errors.push(`${path.relative(root, file)}: cannot read (${err.message})`);
      continue;
    }
    const problem = checkScript(code, file);
    if (problem) errors.push(`${path.relative(root, file)}: ${problem}`);
  }
  for (const file of jsons) {
    let code;
    try {
      code = fs.readFileSync(file, "utf8");
    } catch (err) {
      errors.push(`${path.relative(root, file)}: cannot read (${err.message})`);
      continue;
    }
    const problem = checkJson(code, file);
    if (problem) errors.push(`${path.relative(root, file)}: ${problem}`);
  }
  return {
    ok: errors.length === 0,
    scriptCount: scripts.length,
    jsonCount: jsons.length,
    filesChecked: scripts.length + jsons.length,
    errors,
  };
}

module.exports = { checkEsm, checkJson, checkScript, runLint, walk };

if (require.main === module) {
  const result = runLint(path.resolve(__dirname, ".."));
  if (!result.ok) {
    console.error(`Lint failed: ${result.errors.length} error(s) in ${result.filesChecked} files.`);
    for (const error of result.errors) console.error(`  ${error}`);
    process.exit(1);
  }
  console.log(`Lint OK: ${result.scriptCount} script files and ${result.jsonCount} JSON files checked.`);
}
