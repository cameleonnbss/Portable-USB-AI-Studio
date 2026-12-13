/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * The release ships the same launcher on Windows, Linux and macOS. Windows cmd
 * reads labels and `goto` reliably only with CRLF line endings, so the .cmd and
 * .bat files must keep them. The POSIX launcher is executed here for real.
 * macOS cannot be executed on this Linux runner: the release notes say so.
 */

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const test = require("node:test");

const root = path.resolve(__dirname, "..", "..");
const read = (relativePath) => fs.readFileSync(path.join(root, relativePath));
const text = (relativePath) => read(relativePath).toString("utf8");
const { VERSION } = require("../version.cjs");

test("studio.cmd keeps its Windows behaviour: CRLF, Node check, quoted launcher, exit code", () => {
  const raw = read("studio.cmd");
  const body = raw.toString("utf8");

  assert.ok(raw.includes(Buffer.from([13, 10])), "studio.cmd must use CRLF line endings");
  const withoutCrlf = Buffer.from(raw.toString("latin1").replace(/\r\n/g, ""), "latin1");
  assert.equal(withoutCrlf.includes(Buffer.from([13])), false, "no lone CR");
  assert.equal(withoutCrlf.includes(Buffer.from([10])), false, "no lone LF: cmd labels need CRLF");
  assert.match(body, /setlocal/);
  assert.match(body, /where node >nul 2>nul/, "the launcher must detect a missing Node.js");
  assert.match(body, /exit \/b 127/, "a missing Node.js keeps the documented exit code 127");
  assert.match(body, /node "%DIR%scripts\\exe\\entry\.cjs" %\*/, "the path with spaces must stay quoted");
  assert.match(body, /exit \/b %errorlevel%/, "the server exit code must reach the caller");
});

test("windows.bat also uses CRLF, and git checks the endings out the same way", () => {
  const raw = read("windows.bat");
  assert.ok(raw.includes(Buffer.from([13, 10])), "windows.bat must use CRLF line endings");
  const attributes = text(".gitattributes");
  assert.match(attributes, /^\*\.cmd text eol=crlf$/m);
  assert.match(attributes, /^\*\.bat text eol=crlf$/m);
  assert.match(attributes, /^\*\.sh text eol=lf$/m);
  assert.match(attributes, /^studio text eol=lf$/m);
});

test("the POSIX launcher runs the CLI for real on this machine", () => {
  const studio = path.join(root, "studio");
  const mode = fs.statSync(studio).mode;
  assert.ok(mode & 0o111, "studio must stay executable");

  const version = spawnSync(studio, ["version"], { cwd: root, encoding: "utf8", timeout: 20000 });
  assert.equal(version.status, 0, version.stderr);
  assert.match(version.stdout, new RegExp(`Portable AI Studio ${VERSION.replace(/\./g, "\\.")}`));
  assert.match(version.stdout, /linux-x64/);

  const where = spawnSync(studio, ["where", "--json"], { cwd: root, encoding: "utf8", timeout: 20000 });
  assert.equal(where.status, 0, where.stderr);
  const payload = JSON.parse(where.stdout);
  assert.equal(payload.packaged, false);
  assert.equal(fs.realpathSync(payload.root), fs.realpathSync(root));

  // `help` must answer without opening a port or a browser.
  const help = spawnSync(studio, ["help"], { cwd: root, encoding: "utf8", timeout: 20000 });
  assert.equal(help.status, 0, help.stderr);
  assert.match(help.stdout, /Usage:/);
  assert.match(help.stdout, /serve/);
});
