/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * 1.99.0 — the top-bar activity centre follows the chosen language, and a
 * confirmed delete in the conversation panel moves focus to the next row or
 * the search field instead of dropping it on the page body.
 */

"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { pathToFileURL } = require("node:url");

const root = path.resolve(__dirname, "..", "..");
const read = (...parts) => fs.readFileSync(path.join(root, ...parts), "utf8");
const catalogUrl = pathToFileURL(path.join(root, "app", "frontend", "src", "i18n", "catalog.mjs")).href;

test("the activity centre renders its labels, statuses and kinds through tr()", () => {
  const activity = read("app", "frontend", "src", "components", "ActivityCenter.jsx");
  assert.match(activity, /import \{ tr, useLanguage \} from "\.\.\/i18n";/);
  assert.match(activity, /export default function ActivityCenter\(\{ onNavigate = null \}\) \{\s*useLanguage\(\);/);
  assert.match(activity, /const STATUS_KEYS = \{\s*running: "Job running",\s*queued: "Job waiting",\s*done: "Job finished",\s*failed: "Job failed",\s*cancelled: "Job stopped",\s*\};/);
  assert.match(activity, /const KIND_KEYS = \{\s*download: "Download job",\s*video: "Video job",\s*install: "Install job",\s*migration: "Copy job",\s*\};/);
  assert.match(activity, /function statusLabel\(status\) \{\s*return tr\(STATUS_KEYS\[status\] \|\| "Job finished"\);\s*\}/);
  assert.match(activity, /function kindLabel\(kind\) \{\s*return tr\(KIND_KEYS\[kind\] \|\| "Job"\);\s*\}/);
  assert.match(activity, /title=\{`\$\{tr\("Open"\)\} \$\{item\.title\}`\}/);
  assert.match(activity, /<KindIcon kind=\{item\.kind\} \/>\{kindLabel\(item\.kind\)\}/);
  assert.match(activity, /statusLabel\(item\.status\)/);
  assert.match(activity, /const activityLabel = running > 0\s*\? \(running === 1 \? tr\("1 job running"\) : `\$\{running\} \$\{tr\("jobs running"\)\}`\)\s*: tr\("Activity"\);/);
  assert.match(activity, /aria-label=\{activityLabel\}\s*title=\{activityLabel\}/);
  assert.match(activity, /<strong id="activity-title">\{tr\("Activity"\)\}<\/strong>/);
  assert.match(activity, /aria-label=\{tr\("Close activity"\)\}/);
  assert.match(activity, /<p className="activity-empty">\{tr\("Nothing is running\. Downloads, video renders and installs appear here\."\)\}<\/p>/);
  assert.match(activity, /<div className="activity-section">\{tr\("Running now"\)\} \(\{running\}\)<\/div>/);
  assert.match(activity, /<div className="activity-section">\{tr\("Finished"\)\}<\/div>/);
  assert.match(activity, /\{kindLabel\(toast\.kind\)\} · \{statusLabel\(toast\.status\)\}/);
  assert.match(activity, /onClick=\{\(\) => openTab\(toast\.tab\)\}>\{tr\("View"\)\}<\/button>/);
  assert.match(activity, /aria-label=\{tr\("Dismiss"\)\}/);
  assert.match(activity, /import \{ createPortal \} from "react-dom";/);
  assert.match(activity, /createPortal\(\s*<div className="activity-toasts" aria-live="polite">/);
  assert.match(activity, /document\.body\s*\)\}/);
  assert.doesNotMatch(activity, /STATUS_LABELS/);
  assert.doesNotMatch(activity, /<strong id="activity-title">Activity<\/strong>/);
  assert.doesNotMatch(activity, />View<\/button>/);
  assert.doesNotMatch(activity, /aria-label="Close activity"/);
  assert.doesNotMatch(activity, /aria-label="Dismiss"/);
});

test("every language translates the activity centre labels, statuses and kinds", async () => {
  const { PHRASES, PHRASE_LANGUAGES, phraseFor } = await import(catalogUrl);
  const keys = [
    "Activity",
    "Close activity",
    "Nothing is running. Downloads, video renders and installs appear here.",
    "Job running",
    "Job waiting",
    "Job finished",
    "Job failed",
    "Job stopped",
    "Download job",
    "Video job",
    "Install job",
    "Copy job",
    "Job",
    "Open",
    "View",
    "Dismiss",
    "1 job running",
    "jobs running",
    "Running now",
    "Finished",
  ];
  assert.deepEqual(PHRASE_LANGUAGES, ["fr", "es", "de", "it", "pt", "ar", "zh", "ja"]);
  for (const language of PHRASE_LANGUAGES) {
    for (const key of keys) {
      assert.equal(typeof PHRASES[language][key], "string", `${language} misses "${key}"`);
      assert.ok(PHRASES[language][key].trim().length > 0, `${language} has an empty "${key}"`);
      assert.notEqual(PHRASES[language][key], key, `${language} leaves "${key}" in English`);
      assert.equal(phraseFor(language, key), PHRASES[language][key]);
    }
  }
  assert.equal(phraseFor("fr", "Activity"), "Activité");
  assert.equal(phraseFor("fr", "Close activity"), "Fermer l’activité");
  assert.equal(phraseFor("fr", "Job running"), "En cours");
  assert.equal(phraseFor("fr", "Download job"), "Téléchargement");
  assert.equal(phraseFor("fr", "1 job running"), "1 tâche en cours");
  assert.equal(phraseFor("fr", "jobs running"), "tâches en cours");
  assert.equal(phraseFor("en", "Activity"), "Activity");
});

test("a confirmed delete in the conversation panel moves focus to the next row or the search field", () => {
  const panel = read("app", "frontend", "src", "components", "ConversationPanel.jsx");
  const chat = read("app", "frontend", "src", "components", "TextChat.jsx");
  assert.match(panel, /const deleteConversationRow = \(event, id\) => \{/);
  assert.match(panel, /const row = event\.currentTarget\.closest\("\.chat-conversation-row"\);/);
  assert.match(panel, /const neighbor = row\?\.nextElementSibling \|\| row\?\.previousElementSibling;/);
  assert.match(panel, /const target = neighbor\?\.querySelector\("\.chat-conversation-open"\)\s*\|\| panelRef\.current\?\.querySelector\("\.chat-conversations-search input"\)\s*\|\| panelRef\.current\?\.querySelector\("\.chat-conversations-close"\);/);
  assert.match(panel, /setMenuId\(null\);\s*Promise\.resolve\(onDelete\?\.\(id\)\)\.then\(\(deleted\) => \{/);
  assert.match(panel, /if \(deleted !== true\) return;/);
  assert.match(panel, /const next = target && target\.isConnected \? target : fallback;/);
  assert.match(panel, /onClick=\{\(event\) => deleteConversationRow\(event, row\.id\)\}/);
  assert.doesNotMatch(panel, /onClick=\{\(\) => \{ setMenuId\(null\); onDelete\?\.\(row\.id\); \}\}/);
  assert.match(chat, /onDelete=\{onDeleteConversation\}/);
});

test("activity toasts render in a body portal above the Jarvis button", () => {
  const activity = read("app", "frontend", "src", "components", "ActivityCenter.jsx");
  const css = read("app", "frontend", "src", "ui.css");
  const fab = read("app", "frontend", "src", "components", "StudioControl.css");
  assert.match(activity, /createPortal\([\s\S]*className="activity-toasts"[\s\S]*document\.body\s*\)\}/);
  assert.match(css, /\.activity-toasts \{[\s\S]*?position: fixed;[\s\S]*?z-index: 1200;/);
  assert.match(fab, /\.jw-fab \{[\s\S]*?z-index: 940;/);
});
