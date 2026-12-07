/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * plugin-runtime.cjs — installing and running real plugins.
 *
 * plugins/ already held manifests with a run.cjs, but the only way to get one
 * was to write it by hand, and a plugin could do exactly one thing with one
 * payload. This module adds what makes them "real":
 *
 *   - install a plugin from a git URL, an npm package or a local folder,
 *   - a manifest can declare named actions with their own command and payload
 *     schema, instead of a single implicit script,
 *   - actions run with a timeout, a captured stdout/stderr and parsed JSON,
 *   - the studio exposes those actions as agent tools.
 *
 * Parsing and planning are pure; execution takes an injectable spawn, so tests
 * never touch the network.
 */

"use strict";

const path = require("path");
const fs = require("fs");

const SLUG_PATTERN = /^[a-z0-9][a-z0-9-]{1,40}$/;

function slugifySource(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/\.git$/i, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 41);
}

/**
 * Recognise the install sources the studio supports.
 * @returns {{kind:"git"|"npm"|"local"|"unsupported", source:string, slug:string, url?:string, package?:string, dir?:string}}
 */
function parsePluginSource(raw) {
  const source = String(raw || "").trim();
  if (!source) return { kind: "unsupported", source, slug: "", reason: "Empty source." };

  if (/^npm:/i.test(source)) {
    const pkg = source.slice(4).trim();
    return { kind: "npm", source, slug: slugifySource(pkg.replace(/^@[^/]+\//, "")), package: pkg };
  }
  if (/^https?:\/\/(www\.)?github\.com\/[^/]+\/[^/]+/i.test(source)) {
    const clean = source.replace(/#.*$/, "").replace(/\/tree\/.*$/, "").replace(/\/$/, "");
    const withoutGit = clean.replace(/\.git$/i, "");
    const parts = withoutGit.split("/");
    const repo = parts.pop();
    return { kind: "git", source, slug: slugifySource(repo), url: `${withoutGit}.git` };
  }
  if (/^git@[^:]+:[^/]+\/[^/]+/i.test(source) || /^https?:\/\/.+\.git$/i.test(source)) {
    const repo = source.split(/[/:]/).pop().replace(/\.git$/i, "");
    return { kind: "git", source, slug: slugifySource(repo), url: source };
  }
  if (/\.(zip|tar\.gz|tgz)$/i.test(source)) {
    return { kind: "unsupported", source, slug: slugifySource(source.split("/").pop()), reason: "Archives are not installed directly — use a git URL or unzip it into plugins/ yourself." };
  }
  if (/^@[a-z0-9-]+\/[a-z0-9-]+$/i.test(source)) {
    return { kind: "npm", source, slug: slugifySource(source.replace(/^@[^/]+\//, "")), package: source };
  }
  if (/^[a-z0-9-]{2,41}$/i.test(source)) {
    // A bare name is treated as an npm package (the common case for plugins).
    return { kind: "npm", source, slug: slugifySource(source), package: source };
  }
  return { kind: "local", source, slug: slugifySource(path.basename(source)), dir: source };
}

/**
 * Turn a source into the commands that install it into plugins/<slug>.
 * Nothing is executed here.
 */
function planPluginInstall(raw, { pluginsDir = path.join(process.cwd(), "plugins") } = {}) {
  const parsed = parsePluginSource(raw);
  if (parsed.kind === "unsupported") {
    return { ok: false, error: parsed.reason || "Unsupported plugin source.", source: parsed };
  }
  if (!SLUG_PATTERN.test(parsed.slug)) {
    return { ok: false, error: `Could not derive a valid plugin key from "${raw}".`, source: parsed };
  }
  const target = path.join(pluginsDir, parsed.slug);
  if (parsed.kind === "git") {
    return {
      ok: true,
      source: parsed,
      target,
      steps: [{ command: "git", args: ["clone", "--depth", "1", parsed.url, target], cwd: pluginsDir }],
      notes: ["Clones the repository straight into plugins/. Repositories need a plugin.json at their root."],
    };
  }
  if (parsed.kind === "npm") {
    return {
      ok: true,
      source: parsed,
      target,
      steps: [{ command: "npm", args: ["install", parsed.package, "--prefix", target, "--no-audit", "--no-fund", "--loglevel", "error"], cwd: pluginsDir }],
      notes: ["npm packages are installed under plugins/<key>/node_modules; the manifest is read from the package folder."],
    };
  }
  return {
    ok: true,
    source: parsed,
    target,
    steps: [],
    notes: ["Local folder: the studio will read plugin.json from it directly."],
  };
}

/** Normalise the actions a manifest declares. */
function readPluginActions(manifest = {}) {
  const raw = Array.isArray(manifest.actions) ? manifest.actions : [];
  const actions = raw.map((entry, index) => {
    if (typeof entry === "string") {
      return { id: slugifySource(entry) || `action-${index + 1}`, label: entry, description: "", command: "", args: [], input: "" };
    }
    if (!entry || typeof entry !== "object") return null;
    const id = slugifySource(entry.id || entry.label || `action-${index + 1}`);
    if (!id) return null;
    return {
      id,
      label: String(entry.label || entry.id || id),
      description: String(entry.description || ""),
      // "" means "run the plugin's run.cjs with the JSON payload".
      command: String(entry.command || ""),
      args: Array.isArray(entry.args) ? entry.args.map(String) : [],
      input: String(entry.input || ""),
    };
  }).filter(Boolean);

  if (actions.length === 0) {
    actions.push({
      id: "run",
      label: "Run plugin",
      description: manifest.description || "Run the plugin with a JSON payload.",
      command: "",
      args: [],
      input: "",
    });
  }
  return actions;
}

/** Where the runnable entry point of a plugin lives. */
function pluginEntry(pluginDir, manifest = {}) {
  const script = String(manifest.script || "run.cjs");
  const candidate = path.join(pluginDir, script);
  const resolved = path.resolve(candidate);
  if (!resolved.startsWith(path.resolve(pluginDir) + path.sep)) {
    throw new Error("Plugin script must stay inside its own folder.");
  }
  return resolved;
}

/**
 * Execute one plugin action.
 * @param {{dir:string, manifest:object, action:object, payload:object,
 *          spawn?:Function, timeoutMs?:number, nodePath?:string}} options
 */
function runPluginAction(options = {}) {
  const { dir, manifest = {}, action = {}, payload = {} } = options;
  if (!dir) return Promise.reject(new Error("Plugin folder is required."));
  const spawnImpl = typeof options.spawn === "function" ? options.spawn : require("child_process").spawn;
  const timeoutMs = Math.max(1000, Math.min(Number(options.timeoutMs) || 60000, 600000));
  const nodePath = options.nodePath || process.execPath;

  let command;
  let args;
  if (action.command) {
    // Manifest-declared command (e.g. "python3" or a bundled binary).
    command = action.command;
    args = [...(action.args || [])];
  } else {
    command = nodePath;
    args = [pluginEntry(dir, manifest)];
  }
  args.push(JSON.stringify(payload || {}));

  return new Promise((resolve) => {
    let stdout = "";
    let stderr = "";
    let timedOut = false;
    let child;
    try {
      child = spawnImpl(command, args, {
        cwd: dir,
        env: { ...process.env, STUDIO_PLUGIN_DIR: dir, STUDIO_PLUGIN_ACTION: action.id || "" },
        shell: false,
        windowsHide: true,
      });
    } catch (err) {
      return resolve({ ok: false, error: err.message || String(err), stdout, stderr, exitCode: null });
    }
    const timer = setTimeout(() => {
      timedOut = true;
      try { child.kill("SIGTERM"); } catch (_) {}
    }, timeoutMs);

    child.stdout?.on("data", (data) => { stdout += data.toString(); });
    child.stderr?.on("data", (data) => { stderr += data.toString(); });
    child.on?.("error", (err) => {
      clearTimeout(timer);
      resolve({ ok: false, error: err.message || String(err), stdout, stderr, exitCode: null });
    });
    child.on?.("exit", (code) => {
      clearTimeout(timer);
      const trimmed = stdout.trim();
      let json = null;
      if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
        try { json = JSON.parse(trimmed); } catch (_) { json = null; }
      }
      resolve({
        ok: code === 0 && !timedOut,
        exitCode: code,
        timedOut,
        stdout: stdout.slice(-40000),
        stderr: stderr.slice(-12000),
        json,
        action: action.id || "run",
      });
    });
  });
}

/** Describe a plugin's actions for the agent tool list. */
function describePluginActions(plugins = {}) {
  const out = [];
  for (const [key, plugin] of Object.entries(plugins)) {
    if (!plugin || plugin.enabled === false) continue;
    const actions = Array.isArray(plugin.actions) && plugin.actions.length ? plugin.actions : [{ id: "run", label: "Run plugin", description: plugin.description || "" }];
    for (const action of actions) {
      out.push({
        name: `plugin_${key.replace(/-/g, "_")}_${String(action.id).replace(/-/g, "_")}`,
        plugin: key,
        action: action.id,
        description: `${plugin.label || key} → ${action.label || action.id}. ${action.description || ""}`.trim(),
      });
    }
  }
  return out;
}

module.exports = {
  SLUG_PATTERN,
  slugifySource,
  parsePluginSource,
  planPluginInstall,
  readPluginActions,
  pluginEntry,
  runPluginAction,
  describePluginActions,
};
