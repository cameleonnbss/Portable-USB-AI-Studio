/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const plugins = require("../server/plugins.cjs");

function tempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "studio-plugins-"));
}

function writePlugin(root, folder, manifest, script) {
  const dir = path.join(root, folder);
  fs.mkdirSync(dir, { recursive: true });
  if (manifest !== undefined) {
    fs.writeFileSync(path.join(dir, "plugin.json"), typeof manifest === "string" ? manifest : JSON.stringify(manifest));
  }
  if (script) fs.writeFileSync(path.join(dir, "run.cjs"), script);
  return dir;
}

test("slugifyKey produces safe folder names", () => {
  assert.equal(plugins.slugifyKey("My Cool Plugin!"), "my-cool-plugin");
  assert.equal(plugins.slugifyKey("  ---  "), "");
  assert.equal(plugins.slugifyKey("UPPER_case 42"), "upper-case-42");
});

test("loadExternalPlugins reads manifests, scripts and enabledByDefault", () => {
  const root = tempDir();
  writePlugin(root, "hello", { key: "hello-world", label: "Hello", description: "Says hi", version: "2.1.0" }, "console.log('x')");
  writePlugin(root, "off", { key: "off", label: "Off", enabledByDefault: false });

  const { plugins: loaded, errors } = plugins.loadExternalPlugins(root);
  assert.deepEqual(errors, []);
  assert.equal(Object.keys(loaded).length, 2);
  assert.equal(loaded["hello-world"].label, "Hello");
  assert.equal(loaded["hello-world"].version, "2.1.0");
  assert.equal(loaded["hello-world"].hasScript, true);
  assert.equal(loaded["hello-world"].script, "run.cjs");
  assert.equal(loaded.off.hasScript, false);
  assert.equal(loaded.off.enabledByDefault, false);
});

test("broken manifests are reported instead of silently skipped", () => {
  const root = tempDir();
  writePlugin(root, "no-manifest");
  writePlugin(root, "bad-json", "{not json");
  writePlugin(root, "wrong-type", "[]");
  writePlugin(root, "good", { key: "good", label: "Good" });

  const { plugins: loaded, errors } = plugins.loadExternalPlugins(root);
  assert.equal(Object.keys(loaded).length, 1);
  assert.equal(errors.length, 3);
  const folders = errors.map((entry) => entry.folder).sort();
  assert.deepEqual(folders, ["bad-json", "no-manifest", "wrong-type"]);
  assert.match(errors.find((entry) => entry.folder === "no-manifest").error, /missing plugin.json/);
  assert.match(errors.find((entry) => entry.folder === "bad-json").error, /invalid JSON/);
  assert.match(errors.find((entry) => entry.folder === "wrong-type").error, /JSON object/);
});

test("duplicate keys are refused with the folder that owns the key", () => {
  const root = tempDir();
  writePlugin(root, "a-first", { key: "same", label: "First" });
  writePlugin(root, "b-second", { key: "same", label: "Second" });

  const { plugins: loaded, errors } = plugins.loadExternalPlugins(root);
  assert.equal(Object.keys(loaded).length, 1);
  assert.equal(loaded.same.label, "First");
  assert.equal(errors.length, 1);
  assert.match(errors[0].error, /duplicate plugin key "same"/);
});

test("saved preferences override enabledByDefault", () => {
  const root = tempDir();
  writePlugin(root, "one", { key: "one", label: "One" });
  writePlugin(root, "two", { key: "two", label: "Two", enabledByDefault: false });
  const { plugins: loaded } = plugins.loadExternalPlugins(root);
  const merged = plugins.mergeWithSaved(loaded, { one: { enabled: false }, two: { enabled: true } });
  assert.equal(merged.one.enabled, false);
  assert.equal(merged.two.enabled, true);
  const untouched = plugins.mergeWithSaved(loaded, {});
  assert.equal(untouched.one.enabled, true);
  assert.equal(untouched.two.enabled, false);
});

test("scaffoldPlugin writes a runnable plugin and refuses overwrites", () => {
  const root = tempDir();
  const created = plugins.scaffoldPlugin(root, { key: "My Plugin", label: "My Plugin", description: "Does things" });
  assert.equal(created.key, "my-plugin");
  assert.deepEqual(created.files, ["plugin.json", "run.cjs", "README.md"]);

  const manifest = JSON.parse(fs.readFileSync(path.join(root, "my-plugin", "plugin.json"), "utf8"));
  assert.equal(manifest.key, "my-plugin");
  assert.equal(manifest.label, "My Plugin");
  assert.equal(manifest.description, "Does things");

  const loaded = plugins.loadExternalPlugins(root);
  assert.deepEqual(loaded.errors, []);
  assert.equal(loaded.plugins["my-plugin"].hasScript, true);

  assert.throws(() => plugins.scaffoldPlugin(root, { key: "my-plugin" }), /already exists/);
  assert.throws(() => plugins.scaffoldPlugin(root, { key: "!!" }), /2–41 characters/);
});
