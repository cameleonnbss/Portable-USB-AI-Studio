/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * External plugins live in `plugins/<folder>/` with a plugin.json manifest and
 * an optional run.cjs. These helpers load them, report broken manifests instead
 * of silently skipping them, and scaffold a new plugin from the UI.
 */

"use strict";

const fs = require("fs");
const path = require("path");

const KEY_PATTERN = /^[a-z0-9][a-z0-9-]{1,40}$/;

function slugifyKey(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 41);
}

function validateManifest(manifest) {
  if (!manifest || typeof manifest !== "object" || Array.isArray(manifest)) {
    return "plugin.json must contain a JSON object";
  }
  if (manifest.key !== undefined && typeof manifest.key !== "string") return "key must be a string";
  if (manifest.label !== undefined && typeof manifest.label !== "string") return "label must be a string";
  if (manifest.description !== undefined && typeof manifest.description !== "string") return "description must be a string";
  return "";
}

function readPlugin(dir, folder) {
  const manifestPath = path.join(dir, "plugin.json");
  if (!fs.existsSync(manifestPath)) return { error: "missing plugin.json" };
  let manifest;
  try {
    manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  } catch (err) {
    return { error: `invalid JSON in plugin.json: ${err.message}` };
  }
  const problem = validateManifest(manifest);
  if (problem) return { error: problem };

  const key = slugifyKey(manifest.key || manifest.name || folder);
  if (!key) return { error: "could not derive a plugin key from key/name/folder" };
  const declaredScript = manifest.script ? path.basename(String(manifest.script)) : "run.cjs";
  const scriptPath = path.join(dir, declaredScript);
  const hasScript = fs.existsSync(scriptPath) && fs.statSync(scriptPath).isFile();

  // A plugin can declare named actions; without any, its script is one action.
  const actions = Array.isArray(manifest.actions)
    ? manifest.actions.map((entry, index) => {
        if (typeof entry === "string") {
          return { id: slugifyKey(entry) || `action-${index + 1}`, label: entry, description: "", command: "", args: [], input: "" };
        }
        if (!entry || typeof entry !== "object") return null;
        const id = slugifyKey(entry.id || entry.label || `action-${index + 1}`);
        if (!id) return null;
        return {
          id,
          label: String(entry.label || entry.id || id),
          description: String(entry.description || ""),
          command: String(entry.command || ""),
          args: Array.isArray(entry.args) ? entry.args.map(String) : [],
          input: String(entry.input || ""),
        };
      }).filter(Boolean)
    : [];
  if (actions.length === 0 && hasScript) {
    actions.push({ id: "run", label: "Run", description: manifest.description || "", command: "", args: [], input: "" });
  }

  return {
    plugin: {
      key,
      label: manifest.label || key,
      description: manifest.description || `External plugin from plugins/${folder}.`,
      category: "External Plugins",
      version: String(manifest.version || "1.0.0"),
      author: manifest.author ? String(manifest.author) : "",
      external: true,
      core: false,
      enabledByDefault: manifest.enabledByDefault !== false,
      folder,
      hasScript,
      script: hasScript ? declaredScript : null,
      actions,
      permissions: Array.isArray(manifest.permissions) ? manifest.permissions.map(String) : [],
    },
  };
}

/** Load every plugin folder. Returns valid plugins keyed by slug + readable errors. */
function loadExternalPlugins(dir) {
  const plugins = {};
  const errors = [];
  if (!dir || !fs.existsSync(dir)) return { plugins, errors };
  let folders = [];
  try {
    folders = fs.readdirSync(dir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort();
  } catch (err) {
    return { plugins, errors: [{ folder: dir, error: err.message }] };
  }
  for (const folder of folders) {
    const result = readPlugin(path.join(dir, folder), folder);
    if (result.error) {
      errors.push({ folder, error: result.error });
      continue;
    }
    const key = result.plugin.key;
    if (plugins[key]) {
      errors.push({ folder, error: `duplicate plugin key "${key}" (already used by ${plugins[key].folder})` });
      continue;
    }
    plugins[key] = result.plugin;
  }
  return { plugins, errors };
}

function mergeWithSaved(plugins, saved) {
  const out = {};
  for (const [key, plugin] of Object.entries(plugins)) {
    const enabled = saved && typeof saved[key]?.enabled === "boolean" ? saved[key].enabled : plugin.enabledByDefault !== false;
    out[key] = { ...plugin, enabled };
  }
  return out;
}

const RUN_TEMPLATE = `#!/usr/bin/env node
/*
 * External plugin entry point.
 * Called as: node run.cjs '{"any":"json payload"}'
 * Print JSON (or plain text) on stdout; the Plugins tab shows it.
 */
const raw = process.argv[2] || "{}";
let payload = {};
try { payload = JSON.parse(raw); } catch (_) { payload = { raw }; }

// Do your work here. Example: report what the studio sent.
console.log(JSON.stringify({
  ok: true,
  plugin: __dirname.split(/[\\\\/]/).pop(),
  received: payload,
  when: new Date().toISOString(),
}, null, 2));
`;

function scaffoldPlugin(dir, { key, label, description } = {}) {
  const folder = slugifyKey(key || label);
  if (!folder || !KEY_PATTERN.test(folder)) {
    throw new Error("Plugin key must be 2–41 characters: lowercase letters, numbers and dashes.");
  }
  const target = path.join(dir, folder);
  if (fs.existsSync(target)) {
    throw new Error(`plugins/${folder} already exists — choose another key.`);
  }
  fs.mkdirSync(target, { recursive: true });
  const manifest = {
    key: folder,
    label: String(label || folder).trim() || folder,
    description: String(description || "My external plugin.").trim(),
    version: "0.1.0",
    author: "",
    enabledByDefault: true,
  };
  fs.writeFileSync(path.join(target, "plugin.json"), `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
  fs.writeFileSync(path.join(target, "run.cjs"), RUN_TEMPLATE, "utf8");
  fs.writeFileSync(
    path.join(target, "README.md"),
    `# ${manifest.label}\n\n${manifest.description}\n\nRun it from the Plugins tab, or manually:\n\n\`\`\`bash\nnode plugins/${folder}/run.cjs '{"hello":"world"}'\n\`\`\`\n\nPrint JSON on stdout to have it rendered in the UI. Exit non-zero to report a failure.\n`,
    "utf8",
  );
  return { key: folder, folder, dir: target, files: ["plugin.json", "run.cjs", "README.md"] };
}

module.exports = {
  KEY_PATTERN,
  slugifyKey,
  validateManifest,
  readPlugin,
  loadExternalPlugins,
  mergeWithSaved,
  scaffoldPlugin,
};
