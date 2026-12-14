/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { pathToFileURL } = require("node:url");
const path = require("node:path");

const UTIL = path.join(__dirname, "..", "..", "app", "frontend", "src", "utils", "firstLaunch.mjs");
const COPY = path.join(__dirname, "..", "..", "app", "frontend", "src", "utils", "firstLaunchCopy.mjs");
const load = () => import(pathToFileURL(UTIL).href);
const loadCopy = () => import(pathToFileURL(COPY).href);

function report(overrides = {}) {
  return {
    platform: "linux",
    freeBytes: 2 * 1024 ** 3,
    totalBytes: 32 * 1024 ** 3,
    minimumFreeBytes: 512 * 1024 ** 2,
    models: { count: 1, names: ["qwen2.5-0.5b.gguf"] },
    node: { ok: true, path: "/usb/app/tools/node-linux/bin/node", version: "v22.14.0", source: "bundled" },
    ...overrides,
  };
}

test("a complete machine shows three green rows and a ready status", async () => {
  const { firstLaunchView } = await load();
  const view = firstLaunchView(report(), { language: "en" });
  assert.equal(view.ready, true);
  assert.equal(view.missingCount, 0);
  assert.deepEqual(view.rows.map((row) => row.id), ["node", "space", "models"]);
  assert.equal(view.rows.every((row) => row.ok), true);
  assert.match(view.rows[0].value, /v22\.14\.0/);
  assert.match(view.rows[1].value, /2\.0 GB free of 32\.0 GB/);
  assert.match(view.rows[2].value, /1 model · qwen2\.5-0\.5b\.gguf/);
  assert.equal(view.status, "Everything needed is here.");
});

test("a missing Node runtime names the exact launcher for each platform", async () => {
  const { firstLaunchView } = await load();
  const broken = report({
    node: { ok: false, path: "/usb/app/tools/node-linux/bin/node", version: "", source: "missing" },
  });
  for (const [platform, command] of [["linux", "bash linux.sh"], ["darwin", "bash mac.sh"], ["win32", "windows.bat"]]) {
    const view = firstLaunchView(broken, { language: "en", platform });
    assert.equal(view.ready, false);
    assert.equal(view.rows[0].ok, false);
    assert.match(view.rows[0].action, new RegExp(command.replace(".", "\\.")));
  }
});

test("no model and low space each carry their own action", async () => {
  const { firstLaunchView } = await load();
  const view = firstLaunchView(report({ models: { count: 0, names: [] }, freeBytes: 20 * 1024 ** 2 }), { language: "en" });
  assert.equal(view.ready, false);
  assert.equal(view.missingCount, 2);
  assert.match(view.rows[1].action, /Free at least 512 MB/);
  assert.match(view.rows[2].action, /Model Manager/);
  assert.match(view.rows[2].action, /Qwen2\.5 0\.5B/);
});

test("the small model is offered only when no model exists and the free space covers it", async () => {
  const { firstLaunchView, FIRST_MODEL, FIRST_MODEL_HEADROOM_BYTES } = await load();
  const allowed = firstLaunchView(report({ models: { count: 0, names: [] }, freeBytes: 2 * 1024 ** 3 }));
  assert.equal(allowed.modelDownload.reason, "ready");
  assert.equal(allowed.modelDownload.allowed, true);
  assert.equal(allowed.modelDownload.filename, FIRST_MODEL.filename);
  assert.equal(allowed.modelDownload.neededBytes, FIRST_MODEL.bytes + FIRST_MODEL_HEADROOM_BYTES);
  assert.match(allowed.modelDownload.downloadUrl, /huggingface\.co\/Qwen\/Qwen2\.5-0\.5B/);

  const low = firstLaunchView(report({ models: { count: 0, names: [] }, freeBytes: 20 * 1024 ** 2 }));
  assert.equal(low.modelDownload.reason, "low-space");
  assert.equal(low.modelDownload.allowed, false);
  assert.ok(low.modelDownload.missingBytes > 0);

  const installed = firstLaunchView(report());
  assert.equal(installed.modelDownload.reason, "installed");
  assert.equal(installed.modelDownload.allowed, false, "never download a second model when one is present");
});

test("an unknown free-space figure is shown as unknown, never as zero", async () => {
  const { firstLaunchView } = await load();
  const view = firstLaunchView(report({ freeBytes: null, totalBytes: null }), { language: "en" });
  assert.equal(view.rows[1].value, "Could not read the free space");
  assert.equal(view.rows[1].ok, false);
});

test("the English copy contains no French words", async () => {
  const { firstLaunchCopy } = await loadCopy();
  const strings = [];
  for (const platform of ["win32", "darwin", "linux"]) {
    const copy = firstLaunchCopy("en");
    strings.push(...Object.values(copy).filter((value) => typeof value === "string"));
    strings.push(copy.actionNode(platform));
  }
  const french = /\b(Aucun|Aucune|modèle|modèles|libres|espace|cliquez|ouvrez|Fermez|relancez|Vérifier|Télécharger|Charger|puis|dans|sur)\b/i;
  const leaks = strings.filter((value) => french.test(value));
  assert.deepEqual(leaks, []);
});

test("the French copy is French and keeps the commands unchanged", async () => {
  const { firstLaunchView } = await load();
  const view = firstLaunchView(report({ node: { ok: false, path: "/usb/node", version: "", source: "missing" } }), {
    language: "fr",
    platform: "win32",
  });
  assert.equal(view.copy.title, "Cet ordinateur, vérifié");
  assert.match(view.copy.intro, /Rien n’a été modifié/);
  assert.match(view.rows[0].action, /windows\.bat/);
  assert.match(view.rows[0].action, /Fermez le studio/);
  assert.equal(view.copy.recheck, "Vérifier encore");
});
