/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.resolve(__dirname, "..", "..");
const read = (relativePath) => fs.readFileSync(path.join(root, relativePath), "utf8");

test("the packaged server keeps data next to the executable and the UI inside it", () => {
  const server = read("scripts/server/serve.cjs");

  assert.match(server, /const IS_PACKAGED = Boolean\(process\.pkg\);/, "the server must detect packaged mode");
  assert.match(
    server,
    /ROOT = process\.env\.STUDIO_ROOT[\s\S]*path\.dirname\(process\.execPath\)[\s\S]*path\.join\(__dirname, "\.\.", "\.\."\)/,
    "ROOT must prefer STUDIO_ROOT, then the executable folder, then the project root",
  );
  assert.match(
    server,
    /const DIST = IS_PACKAGED[\s\S]*path\.join\(__dirname, "\.\.", "\.\.", "app", "dist"\)[\s\S]*path\.join\(ROOT, "app", "dist"\)/,
    "DIST must be read from the snapshot when packaged",
  );
});

test("the launcher hands a writable data root and a free port to the server", () => {
  const entry = read("scripts/exe/entry.cjs");

  assert.match(entry, /process\.env\.STUDIO_ROOT = dataRoot/, "the launcher must export STUDIO_ROOT");
  assert.match(entry, /process\.env\.PORT = String\(port\)/, "the launcher must export the chosen port");
  assert.match(entry, /require\("\.\.\/server\/serve\.cjs"\)/, "the launcher must start the real server");
  assert.match(entry, /isStudioRunning\(preferred\)/, "a second launch must reuse the running studio");
  assert.match(entry, /--no-browser/, "headless start must stay available");

  const runtime = read("scripts/exe/runtime.cjs");
  assert.match(runtime, /function canWrite\(directory\)/, "a read-only check must exist");
  assert.match(runtime, /function appDataRoot\(platform/, "a read-only folder must have an app-data fallback");
  assert.match(runtime, /packaged \? path\.dirname\(execPath\) : path\.join\(__dirname, "\.\.", "\.\."\)/, "source runs must use the project folder");
});

test("a bundle update restarts the launcher instead of serving stale modules", () => {
  const entry = read("scripts/exe/entry.cjs");

  assert.match(entry, /spawn\(process\.execPath, \[__filename, \.\.\.argv\]/, "the launcher must re-exec after copying new files");
  assert.match(entry, /Restarting with the updated files/, "the restart must be visible in the console");
  assert.match(entry, /STUDIO_UPDATED_AT/, "the restart must be marked so it cannot loop");
  assert.match(entry, /EPIPE/, "piping the CLI into head must not crash");
});

test("the pkg manifest embeds the launcher and the built frontend", () => {
  const manifest = JSON.parse(read("package.json"));

  assert.equal(manifest.bin, "scripts/exe/entry.cjs");
  assert.ok(Array.isArray(manifest.pkg.assets), "pkg.assets must be present");
  assert.ok(manifest.pkg.assets.includes("app/dist/**/*"), "the built frontend must be embedded");
  assert.ok(
    !(manifest.pkg.scripts || []).some((pattern) => pattern.endsWith(".cjs")),
    "pkg.scripts must only list JavaScript, otherwise pkg warns and may skip the entry",
  );
});

test("the build script validates every executable it produces", () => {
  const script = read("scripts/build-exe.cjs");

  assert.match(script, /PortableAIStudio-\$\{target\}/, "outputs must be named per target");
  assert.match(script, /magic: "MZ"/, "Windows artifacts must be checked for a PE header");
  assert.match(script, /magic: "\\u007fELF"/, "Linux artifacts must be checked for an ELF header");
  assert.match(script, /5 \* 1024 \* 1024/, "a suspiciously small artifact must be rejected");
  assert.match(script, /--skip-build/, "the frontend build must be skippable");
});
