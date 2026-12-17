/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * 1.91.0 UI polish: keyboard navigation in menus, contrast of the dark
 * themes, and an easier export/import flow.
 */

"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.resolve(__dirname, "..", "..");
const read = (...parts) => fs.readFileSync(path.join(root, ...parts), "utf8");

test("conversation row menu, export menu, model menu and theme menu take keyboard focus and arrow keys", () => {
  const panel = read("app", "frontend", "src", "components", "ConversationPanel.jsx");
  const chat = read("app", "frontend", "src", "components", "TextChat.jsx");
  const top = read("app", "frontend", "src", "components", "TopStatusBar.jsx");

  assert.match(panel, /import \{ focusMenuItem, handleMenuNavigation, menuOpenIndex \} from "\.\.\/utils\/menuKeys\.mjs";/);
  assert.match(panel, /menuFocusKeyRef/);
  assert.match(panel, /focusMenuItem\(menu, menuOpenIndex\(menu, menuFocusKeyRef\.current\)\)/);
  assert.match(panel, /className="chat-row-menu"[\s\S]{0,80}role="menu"[\s\S]*?handleMenuNavigation\(event, menu,/);
  assert.match(panel, /if \(event\.key !== "ArrowDown" && event\.key !== "ArrowUp"\) return;[\s\S]*?menuFocusKeyRef\.current = event\.key;[\s\S]*?setMenuId\(row\.id\);/);

  assert.match(chat, /const exportTriggerRef = useRef\(null\);/);
  assert.match(chat, /const exportMenuListRef = useRef\(null\);/);
  assert.match(chat, /const modelTriggerRef = useRef\(null\);/);
  assert.match(chat, /const modelMenuListRef = useRef\(null\);/);
  assert.match(chat, /ref=\{exportTriggerRef\}[\s\S]*?aria-haspopup="menu"[\s\S]*?aria-expanded=\{showExportMenu\}/);
  assert.match(chat, /ref=\{modelTriggerRef\}[\s\S]*?aria-haspopup="menu"[\s\S]*?aria-expanded=\{showModelMenu\}/);
  assert.match(chat, /className="chat-export-menu"[\s\S]{0,80}role="menu"[\s\S]*?handleMenuNavigation\(event, menu,/);
  assert.match(chat, /className="chat-model-dropdown-menu"[\s\S]{0,80}role="menu"[\s\S]*?handleMenuNavigation\(event, menu,/);
  assert.match(chat, /role="menuitemradio"[\s\S]*?aria-checked=/);

  assert.match(top, /import \{ focusMenuItem, handleMenuNavigation, menuOpenIndex \} from "\.\.\/utils\/menuKeys\.mjs";/);
  assert.match(top, /const themeTriggerRef = useRef\(null\);/);
  assert.match(top, /ref=\{themeTriggerRef\}[\s\S]*?aria-haspopup="menu"[\s\S]*?aria-expanded=\{showThemeMenu\}/);
  assert.match(top, /themeMenuListRef[\s\S]{0,80}className="theme-dropdown-menu"[\s\S]{0,80}role="menu"[\s\S]*?handleMenuNavigation\(event, menu,/);
  assert.match(top, /role="menuitemradio"[\s\S]*?aria-checked=\{isActive\}/);
});

test("open menus are opaque and stay visible below the phone and tablet top bars", () => {
  const css = read("app", "frontend", "src", "App.css");
  const mobile = read("app", "frontend", "src", "mobile.css");
  assert.match(css, /\.theme-dropdown-menu\s*\{[^}]*background:\s*var\(--md-sys-color-surface-container-high\);/);
  assert.match(css, /\.chat-model-dropdown-menu\s*\{[^}]*background:\s*var\(--md-sys-color-surface-container-high\);/);
  assert.match(css, /\.chat-row-menu\s*\{[^}]*background:\s*var\(--md-sys-color-surface-container-high\);/);
  assert.match(mobile, /@media \(max-width: 820px\),[\s\S]*?\.top-status-bar\s*\{[^}]*overflow:\s*visible;/);
  assert.match(mobile, /@media \(min-width: 821px\) and \(max-width: 1180px\) \{[\s\S]*?\.top-status-bar\s*\{[^}]*overflow:\s*visible;/);
  assert.match(css, /\.top-status-bar\s*\{[^}]*z-index:\s*60;/);
});

test("the import preview traps focus, closes with Escape and gives focus back to the Import button", () => {
  const panel = read("app", "frontend", "src", "components", "ConversationPanel.jsx");
  const css = read("app", "frontend", "src", "App.css");
  const trap = read("app", "frontend", "src", "utils", "focusTrap.mjs");
  assert.match(panel, /const importPreviewRef = useRef\(null\);/);
  assert.match(panel, /const importButtonRef = useRef\(null\);/);
  assert.match(panel, /trapFocus\(event, importPreview \? importPreviewRef\.current : panelRef\.current\)/);
  assert.match(panel, /<section ref=\{importPreviewRef\} tabIndex=\{-1\} className="chat-import-preview"/);
  assert.match(panel, /const closeImportPreview = \(\) => \{[\s\S]*?setImportPreview\(null\);\s*setTimeout\(\(\) => \{\s*const target = importButtonRef\.current;[\s\S]*?\}, 0\);\s*\};/);
  assert.match(panel, /if \(importPreview\) \{\s*closeImportPreview\(\);\s*\} else if \(menuId\)/);
  assert.match(panel, /ref=\{importButtonRef\}[\s\S]*?onClick=\{\(\) => importInputRef\.current\?\.click\(\)\}/);
  assert.match(css, /\.chat-import-preview:focus\s*\{\s*outline:\s*none;\s*\}/);
  assert.match(trap, /if \(activeElement === root\) \{[\s\S]*?\(event\.shiftKey \? last : first\)\.focus\(\);/);
});

test("Markdown files can be dropped on the drawer and the preview names the file and its size", () => {
  const panel = read("app", "frontend", "src", "components", "ConversationPanel.jsx");
  const css = read("app", "frontend", "src", "App.css");
  const catalog = read("app", "frontend", "src", "i18n", "catalog.mjs");
  assert.match(panel, /const \[draggingFile, setDraggingFile\] = useState\(false\);/);
  assert.match(panel, /const onDrawerDragEnter = \(event\) => \{[\s\S]*?setDraggingFile\(true\);/);
  assert.match(panel, /const onDrawerDrop = \(event\) => \{[\s\S]*?const file = event\.dataTransfer\?\.files\?\.\[0\];[\s\S]*?if \(file\) previewImportFile\(file\);/);
  assert.match(panel, /className="chat-conversations-overlay"[\s\S]*?onDragEnter=\{onDrawerDragEnter\}[\s\S]*?onDragOver=\{onDrawerDragOver\}[\s\S]*?onDragLeave=\{onDrawerDragLeave\}[\s\S]*?onDrop=\{onDrawerDrop\}/);
  assert.match(panel, /setImportPreview\(\{ \.\.\.next, fileName: file\.name, fileSize: file\.size \}\);/);
  assert.match(panel, /className="chat-import-drop"[\s\S]*?tr\("Drop the Markdown file here"\)/);
  assert.match(panel, /className="chat-import-file"[\s\S]*?\{importPreview\.fileName\}[\s\S]*?formatConversationSize\(importPreview\.fileSize\)/);
  assert.match(panel, /className="chat-conversations-drop-hint"[\s\S]*?tr\("You can also drop a \.md file in this panel to preview an import\."\)/);
  assert.match(css, /\.chat-import-drop\s*\{[\s\S]*?border:\s*2px dashed var\(--md-sys-color-primary\);[\s\S]*?pointer-events:\s*none;/);
  assert.match(css, /\.chat-import-file\s*\{[\s\S]*?display:\s*flex;[\s\S]*?text-overflow:\s*ellipsis;/);
  assert.match(catalog, /"Drop the Markdown file here": "Déposez le fichier Markdown ici"/);
  assert.match(catalog, /"You can also drop a \.md file in this panel to preview an import\.": "Vous pouvez aussi déposer un fichier \.md dans ce panneau pour prévisualiser un import\."/);
});
