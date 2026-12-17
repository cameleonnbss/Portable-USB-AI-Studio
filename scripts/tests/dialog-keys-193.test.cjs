/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * Keyboard accessibility of the remaining dialogs (1.93.0): the statistics
 * popover, the import preview and the command palette.
 */

"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { pathToFileURL } = require("node:url");

const root = path.resolve(__dirname, "..", "..");
const read = (...parts) => fs.readFileSync(path.join(root, ...parts), "utf8");
const trapUrl = pathToFileURL(path.join(root, "app", "frontend", "src", "utils", "focusTrap.mjs")).href;

test("the focus trap ignores controls removed from the tab order", async () => {
  const { focusableElements, trapFocus } = await import(trapUrl);
  const input = {
    tabIndex: 0,
    focused: false,
    focus() { input.focused = true; },
    getBoundingClientRect() { return { width: 200, height: 30 }; },
    getAttribute() { return null; },
    closest() { return null; },
  };
  const option = {
    tabIndex: -1,
    focused: false,
    focus() { option.focused = true; },
    getBoundingClientRect() { return { width: 200, height: 30 }; },
    getAttribute() { return null; },
    closest() { return null; },
  };
  const rootEl = {
    querySelectorAll() { return [input, option]; },
    contains(element) { return element === input || element === option; },
    focus() {},
  };
  assert.deepEqual(focusableElements(rootEl), [input]);
  const backward = { key: "Tab", shiftKey: true, prevented: false, preventDefault() { this.prevented = true; } };
  assert.equal(trapFocus(backward, rootEl, input), true);
  assert.equal(backward.prevented, true);
  assert.equal(input.focused, true, "Shift+Tab stays on the only tabbable control");
  assert.equal(option.focused, false, "an option with tabIndex -1 never takes focus");
});

test("the statistics popover takes focus, traps Tab, closes with Escape and returns focus to its button", () => {
  const chat = read("app", "frontend", "src", "components", "TextChat.jsx");
  const css = read("app", "frontend", "src", "App.css");
  assert.match(chat, /const statsButtonRef = useRef\(null\);/);
  assert.match(chat, /const statsPopoverRef = useRef\(null\);/);
  assert.match(chat, /if \(!showStats\) return undefined;[\s\S]*?statsPopoverRef\.current\?\.focus\(\)[\s\S]*?if \(event\.key === "Tab"\) trapFocus\(event, statsPopoverRef\.current\);/);
  assert.match(chat, /ref=\{statsButtonRef\}[\s\S]*?aria-haspopup="dialog"[\s\S]*?aria-expanded=\{showStats\}[\s\S]*?aria-controls="chat-stats-popover"/);
  assert.match(chat, /<div ref=\{statsPopoverRef\} id="chat-stats-popover" tabIndex=\{-1\} className="chat-stats-popover" role="dialog" aria-labelledby="chat-stats-title">/);
  assert.match(chat, /<div id="chat-stats-title" className="chat-stats-title">/);
  assert.match(chat, /else if \(showStats\) \{[\s\S]*?setShowStats\(false\);[\s\S]*?const target = statsButtonRef\.current;[\s\S]*?target\.focus\(\)/);
  assert.match(css, /\.chat-stats-popover:focus\s*\{\s*outline:\s*none;\s*\}/);
});

test("the import preview is labelled by its dynamic title and described by its file, summary or error", () => {
  const panel = read("app", "frontend", "src", "components", "ConversationPanel.jsx");
  assert.match(panel, /const importDescriptionId = importPreview\s*\? \(!importPreview\.ok \? "chat-import-error" : importPreview\.fileName \? "chat-import-file" : "chat-import-summary"\)\s*: undefined;/);
  assert.match(panel, /<section ref=\{importPreviewRef\} tabIndex=\{-1\} className="chat-import-preview" role="dialog" aria-modal="true" aria-labelledby="chat-import-title" aria-describedby=\{importDescriptionId\}>/);
  assert.match(panel, /<h3 id="chat-import-title">\{importPreview\.ok \? tr\("Preview before import"\) : tr\("Import impossible"\)\}<\/h3>/);
  assert.match(panel, /<div id="chat-import-file" className="chat-import-file">/);
  assert.match(panel, /<div id="chat-import-summary" className="chat-import-summary">/);
  assert.match(panel, /<div id="chat-import-error" className="chat-import-error" role="alert">/);
  assert.doesNotMatch(panel, /className="chat-import-preview" role="dialog" aria-modal="true" aria-label=/);
  assert.match(panel, /trapFocus\(event, importPreview \? importPreviewRef\.current : panelRef\.current\)/);
  assert.match(panel, /const closeImportPreview = \(\) => \{[\s\S]*?const target = importButtonRef\.current;[\s\S]*?target\.focus\(\)/);
});

test("the command palette traps Tab, exposes a combobox/listbox and returns focus to its opener", () => {
  const palette = read("app", "frontend", "src", "components", "CommandPalette.jsx");
  assert.match(palette, /import \{ trapFocus \} from "\.\.\/utils\/focusTrap\.mjs";/);
  assert.match(palette, /const dialogRef = useRef\(null\);/);
  assert.match(palette, /const openerRef = useRef\(null\);/);
  assert.match(palette, /openerRef\.current = typeof document !== "undefined" \? document\.activeElement : null;/);
  assert.match(palette, /const opener = openerRef\.current;[\s\S]*?if \(opener && opener !== document\.body && typeof opener\.focus === "function" && document\.contains\(opener\)\)/);
  assert.match(palette, /if \(event\.key === "Tab"\) \{[\s\S]*?trapFocus\(event, dialog\)[\s\S]*?inputRef\.current\?\.focus\(\);/);
  assert.match(palette, /<div ref=\{dialogRef\} className="palette" role="dialog" aria-modal="true" aria-label=\{tr\("Command palette"\)\}>/);
  assert.match(palette, /role="combobox"[\s\S]*?aria-expanded="true"[\s\S]*?aria-autocomplete="list"[\s\S]*?aria-controls="palette-results"[\s\S]*?aria-activedescendant=\{results\.length \? `palette-option-\$\{activeOptionIndex\}` : undefined\}/);
  assert.match(palette, /<div className="palette-results" id="palette-results" role="listbox" ref=\{listRef\}>/);
  assert.match(palette, /id=\{`palette-option-\$\{index\}`\}[\s\S]*?role="option"[\s\S]*?tabIndex=\{-1\}[\s\S]*?aria-selected=\{isActive\}/);
  assert.match(palette, /onMouseDown=\{\(event\) => event\.preventDefault\(\)\}/);
  assert.match(palette, /const isMac = typeof navigator !== "undefined" && \/Mac\|iPhone\|iPad\/i\.test\(navigator\.platform \|\| ""\);/);
  assert.match(palette, /<kbd className="palette-kbd">\{isMac \? "⌘" : "Ctrl"\}<\/kbd>\+<kbd className="palette-kbd">\{isMac \? "⇧" : "Shift"\}<\/kbd>\+<kbd className="palette-kbd">K<\/kbd> \{tr\("toggle"\)\}/);
});
