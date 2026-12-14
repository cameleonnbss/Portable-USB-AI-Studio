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
const {
  importGgufFromPath,
  inspectGguf,
  planPathImport,
} = require("../server/model-path-import.cjs");

function workspace() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "studio-path-import-"));
  const models = path.join(root, "models");
  fs.mkdirSync(models);
  return { root, models };
}

function writeGguf(file, body = "GGUF-test-weights") {
  fs.writeFileSync(file, Buffer.from(`GGUF${body}`));
}

test("a real readable GGUF is accepted and a renamed file is refused", () => {
  const { root, models } = workspace();
  try {
    const good = path.join(root, "good.gguf");
    writeGguf(good);
    const info = inspectGguf(good);
    assert.equal(info.filename, "good.gguf");
    assert.equal(info.sizeBytes, fs.statSync(good).size);

    const fake = path.join(root, "fake.gguf");
    fs.writeFileSync(fake, "not a model");
    assert.throws(() => inspectGguf(fake), /header is missing/);

    const wrongExt = path.join(root, "model.bin");
    writeGguf(wrongExt);
    assert.throws(() => inspectGguf(wrongExt), /not a \.gguf/);
    assert.equal(models.length > 0, true);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("copy needs the file size plus headroom and refuses a low disk", () => {
  const { root, models } = workspace();
  try {
    const source = path.join(root, "small.gguf");
    writeGguf(source);
    const plan = planPathImport({ sourcePath: source, modelsFolder: models, mode: "copy", freeBytes: 10 ** 9 });
    assert.equal(plan.destination, path.join(models, "small.gguf"));
    assert.ok(plan.requiredFreeBytes > plan.sizeBytes);

    assert.throws(
      () => planPathImport({ sourcePath: source, modelsFolder: models, mode: "copy", freeBytes: 10 }),
      /Not enough free space/
    );
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("copy keeps the source and writes the model with its checksum", async () => {
  const { root, models } = workspace();
  try {
    const source = path.join(root, "import-me.gguf");
    const body = Buffer.alloc(4096, 7);
    fs.writeFileSync(source, Buffer.concat([Buffer.from("GGUF"), body]));
    const result = await importGgufFromPath({ sourcePath: source, modelsFolder: models, mode: "copy", freeBytes: 10 ** 9 });
    assert.equal(result.mode, "copy");
    assert.equal(result.linked, false);
    assert.equal(fs.existsSync(source), true);
    assert.deepEqual(fs.readFileSync(path.join(models, "import-me.gguf")), fs.readFileSync(source));
    assert.match(result.sha256, /^[a-f0-9]{64}$/);
    assert.equal(fs.existsSync(path.join(models, "import-me.gguf.sha256.json")), true);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("link uses one copy of the bytes and survives the source removal", async () => {
  const { root, models } = workspace();
  try {
    const source = path.join(root, "linked.gguf");
    writeGguf(source);
    const result = await importGgufFromPath({ sourcePath: source, modelsFolder: models, mode: "link" });
    assert.equal(result.linked, true);
    const inodeSource = fs.statSync(source).ino;
    const inodeDest = fs.statSync(path.join(models, "linked.gguf")).ino;
    assert.equal(inodeSource, inodeDest);
    fs.unlinkSync(source);
    assert.match(fs.readFileSync(path.join(models, "linked.gguf"), "utf8"), /^GGUF/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
