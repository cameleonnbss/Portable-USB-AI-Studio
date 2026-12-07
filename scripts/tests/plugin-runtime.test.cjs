/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");

const runtime = require("../server/plugin-runtime.cjs");

test("git, npm and local sources are recognised", () => {
  const git = runtime.parsePluginSource("https://github.com/camzzz/studio-plugin");
  assert.equal(git.kind, "git");
  assert.equal(git.url, "https://github.com/camzzz/studio-plugin.git");
  assert.equal(git.slug, "studio-plugin");

  const branch = runtime.parsePluginSource("https://github.com/user/repo/tree/dev");
  assert.equal(branch.kind, "git");
  assert.equal(branch.url, "https://github.com/user/repo.git");

  const npm = runtime.parsePluginSource("npm:@scope/my-plugin");
  assert.equal(npm.kind, "npm");
  assert.equal(npm.package, "@scope/my-plugin");
  assert.equal(npm.slug, "my-plugin");

  const ssh = runtime.parsePluginSource("git@github.com:user/thing.git");
  assert.equal(ssh.kind, "git");
  assert.equal(ssh.slug, "thing");

  assert.equal(runtime.parsePluginSource("./plugins/local").kind, "local");
  assert.equal(runtime.parsePluginSource("https://x.club/p.zip").kind, "unsupported");
  assert.equal(runtime.parsePluginSource("").kind, "unsupported");
});

test("install plans clone into plugins/<slug> without executing anything", () => {
  const plan = runtime.planPluginInstall("https://github.com/user/cool-plugin", { pluginsDir: "/studio/plugins" });
  assert.equal(plan.ok, true);
  assert.equal(plan.target, "/studio/plugins/cool-plugin");
  assert.equal(plan.steps.length, 1);
  assert.equal(plan.steps[0].command, "git");
  assert.deepEqual(plan.steps[0].args.slice(0, 3), ["clone", "--depth", "1"]);
  assert.equal(plan.notes.length, 1);

  const npmPlan = runtime.planPluginInstall("npm:studio-weather", { pluginsDir: "/studio/plugins" });
  assert.equal(npmPlan.ok, true);
  assert.equal(npmPlan.steps[0].command, "npm");
  assert.ok(npmPlan.steps[0].args.includes("--prefix"));

  assert.equal(runtime.planPluginInstall("https://x.club/a.zip").ok, false);
});

test("manifest actions are normalised, with a default run action", () => {
  const actions = runtime.readPluginActions({
    actions: ["Ping", { id: "fetch", label: "Fetch URL", command: "python3", args: ["fetch.py"] }],
  });
  assert.equal(actions.length, 2);
  assert.equal(actions[0].id, "ping");
  assert.equal(actions[1].command, "python3");
  assert.deepEqual(actions[1].args, ["fetch.py"]);

  const fallback = runtime.readPluginActions({ description: "does things" });
  assert.deepEqual(fallback.map((action) => action.id), ["run"]);
  assert.equal(runtime.readPluginActions({ actions: [] }).length, 1);
});

test("plugin entry points cannot escape the plugin folder", () => {
  assert.equal(runtime.pluginEntry("/studio/plugins/x", { script: "run.cjs" }), path.resolve("/studio/plugins/x/run.cjs"));
  assert.throws(() => runtime.pluginEntry("/studio/plugins/x", { script: "../../evil.cjs" }), /inside its own folder/);
});

test("running an action executes it with a JSON payload and parses JSON", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "studio-plugin-"));
  fs.writeFileSync(path.join(dir, "plugin.json"), JSON.stringify({ key: "echo", script: "run.cjs" }));
  fs.writeFileSync(
    path.join(dir, "run.cjs"),
    "const payload = JSON.parse(process.argv[2] || '{}');\nconsole.log(JSON.stringify({ ok: true, got: payload.value }));\n",
  );
  const result = await runtime.runPluginAction({ dir, manifest: { script: "run.cjs" }, action: { id: "run" }, payload: { value: 42 } });
  assert.equal(result.ok, true);
  assert.equal(result.json.ok, true);
  assert.equal(result.json.got, 42);
  assert.equal(result.action, "run");

  const failing = fs.mkdtempSync(path.join(os.tmpdir(), "studio-plugin-fail-"));
  fs.writeFileSync(path.join(failing, "plugin.json"), "{}");
  fs.writeFileSync(path.join(failing, "run.cjs"), "process.exit(3);\n");
  const bad = await runtime.runPluginAction({ dir: failing, action: {}, payload: {} });
  assert.equal(bad.ok, false);
  assert.equal(bad.exitCode, 3);
});

test("actions are only listed for enabled plugins", () => {
  const described = runtime.describePluginActions({
    weather: { label: "Weather", enabled: true, actions: [{ id: "forecast", label: "Forecast" }] },
    hidden: { label: "Hidden", enabled: false, actions: [{ id: "x" }] },
  });
  assert.equal(described.length, 1);
  assert.equal(described[0].name, "plugin_weather_forecast");
  assert.match(described[0].description, /Weather/);
});
