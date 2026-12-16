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
const PROFILE_COOKIE = "studio_profile";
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

/** What the UI shows for one profile, without exposing absolute paths. */
function describeProfile(projectRoot, id) {
  const profile = resolveProfile(projectRoot, { profile: id || "" });
  let updatedAt = null;
  try { updatedAt = fs.statSync(profile.chatHistory).mtime.toISOString(); } catch (_) {}
  return {
    id: profile.id,
    label: profile.label,
    isolated: profile.isolated,
    conversations: countFiles(profile.chatHistory, (name) => name.toLowerCase().endsWith(".json")),
    textModels: countFiles(profile.llmModels, (name) => /\.gguf$/i.test(name)),
    imageModels: countFiles(profile.imageModels, (name) => /\.(safetensors|ckpt|gguf)$/i.test(name)),
    hasSettings: fs.existsSync(path.join(profile.configDir, "ui-settings.json")),
    updatedAt,
  };
}

function profileDir(projectRoot, id) {
  const clean = normalizeProfileId(id);
  if (!clean) throw new Error("Profile names use 1-32 letters, numbers, dashes or underscores.");
  return path.join(projectRoot, PROFILES_DIR, clean);
}

function createProfile(projectRoot, name) {
  const id = normalizeProfileId(name);
  if (!id) throw new Error("Profile names use 1-32 letters, numbers, dashes or underscores (for example: alice).");
  const dir = path.join(projectRoot, PROFILES_DIR, id);
  if (fs.existsSync(dir)) throw new Error(`Profile "${id}" already exists.`);
  const profile = resolveProfile(projectRoot, { profile: id });
  ensureProfileDirs(profile);
  return describeProfile(projectRoot, id);
}

function renameProfile(projectRoot, from, to) {
  const sourceId = normalizeProfileId(from);
  const targetId = normalizeProfileId(to);
  if (!sourceId || !targetId) throw new Error("Profile names use 1-32 letters, numbers, dashes or underscores.");
  if (sourceId === targetId) return describeProfile(projectRoot, targetId);
  const sourceDir = path.join(projectRoot, PROFILES_DIR, sourceId);
  const targetDir = path.join(projectRoot, PROFILES_DIR, targetId);
  if (!fs.existsSync(sourceDir)) throw new Error(`Profile "${sourceId}" does not exist.`);
  if (fs.existsSync(targetDir)) throw new Error(`Profile "${targetId}" already exists.`);
  fs.renameSync(sourceDir, targetDir);
  return describeProfile(projectRoot, targetId);
}

function deleteProfile(projectRoot, id) {
  const clean = normalizeProfileId(id);
  if (!clean) throw new Error("The default profile cannot be deleted, and profile names use 1-32 letters, numbers, dashes or underscores.");
  const dir = profileDir(projectRoot, clean);
  if (!fs.existsSync(dir)) throw new Error(`Profile "${clean}" does not exist.`);
  fs.rmSync(dir, { recursive: true, force: true });
  return { id: clean, deleted: true };
}

/** Cookie value for a profile: the safe id, or "default" for the shared folders. */
function profileCookieValue(profile) {
  return profile && profile.isolated && profile.id ? profile.id : "default";
}

function profileCookieHeader(profile) {
  return `${PROFILE_COOKIE}=${encodeURIComponent(profileCookieValue(profile))}; Path=/; HttpOnly; SameSite=Lax; Max-Age=31536000`;
}

/** Reads the browser's own profile cookie without trusting its value. */
function parseProfileCookie(header) {
  for (const part of String(header || "").split(";")) {
    const index = part.indexOf("=");
    if (index < 1) continue;
    if (part.slice(0, index).trim() !== PROFILE_COOKIE) continue;
    let raw = part.slice(index + 1).trim();
    try { raw = decodeURIComponent(raw); } catch (_) { raw = ""; }
    if (!raw || raw === "default") return { present: true, id: null };
    const id = normalizeProfileId(raw);
    return { present: true, id: id || null };
  }
  return { present: false, id: null };
}

/**
 * The profile a browser works in. Requests without the cookie keep the old
 * server-wide profile (tests, curl, old pages). Once a browser has its cookie,
 * it stays on its own profile; another browser switching does not move it.
 */
function profileForSession(projectRoot, { cookieHeader = "", fallbackProfile = null } = {}) {
  const cookie = parseProfileCookie(cookieHeader);
  if (!cookie.present) return fallbackProfile || legacyProfile(projectRoot);
  if (!cookie.id) return legacyProfile(projectRoot);
  const dir = path.join(projectRoot, PROFILES_DIR, cookie.id);
  if (!fs.existsSync(dir)) return legacyProfile(projectRoot);
  return resolveProfile(projectRoot, { profile: cookie.id });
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
    .map((entry) => describeProfile(projectRoot, entry.name))
    .sort((left, right) => left.id.localeCompare(right.id));
}

module.exports = {
  PROFILES_DIR,
  PROFILE_ENV,
  PROFILE_COOKIE,
  normalizeProfileId,
  profileCookieValue,
  profileCookieHeader,
  parseProfileCookie,
  profileForSession,
  resolveProfile,
  ensureProfileDirs,
  describeProfile,
  createProfile,
  renameProfile,
  deleteProfile,
  listProfiles,
};
