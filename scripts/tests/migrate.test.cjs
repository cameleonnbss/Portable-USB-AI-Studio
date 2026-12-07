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

const migrate = require("../server/migrate.cjs");

function makeStudio() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "studio-src-"));
  fs.mkdirSync(path.join(root, "app", "config"), { recursive: true });
  fs.mkdirSync(path.join(root, "app", "chat-history", "2026"), { recursive: true });
  fs.mkdirSync(path.join(root, "skills", "coach"), { recursive: true });
  fs.writeFileSync(path.join(root, "app", "config", "plugins.json"), "{\"ok\":true}\n");
  fs.writeFileSync(path.join(root, "app", "chat-history", "2026", "chat.json"), "[]\n");
  fs.writeFileSync(path.join(root, "skills", "coach", "SKILL.md"), "# hello\n");
  return root;
}

test("planMigration reports what would be copied", () => {
  const root = makeStudio();
  const target = fs.mkdtempSync(path.join(os.tmpdir(), "studio-dst-"));
  const plan = migrate.planMigration({ root, target, scopes: ["data", "skills"] });
  assert.equal(plan.files, 3);
  assert.ok(plan.bytes > 0);
  assert.deepEqual(plan.areas.map((area) => area.key).sort(), ["chatHistory", "config", "skills"]);
  assert.equal(plan.targetExists, true);
  assert.equal(plan.willOverwrite, false);
});

test("planMigration refuses a target inside the source", () => {
  const root = makeStudio();
  assert.throws(
    () => migrate.planMigration({ root, target: path.join(root, "app", "copy") }),
    /inside the studio folder/,
  );
});

test("planMigration refuses an empty or missing destination", () => {
  const root = makeStudio();
  assert.throws(() => migrate.planMigration({ root, target: "" }), /destination folder/i);
  assert.throws(
    () => migrate.planMigration({ root, target: path.join(os.tmpdir(), "nope-xyz-123", "deep") }),
    /does not exist/i,
  );
});

test("runMigration copies nested files, keeps the manifest and verifies", async () => {
  const root = makeStudio();
  const target = fs.mkdtempSync(path.join(os.tmpdir(), "studio-dst-"));
  const plan = migrate.planMigration({ root, target, scopes: ["data", "skills"] });
  const progress = [];
  const { summary } = await migrate.runMigration(plan, { onProgress: (p) => progress.push(p) });

  assert.equal(summary.complete, true);
  assert.equal(summary.files, 3);
  assert.ok(fs.existsSync(path.join(target, "app", "config", "plugins.json")));
  assert.ok(fs.existsSync(path.join(target, "app", "chat-history", "2026", "chat.json")));
  assert.ok(fs.existsSync(path.join(target, "skills", "coach", "SKILL.md")));
  assert.ok(fs.existsSync(path.join(target, migrate.MANIFEST_NAME)));
  assert.ok(progress.length >= 1);

  const verification = migrate.verifyMigration(target);
  assert.equal(verification.ok, true);
  assert.equal(verification.found.files, 3);

  // The source is never touched.
  assert.ok(fs.existsSync(path.join(root, "app", "config", "plugins.json")));
});

test("runMigration can be cancelled and reports a partial copy", async () => {
  const root = makeStudio();
  const target = fs.mkdtempSync(path.join(os.tmpdir(), "studio-dst-"));
  const plan = migrate.planMigration({ root, target, scopes: ["data"] });
  const { summary } = await migrate.runMigration(plan, { shouldCancel: () => true });
  assert.equal(summary.cancelled, true);
  assert.equal(summary.complete, false);
  const manifest = migrate.readManifest(target);
  assert.equal(manifest.cancelled, true);
});

test("verifyMigration fails when the destination lost files", async () => {
  const root = makeStudio();
  const target = fs.mkdtempSync(path.join(os.tmpdir(), "studio-dst-"));
  const plan = migrate.planMigration({ root, target, scopes: ["data"] });
  await migrate.runMigration(plan);
  fs.rmSync(path.join(target, "app", "config", "plugins.json"));
  const verification = migrate.verifyMigration(target);
  assert.equal(verification.ok, false);
  assert.match(verification.error, /missing/i);
});

test("verifyMigration without a manifest is not a success", () => {
  const target = fs.mkdtempSync(path.join(os.tmpdir(), "studio-empty-"));
  const verification = migrate.verifyMigration(target);
  assert.equal(verification.ok, false);
  assert.match(verification.error, /manifest/i);
});
