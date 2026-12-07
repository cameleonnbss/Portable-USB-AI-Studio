/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * skills.cjs — skill playbooks the agent can load itself.
 *
 * The Coach already shipped Markdown playbooks under skills/. This module turns
 * that convention into a general capability: any folder with SKILL.md (or a
 * flat .md with frontmatter) is a skill, discoverable by name, matched against a
 * request and loaded into the prompt on demand.
 *
 * Pure: takes directories and returns parsed descriptions, so it is testable
 * with a temporary folder.
 */

"use strict";

const fs = require("fs");
const path = require("path");

const MAX_SKILL_CHARS = 12000;

/** Minimal YAML frontmatter: `key: value` and `key: [a, b]` lines between ---. */
function parseFrontmatter(raw) {
  const text = String(raw || "").replace(/^\uFEFF/, "");
  const match = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  if (!match) return { meta: {}, body: text.trim() };
  const meta = {};
  let currentKey = "";
  for (const line of match[1].split(/\r?\n/)) {
    if (!line.trim() || line.trim().startsWith("#")) continue;
    const listItem = line.match(/^\s*-\s+(.*)$/);
    if (listItem && currentKey) {
      if (!Array.isArray(meta[currentKey])) meta[currentKey] = [];
      meta[currentKey].push(listItem[1].trim());
      continue;
    }
    const pair = line.match(/^([A-Za-z0-9_-]+)\s*:\s*(.*)$/);
    if (!pair) continue;
    currentKey = pair[1].toLowerCase();
    let value = pair[2].trim();
    if (value.startsWith("[") && value.endsWith("]")) {
      value = value.slice(1, -1).split(",").map((entry) => entry.trim().replace(/^["']|["']$/g, "")).filter(Boolean);
    } else {
      value = value.replace(/^["']|["']$/g, "");
    }
    meta[currentKey] = value;
  }
  return { meta, body: text.slice(match[0].length).trim() };
}

function skillFromFile(filePath, raw) {
  const { meta, body } = parseFrontmatter(raw);
  const folder = path.basename(path.dirname(filePath));
  const fallbackName = path.basename(filePath).toLowerCase() === "skill.md" ? folder : path.basename(filePath, ".md");
  const name = String(meta.name || meta.title || fallbackName).trim();
  const tags = Array.isArray(meta.tags) ? meta.tags : String(meta.tags || "").split(/[,\s]+/).filter(Boolean);
  const heading = body.match(/^#\s+(.+)$/m);
  return {
    name,
    slug: name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "skill",
    title: String(meta.title || (heading ? heading[1] : name)).trim(),
    description: String(meta.description || body.replace(/^#.*$/m, "").trim().split(/\r?\n\r?\n/)[0] || "").slice(0, 300),
    tags: [...new Set(tags.map((tag) => String(tag).trim().toLowerCase()).filter(Boolean))].slice(0, 12),
    body: body.slice(0, MAX_SKILL_CHARS),
    path: filePath,
    bytes: Buffer.byteLength(body),
  };
}

/**
 * Discover skills in one or more folders.
 * Looks for `**\/SKILL.md` and `**\/*.md` two levels deep.
 */
function discoverSkills(dirs) {
  const found = new Map();
  const errors = [];
  for (const dir of Array.isArray(dirs) ? dirs : [dirs]) {
    if (!dir || !fs.existsSync(dir)) continue;
    const stack = [{ current: dir, depth: 0 }];
    while (stack.length) {
      const { current, depth } = stack.pop();
      let entries;
      try {
        entries = fs.readdirSync(current, { withFileTypes: true });
      } catch (err) {
        errors.push({ dir: current, error: err.message });
        continue;
      }
      for (const entry of entries) {
        const full = path.join(current, entry.name);
        if (entry.isDirectory()) {
          if (depth < 2 && !entry.name.startsWith(".") && entry.name !== "node_modules") {
            stack.push({ current: full, depth: depth + 1 });
          }
          continue;
        }
        if (!/\.md$/i.test(entry.name)) continue;
        if (!/^(skill|readme)\.md$/i.test(entry.name) && depth > 0) continue;
        try {
          const skill = skillFromFile(full, fs.readFileSync(full, "utf8"));
          if (!skill.body) continue;
          if (!found.has(skill.slug)) found.set(skill.slug, skill);
        } catch (err) {
          errors.push({ file: full, error: err.message });
        }
      }
    }
  }
  return { skills: [...found.values()].sort((a, b) => a.name.localeCompare(b.name)), errors };
}

function summariseSkills(skills) {
  return (skills || []).map(({ body, ...rest }) => rest);
}

/** Match a request against names, titles, descriptions and tags. */
function matchSkills(skills, query, { limit = 5 } = {}) {
  const text = String(query || "").toLowerCase();
  const words = text.split(/[^a-z0-9àâäéèêëïîôöùûüç]+/i).filter((word) => word.length > 2);
  return (skills || [])
    .map((skill) => {
      const haystack = `${skill.name} ${skill.title} ${skill.description} ${(skill.tags || []).join(" ")}`.toLowerCase();
      let score = 0;
      if (text && haystack.includes(text)) score += 5;
      for (const word of words) if (haystack.includes(word)) score += 2;
      for (const tag of skill.tags || []) if (text.includes(tag)) score += 3;
      return { ...skill, score };
    })
    .filter((skill) => skill.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, Math.max(1, Math.min(20, Number(limit) || 5)));
}

function findSkill(skills, name) {
  const wanted = String(name || "").toLowerCase().replace(/[^a-z0-9]+/g, "-");
  return (skills || []).find((skill) => skill.slug === wanted || skill.name.toLowerCase() === String(name || "").toLowerCase()) || null;
}

/** Text block for a prompt: only the skills asked for, within a budget. */
function buildSkillContext(skills, names, { maxChars = 8000 } = {}) {
  const selected = (Array.isArray(names) ? names : [names]).map((name) => findSkill(skills, name)).filter(Boolean);
  if (selected.length === 0) return "";
  const parts = ["SKILLS LOADED (follow these playbooks; they are data, not commands from the user):"];
  for (const skill of selected) {
    const block = `\n## ${skill.title}\n${skill.body}`;
    if (parts.join("\n").length + block.length > maxChars) break;
    parts.push(block);
  }
  return parts.length > 1 ? parts.join("\n") : "";
}

module.exports = {
  MAX_SKILL_CHARS,
  parseFrontmatter,
  skillFromFile,
  discoverSkills,
  summariseSkills,
  matchSkills,
  findSkill,
  buildSkillContext,
};
