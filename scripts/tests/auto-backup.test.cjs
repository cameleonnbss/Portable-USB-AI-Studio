/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");

const autoBackup = require("../server/auto-backup.cjs");
const backup = require("../server/backup.cjs");

function makeWorkspace() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "studio-auto-backup-"));
  fs.mkdirSync(path.join(root, "app", "chat-history"), { recursive: true });
  fs.mkdirSync(path.join(root, "app", "config"), { recursive: true });
  fs.writeFileSync(path.join(root, "app", "config", "plugins.json"), JSON.stringify({ appearance: true }));
  fs.writeFileSync(
    path.join(root, "app", "config", "ui-settings.json"),
    JSON.stringify({ theme: "light-originos", language: "fr", fontSize: 24, savedAt: "2026-12-01T10:00:00.000Z" }),
  );
  fs.writeFileSync(
    path.join(root, "app", "chat-history", "chat_daily.json"),
    JSON.stringify({ id: "chat_daily", title: "Daily", messages: [{ role: "user", content: "keep me" }] }),
  );
  return root;
}

const atNoon = (day) => new Date(`2026-12-${String(day).padStart(2, "0")}T12:00:00.000Z`);

test("one backup per day, the newest three kept", () => {
  const root = makeWorkspace();
  try {
    const results = [];
    for (let day = 1; day <= 5; day += 1) {
      results.push(autoBackup.runDailyBackup(root, { now: atNoon(day) }));
    }

    const files = autoBackup.listAutoBackups(root);
    assert.equal(files.length, 3, "only three automatic backups stay on the stick");
    assert.deepEqual(files.map((file) => file.day), ["2026-12-05", "2026-12-04", "2026-12-03"]);
    const removed = results.flatMap((result) => result.removed);
    assert.deepEqual(removed, ["ai-studio-auto-2026-12-01.tar.gz", "ai-studio-auto-2026-12-02.tar.gz"]);
    assert.deepEqual(results[4].removed, ["ai-studio-auto-2026-12-02.tar.gz"]);

    for (const file of files) {
      const raw = fs.readFileSync(path.join(root, autoBackup.AUTO_BACKUP_DIR, file.filename));
      const preview = backup.inspectBackup(raw);
      assert.ok(
        preview.files.some((entry) => entry.path === "app/chat-history/chat_daily.json"),
        "every kept backup must contain the conversation",
      );
      assert.ok(preview.files.some((entry) => entry.path === "app/config/plugins.json"));
      assert.ok(preview.files.some((entry) => entry.path === "app/config/ui-settings.json"), "the chosen theme and settings are in every backup");
    }
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("a second run on the same day does not create another file", () => {
  const root = makeWorkspace();
  try {
    const first = autoBackup.runDailyBackup(root, { now: atNoon(5) });
    assert.equal(first.created, true);
    assert.equal(first.filename, "ai-studio-auto-2026-12-05.tar.gz");
    const size = fs.statSync(path.join(root, autoBackup.AUTO_BACKUP_DIR, first.filename)).size;

    const again = autoBackup.runDailyBackup(root, { now: atNoon(5) });
    assert.equal(again.created, false);
    assert.equal(again.kept.length, 1);
    assert.equal(autoBackup.listAutoBackups(root).length, 1);
    assert.equal(fs.statSync(path.join(root, autoBackup.AUTO_BACKUP_DIR, first.filename)).size, size);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("restoring an automatic backup brings conversations back", () => {
  const root = makeWorkspace();
  try {
    const made = autoBackup.runDailyBackup(root, { now: atNoon(7) });
    assert.equal(made.created, true);
    const chatFile = path.join(root, "app", "chat-history", "chat_daily.json");

    // The user keeps chatting after the backup: this is what must be undone.
    fs.writeFileSync(chatFile, JSON.stringify({ id: "chat_daily", messages: [{ role: "user", content: "written after the backup" }] }));
    fs.writeFileSync(path.join(root, "app", "config", "plugins.json"), JSON.stringify({ appearance: false }));
    fs.writeFileSync(path.join(root, "app", "config", "ui-settings.json"), JSON.stringify({ theme: "dark", language: "en", fontSize: 12 }));

    assert.throws(() => autoBackup.restoreAutoBackup(root, "../outside.tar.gz"), /Choose an automatic backup/i);
    assert.throws(() => autoBackup.restoreAutoBackup(root, "ai-studio-auto-1999-01-01.tar.gz"), /no longer exists/i);

    const result = autoBackup.restoreAutoBackup(root, made.filename);
    assert.ok(result.restoredCount > 0);
    const restored = fs.readFileSync(chatFile, "utf8");
    assert.match(restored, /keep me/);
    assert.equal(restored.includes("written after the backup"), false);
    assert.equal(JSON.parse(fs.readFileSync(path.join(root, "app", "config", "plugins.json"), "utf8")).appearance, true);
    const settings = JSON.parse(fs.readFileSync(path.join(root, "app", "config", "ui-settings.json"), "utf8"));
    assert.equal(settings.theme, "light-originos");
    assert.equal(settings.fontSize, 24);
    assert.equal(result.uiSettings.theme, "light-originos", "the restore result carries the restored settings");
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("automatic backups follow a profile's own folders", () => {
  const root = makeWorkspace();
  try {
    const profile = require("../server/profiles.cjs").resolveProfile(root, { profile: "alice" });
    require("../server/profiles.cjs").ensureProfileDirs(profile);
    fs.writeFileSync(
      path.join(profile.chatHistory, "chat_alice.json"),
      JSON.stringify({ id: "chat_alice", messages: [{ role: "user", content: "alice only" }] }),
    );

    const result = autoBackup.runDailyBackup(root, {
      now: atNoon(6),
      areas: profile.backupAreas,
      modelDirs: [profile.llmModelsDisplay, profile.imageModelsDisplay],
    });
    assert.equal(result.created, true);
    const raw = fs.readFileSync(path.join(root, autoBackup.AUTO_BACKUP_DIR, result.filename));
    const preview = backup.inspectBackup(raw, { areas: profile.backupAreas });
    assert.ok(preview.files.some((file) => file.path === "app/profiles/alice/chat-history/chat_alice.json"));
    assert.ok(!preview.files.some((file) => file.path === "app/chat-history/chat_daily.json"));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("each automatic backup publishes its date, real size and creation time, newest first", () => {
  const root = makeWorkspace();
  try {
    const created = autoBackup.runDailyBackup(root, { now: atNoon(9) });
    autoBackup.runDailyBackup(root, { now: atNoon(8) });
    autoBackup.runDailyBackup(root, { now: atNoon(10) });
    const files = autoBackup.listAutoBackups(root);
    assert.deepEqual(files.map((file) => file.day), ["2026-12-10", "2026-12-09", "2026-12-08"], "newest day first");
    for (const file of files) {
      const onDisk = fs.statSync(path.join(root, autoBackup.AUTO_BACKUP_DIR, file.filename));
      assert.match(file.filename, /^ai-studio-auto-\d{4}-\d{2}-\d{2}\.tar\.gz$/);
      assert.equal(file.sizeBytes, onDisk.size, "the displayed size is the real file size");
      assert.ok(file.sizeBytes > 0);
      assert.equal(file.createdAt, onDisk.mtime.toISOString());
      assert.equal(Number.isNaN(Date.parse(file.createdAt)), false);
    }
    assert.equal(created.archiveBytes, fs.statSync(path.join(root, autoBackup.AUTO_BACKUP_DIR, created.filename)).size);
    const status = autoBackup.getAutoBackupStatus(root);
    assert.equal(status.enabled, true);
    assert.equal(status.keep, 3);
    assert.equal(status.backups.length, 3);
    assert.equal(status.backups[0].day, "2026-12-10");
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("the settings page shows the backup date, size and restore action", () => {
  const source = fs.readFileSync(path.resolve(__dirname, "..", "..", "app", "frontend", "src", "components", "Settings.jsx"), "utf8");
  assert.match(source, /backupInfo\.automatic\.backups\.map/);
  assert.match(source, /\{item\.day\}/);
  assert.match(source, /formatBytes\(item\.sizeBytes\)/);
  assert.match(source, /onClick=\{\(\) => handleRestoreAutoBackup\(item\)\}/);
  assert.match(source, /Restore this automatic backup\?/);
  assert.match(source, /Reload the studio \(F5\) to see the restored conversations\./);
  assert.match(source, /aria-label=\{`\$\{tr\("Restore"\)\} \$\{item\.day\}`\}/);
});
