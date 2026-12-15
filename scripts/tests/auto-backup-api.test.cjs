/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * The settings screen reads /api/backup/info for the date and size of each
 * daily backup, then calls /api/backup/auto/restore. This test drives the real
 * server: three days are written, the live files change, and one day is put
 * back with its conversations and its settings.
 */

"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const { spawn } = require("node:child_process");
const test = require("node:test");

const autoBackup = require("../server/auto-backup.cjs");
const SERVE = path.resolve(__dirname, "..", "server", "serve.cjs");
const ROOT = path.resolve(__dirname, "..", "..");
const PORT = 3177;
const DAY = 24 * 60 * 60 * 1000;

function request(method, route, body) {
  return new Promise((resolve, reject) => {
    const payload = body ? JSON.stringify(body) : "";
    const req = http.request({
      hostname: "127.0.0.1",
      port: PORT,
      path: route,
      method,
      headers: payload ? { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(payload) } : {},
    }, (res) => {
      let raw = "";
      res.on("data", (chunk) => { raw += chunk.toString(); });
      res.on("end", () => {
        let data = null;
        try { data = JSON.parse(raw); } catch (_) {}
        resolve({ status: res.statusCode, data, raw });
      });
    });
    req.on("error", reject);
    req.setTimeout(15000, () => req.destroy(new Error(`timeout on ${route}`)));
    if (payload) req.write(payload);
    req.end();
  });
}

function dayAt(offset) {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) + 12 * 60 * 60 * 1000 - offset * DAY);
}

test("the settings API lists each daily backup with date and size and restores conversations and settings", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "studio-auto-api-"));
  fs.mkdirSync(path.join(root, "app", "dist"), { recursive: true });
  fs.mkdirSync(path.join(root, "app", "chat-history"), { recursive: true });
  fs.mkdirSync(path.join(root, "app", "config"), { recursive: true });
  fs.writeFileSync(path.join(root, "app", "dist", "index.html"), "<!doctype html><title>test</title>");

  const chatFile = path.join(root, "app", "chat-history", "chat_daily.json");
  const settingsFile = path.join(root, "app", "config", "ui-settings.json");
  fs.writeFileSync(path.join(root, "app", "config", "plugins.json"), JSON.stringify({ appearance: true }));
  const writeDay = (label, theme) => {
    fs.writeFileSync(chatFile, JSON.stringify({ id: "chat_daily", title: label, messages: [{ role: "user", content: `${label} day` }] }));
    fs.writeFileSync(settingsFile, JSON.stringify({ theme, language: "fr", fontSize: 24, savedAt: "2026-12-01T10:00:00.000Z" }));
  };

  // Three different days, each with its own conversation and theme.
  writeDay("oldest", "light-originos");
  autoBackup.runDailyBackup(root, { now: dayAt(2) });
  writeDay("middle", "dark-liquid-glass");
  autoBackup.runDailyBackup(root, { now: dayAt(1) });
  writeDay("newest", "material-expressive");
  autoBackup.runDailyBackup(root, { now: dayAt(0) });

  // What the user changes after the last backup; the restore must undo this.
  writeDay("live-after-backup", "dark");
  fs.writeFileSync(path.join(root, "app", "config", "plugins.json"), JSON.stringify({ appearance: false }));

  const child = spawn(process.execPath, [SERVE], {
    cwd: ROOT,
    env: {
      ...process.env,
      STUDIO_ROOT: root,
      STUDIO_NO_PREWARM: "1",
      STUDIO_NO_BROWSER: "1",
      STUDIO_HOST: "127.0.0.1",
      PORT: String(PORT),
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let logs = "";
  child.stdout.on("data", (chunk) => { logs += chunk.toString(); });
  child.stderr.on("data", (chunk) => { logs += chunk.toString(); });

  try {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`server did not start:\n${logs}`)), 15000);
      const check = () => {
        if (logs.includes("Running")) { clearTimeout(timer); resolve(); }
      };
      child.stdout.on("data", check);
      child.on("exit", (code) => { clearTimeout(timer); reject(new Error(`server exited (${code}):\n${logs}`)); });
    });

    const info = await request("GET", "/api/backup/info");
    assert.equal(info.status, 200, info.raw);
    assert.equal(info.data.ok, true);
    const automatic = info.data.automatic;
    assert.equal(automatic.enabled, true);
    assert.equal(automatic.keep, 3);
    assert.equal(automatic.backups.length, 3);
    const expectedDays = [0, 1, 2].map((offset) => autoBackup.dayStamp(dayAt(offset)));
    assert.deepEqual(automatic.backups.map((item) => item.day), expectedDays, "newest day first");
    for (const item of automatic.backups) {
      const onDisk = fs.statSync(path.join(root, autoBackup.AUTO_BACKUP_DIR, item.filename));
      assert.equal(item.sizeBytes, onDisk.size, `${item.day} displays its real size`);
      assert.ok(item.sizeBytes > 0);
      assert.equal(Number.isNaN(Date.parse(item.createdAt)), false, "createdAt is a real date");
      assert.equal(item.filename, `ai-studio-auto-${item.day}.tar.gz`);
    }
    const configScope = info.data.backup.scopes.find((scope) => scope.id === "config");
    assert.ok(configScope && configScope.fileCount >= 2, "the settings overview counts settings and conversations");

    const bad = await request("POST", "/api/backup/auto/restore", { filename: "../outside.tar.gz" });
    assert.equal(bad.status, 400);
    assert.equal(bad.data.ok, false);

    const middleFile = automatic.backups.find((item) => item.day === expectedDays[1]).filename;
    const restored = await request("POST", "/api/backup/auto/restore", { filename: middleFile });
    assert.equal(restored.status, 200, restored.raw);
    assert.equal(restored.data.ok, true);
    assert.ok(restored.data.restoredCount >= 2);
    assert.equal(restored.data.uiSettings.theme, "dark-liquid-glass");

    assert.match(fs.readFileSync(chatFile, "utf8"), /middle day/);
    assert.equal(fs.readFileSync(chatFile, "utf8").includes("live-after-backup"), false);
    assert.equal(JSON.parse(fs.readFileSync(settingsFile, "utf8")).theme, "dark-liquid-glass");
    assert.equal(JSON.parse(fs.readFileSync(path.join(root, "app", "config", "plugins.json"), "utf8")).appearance, true);

    const settings = await request("GET", "/api/settings/ui");
    assert.equal(settings.status, 200, settings.raw);
    assert.equal(settings.data.settings.theme, "dark-liquid-glass", "the restored theme is what the interface reads next");
  } finally {
    child.kill("SIGTERM");
    await new Promise((resolve) => child.on("exit", resolve));
    fs.rmSync(root, { recursive: true, force: true });
  }
});
