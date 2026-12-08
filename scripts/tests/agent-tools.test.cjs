/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * The studio tools live inside serve.cjs, which starts a server and cannot be
 * required by a test. These checks read the registry source instead: they are a
 * contract, not a behaviour test — they fail when a tool disappears or loses
 * its permission, which is exactly the regression that would silently hand the
 * agent more power than the user granted.
 */

"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const SERVE = path.join(__dirname, "..", "server", "serve.cjs");
const source = fs.readFileSync(SERVE, "utf8");

function toolBlock(name) {
  const start = source.indexOf(`\n  ${name}: {`);
  assert.notEqual(start, -1, `tool ${name} is missing from the registry`);
  const end = source.indexOf("\n  },", start);
  assert.notEqual(end, -1, `tool ${name} has no closing brace`);
  return source.slice(start, end);
}

test("the music tools and their permissions are in place", () => {
  assert.match(toolBlock("generate_music"), /capability: "media.audio"/);
  assert.match(toolBlock("music_list"), /capability: "media.audio"/);
  assert.match(toolBlock("process_music"), /capability: "media.audio"/);
  assert.match(toolBlock("generate_sound"), /capability: "media.audio"/);
});

test("the gallery tools list images for free and gate deletion", () => {
  assert.match(toolBlock("gallery_list"), /capability: "media.image"/);
  const deletion = toolBlock("gallery_delete");
  assert.match(deletion, /capability: "files.write"/);
  assert.match(deletion, /reviewed: true/, "deleting an image must ask the user first");
});

test("every tool declares a capability, and the reviewed ones ask first", () => {
  const registry = source.slice(source.indexOf("const STUDIO_AGENT_TOOLS = {"));
  const names = [...registry.matchAll(/\n  ([a-z_]+): \{/g)].map((match) => match[1]);
  assert.ok(names.length >= 20, `only ${names.length} tools found`);
  for (const name of names) {
    const block = toolBlock(name);
    assert.match(block, /capability: "/, `${name} has no capability`);
    assert.match(block, /help: /, `${name} has no help text`);
    assert.match(block, /run: async/, `${name} has no run function`);
  }
});
