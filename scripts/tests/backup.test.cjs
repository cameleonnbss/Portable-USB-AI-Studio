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

test("overview reports every scope with file counts", () => {
  const source = makeWorkspace();
  try {
    const overview = backup.getBackupOverview(source);
    assert.deepEqual(overview.scopes.map((scope) => scope.id), ["config", "workspace"]);
    const config = overview.scopes[0];
    assert.ok(config.fileCount >= 2);
    assert.equal(config.areas.some((area) => area.key === "outputs"), false);
    assert.equal(overview.scopes[1].areas.some((area) => area.key === "outputs"), true);
  } finally {
    cleanup(source);
  }
});
