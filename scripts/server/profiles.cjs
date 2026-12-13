/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * profiles.cjs — separate users on one USB key.
 *
 * Two people can share one stick without sharing anything. Each profile keeps
 * its own conversations, settings and model folders under app/profiles/<id>/.
 * Without a profile the studio keeps the old layout (app/chat-history,
 * app/config, app/llm-models), so existing sticks and backups still work.
 */

const fs = require("fs");
const path = require("path");

const PROFILES_DIR = path.join("app", "profiles");
const PROFILE_ENV = "STUDIO_PROFILE";
const PROFILE_ID_PATTERN = /^[a-z0-9][a-z0-9_-]{0,31}$/;
const RESERVED_IDS = new Set(["default", "config", "models", "chat-history", "profiles", "admin"]);

function normalizeProfileId(value) {
  const raw = String(value ?? "").trim().toLowerCase();
  if (!raw || raw.includes("..") || /[\\/]/.test(raw)) return null;
  const slug = raw.replace(/\s+/g, "-").replace(/-+/g, "-");
  if (!PROFILE_ID_PATTERN.test(slug) || RESERVED_IDS.has(slug)) return null;
  return slug;
}

function legacyProfile(projectRoot) {
  return {
    id: null,
    label: "default",
    isolated: false,
    root: path.join(projectRoot, "app"),
    configDir: path.join(projectRoot, "app", "config"),
    chatHistory: path.join(projectRoot, "app", "chat-history"),
    llmModels: path.join(projectRoot, "app", "llm-models"),
    imageModels: path.join(projectRoot, "app", "models"),
    llmModelsDisplay: "app/llm-models",
    imageModelsDisplay: "app/models",
    backupAreas: null,
  };
}

/**
 * Resolve the active profile. An explicit option wins over STUDIO_PROFILE.
 * An invalid name throws: silently falling back to the shared folders would
 * mix two users' data.
 */
function resolveProfile(projectRoot, options = {}) {
  const requested = options.profile !== undefined ? options.profile : process.env[PROFILE_ENV];
  const raw = String(requested ?? "").trim();
  if (!raw) return legacyProfile(projectRoot);
  const id = normalizeProfileId(raw);
  if (!id) {
    throw new Error(
      `Profile "${raw}" is not valid. Use 1-32 letters, numbers, dashes or underscores (for example: alice).`,
    );
  }
  const root = path.join(projectRoot, PROFILES_DIR, id);
  const rel = (...parts) => path.posix.join("app", "profiles", id, ...parts);
  return {
    id,
    label: id,
    isolated: true,
    root,
    configDir: path.join(root, "config"),
    chatHistory: path.join(root, "chat-history"),
    llmModels: path.join(root, "llm-models"),
    imageModels: path.join(root, "models"),
    llmModelsDisplay: rel("llm-models"),
    imageModelsDisplay: rel("models"),
    backupAreas: [
      {
        key: "config",
        dir: rel("config"),
        label: `Settings, plugins & model history (profile ${id})`,
        scopes: ["config", "workspace", "everything"],
        restore: true,
      },
      {
        key: "chatHistory",
        dir: rel("chat-history"),
        label: `Chat conversations (profile ${id})`,
        scopes: ["config", "workspace", "everything"],
        restore: true,
      },
    ],
  };
}

function ensureProfileDirs(profile) {
  if (!profile || !profile.isolated) return [];
  const dirs = [profile.root, profile.configDir, profile.chatHistory, profile.llmModels, profile.imageModels];
  for (const dir of dirs) fs.mkdirSync(dir, { recursive: true });
  return dirs;
}

function countFiles(dir, filter = () => true) {
  try {
    return fs.readdirSync(dir, { withFileTypes: true }).filter((entry) => entry.isFile() && filter(entry.name)).length;
  } catch (_) {
    return 0;
  }
}

function listProfiles(projectRoot) {
  const base = path.join(projectRoot, PROFILES_DIR);
  let entries;
  try {
    entries = fs.readdirSync(base, { withFileTypes: true });
  } catch (_) {
    return [];
  }
  return entries
    .filter((entry) => entry.isDirectory() && PROFILE_ID_PATTERN.test(entry.name))
    .map((entry) => {
      const root = path.join(base, entry.name);
      const profile = resolveProfile(projectRoot, { profile: entry.name });
      let updatedAt = null;
      try { updatedAt = fs.statSync(profile.chatHistory).mtime.toISOString(); } catch (_) {}
      return {
        id: entry.name,
        conversations: countFiles(profile.chatHistory, (name) => name.toLowerCase().endsWith(".json")),
        textModels: countFiles(profile.llmModels, (name) => /\.gguf$/i.test(name)),
        imageModels: countFiles(profile.imageModels, (name) => /\.(safetensors|ckpt|gguf)$/i.test(name)),
        updatedAt,
      };
    })
    .sort((left, right) => left.id.localeCompare(right.id));
}

module.exports = {
  PROFILES_DIR,
  PROFILE_ENV,
  normalizeProfileId,
  resolveProfile,
  ensureProfileDirs,
  listProfiles,
};
