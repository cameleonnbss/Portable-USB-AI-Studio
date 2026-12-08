/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * End-to-end check of the local video path that does not need a GPU:
 * the catalog and hardware fit, the torch/diffusers probe, the one-click
 * backend state, a real Hugging Face download with progress, cancelling it
 * (partial files must disappear), and the honest error when the weights are
 * missing. Network failures downgrade the download checks to SKIP, so this can
 * run anywhere.
 *
 *   node scripts/dev/video-local-e2e.cjs
 *   E2E_PORT=3210 E2E_NO_SPAWN=1 node scripts/dev/video-local-e2e.cjs
 */

"use strict";

const http = require("http");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawn } = require("child_process");

const PORT = Number(process.env.E2E_PORT || 3209);
const ROOT = process.env.E2E_ROOT || fs.mkdtempSync(path.join(os.tmpdir(), "studio-local-video-e2e-"));
const SKIP_START = process.env.E2E_NO_SPAWN === "1";

let failures = 0;
let skipped = 0;
function check(label, condition, detail = "") {
  console.log(`${condition ? "PASS" : "FAIL"}  ${label}${detail ? ` — ${detail}` : ""}`);
  if (!condition) failures += 1;
}
function skip(label, detail = "") {
  skipped += 1;
  console.log(`SKIP  ${label}${detail ? ` — ${detail}` : ""}`);
}

function request(method, pathname, payload) {
  return new Promise((resolve, reject) => {
    const body = payload === undefined ? null : JSON.stringify(payload);
    const req = http.request({
      host: "127.0.0.1",
      port: PORT,
      path: pathname,
      method,
      timeout: 60000,
      headers: body ? { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(body) } : {},
    }, (res) => {
      const chunks = [];
      res.on("data", (chunk) => chunks.push(chunk));
      res.on("end", () => {
        const raw = Buffer.concat(chunks);
        let data = null;
        try { data = JSON.parse(raw.toString("utf8")); } catch (_) {}
        resolve({ status: res.statusCode, data, raw });
      });
    });
    req.on("timeout", () => req.destroy(new Error("request timed out")));
    req.on("error", reject);
    if (body) req.write(body);
    req.end();
  });
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitForStudio() {
  const deadline = Date.now() + 45000;
  while (Date.now() < deadline) {
    try {
      const res = await request("GET", "/api/version");
      if (res.status === 200) return;
    } catch (_) {}
    await sleep(250);
  }
  throw new Error("the studio did not start");
}

function listFiles(dir) {
  if (!fs.existsSync(dir)) return [];
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listFiles(full));
    else out.push(full);
  }
  return out;
}

async function main() {
  fs.mkdirSync(path.join(ROOT, "app", "config"), { recursive: true });
  fs.writeFileSync(path.join(ROOT, "app", "config", "plugins.json"), "{\"version\":1,\"plugins\":{}}\n");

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

    // ── Catalog ────────────────────────────────────────────────────────────
    const catalog = await request("GET", "/api/video/catalog");
    const models = catalog.data?.models || [];
    const local = models.filter((model) => model.local);
    check("the catalog lists local video models", local.length >= 8, `${local.length} local`);
    check("hosted APIs are listed too", models.some((model) => !model.local));
    check("every model carries a hardware verdict", models.every((model) => model.fit?.verdict), "");
    check("every local model says what it needs", local.every((model) => model.sizeGb > 0 && model.vramGb > 0));
    check("a recommendation is picked for this machine", Boolean(catalog.data?.recommendation), catalog.data?.recommendation || "");
    check("the motion scenes are still listed", (catalog.data?.motionScenes || []).length >= 10);
    check("the ffmpeg probe is reported", typeof catalog.data?.ffmpeg?.available === "boolean", catalog.data?.ffmpeg?.version || "");
    const noGpu = catalog.data?.hardware?.vramGb === 0;
    if (noGpu) {
      check("without a GPU the models are honestly marked cpu-only", local.every((model) => model.fit.verdict === "cpu-only"));
    }

    // ── Backend probe ──────────────────────────────────────────────────────
    const backend = await request("GET", "/api/video/backend?refresh=1");
    const probe = backend.data?.backend || {};
    check("the backend probe answers", backend.status === 200 && typeof probe.ok === "boolean");
    check("the probe names Python", Boolean(probe.python), probe.python || "");
    if (probe.ok) {
      check("torch is reported when the backend is ready", Boolean(probe.torch), probe.torch || "");
      check("diffusers is reported when the backend is ready", Boolean(probe.diffusers), probe.diffusers || "");
      check("at least one video pipeline imports", Object.values(probe.pipelines || {}).some(Boolean), Object.keys(probe.pipelines || {}).join(","));
    } else {
      check("a missing backend comes with an install hint", /install|pip/i.test(probe.hint || ""), probe.hint || "");
      check("the missing packages are named", Array.isArray(probe.missing) && probe.missing.length > 0, (probe.missing || []).join(","));
    }
    const installState = await request("GET", "/api/video/backend/install");
    check("the installer state endpoint answers", installState.status === 200 && installState.data?.ok === true, installState.data?.install?.status || "idle");

    // ── Error paths ────────────────────────────────────────────────────────
    const unknown = await request("POST", "/api/video/models/download", { id: "not-a-model" });
    check("an unknown model is refused", unknown.status === 400 && /not a downloadable/i.test(unknown.data?.error || ""), String(unknown.data?.error || "").slice(0, 80));
    const unknownCancel = await request("POST", "/api/video/models/download/cancel", { id: "not-a-model" });
    check("cancelling an unknown download is a 404", unknownCancel.status === 404);

    const generate = await request("POST", "/api/video/generate", { provider: "local-model", modelId: "animatediff-lightning", prompt: "e2e", duration: 2 });
    check("generating without weights explains the download", generate.status === 500 && /not downloaded/i.test(generate.data?.error || ""), String(generate.data?.error || "").slice(0, 90));

    // ── A real download, then cancel it ────────────────────────────────────
    const started = await request("POST", "/api/video/models/download", { id: "animatediff-lightning" });
    const online = started.status === 200 && started.data?.download?.status === "running";
    if (!online) {
      skip("Hugging Face is unreachable — download checks skipped", String(started.data?.error || "").slice(0, 80));
    } else {
      let progress = 0;
      let bytes = 0;
      const deadline = Date.now() + 45000;
      while (Date.now() < deadline) {
        await sleep(1000);
        const state = await request("GET", "/api/video/models/downloads");
        const entry = (state.data?.downloads || []).find((item) => item.id === "animatediff-lightning");
        if (!entry) break;
        if (entry.status === "failed") { skip("the download failed on the network — cancel checks skipped", entry.error || ""); break; }
        bytes = entry.bytesDone || 0;
        progress = entry.progress || 0;
        if (bytes > 4 * 1024 * 1024) break;
      }
      check("the download really streams weights", bytes > 0, `${(bytes / 1048576).toFixed(1)} MB, ${progress}%`);
      check("the file list was read from Hugging Face", (await request("GET", "/api/video/models/downloads")).data?.downloads?.[0]?.filesTotal > 0);

      const cancelled = await request("POST", "/api/video/models/download/cancel", { id: "animatediff-lightning" });
      check("a running download can be stopped", cancelled.status === 200 && cancelled.data?.download?.status === "cancelled");
      await sleep(2500);
      const modelDir = path.join(ROOT, "app", "video-models", "animatediff-lightning");
      const leftovers = listFiles(modelDir);
      check("stopping leaves no partial files", leftovers.length === 0, leftovers.slice(0, 3).join(","));
      const finalState = await request("GET", "/api/video/models/downloads");
      const entry = (finalState.data?.downloads || []).find((item) => item.id === "animatediff-lightning");
      check("the state settles on cancelled", entry?.status === "cancelled", entry?.status || "missing");
    }
  } finally {
    if (studio) {
      try { studio.kill("SIGTERM"); } catch (_) {}
    }
    if (failures > 0 && log) {
      console.log("\n--- studio log tail ---");
      console.log(log.slice(-2000));
    }
    if (!process.env.E2E_ROOT) {
      try { fs.rmSync(ROOT, { recursive: true, force: true }); } catch (_) {}
    }
  }

  console.log(`\n${failures === 0 ? "All local video checks passed" : `${failures} local video check(s) failed`}${skipped ? ` (${skipped} skipped)` : ""}.`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error("local video e2e failed:", err);
  process.exit(1);
});
