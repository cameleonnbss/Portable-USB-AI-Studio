/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * End-to-end check of the external plugin stack: load, scaffold from the API,
 * run with a payload, and report broken/duplicate manifests. Runs against a
 * throwaway studio root so it never touches your plugins/ folder.
 *
 *   node scripts/dev/plugins-e2e.cjs
 */

"use strict";

const http = require("http");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawn } = require("child_process");

const PORT = Number(process.env.E2E_PORT || 3197);
const ROOT = fs.mkdtempSync(path.join(os.tmpdir(), "studio-plugins-e2e-"));
const PLUGINS_DIR = path.join(ROOT, "plugins");

let failures = 0;
function check(label, condition, detail = "") {
  console.log(`${condition ? "PASS" : "FAIL"}  ${label}${detail ? ` — ${detail}` : ""}`);
  if (!condition) failures += 1;
}

function request(method, pathname, payload) {
  return new Promise((resolve, reject) => {
    const body = payload === undefined ? null : JSON.stringify(payload);
    const req = http.request({
      host: "127.0.0.1",
      port: PORT,
      path: pathname,
      method,
      timeout: 20000,
      headers: body ? { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(body) } : {},
    }, (res) => {
      let text = "";
      res.setEncoding("utf8");
      res.on("data", (chunk) => { text += chunk; });
      res.on("end", () => {
        let data = null;
        try { data = text ? JSON.parse(text) : null; } catch (_) {}
        resolve({ status: res.statusCode, data, text });
      });
    });
    req.on("timeout", () => req.destroy(new Error("request timed out")));
    req.on("error", reject);
    if (body) req.write(body);
    req.end();
  });
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForStudio() {
  const deadline = Date.now() + 20000;
  while (Date.now() < deadline) {
    try {
      const res = await request("GET", "/api/version");
      if (res.status === 200) return;
    } catch (_) {}
    await sleep(250);
  }
  throw new Error("the studio did not start");
}

async function main() {
  fs.mkdirSync(PLUGINS_DIR, { recursive: true });

  const studio = spawn(process.execPath, [path.join(__dirname, "..", "exe", "entry.cjs"), "serve"], {
    cwd: path.join(__dirname, "..", ".."),
    env: { ...process.env, PORT: String(PORT), STUDIO_NO_BROWSER: "1", STUDIO_ROOT: ROOT },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let log = "";
  studio.stdout.on("data", (chunk) => { log += chunk.toString(); });
  studio.stderr.on("data", (chunk) => { log += chunk.toString(); });

  try {
    await waitForStudio();

    const empty = await request("GET", "/api/plugins");
    check("plugin list loads", empty.status === 200 && Array.isArray(empty.data?.errors), `errors=${JSON.stringify(empty.data?.errors)}`);

    const created = await request("POST", "/api/plugins/scaffold", { key: "hello-check", label: "Hello Check", description: "E2E plugin" });
    check("scaffold creates a plugin", created.status === 200 && created.data?.created?.folder === "hello-check");
    check("scaffold writes three files",
      ["plugin.json", "run.cjs", "README.md"].every((file) => fs.existsSync(path.join(PLUGINS_DIR, "hello-check", file))));

    const listed = await request("GET", "/api/plugins");
    const plugin = listed.data?.plugins?.["hello-check"];
    check("new plugin is listed with its script", plugin?.hasScript === true && plugin?.label === "Hello Check");

    const run = await request("POST", "/api/plugins/hello-check/run", { x: 42 });
    check("plugin runs with a JSON payload", run.status === 200 && run.data?.result?.received?.x === 42,
      JSON.stringify(run.data?.result || run.data?.error));

    const duplicated = await request("POST", "/api/plugins/scaffold", { key: "hello-check" });
    check("scaffold refuses to overwrite", duplicated.status === 400 && /already exists/.test(duplicated.data?.error || ""));

    const invalid = await request("POST", "/api/plugins/scaffold", { key: "!!" });
    check("scaffold validates the key", invalid.status === 400 && /2–41 characters/.test(invalid.data?.error || ""));

    // Broken folders must be reported, not silently ignored.
    fs.mkdirSync(path.join(PLUGINS_DIR, "broken-json"), { recursive: true });
    fs.writeFileSync(path.join(PLUGINS_DIR, "broken-json", "plugin.json"), "{oops");
    fs.mkdirSync(path.join(PLUGINS_DIR, "no-manifest"), { recursive: true });
    const withErrors = await request("GET", "/api/plugins");
    const messages = (withErrors.data?.errors || []).map((entry) => `${entry.folder}: ${entry.error}`).join(" | ");
    check("broken manifests are reported", (withErrors.data?.errors || []).length === 2, messages);
    check("broken plugin is not listed", withErrors.data?.plugins?.["broken-json"] === undefined);

    // A duplicate key must not shadow the original.
    fs.mkdirSync(path.join(PLUGINS_DIR, "hello-copy"), { recursive: true });
    fs.writeFileSync(path.join(PLUGINS_DIR, "hello-copy", "plugin.json"), JSON.stringify({ key: "hello-check", label: "Copy" }));
    const duplicateKey = await request("GET", "/api/plugins");
    check("duplicate keys are reported",
      (duplicateKey.data?.errors || []).some((entry) => /duplicate plugin key/.test(entry.error)),
      JSON.stringify(duplicateKey.data?.errors?.map((entry) => entry.error)));
    check("the original plugin keeps the key", duplicateKey.data?.plugins?.["hello-check"]?.folder === "hello-check");

    const saved = await request("POST", "/api/plugins", { plugins: { "hello-check": { enabled: false } } });
    check("toggles persist", saved.status === 200 && saved.data?.plugins?.["hello-check"]?.enabled === false);

    console.log(failures === 0 ? "\nAll plugin checks passed." : `\n${failures} plugin check(s) failed.`);
    studio.kill("SIGKILL");
    process.exit(failures === 0 ? 0 : 1);
  } catch (err) {
    console.error(`Plugin e2e error: ${err.message}`);
    console.error(log.split("\n").slice(-20).join("\n"));
    try { studio.kill("SIGKILL"); } catch (_) {}
    process.exit(1);
  }
}

main();
