/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * List the folders and GGUF files that are already on the key, so the model
 * manager can offer a real button instead of asking for a typed path. Only
 * folders and .gguf files are listed, and a path outside the known roots is
 * refused.
 */

"use strict";

const fs = require("fs");
const path = require("path");

const MAX_ENTRIES = 500;

function pathInside(candidate, root) {
  const relative = path.relative(path.resolve(root), path.resolve(candidate));
  return relative === "" || (!relative.startsWith("..") && !path.isAbsolute(relative));
}

function browseError(message, code) {
  const error = new Error(message);
  error.code = code;
  return error;
}

function browseRoots({ studioRoot = process.cwd(), platform = process.platform, exists = fs.existsSync } = {}) {
  const roots = [];
  const seen = new Set();
  const add = (label, folder) => {
    const resolved = path.resolve(folder);
    const key = platform === "win32" ? resolved.toLowerCase() : resolved;
    if (seen.has(key)) return;
    seen.add(key);
    roots.push({ label, path: resolved });
  };

  add("This key", studioRoot);

  if (platform === "win32") {
    for (let code = 65; code <= 90; code += 1) {
      const root = `${String.fromCharCode(code)}:\\`;
      if (exists(root)) add(root, root);
    }
  } else {
    for (const root of ["/media", "/mnt", "/run/media", "/Volumes"]) {
      if (exists(root)) add(root, root);
    }
  }
  return roots;
}

/**
 * Browse one folder, or return the list of roots when requested is empty.
 * Only directories and .gguf files are returned.
 */
function browseModelFolders(requested = "", options = {}) {
  const { studioRoot = process.cwd(), platform = process.platform, exists = fs.existsSync } = options;
  const roots = browseRoots({ studioRoot, platform, exists });
  const clean = String(requested || "").replace(/\0/g, "").trim();

  if (!clean) {
    return {
      ok: true,
      path: "",
      parent: null,
      roots,
      entries: roots.map((root) => ({ name: root.label, path: root.path, type: "root" })),
    };
  }

  const folder = path.resolve(clean);
  const matchingRoot = roots.find((root) => pathInside(folder, root.path));
  if (!matchingRoot) {
    throw browseError("This folder is outside the key. Choose a folder on this key.", "BROWSE_OUTSIDE_KEY");
  }

  let stats;
  try {
    stats = fs.statSync(folder);
  } catch (_) {
    throw browseError("This folder does not exist or cannot be read.", "BROWSE_MISSING");
  }
  if (!stats.isDirectory()) {
    throw browseError("This path is not a folder.", "BROWSE_NOT_FOLDER");
  }

  let dirents = [];
  try {
    dirents = fs.readdirSync(folder, { withFileTypes: true });
  } catch (_) {
    throw browseError("This folder cannot be read. Check its permissions.", "BROWSE_UNREADABLE");
  }

  const entries = [];
  for (const entry of dirents) {
    const fullPath = path.join(folder, entry.name);
    if (entry.isDirectory()) {
      entries.push({ name: entry.name, path: fullPath, type: "dir" });
    } else if (entry.isFile() && entry.name.toLowerCase().endsWith(".gguf")) {
      let sizeBytes = 0;
      try { sizeBytes = fs.statSync(fullPath).size; } catch (_) {}
      entries.push({ name: entry.name, path: fullPath, type: "file", sizeBytes });
    }
  }
  entries.sort((a, b) => (
    Number(a.type === "dir" ? 0 : 1) - Number(b.type === "dir" ? 0 : 1)
    || a.name.localeCompare(b.name)
  ));

  const rootPath = path.resolve(matchingRoot.path);
  const parent = folder === rootPath ? "" : path.dirname(folder);
  const limited = entries.slice(0, MAX_ENTRIES);
  return {
    ok: true,
    path: folder,
    parent,
    roots,
    truncated: entries.length > limited.length,
    entries: limited,
  };
}

module.exports = {
  MAX_ENTRIES,
  browseModelFolders,
  browseRoots,
  pathInside,
};
