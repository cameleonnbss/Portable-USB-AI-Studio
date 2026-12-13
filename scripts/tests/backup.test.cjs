/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const zlib = require("node:zlib");

const backup = require("../server/backup.cjs");

function makeWorkspace() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "studio-backup-src-"));
  for (const dir of ["app/config", "app/chat-history", "app/outputs", "app/transcriptions", "app/tts-outputs", "app/videos"]) {
    fs.mkdirSync(path.join(root, dir), { recursive: true });
  }
  fs.writeFileSync(path.join(root, "app/config/plugins.json"), JSON.stringify({ appearance: { enabled: true } }));
  fs.writeFileSync(path.join(root, "app/chat-history/chat-1.json"), JSON.stringify({ id: "chat-1", messages: [] }));
  fs.writeFileSync(path.join(root, "app/outputs/00001.png"), Buffer.from([0x89, 0x50, 0x4e, 0x47]));
  fs.writeFileSync(path.join(root, "app/chat-history/half.gguf.part"), "partial download");
  return root;
}

const cleanup = (dir) => fs.rmSync(dir, { recursive: true, force: true });

test("config backup restores settings and chat history", () => {
  const source = makeWorkspace();
  const target = fs.mkdtempSync(path.join(os.tmpdir(), "studio-backup-dst-"));
  try {
    const archive = backup.createBackup(source, { scope: "config" });
    assert.equal(archive.manifest.format, "uncensored-ai-studio-backup");
    assert.match(archive.filename, /^ai-studio-backup-config-.*\.tar\.gz$/);

    const preview = backup.inspectBackup(archive.buffer);
    assert.ok(preview.files.some((file) => file.path === "app/config/plugins.json"));
    assert.ok(!preview.files.some((file) => file.path.includes("outputs/")), "config scope must not include media");
    assert.ok(!preview.files.some((file) => file.path.endsWith(".part")), "partial downloads must be skipped");

    const dryRun = backup.restoreBackup(target, archive.buffer, { dryRun: true });
    assert.equal(dryRun.restoredCount, preview.fileCount);
    assert.equal(fs.existsSync(path.join(target, "app/config/plugins.json")), false, "dry run must not write files");

    const result = backup.restoreBackup(target, archive.buffer);
    assert.equal(result.restoredCount, preview.fileCount);
    assert.deepEqual(
      fs.readFileSync(path.join(target, "app/config/plugins.json")),
      fs.readFileSync(path.join(source, "app/config/plugins.json")),
    );
  } finally {
    cleanup(source);
    cleanup(target);
  }
});

test("workspace backup includes generated media", () => {
  const source = makeWorkspace();
  const target = fs.mkdtempSync(path.join(os.tmpdir(), "studio-backup-dst-"));
  try {
    const archive = backup.createBackup(source, { scope: "workspace" });
    const preview = backup.inspectBackup(archive.buffer);
    assert.ok(preview.files.some((file) => file.path === "app/outputs/00001.png"));

    backup.restoreBackup(target, archive.buffer);
    assert.deepEqual(
      fs.readFileSync(path.join(target, "app/outputs/00001.png")),
      fs.readFileSync(path.join(source, "app/outputs/00001.png")),
    );
  } finally {
    cleanup(source);
    cleanup(target);
  }
});

test("restore ignores unsafe and unsupported archive paths", () => {
  const target = fs.mkdtempSync(path.join(os.tmpdir(), "studio-backup-dst-"));
  try {
    const tar = backup.createTar([
      { name: "backup-manifest.json", data: Buffer.from(JSON.stringify({ format: backup.BACKUP_FORMAT, version: 1, scope: "config" })) },
      { name: "../escape.txt", data: Buffer.from("nope") },
      { name: "/etc/absolute.txt", data: Buffer.from("nope") },
      { name: "app/models/evil.gguf", data: Buffer.from("nope") },
      { name: "app/config/restored.json", data: Buffer.from('{"ok":true}') },
    ]);
    const result = backup.restoreBackup(target, zlib.gzipSync(tar));

    assert.equal(result.restoredCount, 1);
    assert.equal(result.skippedCount, 3);
    assert.equal(fs.existsSync(path.join(target, "app/config/restored.json")), true);
    assert.equal(fs.existsSync(path.join(target, "escape.txt")), false);
    assert.equal(fs.existsSync(path.join(target, "app/models/evil.gguf")), false);
  } finally {
    cleanup(target);
  }
});

test("corrupted and foreign archives are rejected", () => {
  const source = makeWorkspace();
  try {
    const archive = backup.createBackup(source, { scope: "config" });
    const corrupted = Buffer.from(archive.buffer);
    corrupted[Math.floor(corrupted.length / 2)] ^= 0xff;
    assert.throws(() => backup.inspectBackup(corrupted), /corrupted|truncated|checksum/i);

    assert.throws(() => backup.inspectBackup(zlib.gzipSync(Buffer.from("not a tar"))), /manifest|corrupted|truncated/i);
    assert.throws(() => backup.inspectBackup(Buffer.alloc(0)), /empty/i);
  } finally {
    cleanup(source);
  }
});

test("everything export carries conversations, settings and the model list", () => {
  const source = makeWorkspace();
  try {
    fs.mkdirSync(path.join(source, "app/llm-models"), { recursive: true });
    fs.writeFileSync(path.join(source, "app/llm-models/qwen2.5-0.5b.gguf"), Buffer.alloc(2048, 7));

    const chatBefore = fs.readFileSync(path.join(source, "app/chat-history/chat-1.json"));
    const settingsBefore = Buffer.from(JSON.stringify({
      language: "fr",
      theme: "dark",
      firstStepsDismissed: true,
      textSettings: { temperature: 0.4, maxTokens: 1024 },
    }, null, 2));
    const uiSettings = JSON.parse(settingsBefore.toString("utf8"));
    const archive = backup.createBackup(source, { scope: "everything", uiSettings });

    assert.equal(archive.manifest.scope, "everything");
    assert.equal(archive.manifest.models.length, 1);
    assert.equal(archive.manifest.models[0].name, "qwen2.5-0.5b.gguf");
    assert.equal(archive.manifest.uiSettingsIncluded, true);

    const preview = backup.inspectBackup(archive.buffer);
    assert.ok(preview.files.some((file) => file.path === "app/chat-history/chat-1.json"));
    assert.ok(preview.files.some((file) => file.path === "app/config/ui-settings.json"));
    assert.equal(preview.uiSettingsIncluded, true);
    assert.equal(preview.models[0].name, "qwen2.5-0.5b.gguf");

    // Erase the workspace, then restore the same file: everything comes back
    // byte for byte, including the settings file.
    for (const dir of ["app/config", "app/chat-history"]) {
      fs.rmSync(path.join(source, dir), { recursive: true, force: true });
    }
    const result = backup.restoreBackup(source, archive.buffer);
    assert.equal(result.restoredCount, preview.fileCount);
    assert.equal(result.uiSettings.firstStepsDismissed, true);
    assert.equal(result.models[0].name, "qwen2.5-0.5b.gguf");

    const chatAfter = fs.readFileSync(path.join(source, "app/chat-history/chat-1.json"));
    const settingsAfter = fs.readFileSync(path.join(source, "app/config/ui-settings.json"));
    const sha = (buffer) => require("node:crypto").createHash("sha256").update(buffer).digest("hex");
    assert.equal(sha(chatAfter), sha(chatBefore), "the conversation must be identical after the restore");
    assert.equal(sha(settingsAfter), sha(settingsBefore), "the settings must be identical after the restore");
  } finally {
    cleanup(source);
  }
});

test("overview reports every scope with file counts", () => {
  const source = makeWorkspace();
  try {
    const overview = backup.getBackupOverview(source);
    assert.deepEqual(overview.scopes.map((scope) => scope.id), ["everything", "config", "workspace"]);
    const everything = overview.scopes[0];
    assert.ok(everything.fileCount >= 2);
    assert.equal(everything.areas.some((area) => area.key === "chatHistory"), true);
    const config = overview.scopes[1];
    assert.ok(config.fileCount >= 2);
    assert.equal(config.areas.some((area) => area.key === "outputs"), false);
    assert.equal(overview.scopes[2].areas.some((area) => area.key === "outputs"), true);
  } finally {
    cleanup(source);
  }
});
