/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * End-to-end check of the v1.21 media stack against a real studio process:
 * local video model catalog, sound design, generated soundtracks, ffmpeg
 * detection, detected CLI coding agents with a live terminal session, system
 * actions and installable plugins. Runs on a throwaway studio root with a fake
 * `codex` CLI on PATH, so it needs no GPU, no model and no network.
 *
 *   node scripts/dev/media-e2e.cjs
 */

"use strict";

const http = require("http");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawn } = require("child_process");

const PORT = Number(process.env.E2E_PORT || 3204);
const ROOT = fs.mkdtempSync(path.join(os.tmpdir(), "studio-media-e2e-"));
const FAKE_BIN = fs.mkdtempSync(path.join(os.tmpdir(), "studio-fake-cli-"));
const SKIP_START = process.env.E2E_NO_SPAWN === "1";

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
      timeout: 30000,
      headers: body ? { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(body) } : {},
    }, (res) => {
      const chunks = [];
      res.on("data", (chunk) => chunks.push(chunk));
      res.on("end", () => {
        const raw = Buffer.concat(chunks);
        let data = null;
        try { data = JSON.parse(raw.toString("utf8")); } catch (_) {}
        resolve({ status: res.statusCode, data, raw, headers: res.headers });
      });
    });
    req.on("timeout", () => req.destroy(new Error("request timed out")));
    req.on("error", reject);
    if (body) req.write(body);
    req.end();
  });
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function seedStudio() {
  fs.mkdirSync(path.join(ROOT, "app", "config"), { recursive: true });
  fs.mkdirSync(path.join(ROOT, "app", "videos"), { recursive: true });
  fs.mkdirSync(path.join(ROOT, "app", "video-models"), { recursive: true });
  fs.mkdirSync(path.join(ROOT, "plugins", "echo-e2e"), { recursive: true });
  fs.writeFileSync(path.join(ROOT, "app", "config", "plugins.json"), "{\"version\":1,\"plugins\":{}}\n");
  fs.writeFileSync(
    path.join(ROOT, "plugins", "echo-e2e", "plugin.json"),
    JSON.stringify({
      key: "echo-e2e",
      label: "Echo E2E",
      description: "Echoes the payload back.",
      version: "1.0.0",
      enabledByDefault: true,
      actions: [{ id: "shout", label: "Shout", description: "Uppercase the message." }],
    }, null, 2),
  );
  fs.writeFileSync(
    path.join(ROOT, "plugins", "echo-e2e", "run.cjs"),
    "const payload = JSON.parse(process.argv[2] || '{}');\nconsole.log(JSON.stringify({ ok: true, loud: String(payload.message || '').toUpperCase(), action: process.env.STUDIO_PLUGIN_ACTION }));\n",
  );
}

function seedFakeAgent() {
  const script = path.join(FAKE_BIN, "codex");
  fs.writeFileSync(script, "#!/bin/sh\necho \"fake-codex-ready\"\nwhile IFS= read -r line; do echo \"echo:$line\"; done\n", "utf8");
  fs.chmodSync(script, 0o755);
}

async function waitForStudio() {
  const deadline = Date.now() + 30000;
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
  seedStudio();
  seedFakeAgent();
  let studio = null;
  let log = "";
  if (!SKIP_START) {
    studio = spawn(process.execPath, [path.join(__dirname, "..", "exe", "entry.cjs"), "serve"], {
      cwd: path.join(__dirname, "..", ".."),
      env: { ...process.env, PORT: String(PORT), STUDIO_NO_BROWSER: "1", STUDIO_ROOT: ROOT, PATH: `${FAKE_BIN}${path.delimiter}${process.env.PATH}` },
      stdio: ["ignore", "pipe", "pipe"],
    });
    studio.stdout.on("data", (chunk) => { log += chunk.toString(); });
    studio.stderr.on("data", (chunk) => { log += chunk.toString(); });
  }

  try {
    if (!SKIP_START) await waitForStudio();

    // 1. Video catalog
    const catalog = await request("GET", "/api/video/catalog");
    check("video catalog answers", catalog.status === 200 && catalog.data.ok);
    const models = catalog.data.models || [];
    check("real local video models are listed", models.filter((model) => model.local).length >= 10, `${models.length} total`);
    check("hosted models are marked as API", models.some((model) => model.provider === "minimax"));
    check("every model carries a fit verdict", models.every((model) => model.fit && model.fit.verdict), "");
    check("recommendation points at a real model", typeof catalog.data.recommendation === "string" && catalog.data.recommendation.length > 0);
    check("hardware is reported", Number(catalog.data.hardware.ramGb) > 0);
    check("ffmpeg state is reported", typeof catalog.data.ffmpeg?.available === "boolean");
    check("soundtrack styles are listed", (catalog.data.soundtrackStyles || []).length >= 6);
    check("sound effects are listed", (catalog.data.soundEffects || []).length >= 20);

    // 2. Video backend probe (torch/diffusers may be absent — the answer must be honest)
    const backend = await request("GET", "/api/video/backend");
    check("backend probe answers", backend.status === 200 && backend.data.ok);
    check("backend reports python", typeof backend.data.backend?.python === "string");
    check("backend explains what is missing", backend.data.backend?.ok === true || (backend.data.backend?.hint || "").length > 10);

    // 3. Sound effects
    const effects = await request("GET", "/api/sound/effects");
    check("sound effect bank is served", effects.status === 200 && effects.data.effects.length >= 20);
    const whoosh = await request("POST", "/api/sound/design", { id: "whoosh" });
    check("an effect renders", whoosh.status === 200 && whoosh.data.effect?.url, whoosh.data.error || "");
    if (whoosh.data?.effect?.url) {
      const file = await request("GET", whoosh.data.effect.url);
      check("the effect is a real WAV", file.status === 200 && file.raw.slice(0, 4).toString("ascii") === "RIFF", `${file.raw.length} bytes`);
    }
    const unknownEffect = await request("POST", "/api/sound/design", { id: "nope" });
    check("an unknown effect is refused", unknownEffect.status === 400 && /Unknown sound effect/.test(unknownEffect.data.error || ""));

    // 4. Generated soundtrack
    const bed = await request("POST", "/api/video/soundtrack", { style: "epic", seconds: 2 });
    check("a soundtrack renders", bed.status === 200 && bed.data.audio?.url, bed.data.error || "");
    if (bed.data?.audio?.url) {
      const file = await request("GET", bed.data.audio.url);
      check("the soundtrack is a stereo WAV", file.raw.slice(0, 4).toString("ascii") === "RIFF" && file.raw.readUInt16LE(22) === 2, `${file.raw.length} bytes`);
    }

    // 5. CLI agents: the fake codex on PATH must be detected
    const agents = await request("GET", "/api/cli-agents");
    check("agent scan answers", agents.status === 200 && agents.data.ok);
    check("the agent catalog is complete", (agents.data.agents || []).length >= 10);
    const codex = (agents.data.agents || []).find((agent) => agent.id === "codex");
    check("the installed fake codex is detected", codex?.installed === true, codex?.path || "not found");
    check("an uninstalled agent is reported as such", (agents.data.agents || []).some((agent) => !agent.installed));

    const opened = await request("POST", "/api/cli-agents/codex/terminal", { prompt: "" });
    check("a terminal session opens", opened.status === 200 && opened.data.session?.id, opened.data.error || "");
    const sessionId = opened.data?.session?.id;
    if (sessionId) {
      let output = "";
      let cursor = 0;
      let status = "running";
      for (let i = 0; i < 25 && !output.includes("fake-codex-ready"); i++) {
        await sleep(400);
        const poll = await request("GET", `/api/cli-agents/sessions/${sessionId}?offset=${cursor}`);
        if (poll.status !== 200) break;
        output += poll.data.chunk || "";
        cursor = poll.data.cursor;
        status = poll.data.status;
      }
      check("the agent terminal streams its output", output.includes("fake-codex-ready"), output.slice(0, 120).replace(/\n/g, " "));

      const sent = await request("POST", `/api/cli-agents/sessions/${sessionId}/input`, { data: "ping\n" });
      check("input is forwarded", sent.status === 200);
      for (let i = 0; i < 15 && !output.includes("echo:ping"); i++) {
        await sleep(400);
        const poll = await request("GET", `/api/cli-agents/sessions/${sessionId}?offset=${cursor}`);
        if (poll.status !== 200) break;
        output += poll.data.chunk || "";
        cursor = poll.data.cursor;
      }
      check("the agent answers what was typed", output.includes("echo:ping"), output.slice(-160).replace(/\n/g, " "));

      const killed = await request("POST", `/api/cli-agents/sessions/${sessionId}/kill`);
      check("the terminal can be killed", killed.status === 200 && killed.data.ok === true);
    }
    const missingAgent = await request("POST", "/api/cli-agents/not-an-agent/terminal", {});
    check("unknown agents are refused", missingAgent.status === 404);

    // 6. Plugins: declared action runs with a JSON payload
    const plugins = await request("GET", "/api/plugins");
    const echo = plugins.data?.plugins?.["echo-e2e"];
    check("the external plugin is loaded", Boolean(echo), plugins.data?.errors?.map((entry) => entry.error).join("; ") || "");
    check("the plugin exposes its declared action", (echo?.actions || []).some((action) => action.id === "shout"));
    const action = await request("POST", "/api/plugins/echo-e2e/actions/shout/run", { payload: { message: "hello" } });
    check("the plugin action runs", action.status === 200 && action.data.ok === true, action.data.error || "");
    check("the plugin receives the payload", action.data?.json?.loud === "HELLO", JSON.stringify(action.data?.json || {}));
    check("the action name reaches the plugin", action.data?.json?.action === "shout");
    const badInstall = await request("POST", "/api/plugins/install", { source: "https://example.com/plugin.zip" });
    check("archive installs are refused with a reason", badInstall.status === 400 && /git URL|unzip/.test(badInstall.data.error || ""));

    // 7. System actions on the real computer
    const system = await request("GET", "/api/system/info");
    check("system info answers", system.status === 200 && system.data.ok);
    check("home folder is reported", typeof system.data.home === "string" && system.data.home.length > 0);
    check("the studio root matches the test root", path.resolve(system.data.root) === path.resolve(ROOT));
    check("ffmpeg and python are reported", typeof system.data.ffmpeg?.available === "boolean" && typeof system.data.python?.path === "string");
    const missingFolder = await request("POST", "/api/system/open", { target: "folder", value: path.join(ROOT, "does-not-exist") });
    check("opening a missing folder fails cleanly", missingFolder.status === 400);
    const badUrl = await request("POST", "/api/system/open", { target: "url", value: "javascript:alert(1)" });
    check("non-http URLs are refused", badUrl.status === 400);

    // 8. Error paths that must never fake success
    const unknownModel = await request("POST", "/api/video/models/download", { id: "not-a-model" });
    check("unknown model downloads are refused", unknownModel.status === 400);
    const notDownloaded = await request("POST", "/api/video/generate", { provider: "local-model", modelId: "wan22-ti2v-5b", prompt: "a cat", duration: 2 });
    check("local video explains missing weights", notDownloaded.status === 500 && /not downloaded/.test(notDownloaded.data.error || ""), notDownloaded.data.error || "");
    const badRender = await request("POST", "/api/video/render", { framesDir: "../../etc", fps: 16 });
    check("renders outside app/videos are refused", badRender.status === 400);
  } finally {
    if (studio) {
      try { studio.kill("SIGTERM"); } catch (_) {}
    }
    if (failures > 0 && log) {
      console.log("\n--- studio log tail ---");
      console.log(log.slice(-2500));
    }
    for (const folder of [ROOT, FAKE_BIN]) {
      try { fs.rmSync(folder, { recursive: true, force: true }); } catch (_) {}
    }
  }

  console.log(`\n${failures === 0 ? "All media checks passed." : `${failures} media check(s) failed.`}`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error("media e2e failed:", err);
  process.exit(1);
});
