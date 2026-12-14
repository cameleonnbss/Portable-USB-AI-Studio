/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * Each advertised shortcut must run its own action. The sheet reads the same
 * list, so the keys shown and the keys handled cannot drift apart.
 */

const assert = require("node:assert/strict");
const test = require("node:test");

test("Enter, Shift+Enter, Escape, Ctrl+K, Ctrl+N and Ctrl+E each do their own action", async () => {
  const { SHORTCUTS, shortcutFor, runShortcut } = await import("../../app/frontend/src/utils/shortcuts.mjs");

  const called = [];
  const actions = {
    search: () => called.push("search"),
    send: () => called.push("send"),
    stop: () => called.push("stop"),
    new: () => called.push("new"),
    export: () => called.push("export"),
  };

  assert.equal(shortcutFor({ key: "Enter" }), "send");
  assert.equal(shortcutFor({ key: "Enter", shiftKey: true }), null, "Shift+Enter stays a new line");
  assert.equal(shortcutFor({ key: "Escape" }), "stop");
  assert.equal(shortcutFor({ key: "k", ctrlKey: true }), "search");
  assert.equal(shortcutFor({ key: "n", ctrlKey: true }), "new");
  assert.equal(shortcutFor({ key: "e", ctrlKey: true }), "export");
  assert.equal(shortcutFor({ key: "e", ctrlKey: true, shiftKey: true }), null, "Ctrl+Shift+E stays free");
  assert.equal(shortcutFor({ key: "k", metaKey: true }), "search", "Command works on macOS");
  assert.equal(shortcutFor({ key: "e", metaKey: true }), "export", "Command+E exports on macOS");

  assert.equal(runShortcut({ key: "Enter" }, actions), "send");
  assert.equal(runShortcut({ key: "Escape" }, actions), "stop");
  assert.equal(runShortcut({ key: "k", ctrlKey: true }, actions), "search");
  assert.equal(runShortcut({ key: "n", ctrlKey: true }, actions), "new");
  assert.equal(runShortcut({ key: "e", ctrlKey: true }, actions), "export");
  assert.deepEqual(called, ["send", "stop", "search", "new", "export"]);

  assert.equal(runShortcut({ key: "Enter", shiftKey: true }, actions), null);
  assert.equal(runShortcut({ key: "n", altKey: true }, actions), "new", "Alt+N is the browser-safe fallback");
  assert.equal(runShortcut({ key: "k", ctrlKey: true, shiftKey: true }, actions), null);
  assert.deepEqual(
    SHORTCUTS.map((item) => item.id).sort(),
    ["export", "new", "newline", "search", "send", "stop"],
    "the sheet lists the six advertised keys",
  );
});
