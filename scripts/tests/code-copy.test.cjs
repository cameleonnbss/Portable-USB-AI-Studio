/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * The code block button must copy the exact text, not a trimmed or escaped
 * version. A simulated clipboard and a simulated old browser prove both paths.
 */

const assert = require("node:assert/strict");
const test = require("node:test");

const load = () => import("../../app/frontend/src/utils/clipboard.mjs");

const exact = "const a = 1;\n  const b = 2;\n\n// don't trim\n";

test("copyText writes the exact code, with indentation, blank lines and quotes", async () => {
  const { copyText } = await load();
  let written = null;
  const clipboard = { writeText: async (value) => { written = value; } };
  const ok = await copyText(exact, { clipboard });
  assert.equal(ok, true);
  assert.equal(written, exact);
  assert.equal(written.includes("  const b"), true);
  assert.equal(written.endsWith("\n"), true);
});

test("copyText falls back to the old textarea path when the clipboard refuses", async () => {
  const { copyText } = await load();
  let copied = null;
  const area = {
    value: "",
    style: {},
    setAttribute() {},
    select() {},
    setSelectionRange() {},
    remove() {},
  };
  const doc = {
    createElement: () => area,
    body: { appendChild() {} },
    execCommand: (command) => { copied = area.value; return command === "copy"; },
  };
  const clipboard = { writeText: async () => { throw new Error("denied"); } };
  const ok = await copyText(exact, { clipboard, doc });
  assert.equal(ok, true);
  assert.equal(copied, exact);
});
