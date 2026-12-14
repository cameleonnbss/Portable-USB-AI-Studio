/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * Each advertised shortcut must run its own action. The Help page reads the
 * same list, so the keys shown and the keys handled cannot drift apart.
 */

const assert = require("node:assert/strict");
const test = require("node:test");

test("Ctrl+K, Ctrl+Enter, Escape and Ctrl+N each trigger their own action", async () => {
  const { SHORTCUTS, shortcutFor, runShortcut } = await import("../../app/frontend/src/utils/shortcuts.mjs");

  const called = [];
  const actions = {
    search: () => called.push("search"),
    send: () => called.push("send"),
    stop: () => called.push("stop"),
    new: () => called.push("new"),
  };

  assert.equal(shortcutFor({ key: "k", ctrlKey: true }), "search");
  assert.equal(shortcutFor({ key: "Enter", ctrlKey: true }), "send");
  assert.equal(shortcutFor({ key: "Escape" }), "stop");
  assert.equal(shortcutFor({ key: "n", ctrlKey: true }), "new");
  assert.equal(shortcutFor({ key: "n", ctrlKey: true, shiftKey: true }), null, "Ctrl+Shift+K/N stays free");
  assert.equal(shortcutFor({ key: "k", metaKey: true }), "search", "Command works on macOS");

  assert.equal(runShortcut({ key: "k", ctrlKey: true }, actions), "search");
  assert.equal(runShortcut({ key: "Enter", ctrlKey: true }, actions), "send");
  assert.equal(runShortcut({ key: "Escape" }, actions), "stop");
  assert.equal(runShortcut({ key: "n", ctrlKey: true }, actions), "new");
  assert.deepEqual(called, ["search", "send", "stop", "new"]);

  assert.equal(runShortcut({ key: "n", altKey: true }, actions), "new", "Alt+N is the browser-safe fallback");
  assert.equal(runShortcut({ key: "k", ctrlKey: true, shiftKey: true }, actions), null);
  assert.deepEqual(
    SHORTCUTS.map((item) => item.id).sort(),
    ["new", "search", "send", "stop"],
    "the Help page lists the same four shortcuts",
  );
});
