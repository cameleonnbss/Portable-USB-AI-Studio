/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * Each advertised shortcut must run its own action. The sheet reads the same
 * list, so the keys shown and the keys handled cannot drift apart.
 */

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const FRONTEND = path.resolve(__dirname, "..", "..", "app", "frontend", "src");

test("every advertised shortcut runs its own action", async () => {
  const { SHORTCUTS, shortcutFor, runShortcut } = await import("../../app/frontend/src/utils/shortcuts.mjs");

  const called = [];
  const actions = {
    search: () => called.push("search"),
    palette: () => called.push("palette"),
    send: () => called.push("send"),
    stop: () => called.push("stop"),
    new: () => called.push("new"),
    export: () => called.push("export"),
    sidebar: () => called.push("sidebar"),
    theme: () => called.push("theme"),
    jarvis: () => called.push("jarvis"),
    help: () => called.push("help"),
  };

  assert.equal(shortcutFor({ key: "Enter" }), "send");
  assert.equal(shortcutFor({ key: "Enter", shiftKey: true }), null, "Shift+Enter stays a new line");
  assert.equal(shortcutFor({ key: "Escape" }), "stop");
  assert.equal(shortcutFor({ key: "k", ctrlKey: true }), "search");
  assert.equal(shortcutFor({ key: "k", ctrlKey: true, shiftKey: true }), "palette");
  assert.equal(shortcutFor({ key: "n", ctrlKey: true }), "new");
  assert.equal(shortcutFor({ key: "e", ctrlKey: true }), "export");
  assert.equal(shortcutFor({ key: "b", ctrlKey: true }), "sidebar");
  assert.equal(shortcutFor({ key: "l", ctrlKey: true, shiftKey: true }), "theme");
  assert.equal(shortcutFor({ key: "j", ctrlKey: true }), "jarvis");
  assert.equal(shortcutFor({ key: "/", ctrlKey: true }), "help");
  assert.equal(shortcutFor({ key: "", code: "Slash", ctrlKey: true }), "help", "layout fallback for Ctrl+/");
  assert.equal(shortcutFor({ key: "e", ctrlKey: true, shiftKey: true }), null, "Ctrl+Shift+E stays free");
  assert.equal(shortcutFor({ key: "k", metaKey: true }), "search", "Command works on macOS");
  assert.equal(shortcutFor({ key: "k", metaKey: true, shiftKey: true }), "palette", "Command+Shift+K opens the palette on macOS");
  assert.equal(shortcutFor({ key: "j", metaKey: true }), "jarvis", "Command+J opens Jarvis on macOS");
  assert.equal(shortcutFor({ key: "/", metaKey: true }), "help", "Command+/ opens the list on macOS");
  assert.equal(shortcutFor({ key: "k", ctrlKey: true, altKey: true }), null, "Alt combos stay free");
  assert.notEqual(shortcutFor({ key: "l", ctrlKey: true }), "theme", "Ctrl+L alone does not switch the theme");

  assert.equal(runShortcut({ key: "Enter" }, actions), "send");
  assert.equal(runShortcut({ key: "Escape" }, actions), "stop");
  assert.equal(runShortcut({ key: "k", ctrlKey: true }, actions), "search");
  assert.equal(runShortcut({ key: "k", ctrlKey: true, shiftKey: true }, actions), "palette");
  assert.equal(runShortcut({ key: "n", ctrlKey: true }, actions), "new");
  assert.equal(runShortcut({ key: "e", ctrlKey: true }, actions), "export");
  assert.equal(runShortcut({ key: "b", ctrlKey: true }, actions), "sidebar");
  assert.equal(runShortcut({ key: "l", ctrlKey: true, shiftKey: true }, actions), "theme");
  assert.equal(runShortcut({ key: "j", ctrlKey: true }, actions), "jarvis");
  assert.equal(runShortcut({ key: "/", ctrlKey: true }, actions), "help");
  assert.deepEqual(called, ["send", "stop", "search", "palette", "new", "export", "sidebar", "theme", "jarvis", "help"]);

  assert.equal(runShortcut({ key: "Enter", shiftKey: true }, actions), null);
  assert.equal(runShortcut({ key: "n", altKey: true }, actions), "new", "Alt+N is the browser-safe fallback");
  assert.equal(runShortcut({ key: "k", ctrlKey: true, shiftKey: false }, actions), "search");
  assert.deepEqual(
    SHORTCUTS.map((item) => item.id).sort(),
    ["export", "help", "jarvis", "new", "newline", "palette", "search", "send", "sidebar", "stop", "theme"],
    "the sheet lists all eleven advertised keys",
  );
  for (const item of SHORTCUTS) {
    assert.ok(item.keys && item.macKeys, `${item.id} has key labels`);
    if (item.id === "newline") continue; // Shift+Enter is left to the text box on purpose.
    const event = { key: item.keys === "Escape" ? "Escape" : item.keys.split("+").pop().toLowerCase(), ctrlKey: item.keys.includes("Ctrl"), shiftKey: item.keys.includes("Shift"), metaKey: false };
    assert.equal(shortcutFor(event), item.id, `${item.id} key combination resolves`);
  }
});

test("Ctrl+Shift+L keeps the light or dark family", async () => {
  const { themeShortcutTarget } = await import("../../app/frontend/src/utils/shortcuts.mjs");
  assert.equal(themeShortcutTarget("light"), "dark");
  assert.equal(themeShortcutTarget("dark"), "light");
  assert.equal(themeShortcutTarget("light-liquid-glass"), "dark-liquid-glass");
  assert.equal(themeShortcutTarget("dark-liquid-glass"), "light-liquid-glass");
  assert.equal(themeShortcutTarget("light-originos"), "dark-originos");
  assert.equal(themeShortcutTarget("dark-originos"), "light-originos");
  assert.equal(themeShortcutTarget("dark-dracula"), "light");
  assert.equal(themeShortcutTarget("light-nord"), "dark");
  assert.equal(themeShortcutTarget("material-expressive"), "dark");
});

test("the shortcut sheet, Help guide and README document the same keys in French", async () => {
  const { SHORTCUTS } = await import("../../app/frontend/src/utils/shortcuts.mjs");
  const { PHRASES } = await import("../../app/frontend/src/i18n/catalog.mjs");
  for (const item of SHORTCUTS) {
    assert.ok(PHRASES.fr[item.label], `French label for ${item.id}`);
    assert.ok(PHRASES.fr[item.description], `French description for ${item.id}`);
  }

  const app = fs.readFileSync(path.join(FRONTEND, "App.jsx"), "utf8");
  const chat = fs.readFileSync(path.join(FRONTEND, "components", "TextChat.jsx"), "utf8");
  const sheet = fs.readFileSync(path.join(FRONTEND, "components", "ShortcutsSheet.jsx"), "utf8");
  const readme = fs.readFileSync(path.resolve(__dirname, "..", "..", "README.md"), "utf8");
  assert.match(app, /runShortcut\(event,\s*\{/);
  for (const action of ["search", "palette", "new", "export", "sidebar", "theme", "jarvis", "help"]) {
    assert.match(app, new RegExp(`\\b${action}:\\s*\\(e\\)`), `App handles ${action}`);
  }
  assert.match(app, /themeShortcutTarget\(previous\)/);
  assert.match(chat, /handleStopGeneration\(\)/, "TextChat keeps the stop handler");
  assert.match(chat, /event\.key !== "Escape" \|\| event\.defaultPrevented/, "Escape stops a running reply");
  assert.match(sheet, /SHORTCUTS\.map/);
  assert.match(sheet, /flexWrap: "wrap"/, "shortcut rows wrap on a narrow screen");
  for (const keys of ["Ctrl/Cmd + K", "Ctrl/Cmd + Shift + K", "Ctrl/Cmd + N", "Ctrl/Cmd + E", "Ctrl/Cmd + B", "Ctrl/Cmd + Shift + L", "Ctrl/Cmd + J", "Ctrl/Cmd + /", "`Esc`"]) {
    assert.ok(readme.includes(keys), `README documents ${keys}`);
  }
});
