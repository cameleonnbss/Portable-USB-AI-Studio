/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * Keyboard accessibility of the remaining dialogs (1.94.0): getting-started
 * guide, gallery lightbox, Jarvis, guided models, setup wizard, first-launch
 * check, activity centre and coach profile.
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

test("a dialog focused on its heading sends Tab to its first control and Shift+Tab to its last", async () => {
  const { trapFocus } = await import(trapUrl);
  const heading = { tabIndex: -1, focused: false, focus() { heading.focused = true; } };
  const first = {
    tabIndex: 0,
    focused: false,
    focus() { first.focused = true; },
    getBoundingClientRect() { return { width: 80, height: 30 }; },
    getAttribute() { return null; },
    closest() { return null; },
  };
  const last = {
    tabIndex: 0,
    focused: false,
    focus() { last.focused = true; },
    getBoundingClientRect() { return { width: 80, height: 30 }; },
    getAttribute() { return null; },
    closest() { return null; },
  };
  const rootEl = {
    querySelectorAll() { return [first, last, heading]; },
    contains(element) { return element === first || element === last || element === heading; },
    focus() {},
  };
  const forward = { key: "Tab", shiftKey: false, prevented: false, preventDefault() { this.prevented = true; } };
  assert.equal(trapFocus(forward, rootEl, heading), true);
  assert.equal(forward.prevented, true);
  assert.equal(first.focused, true);
  first.focused = false;
  const backward = { key: "Tab", shiftKey: true, prevented: false, preventDefault() { this.prevented = true; } };
  assert.equal(trapFocus(backward, rootEl, heading), true);
  assert.equal(backward.prevented, true);
  assert.equal(last.focused, true);
});

test("the getting-started guide focuses Close, traps Tab, closes with Escape and returns focus", () => {
  const guide = read("app", "frontend", "src", "components", "GettingStartedGuide.jsx");
  assert.match(guide, /import \{ trapFocus \} from "\.\.\/utils\/focusTrap\.mjs";/);
  assert.match(guide, /const panelRef = useRef\(null\);/);
  assert.match(guide, /const closeRef = useRef\(null\);/);
  assert.match(guide, /const openerRef = useRef\(null\);/);
  assert.match(guide, /openerRef\.current = typeof document !== "undefined" \? document\.activeElement : null;/);
  assert.match(guide, /const timer = setTimeout\(\(\) => closeRef\.current\?\.focus\(\), 30\);/);
  assert.match(guide, /if \(opener && opener !== document\.body && typeof opener\.focus === "function" && document\.contains\(opener\)\)/);
  assert.match(guide, /if \(event\.key === "Tab"\) \{\s*trapFocus\(event, panelRef\.current\);\s*return;\s*\}/);
  assert.match(guide, /if \(event\.key === "Escape"\) \{\s*event\.preventDefault\(\);\s*onClose\?\.\(\);/);
  assert.match(guide, /window\.addEventListener\("keydown", onKeyDown, true\);/);
  assert.match(guide, /ref=\{panelRef\}\s*className="guide-panel"[\s\S]*?aria-describedby="getting-started-intro"/);
  assert.match(guide, /id="getting-started-intro"/);
  assert.match(guide, /<button ref=\{closeRef\} className="guide-close" type="button" onClick=\{onClose\}/);
});

test("the gallery lightbox keeps focus inside, closes with Escape and returns focus to its thumbnail", () => {
  const gallery = read("app", "frontend", "src", "components", "Gallery.jsx");
  const css = read("app", "frontend", "src", "ui.css");
  assert.match(gallery, /import \{ trapFocus \} from "\.\.\/utils\/focusTrap\.mjs";/);
  assert.match(gallery, /onClick=\{\(event\) => onOpen\(event\.currentTarget\)\}/);
  assert.match(gallery, /onOpen\(event\.currentTarget\);/);
  assert.match(gallery, /const lightboxRef = useRef\(null\);/);
  assert.match(gallery, /const lightboxCloseRef = useRef\(null\);/);
  assert.match(gallery, /const lightboxOpenerRef = useRef\(null\);/);
  assert.match(gallery, /const openLightbox = useCallback\(\(item, opener\) => \{/);
  assert.match(gallery, /<LazyImage item=\{item\} onOpen=\{\(opener\) => openLightbox\(item, opener\)\} \/>/);
  assert.match(gallery, /const timer = setTimeout\(\(\) => lightboxCloseRef\.current\?\.focus\(\), 30\);/);
  assert.match(gallery, /trapFocus\(event, lightboxRef\.current\);/);
  assert.match(gallery, /if \(event\.key === "Escape"\) \{\s*event\.preventDefault\(\);\s*closeLightbox\(\);/);
  assert.match(gallery, /ref=\{lightboxRef\}\s*className="gallery-lightbox"\s*tabIndex=\{-1\}\s*onClick=\{closeLightbox\}/);
  assert.match(gallery, /<button ref=\{lightboxCloseRef\} className="m3-btn m3-btn-outlined" onClick=\{closeLightbox\}/);
  assert.match(gallery, /maxHeight: "min\(78vh, calc\(100dvh - 190px\)\)"/);
  assert.match(gallery, /overflowY: "auto", overscrollBehavior: "contain"/);
  assert.match(css, /\.gallery-lightbox:focus\s*\{\s*outline:\s*none;\s*\}/);
});

test("Jarvis focuses its command field, traps Tab, closes with Escape and returns focus", () => {
  const jarvis = read("app", "frontend", "src", "components", "JarvisPanel.jsx");
  assert.match(jarvis, /import \{ trapFocus \} from "\.\.\/utils\/focusTrap\.mjs";/);
  assert.match(jarvis, /const panelRef = useRef\(null\);/);
  assert.match(jarvis, /const inputRef = useRef\(null\);/);
  assert.match(jarvis, /const openerRef = useRef\(null\);/);
  assert.match(jarvis, /openerRef\.current = typeof document !== "undefined" \? document\.activeElement : null;/);
  assert.match(jarvis, /const timer = setTimeout\(\(\) => inputRef\.current\?\.focus\(\), 30\);/);
  assert.match(jarvis, /if \(document\.querySelector\("\.app-dialog, \.sc-modal, \.guide-panel, \.first-launch-panel, \.guided-models, \.coach-sheet, \.gallery-lightbox, \.activity-popover"\)\) return;/);
  assert.match(jarvis, /trapFocus\(event, panelRef\.current\);/);
  assert.match(jarvis, /if \(event\.key === "Escape"\) \{\s*event\.preventDefault\(\);\s*onClose\?\.\(\);/);
  assert.match(jarvis, /window\.addEventListener\("keydown", onKeyDown, true\);/);
  assert.match(jarvis, /<div ref=\{panelRef\} id="jarvis-panel" className="jw-panel" role="dialog" aria-modal="true" aria-label="Jarvis">/);
  assert.match(jarvis, /ref=\{inputRef\}[\s\S]*?aria-label="Ask Jarvis"/);
  assert.match(jarvis, /aria-label="Send command"/);
  assert.match(jarvis, /className="jw-fab" onClick=\{onClick\} aria-label="Jarvis" title="Jarvis \(Ctrl\+J\)" aria-haspopup="dialog" aria-expanded=\{Boolean\(open\)\} aria-controls="jarvis-panel"/);
});

test("the guided models picker traps Tab, closes with Escape and returns focus to its opener", () => {
  const guided = read("app", "frontend", "src", "components", "GuidedModels.jsx");
  assert.match(guided, /import \{ trapFocus \} from "\.\.\/utils\/focusTrap\.mjs";/);
  assert.match(guided, /const panelRef = useRef\(null\);/);
  assert.match(guided, /const closeRef = useRef\(null\);/);
  assert.match(guided, /const openerRef = useRef\(null\);/);
  assert.match(guided, /openerRef\.current = typeof document !== "undefined" \? document\.activeElement : null;/);
  assert.match(guided, /const timer = setTimeout\(\(\) => closeRef\.current\?\.focus\(\), 30\);/);
  assert.match(guided, /if \(event\.key === "Tab"\) \{\s*trapFocus\(event, panelRef\.current\);\s*return;\s*\}/);
  assert.match(guided, /if \(event\.key === "Escape"\) \{\s*event\.preventDefault\(\);\s*onClose\?\.\(\);/);
  assert.match(guided, /<section ref=\{panelRef\} className="guided-models" role="dialog" aria-modal="true" aria-labelledby="guided-models-title" aria-describedby="guided-models-intro">/);
  assert.match(guided, /<h2 id="guided-models-title"/);
  assert.match(guided, /<p id="guided-models-intro"/);
  assert.match(guided, /<button ref=\{closeRef\} type="button" className="guided-models-close" onClick=\{onClose\}/);
  assert.doesNotMatch(guided, /className="guided-models" role="dialog" aria-modal="true" aria-label=/);
});

test("the setup wizard focuses its step title, traps Tab, closes with Escape and returns focus", () => {
  const setup = read("app", "frontend", "src", "components", "SetupWizard.jsx");
  const css = read("app", "frontend", "src", "components", "StudioControl.css");
  assert.match(setup, /import \{ trapFocus \} from "\.\.\/utils\/focusTrap\.mjs";/);
  assert.match(setup, /const modalRef = useRef\(null\);/);
  assert.match(setup, /const headingRef = useRef\(null\);/);
  assert.match(setup, /const openerRef = useRef\(null\);/);
  assert.match(setup, /openerRef\.current = typeof document !== "undefined" \? document\.activeElement : null;/);
  assert.match(setup, /const timer = setTimeout\(\(\) => headingRef\.current\?\.focus\(\), 30\);/);
  assert.match(setup, /\}, \[open, step\]\);/);
  assert.match(setup, /trapFocus\(event, modalRef\.current\);/);
  assert.match(setup, /if \(event\.key === "Escape"\) \{\s*event\.preventDefault\(\);\s*onClose\?\.\(false\);/);
  assert.match(setup, /<div ref=\{modalRef\} className="sc-modal" role="dialog" aria-modal="true" aria-labelledby="setup-title" aria-describedby="setup-description">/);
  assert.match(setup, /<h2 ref=\{headingRef\} tabIndex=\{-1\} id="setup-title">/);
  assert.match(setup, /<p id="setup-description">/);
  assert.match(setup, /<div className="sc-steps" aria-hidden="true">/);
  assert.match(css, /\.sc-modal-head h2:focus\s*\{\s*outline:\s*none;\s*\}/);
});

test("the first-launch check focuses Close, traps Tab, closes with Escape and returns focus", () => {
  const first = read("app", "frontend", "src", "components", "FirstLaunchCheck.jsx");
  assert.match(first, /import \{ trapFocus \} from "\.\.\/utils\/focusTrap\.mjs";/);
  assert.match(first, /const panelRef = useRef\(null\);/);
  assert.match(first, /const closeRef = useRef\(null\);/);
  assert.match(first, /const openerRef = useRef\(null\);/);
  assert.match(first, /openerRef\.current = typeof document !== "undefined" \? document\.activeElement : null;/);
  assert.match(first, /const timer = setTimeout\(\(\) => closeRef\.current\?\.focus\(\), 30\);/);
  assert.match(first, /if \(event\.key === "Tab"\) \{\s*trapFocus\(event, panelRef\.current\);\s*return;\s*\}/);
  assert.match(first, /if \(event\.key === "Escape"\) \{\s*event\.preventDefault\(\);\s*onClose\?\.\(\);/);
  assert.match(first, /ref=\{panelRef\}\s*className="first-launch-panel"/);
  assert.match(first, /<button ref=\{closeRef\} type="button" className="first-launch-close" onClick=\{onClose\}/);
});

test("the activity centre focuses its close button, traps Tab, closes with Escape and returns focus to its button", () => {
  const activity = read("app", "frontend", "src", "components", "ActivityCenter.jsx");
  assert.match(activity, /import \{ trapFocus \} from "\.\.\/utils\/focusTrap\.mjs";/);
  assert.match(activity, /const buttonRef = useRef\(null\);/);
  assert.match(activity, /const popoverRef = useRef\(null\);/);
  assert.match(activity, /const closeRef = useRef\(null\);/);
  assert.match(activity, /const closeActivity = useCallback\(\(restoreFocus = true\) => \{[\s\S]*?const target = buttonRef\.current;[\s\S]*?target\.focus\(\)/);
  assert.match(activity, /const timer = setTimeout\(\(\) => closeRef\.current\?\.focus\(\), 30\);/);
  assert.match(activity, /if \(event\.key === "Tab"\) \{\s*trapFocus\(event, popoverRef\.current\);\s*return;\s*\}/);
  assert.match(activity, /if \(event\.key === "Escape"\) \{\s*event\.preventDefault\(\);\s*closeActivity\(true\);/);
  assert.match(activity, /aria-haspopup="dialog"\s*aria-controls="activity-popover"/);
  assert.match(activity, /<div ref=\{popoverRef\} id="activity-popover" className="activity-popover" role="dialog" aria-labelledby="activity-title">/);
  assert.match(activity, /<strong id="activity-title">\{tr\("Activity"\)\}<\/strong>/);
  assert.match(activity, /<button ref=\{closeRef\} type="button" className="activity-close" onClick=\{\(\) => closeActivity\(true\)\}/);
  assert.match(activity, /onOpen=\{\(tab\) => openTab\(tab, true\)\}/);
});

test("the coach profile sheet focuses its title, traps Tab, closes with Escape and returns focus", () => {
  const coach = read("app", "frontend", "src", "components", "CoachStudio.jsx");
  const css = read("app", "frontend", "src", "components", "CoachStudio.css");
  assert.match(coach, /import \{ trapFocus \} from "\.\.\/utils\/focusTrap\.mjs";/);
  assert.match(coach, /const profileSheetRef = useRef\(null\);/);
  assert.match(coach, /const profileHeadingRef = useRef\(null\);/);
  assert.match(coach, /const profileOpenerRef = useRef\(null\);/);
  assert.match(coach, /profileOpenerRef\.current = typeof document !== "undefined" \? document\.activeElement : null;/);
  assert.match(coach, /const timer = setTimeout\(\(\) => profileHeadingRef\.current\?\.focus\(\), 30\);/);
  assert.match(coach, /trapFocus\(event, profileSheetRef\.current\);/);
  assert.match(coach, /if \(event\.key === "Escape"\) \{\s*event\.preventDefault\(\);\s*setProfileOpen\(false\);/);
  assert.match(coach, /<div ref=\{profileSheetRef\} className="coach-sheet" role="dialog" aria-modal="true" aria-labelledby="coach-profile-title">/);
  assert.match(coach, /<h2 ref=\{profileHeadingRef\} tabIndex=\{-1\} id="coach-profile-title">/);
  assert.doesNotMatch(coach, /className="coach-sheet" role="dialog" aria-modal="true" aria-label="Coach profile"/);
  assert.match(css, /\.coach-sheet h2:focus\s*\{\s*outline:\s*none;\s*\}/);
});

test("chat Escape and Ctrl+K leave all dialogs in control of their keys", () => {
  const chat = read("app", "frontend", "src", "components", "TextChat.jsx");
  const selector = 'if (document.querySelector(".app-dialog, .guide-panel, .jw-panel, .activity-popover, .guided-models, .first-launch-panel, .sc-modal, .coach-sheet, .gallery-lightbox")) return;';
  assert.ok(chat.includes(selector));
  assert.ok(chat.includes('if (document.querySelector(".app-dialog, .guide-panel, .chat-conversations-panel, .jw-panel, .activity-popover, .guided-models, .first-launch-panel, .sc-modal, .coach-sheet, .gallery-lightbox")) return;'));
});
