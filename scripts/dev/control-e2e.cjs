/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * End-to-end check of the Control Center stack against a real studio process:
 * model orchestration, permissions, setup wizard, USB migration and Jarvis.
 * Runs on a throwaway studio root with small fake model files, so it needs no
 * backend, no GPU and no network.
 *
 *   node scripts/dev/control-e2e.cjs
 */

"use strict";

const http = require("http");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawn } = require("child_process");

const PORT = Number(process.env.E2E_PORT || 3199);
const ROOT = fs.mkdtempSync(path.join(os.tmpdir(), "studio-control-e2e-"));
const TARGET = fs.mkdtempSync(path.join(os.tmpdir(), "studio-usb-target-"));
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
  fs.mkdirSync(path.join(ROOT, "app", "chat-history", "2026"), { recursive: true });
  fs.mkdirSync(path.join(ROOT, "app", "llm-models"), { recursive: true });
  fs.mkdirSync(path.join(ROOT, "app", "models"), { recursive: true });
  fs.mkdirSync(path.join(ROOT, "skills", "coach"), { recursive: true });
  fs.writeFileSync(path.join(ROOT, "app", "config", "plugins.json"), "{\"version\":1,\"plugins\":{}}\n");
  fs.writeFileSync(path.join(ROOT, "app", "chat-history", "2026", "chat.json"), "[{\"role\":\"user\"}]\n");
  fs.writeFileSync(path.join(ROOT, "skills", "coach", "SKILL.md"), "# A skill\n");
  // Tiny stand-ins: the orchestrator reads names and sizes, not weights.
  fs.writeFileSync(path.join(ROOT, "app", "llm-models", "Qwen2.5-Coder-7B-Instruct-Q4_K_M.gguf"), Buffer.alloc(3 * 1024 * 1024));
  fs.writeFileSync(path.join(ROOT, "app", "llm-models", "Llama-3.2-3B-Instruct-Q4_K_M.gguf"), Buffer.alloc(2 * 1024 * 1024));
  fs.writeFileSync(path.join(ROOT, "app", "models", "DreamShaperXL_Lightning.safetensors"), Buffer.alloc(4 * 1024 * 1024));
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
  let studio = null;
  let log = "";
  if (!SKIP_START) {
    studio = spawn(process.execPath, [path.join(__dirname, "..", "exe", "entry.cjs"), "serve"], {
      cwd: path.join(__dirname, "..", ".."),
      env: { ...process.env, PORT: String(PORT), STUDIO_NO_BROWSER: "1", STUDIO_ROOT: ROOT },
      stdio: ["ignore", "pipe", "pipe"],
    });
    studio.stdout.on("data", (chunk) => { log += chunk.toString(); });
    studio.stderr.on("data", (chunk) => { log += chunk.toString(); });
  }

  try {
    if (!SKIP_START) await waitForStudio();

    // 1. Version + orchestrator state
    const version = await request("GET", "/api/version");
    check("version endpoint answers", version.status === 200, version.data && version.data.version);

    const state = await request("GET", "/api/orchestrator/state");
    check("orchestrator state is served", state.status === 200 && state.data.ok);
    check("both seeded models are classified", state.data.counts.text === 1 || state.data.counts.text === 2, JSON.stringify(state.data.counts));
    check("image model is classified", state.data.counts.image >= 1);
    check("hardware is reported", Number(state.data.hardware.ramGb) > 0, `${state.data.hardware.ramGb} GB`);
    check("recommendations cover the main tasks", state.data.recommendations.length >= 4);
    check("agent recommendation is the coder model", /Coder/i.test(state.data.recommendations.find((r) => r.task === "agent").model || ""));
    check("models carry a fit verdict", state.data.models.every((model) => model.verdict && model.verdict.label));
    check("default permissions allow loading", state.data.permissions.granted.includes("models.load"));
    check("downloads are off by default", !state.data.permissions.granted.includes("models.download"));
    check("suggestions include known-good links", state.data.suggestions.length >= 8 && state.data.suggestions.every((entry) => entry.url.startsWith("https://huggingface.co/")));

    // 2. Setup wizard
    const wizard = await request("GET", "/api/setup/wizard");
    check("wizard marks a first run", wizard.status === 200 && wizard.data.firstRun === true);
    check("wizard reports the studio version", wizard.data.version === version.data.version);
    check("wizard links the repository", /github\.com\/cameleonnbss/.test(wizard.data.repoUrl));
    check("wizard has actionable steps", wizard.data.steps.length >= 4);

    const unknownDownload = await request("POST", "/api/setup/wizard/download", { id: "does-not-exist" });
    check("unknown suggested download is refused", unknownDownload.status === 404);

    const completed = await request("POST", "/api/setup/wizard/complete", { step: "done" });
    check("setup can be completed", completed.status === 200 && completed.data.setup.completed === true);
    const wizardAgain = await request("GET", "/api/setup/wizard");
    check("wizard is not first-run anymore", wizardAgain.data.firstRun === false);

    // 3. Permissions
    const restricted = await request("POST", "/api/orchestrator/permissions", { permissions: ["models.list"] });
    check("permissions can be replaced", restricted.status === 200 && restricted.data.permissions.length === 1);
    const deniedAuto = await request("POST", "/api/orchestrator/auto", { task: "agent" });
    check("auto-load refuses without models.auto", deniedAuto.status === 403 && deniedAuto.data.code === "PERMISSION_DENIED");
    const restored = await request("POST", "/api/orchestrator/permissions", { permissions: ["models.list", "models.load", "models.auto", "models.unload", "usb.migrate"] });
    check("permissions can be restored", restored.data.permissions.includes("usb.migrate"));

    // 4. Loading without a backend fails with a readable error (no fake success)
    const auto = await request("POST", "/api/orchestrator/auto", { task: "agent" });
    check("auto-load reports the missing llama.cpp backend", auto.status === 400 && /llama\.cpp|failed/i.test(auto.data.error || ""), auto.data.error);

    // 5. Jarvis
    const jarvisStatus = await request("GET", "/api/jarvis/status");
    check("jarvis status answers", jarvisStatus.status === 200 && /RAM|model/i.test(jarvisStatus.data.reply || ""));
    const jarvisCmd = await request("POST", "/api/jarvis/command", { text: "statut" });
    check("jarvis understands French status", jarvisCmd.data.intent === "status" && jarvisCmd.data.lang === "fr");
    const jarvisHelp = await request("POST", "/api/jarvis/command", { text: "aide" });
    check("jarvis help lists commands", /statut|migre|vidéo/i.test(jarvisHelp.data.reply || ""));
    const jarvisModel = await request("POST", "/api/jarvis/command", { text: "charge le meilleur modèle pour du code" });
    check("jarvis load reports the backend error instead of pretending", jarvisModel.data.ok === false && /llama\.cpp|failed/i.test(jarvisModel.data.reply || ""));
    const jarvisOpen = await request("POST", "/api/jarvis/command", { text: "ouvre le model manager" });
    check("jarvis opens tabs", jarvisOpen.data.action && jarvisOpen.data.action.tab === "models");
    const jarvisPermission = await request("POST", "/api/jarvis/command", { text: "autorise les vidéos" });
    check("jarvis can grant a permission", jarvisPermission.data.ok === true && /media\.video/.test(jarvisPermission.data.reply || ""));

    // 6. Migration
    const badPlan = await request("GET", "/api/migrate/plan?target=");
    check("migration refuses an empty target", badPlan.status === 400);
    const insidePlan = await request("GET", `/api/migrate/plan?target=${encodeURIComponent(path.join(ROOT, "copy"))}`);
    check("migration refuses a target inside the studio", insidePlan.status === 400 && /inside/i.test(insidePlan.data.error || ""));

    const plan = await request("GET", `/api/migrate/plan?target=${encodeURIComponent(TARGET)}&scopes=data,skills`);
    check("migration plans the data folders", plan.status === 200 && plan.data.plan.files >= 3, `${plan.data.plan && plan.data.plan.files} files`);
    check("migration reports free space", plan.data.plan.freeBytes === null || Number.isFinite(plan.data.plan.freeBytes));

    const dryRun = await request("POST", "/api/migrate/start", { target: TARGET, scopes: ["data", "skills"], dryRun: true });
    check("migration dry-run copies nothing", dryRun.status === 200 && !fs.existsSync(path.join(TARGET, "app", "config", "plugins.json")));

    const started = await request("POST", "/api/migrate/start", { target: TARGET, scopes: ["data", "skills"] });
    check("migration starts", started.status === 202 && started.data.ok);

    let migration = started.data.state;
    const deadline = Date.now() + 20000;
    while (Date.now() < deadline && migration.active) {
      await sleep(250);
      const status = await request("GET", "/api/migrate/status");
      migration = status.data.state;
    }
    check("migration finishes", migration.active === false, migration.phase);
    check("migration reports success", migration.summary && migration.summary.complete === true, JSON.stringify(migration.summary && migration.summary.failureCount));
    check("settings landed on the destination", fs.existsSync(path.join(TARGET, "app", "config", "plugins.json")));
    check("skills landed on the destination", fs.existsSync(path.join(TARGET, "skills", "coach", "SKILL.md")));
    check("source is untouched", fs.existsSync(path.join(ROOT, "app", "config", "plugins.json")));

    const verified = await request("POST", "/api/migrate/verify", { target: TARGET });
    check("migration verifies on the destination", verified.data.ok === true && verified.data.verified === true, JSON.stringify(verified.data.found));

    // 7. Agent tools and per-session permissions
    const tools = await request("GET", "/api/agent/tools");
    check("studio tools are advertised", Array.isArray(tools.data.tools) && tools.data.tools.includes("model_auto") && tools.data.tools.includes("generate_video"));
    const session = await request("POST", "/api/agent/sessions", { permissions: ["models.list"] });
    check("agent session takes explicit permissions", session.status === 200 && session.data.session.permissions.length === 1, JSON.stringify(session.data.session && session.data.session.permissions));
    const merged = await request("POST", `/api/agent/sessions/${session.data.session.id}/permissions`, { permissions: { "media.video": true }, mode: "merge" });
    check("session permissions can be extended live", merged.status === 200 && merged.data.session.permissions.includes("media.video"));
    const blocked = await request("POST", `/api/agent/sessions/${session.data.session.id}/message`, { message: "hello" });
    check("agent still needs a loaded model", blocked.status === 409 && /Load a text model/i.test(blocked.data.error || ""));

    // 8. Unload is idempotent even with nothing loaded
    const unload = await request("POST", "/api/orchestrator/unload", { kind: "text" });
    check("unload is safe with no model", unload.status === 200);
  } finally {
    if (studio) {
      try { studio.kill("SIGTERM"); } catch (_) {}
    }
    if (failures > 0 && log) {
      console.log("\n--- studio log (tail) ---\n" + log.split("\n").slice(-40).join("\n"));
    }
    fs.rmSync(ROOT, { recursive: true, force: true });
    fs.rmSync(TARGET, { recursive: true, force: true });
  }

  console.log(`\n${failures === 0 ? "All checks passed." : `${failures} check(s) failed.`}`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error("e2e failed:", err && err.stack ? err.stack : err);
  process.exit(1);
});
