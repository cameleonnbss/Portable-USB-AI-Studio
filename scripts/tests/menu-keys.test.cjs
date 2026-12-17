/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * Keyboard navigation in menus (1.91.0): arrows, Home/End, Escape back to the
 * trigger and Tab closing the menu before it moves on.
 */

"use strict";

const assert = require("node:assert/strict");
const path = require("node:path");
const test = require("node:test");
const { pathToFileURL } = require("node:url");

const root = path.resolve(__dirname, "..", "..");
const utilUrl = pathToFileURL(path.join(root, "app", "frontend", "src", "utils", "menuKeys.mjs")).href;

function keyEvent(key, target = null) {
  return {
    key,
    target,
    prevented: false,
    stopped: false,
    preventDefault() { this.prevented = true; },
    stopPropagation() { this.stopped = true; },
  };
}

function makeItem(name, { checked = false, disabled = false, ariaDisabled = false } = {}) {
  const item = {
    name,
    focused: false,
    focusOptions: null,
    disabled,
    focus(options) { item.focused = true; item.focusOptions = options || null; },
    getAttribute(attr) {
      if (attr === "aria-checked") return checked ? "true" : "false";
      if (attr === "aria-disabled") return ariaDisabled ? "true" : null;
      return null;
    },
  };
  return item;
}

function makeMenu(items, active = null) {
  return {
    querySelectorAll() { return items; },
    ownerDocument: { activeElement: active },
  };
}

test("nextMenuIndex moves down and up with wrap, Home and End, and ignores other keys", async () => {
  const { nextMenuIndex } = await import(utilUrl);
  assert.equal(nextMenuIndex("ArrowDown", -1, 4), 0);
  assert.equal(nextMenuIndex("ArrowDown", 0, 4), 1);
  assert.equal(nextMenuIndex("ArrowDown", 3, 4), 0);
  assert.equal(nextMenuIndex("ArrowUp", -1, 4), 3);
  assert.equal(nextMenuIndex("ArrowUp", 0, 4), 3);
  assert.equal(nextMenuIndex("ArrowUp", 2, 4), 1);
  assert.equal(nextMenuIndex("Home", 2, 4), 0);
  assert.equal(nextMenuIndex("End", 1, 4), 3);
  assert.equal(nextMenuIndex("a", 1, 4), null);
  assert.equal(nextMenuIndex("Enter", 1, 4), null);
  assert.equal(nextMenuIndex("ArrowDown", 0, 0), null);
});

test("menuOpenIndex starts on the checked item and ArrowUp opens on the last item", async () => {
  const { menuOpenIndex, menuItems } = await import(utilUrl);
  const items = [makeItem("one"), makeItem("two", { checked: true }), makeItem("three")];
  const menu = makeMenu(items);
  assert.equal(menuItems(menu).length, 3);
  assert.equal(menuOpenIndex(menu, "ArrowDown"), 1);
  assert.equal(menuOpenIndex(menu, "ArrowUp"), 2);
  assert.equal(menuOpenIndex(menu, "Home"), 0);
  assert.equal(menuOpenIndex(makeMenu([makeItem("only")]), "ArrowDown"), 0);
  assert.equal(menuOpenIndex(makeMenu([]), "ArrowDown"), -1);
  assert.deepEqual(menuItems(makeMenu([makeItem("off", { disabled: true }), makeItem("gone", { ariaDisabled: true })])), []);
});

test("focusMenuItem focuses the requested item and clamps the index", async () => {
  const { focusMenuItem } = await import(utilUrl);
  const items = [makeItem("first"), makeItem("second")];
  const menu = makeMenu(items);
  assert.equal(focusMenuItem(menu, 1), true);
  assert.equal(items[1].focused, true);
  assert.equal(focusMenuItem(menu, 99), true);
  assert.equal(focusMenuItem(menu, -5), true);
  assert.equal(focusMenuItem(makeMenu([]), 0), false);
});

test("Arrow keys, Home and End move focus inside the menu and stop the page from scrolling", async () => {
  const { handleMenuNavigation } = await import(utilUrl);
  const items = [makeItem("first"), makeItem("second"), makeItem("third")];
  const active = items[1];
  let closes = 0;
  const trigger = { focused: false, focus() { this.focused = true; } };

  const down = keyEvent("ArrowDown", active);
  assert.equal(handleMenuNavigation(down, makeMenu(items, active), { onClose: () => { closes += 1; }, trigger }), true);
  assert.equal(down.prevented, true);
  assert.equal(down.stopped, true);
  assert.equal(items[2].focused, true);
  assert.equal(items[2].focusOptions?.preventScroll, true);

  const wrapped = keyEvent("ArrowDown", items[2]);
  handleMenuNavigation(wrapped, makeMenu(items, items[2]), { onClose: () => { closes += 1; }, trigger });
  assert.equal(items[0].focused, true);

  items[0].focused = false;
  handleMenuNavigation(keyEvent("End", items[0]), makeMenu(items, items[0]), { onClose: () => { closes += 1; }, trigger });
  assert.equal(items[2].focused, true);

  items[2].focused = false;
  handleMenuNavigation(keyEvent("Home", items[2]), makeMenu(items, items[2]), { onClose: () => { closes += 1; }, trigger });
  assert.equal(items[0].focused, true);

  const letter = keyEvent("a", items[0]);
  assert.equal(handleMenuNavigation(letter, makeMenu(items, items[0]), { onClose: () => { closes += 1; }, trigger }), false);
  assert.equal(letter.prevented, false);
  assert.equal(closes, 0);
});

test("Escape closes the menu and gives focus back to the trigger", async () => {
  const { handleMenuNavigation } = await import(utilUrl);
  const items = [makeItem("first"), makeItem("second")];
  const trigger = { focused: false, focus() { this.focused = true; } };
  let closed = false;
  const event = keyEvent("Escape", items[0]);
  assert.equal(handleMenuNavigation(event, makeMenu(items, items[0]), { onClose: () => { closed = true; }, trigger }), true);
  assert.equal(closed, true);
  assert.equal(event.prevented, true);
  assert.equal(event.stopped, true);
  await new Promise((resolve) => setTimeout(resolve, 5));
  assert.equal(trigger.focused, true);
});

test("Tab closes the menu and leaves the browser free to move on from the trigger", async () => {
  const { handleMenuNavigation } = await import(utilUrl);
  const items = [makeItem("first")];
  const trigger = { focused: false, focus() { this.focused = true; } };
  let closed = false;
  const event = keyEvent("Tab", items[0]);
  assert.equal(handleMenuNavigation(event, makeMenu(items, items[0]), { onClose: () => { closed = true; }, trigger }), false);
  assert.equal(closed, true);
  assert.equal(event.prevented, false);
  assert.equal(trigger.focused, true);
});
