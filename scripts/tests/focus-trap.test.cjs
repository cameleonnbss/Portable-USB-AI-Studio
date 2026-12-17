/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * Keyboard focus stays inside an open modal dialog (1.90.0): Tab wraps from
 * the last control to the first, Shift+Tab wraps back, and a focus outside
 * the dialog is brought inside on the next Tab.
 */

"use strict";

const assert = require("node:assert/strict");
const path = require("node:path");
const test = require("node:test");
const { pathToFileURL } = require("node:url");

const root = path.resolve(__dirname, "..", "..");
const utilUrl = pathToFileURL(path.join(root, "app", "frontend", "src", "utils", "focusTrap.mjs")).href;

function makeButton(name) {
  const button = {
    name,
    focused: false,
    focus() { button.focused = true; },
    getBoundingClientRect() { return { width: 40, height: 40 }; },
    getAttribute() { return null; },
    closest() { return null; },
  };
  return button;
}

function makeRoot(buttons) {
  return {
    buttons,
    querySelectorAll() { return buttons; },
    contains(element) { return buttons.includes(element); },
    focus() { this.focused = true; },
  };
}

test("Tab wraps from the last dialog control to the first and Shift+Tab wraps back", async () => {
  const { trapFocus } = await import(utilUrl);
  const first = makeButton("first");
  const middle = makeButton("middle");
  const last = makeButton("last");
  const rootEl = makeRoot([first, middle, last]);

  const forward = { key: "Tab", shiftKey: false, prevented: false, preventDefault() { this.prevented = true; } };
  assert.equal(trapFocus(forward, rootEl, last), true);
  assert.equal(forward.prevented, true);
  assert.equal(first.focused, true);

  first.focused = false;
  const backward = { key: "Tab", shiftKey: true, prevented: false, preventDefault() { this.prevented = true; } };
  assert.equal(trapFocus(backward, rootEl, first), true);
  assert.equal(backward.prevented, true);
  assert.equal(last.focused, true);

  const inside = { key: "Tab", shiftKey: false, prevented: false, preventDefault() { this.prevented = true; } };
  assert.equal(trapFocus(inside, rootEl, middle), false);
  assert.equal(inside.prevented, false);
});

test("Tab brings focus back inside when it is outside the dialog", async () => {
  const { trapFocus } = await import(utilUrl);
  const first = makeButton("first");
  const last = makeButton("last");
  const rootEl = makeRoot([first, last]);
  const outside = makeButton("outside");

  const forward = { key: "Tab", shiftKey: false, prevented: false, preventDefault() { this.prevented = true; } };
  assert.equal(trapFocus(forward, rootEl, outside), true);
  assert.equal(first.focused, true);

  const backward = { key: "Tab", shiftKey: true, prevented: false, preventDefault() { this.prevented = true; } };
  assert.equal(trapFocus(backward, rootEl, outside), true);
  assert.equal(last.focused, true);

  const otherKey = { key: "Escape", shiftKey: false, prevented: false, preventDefault() { this.prevented = true; } };
  assert.equal(trapFocus(otherKey, rootEl, outside), false);
});

test("a dialog with no focusable control keeps focus on itself", async () => {
  const { trapFocus } = await import(utilUrl);
  const rootEl = makeRoot([]);
  const event = { key: "Tab", shiftKey: false, prevented: false, preventDefault() { this.prevented = true; } };
  assert.equal(trapFocus(event, rootEl, null), true);
  assert.equal(event.prevented, true);
  assert.equal(rootEl.focused, true);
});

test("a dialog focused on itself sends Tab to its first control and Shift+Tab to its last control", async () => {
  const { trapFocus } = await import(utilUrl);
  const first = makeButton("first");
  const last = makeButton("last");
  const rootEl = makeRoot([first, last]);

  const forward = { key: "Tab", shiftKey: false, prevented: false, preventDefault() { this.prevented = true; } };
  assert.equal(trapFocus(forward, rootEl, rootEl), true);
  assert.equal(forward.prevented, true);
  assert.equal(first.focused, true);

  first.focused = false;
  const backward = { key: "Tab", shiftKey: true, prevented: false, preventDefault() { this.prevented = true; } };
  assert.equal(trapFocus(backward, rootEl, rootEl), true);
  assert.equal(backward.prevented, true);
  assert.equal(last.focused, true);
});

test("the drawer, comparison dialogs, shortcuts sheet and app dialog all use the focus trap", () => {
  const fs = require("node:fs");
  const read = (...parts) => fs.readFileSync(path.join(root, ...parts), "utf8");
  const panel = read("app", "frontend", "src", "components", "ConversationPanel.jsx");
  assert.match(panel, /import \{ trapFocus \} from "\.\.\/utils\/focusTrap\.mjs";/);
  assert.match(panel, /trapFocus\(event, importPreview \? importPreviewRef\.current : panelRef\.current\)/);
  assert.match(panel, /const restoreFocusRef = useRef\(typeof document !== "undefined" \? document\.activeElement : null\);/);
  assert.match(panel, /<section ref=\{panelRef\} tabIndex=\{-1\} className="chat-conversations-panel"/);
  const chat = read("app", "frontend", "src", "components", "TextChat.jsx");
  assert.match(chat, /trapFocus\(event, document\.querySelector\("\.chat-compare-dialog"\)\)/);
  assert.match(chat, /\}, \[compareOpen\]\);/);
  const models = read("app", "frontend", "src", "components", "ModelCompareDialog.jsx");
  assert.match(models, /trapFocus\(event, document\.querySelector\("\.model-compare-dialog"\)\)/);
  assert.match(models, /openerRef\.current = typeof document !== "undefined" \? document\.activeElement : null;/);
  const shortcuts = read("app", "frontend", "src", "components", "ShortcutsSheet.jsx");
  assert.match(shortcuts, /trapFocus\(event, document\.querySelector\("\.shortcuts-sheet"\)\)/);
  const app = read("app", "frontend", "src", "App.jsx");
  assert.match(app, /trapFocus\(event, document\.querySelector\("\.app-dialog"\)\)/);
  assert.match(app, /const dialogOpen = Boolean\(dialog\);/);
});
