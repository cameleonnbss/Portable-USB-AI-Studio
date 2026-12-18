/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * Phone navigation and Coach memory (1.96.0): expanded histories stay visible
 * in the drawer, the drawer takes focus, traps Tab and closes on Escape with
 * focus back on the menu button, First steps stays out of the drawer, and the
 * last Coach tab is restored after a reload.
 */

"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { pathToFileURL } = require("node:url");

const root = path.resolve(__dirname, "..", "..");
const read = (...parts) => fs.readFileSync(path.join(root, ...parts), "utf8");
const coachPanelUrl = pathToFileURL(path.join(root, "app", "frontend", "src", "utils", "coachPanel.mjs")).href;

function memoryStorage(initial = {}) {
  const data = { ...initial };
  return {
    data,
    getItem(key) { return Object.prototype.hasOwnProperty.call(data, key) ? data[key] : null; },
    setItem(key, value) { data[key] = String(value); },
  };
}

test("readCoachPanel accepts only known tabs and falls back to plan", async () => {
  const { readCoachPanel, saveCoachPanel, COACH_PANEL_KEY } = await import(coachPanelUrl);
  assert.equal(COACH_PANEL_KEY, "studio.coach.panel");
  const storage = memoryStorage();
  assert.equal(readCoachPanel(storage), "plan");
  assert.equal(saveCoachPanel("skills", storage), true);
  assert.equal(storage.data[COACH_PANEL_KEY], "skills");
  assert.equal(readCoachPanel(storage), "skills");
  assert.equal(saveCoachPanel("toolkit", storage), true);
  assert.equal(readCoachPanel(storage), "toolkit");
  assert.equal(readCoachPanel(memoryStorage({ [COACH_PANEL_KEY]: "unknown" })), "plan");
  assert.equal(readCoachPanel(null), "plan");
});

test("a broken or full localStorage never breaks the Coach tab", async () => {
  const { readCoachPanel, saveCoachPanel } = await import(coachPanelUrl);
  const broken = { getItem() { throw new Error("blocked"); }, setItem() { throw new Error("quota"); } };
  assert.equal(readCoachPanel(broken), "plan");
  assert.equal(saveCoachPanel("skills", broken), false);
  assert.equal(saveCoachPanel("nope", memoryStorage()), false);
});

test("the Coach screen restores and saves its active tab", () => {
  const coach = read("app", "frontend", "src", "components", "CoachStudio.jsx");
  assert.match(coach, /import \{ readCoachPanel, saveCoachPanel \} from "\.\.\/utils\/coachPanel\.mjs";/);
  assert.match(coach, /const \[panel, setPanel\] = useState\(\(\) => readCoachPanel\(\)\);/);
  assert.match(coach, /useEffect\(\(\) => \{\s*saveCoachPanel\(panel\);\s*\}, \[panel\]\);/);
});

test("the phone drawer keeps expanded histories visible with touch-size rows", () => {
  const mobileCss = read("app", "frontend", "src", "mobile.css");
  assert.doesNotMatch(mobileCss, /\.sidebar-history-list\s*\{\s*display:\s*none !important;\s*\}/);
  assert.match(mobileCss, /\.sidebar-history-list\s*\{[^}]*max-height:\s*168px !important;[^}]*padding-left:\s*10px !important;/);
  assert.match(mobileCss, /\.sidebar-history-delete\s*\{\s*margin-left:\s*4px !important;\s*\}/);
});

test("the closed sidebar is inert and the drawer controls focus and Escape", () => {
  const app = read("app", "frontend", "src", "App.jsx");
  const sidebar = read("app", "frontend", "src", "components", "Sidebar.jsx");
  const topBar = read("app", "frontend", "src", "components", "TopStatusBar.jsx");
  assert.match(app, /const mobileToggleRef = useRef\(null\);/);
  assert.match(app, /const mobileDrawerRef = useRef\(null\);/);
  assert.match(app, /const closeMobileNav = useCallback\(\(\) => \{[\s\S]*?toggle\.focus\(\{ preventScroll: true \}\);[\s\S]*?setMobileNavOpen\(false\);[\s\S]*?\}, \[\]\);/);
  assert.match(app, /if \(!isPhoneLayout \|\| !mobileNavOpen\) return undefined;/);
  assert.match(app, /const timer = setTimeout\(\(\) => \{[\s\S]*?querySelector\("\.sidebar-mobile-close"\)[\s\S]*?focus\(\{ preventScroll: true \}\)[\s\S]*?\}, 30\);/);
  assert.match(app, /if \(document\.querySelector\(MODAL_SELECTOR\)\) return;/);
  assert.match(app, /if \(event\.key === "Escape"\) \{\s*event\.preventDefault\(\);\s*event\.stopPropagation\(\);\s*closeMobileNav\(\);/);
  assert.match(app, /if \(event\.key === "Tab"\) \{\s*if \(trapFocus\(event, mobileDrawerRef\.current\)\) event\.stopPropagation\(\);/);
  assert.match(app, /window\.addEventListener\("keydown", onKeyDown, true\);/);
  assert.match(app, /if \(isPhoneLayout\) \{\s*if \(mobileNavOpen\) closeMobileNav\(\);\s*else setMobileNavOpen\(true\);/);
  assert.match(app, /if \(isPhoneLayout\) closeMobileNav\(\);/);
  assert.match(app, /onCloseMobile=\{closeMobileNav\}/);
  assert.match(app, /toggleRef=\{mobileToggleRef\}/);
  assert.match(app, /!firstStepsDismissed && !firstLaunchOpen && !mobileNavOpen/);
  assert.match(sidebar, /drawerRef = null,/);
  assert.match(sidebar, /ref=\{drawerRef\}\s*className=\{`sidebar \$\{collapsed \? "collapsed" : ""\}`\}\s*inert=\{collapsed \? true : undefined\}\s*aria-hidden=\{collapsed \? "true" : undefined\}/);
  assert.match(topBar, /toggleRef = null,/);
  assert.match(topBar, /<button\s*ref=\{toggleRef\}\s*onClick=\{onToggleSidebar\}\s*className="sidebar-toggle-btn"/);
});

test("the composer clear button keeps its visible label in its accessible name", () => {
  const chat = read("app", "frontend", "src", "components", "TextChat.jsx");
  assert.match(chat, /aria-label=\{`\$\{tr\("Clear"\)\} Esc — \$\{tr\("Clear the field"\)\}`\}/);
  assert.match(chat, /<X size=\{12\} \/> <span>\{tr\("Clear"\)\}<\/span> <kbd>Esc<\/kbd>/);
});
