/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const lint = require("../lint.cjs");
const ROOT = path.resolve(__dirname, "..", "..");

test("the linter accepts valid scripts and JSON and reports broken syntax", () => {
  assert.equal(lint.checkScript("const answer = 42;\n", path.join(ROOT, "scripts", "ok.cjs")), null);
  assert.equal(lint.checkScript("export const answer = 42;\n", path.join(ROOT, "app", "frontend", "src", "ok.js")), null);
  assert.match(lint.checkScript("const answer = ;\n", path.join(ROOT, "scripts", "bad.cjs")), /Unexpected token/);
  assert.match(lint.checkScript("export const = ;\n", path.join(ROOT, "app", "frontend", "src", "bad.js")), /export const|Unexpected|Syntax/);
  assert.equal(lint.checkJson("{\"ok\":true}\n", "ok.json"), null);
  assert.notEqual(lint.checkJson("{broken", "bad.json"), null);
});

test("the whole project passes lint and npm run lint calls this script", () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
  assert.equal(pkg.scripts.lint, "node scripts/lint.cjs");
  const result = lint.runLint(ROOT);
  assert.deepEqual(result.errors, []);
  assert.equal(result.ok, true);
  assert.ok(result.scriptCount > 100, `all scripts are checked (${result.scriptCount})`);
  assert.ok(result.jsonCount >= 5, `manifests are checked (${result.jsonCount})`);
});
