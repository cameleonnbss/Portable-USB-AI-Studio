/*
 * Tests for the reusable prompt library: built-in examples, create, rename
 * by reusing a name, apply lookup, delete, and persistence in localStorage.
 */

"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const libraryPromise = import("../../app/frontend/src/utils/promptLibrary.mjs");

function memoryStorage() {
  const map = new Map();
  return {
    map,
    getItem(key) { return map.has(key) ? map.get(key) : null; },
    setItem(key, value) { map.set(key, String(value)); },
    removeItem(key) { map.delete(key); },
  };
}

test("four ready-to-use instructions are available on a fresh install", async () => {
  const { loadPromptLibrary } = await libraryPromise;
  const library = loadPromptLibrary(memoryStorage());
  assert.equal(library.length, 4);
  assert.deepEqual(library.map((item) => item.name), [
    "Répondre en français",
    "Expliquer simplement",
    "Relire du code",
    "Résumer un document",
  ]);
  assert.match(library[0].prompt, /français/i);
});

test("a named instruction is created and applied", async () => {
  const { addPrompt, findPrompt, getDefaultPromptLibrary } = await libraryPromise;
  const library = getDefaultPromptLibrary();
  const created = addPrompt(library, { name: "Ton direct", prompt: "Va droit au but." });
  assert.equal(created.updated, false);
  assert.equal(created.library.length, 5);
  assert.equal(created.item.name, "Ton direct");
  assert.equal(findPrompt(created.library, created.item.id).prompt, "Va droit au but.");
});

test("reusing a name updates the existing instruction instead of duplicating it", async () => {
  const { addPrompt, getDefaultPromptLibrary } = await libraryPromise;
  const first = addPrompt(getDefaultPromptLibrary(), { name: "Mon style", prompt: "Sois bref." });
  const second = addPrompt(first.library, { name: " mon STYLE ", prompt: "Sois très bref." });
  assert.equal(second.updated, true);
  assert.equal(second.library.length, 5);
  assert.equal(second.library.filter((item) => item.name.toLowerCase() === "mon style").length, 1);
  assert.equal(second.item.prompt, "Sois très bref.");
});

test("an instruction needs a name and text", async () => {
  const { addPrompt, getDefaultPromptLibrary } = await libraryPromise;
  assert.throws(() => addPrompt(getDefaultPromptLibrary(), { name: "", prompt: "Test" }), /name/i);
  assert.throws(() => addPrompt(getDefaultPromptLibrary(), { name: "Test", prompt: "  " }), /instruction/i);
});

test("an instruction can be renamed without changing its text or id", async () => {
  const { addPrompt, getDefaultPromptLibrary, renamePrompt } = await libraryPromise;
  const created = addPrompt(getDefaultPromptLibrary(), { name: "Brouillon", prompt: "Réponds en trois points." });
  const renamed = renamePrompt(created.library, created.item.id, "  Trois points  ");
  const item = renamed.find((entry) => entry.id === created.item.id);
  assert.equal(item.name, "Trois points");
  assert.equal(item.prompt, "Réponds en trois points.");
  assert.equal(renamed.length, created.library.length);
  assert.throws(() => renamePrompt(renamed, created.item.id, " "), /name/i);
  assert.throws(() => renamePrompt(renamed, created.item.id, "Répondre en français"), /already exists/i);
  assert.throws(() => renamePrompt(renamed, "missing-id", "Autre"), /choose an instruction/i);
});

test("delete removes one entry and an empty library stays empty", async () => {
  const { removePrompt, savePromptLibrary, loadPromptLibrary, getDefaultPromptLibrary } = await libraryPromise;
  const storage = memoryStorage();
  const library = getDefaultPromptLibrary();
  const withoutFrench = removePrompt(library, "builtin-french");
  assert.equal(withoutFrench.length, 3);
  savePromptLibrary([], storage);
  assert.deepEqual(loadPromptLibrary(storage), []);
  assert.equal(loadPromptLibrary(storage).length, 0);
});

test("an exported JSON file can be read on another install", async () => {
  const {
    addPrompt,
    buildPromptLibraryExport,
    getDefaultPromptLibrary,
    parsePromptLibraryImport,
    mergePromptLibraries,
  } = await libraryPromise;
  const created = addPrompt(getDefaultPromptLibrary(), { name: "Transfert", prompt: "Réponds en une phrase." });
  const exported = buildPromptLibraryExport(created.library, { exportedAt: "2026-12-13T00:00:00.000Z" });
  const text = JSON.stringify(exported, null, 2);
  assert.match(text, /uncensored-ai-studio\.prompt-library/);
  const imported = parsePromptLibraryImport(text);
  assert.equal(imported.length, 5);
  assert.equal(imported.at(-1).name, "Transfert");

  const fresh = getDefaultPromptLibrary();
  const merged = mergePromptLibraries(fresh, imported);
  assert.equal(merged.added, 1);
  assert.equal(merged.library.length, 5);
  assert.equal(merged.library.filter((item) => item.name === "Transfert").length, 1);

  const again = mergePromptLibraries(merged.library, imported);
  assert.equal(again.added, 0);
  assert.equal(again.library.length, 5);
});

test("a malformed import file gives a clear error", async () => {
  const { parsePromptLibraryImport } = await libraryPromise;
  assert.throws(() => parsePromptLibraryImport("not json"), /valid JSON/i);
  assert.throws(() => parsePromptLibraryImport(JSON.stringify({ hello: "world" })), /no prompts list/i);
  assert.throws(
    () => parsePromptLibraryImport(JSON.stringify({ prompts: [{ name: "", prompt: "" }] })),
    /no usable instruction/i,
  );
});

test("the library survives a storage round trip", async () => {
  const { addPrompt, savePromptLibrary, loadPromptLibrary, getDefaultPromptLibrary } = await libraryPromise;
  const storage = memoryStorage();
  const created = addPrompt(getDefaultPromptLibrary(), { name: "Code Python", prompt: "Relis le Python." });
  savePromptLibrary(created.library, storage);
  const loaded = loadPromptLibrary(storage);
  assert.equal(loaded.length, 5);
  assert.equal(loaded.at(-1).name, "Code Python");
  assert.equal(loaded.at(-1).prompt, "Relis le Python.");
});
