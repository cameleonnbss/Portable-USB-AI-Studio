/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

"use strict";

const assert = require("node:assert/strict");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const test = require("node:test");

const FILE = path.join(__dirname, "..", "..", "app", "frontend", "src", "themes.js");
const load = () => import(pathToFileURL(FILE).href);

test("the selector has unique theme ids and the two new looks", async () => {
  const { THEMES } = await load();
  assert.equal(new Set(THEMES.map((theme) => theme.id)).size, THEMES.length);
  const glass = THEMES.find((theme) => theme.id === "light-liquid-glass");
  const expressive = THEMES.find((theme) => theme.id === "material-expressive");
  assert.equal(glass.type, "light");
  assert.equal(expressive.type, "light");
  assert.equal(expressive.name, "Material Expressive");
  assert.equal(expressive.primary, "#7a4dff");
  assert.ok(THEMES.every((theme) => /^#[0-9a-f]{6}$/i.test(theme.bg)));
});
