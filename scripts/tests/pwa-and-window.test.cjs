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

const ROOT = path.join(__dirname, "..", "..");
const PUBLIC = path.join(ROOT, "app", "frontend", "public");

test("the manifest is complete enough to install a standalone app", () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(PUBLIC, "manifest.webmanifest"), "utf8"));
  assert.equal(manifest.name, "Portable AI Studio");
  assert.equal(manifest.short_name, "AI Studio");
  assert.equal(manifest.start_url, "/");
  assert.equal(manifest.display, "standalone");
  assert.match(manifest.background_color, /^#[0-9a-f]{6}$/i);
  assert.match(manifest.theme_color, /^#[0-9a-f]{6}$/i);
  const sizes = new Set(manifest.icons.map((icon) => icon.sizes));
  assert.ok(sizes.has("192x192"), "a 192 px icon is required");
  assert.ok(sizes.has("512x512"), "a 512 px icon is required");
  assert.ok(manifest.icons.some((icon) => icon.purpose === "maskable"));
  for (const icon of manifest.icons) {
    const file = path.join(PUBLIC, icon.src.replace(/^\//, ""));
    assert.ok(fs.existsSync(file), `${icon.src} must exist`);
    assert.deepEqual([...fs.readFileSync(file).subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10], `${icon.src} must be a PNG`);
  }
});

test("the service worker caches the shell and never the API", () => {
  const source = fs.readFileSync(path.join(PUBLIC, "sw.js"), "utf8");
  assert.match(source, /manifest\.webmanifest/);
  assert.match(source, /url\.pathname\.startsWith\("\/api\/"\)/);
  assert.match(source, /caches\.match\("\/"\)/);
  assert.match(source, /request\.mode === "navigate"/);
  assert.match(source, /self\.skipWaiting\(\)/);
  assert.doesNotMatch(source, /cache\.put\([^)]*\/api\//);
});

test("the install prompt hides for standalone, installed and dismissed apps", async () => {
  const { shouldHideInstallPrompt, isStandaloneDisplay, markPwaInstalled, PWA_INSTALLED_KEY, PWA_DISMISS_KEY } = await import(
    path.join(ROOT, "app", "frontend", "src", "utils", "pwa.mjs")
  );
  assert.equal(shouldHideInstallPrompt({ standalone: true }), true);
  assert.equal(shouldHideInstallPrompt({ installed: true }), true);
  assert.equal(shouldHideInstallPrompt({ dismissed: true }), true);
  assert.equal(shouldHideInstallPrompt({}), false);

  assert.equal(isStandaloneDisplay({ matchMedia: () => ({ matches: true }), navigator: {} }), true);
  assert.equal(isStandaloneDisplay({ matchMedia: () => ({ matches: false }), navigator: {} }), false);
  assert.equal(isStandaloneDisplay({ matchMedia: () => ({ matches: false }), navigator: { standalone: true } }), true);

  const values = new Map([[PWA_DISMISS_KEY, "1"]]);
  const storage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: (key) => values.delete(key),
  };
  markPwaInstalled(storage);
  assert.equal(values.get(PWA_INSTALLED_KEY), "1");
  assert.equal(values.has(PWA_DISMISS_KEY), false);
});

test("a 1000-message chat renders 60 messages first and grows by 40", async () => {
  const { INITIAL_VISIBLE_MESSAGES, EARLIER_PAGE_MESSAGES, initialWindowStart, earlierWindowStart, hiddenMessageCount, windowMessages, shouldLoadEarlier } = await import(
    path.join(ROOT, "app", "frontend", "src", "utils", "messageWindow.mjs")
  );
  const messages = Array.from({ length: 1000 }, (_, index) => ({ role: index % 2 ? "assistant" : "user", content: `Message ${index}` }));
  const start = initialWindowStart(messages.length);
  assert.equal(start, 1000 - INITIAL_VISIBLE_MESSAGES);
  const first = windowMessages(messages, start);
  assert.equal(first.items.length, 60);
  assert.equal(first.items[0].content, "Message 940");
  assert.equal(first.items[59].content, "Message 999");
  assert.equal(hiddenMessageCount(1000, start), 940);

  const nextStart = earlierWindowStart(start);
  assert.equal(start - nextStart, EARLIER_PAGE_MESSAGES);
  const next = windowMessages(messages, nextStart);
  assert.equal(next.items.length, 100);
  assert.equal(next.items[0].content, "Message 900");

  assert.equal(shouldLoadEarlier(40, start), true);
  assert.equal(shouldLoadEarlier(600, start), false);
  assert.equal(shouldLoadEarlier(40, 0), false);
  assert.equal(initialWindowStart(12), 0);
  assert.equal(windowMessages(messages, 5000).items.length, 0, "a stale start cannot crash the render");
});

test("slow stream chunks are visible one by one and Stop keeps the received text", async () => {
  const { createChatJobManager } = require("../server/chat-jobs.cjs");
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const snapshots = [];
  let job;
  const manager = createChatJobManager({
    generate: async (_payload, callbacks) => {
      callbacks.onDelta("Bon", "Bon");
      await sleep(40);
      callbacks.onDelta("jour", "Bonjour");
      await sleep(40);
      callbacks.onDelta(" !", "Bonjour !");
      await sleep(150);
      return { content: "Bonjour !" };
    },
    saveConversation: (item) => item,
  });

  job = manager.start({ conversationId: "slow", conversation: { id: "slow", messages: [] }, messages: [{ role: "user", content: "Hi" }] });
  const startedAt = Date.now();
  while (Date.now() - startedAt < 500) {
    const current = manager.get(job.id);
    if (current && !snapshots.includes(current.content)) snapshots.push(current.content);
    if (current?.status === "done") break;
    await sleep(10);
  }
  assert.ok(snapshots.indexOf("Bon") < snapshots.indexOf("Bonjour"), "the first chunk appears before the second");
  assert.ok(snapshots.includes("Bonjour"), "the partial text is visible before the answer ends");
  assert.equal(manager.get(job.id).status, "done");

  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const stoppedManager = createChatJobManager({
    generate: async (_payload, callbacks) => {
      callbacks.onDelta("Half", "Half");
      await gate;
      return { content: "Half done" };
    },
    saveConversation: (item) => item,
  });
  const stoppedJob = stoppedManager.start({ conversationId: "stop", conversation: { id: "stop", messages: [] }, messages: [{ role: "user", content: "Go" }] });
  await sleep(30);
  const stopped = stoppedManager.cancel(stoppedJob.id);
  assert.equal(stopped.status, "cancelled");
  assert.equal(stopped.content, "Half");
  release();
  await sleep(20);
});
