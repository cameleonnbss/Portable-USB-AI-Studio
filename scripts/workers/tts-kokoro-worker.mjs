/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

import { createRequire } from "node:module";
import fs from "node:fs/promises";
import fsSync from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

const require = createRequire(import.meta.url);

// Ensure the kokoro-js dist registers all shipped voices (multilingual).
// Idempotent — safe to run on every generation, no-ops when already patched.
function ensureVoicesPatched() {
  try {
    const runtime = process.env.TTS_RUNTIME || "";
    if (!runtime) return;
    const patch = path.join(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")), "..", "setup", "patch-kokoro-voices.mjs");
    if (fsSync.existsSync(patch)) {
      const r = spawnSync(process.execPath, [patch, runtime], { timeout: 30000, encoding: "utf8" });
      if (r.status !== 0) process.stderr.write("  [tts] voice patch warning: " + (r.stderr || r.stdout || "failed").slice(0, 200));
    }
  } catch (_) {}
}

ensureVoicesPatched();

function readStdin() {
  return new Promise((resolve, reject) => {
    let data = "";
    process.stdin.setEncoding("utf8");
    process.stdin.on("data", (chunk) => { data += chunk; });
    process.stdin.on("end", () => resolve(data));
    process.stdin.on("error", reject);
  });
}

function resolveRuntimePackage(name) {
  const runtime = process.env.TTS_RUNTIME || "";
  if (runtime) {
    const pkg = path.join(runtime, "node_modules", name, "dist", "kokoro.js");
    return pathToFileUrl(pkg);
  }
  return name;
}

function pathToFileUrl(filePath) {
  const resolved = path.resolve(filePath).replace(/\\/g, "/");
  return `file:///${resolved.replace(/^\/+/, "")}`;
}

async function main() {
  const payload = JSON.parse(await readStdin());
  process.env.TRANSFORMERS_CACHE = payload.cacheDir || process.env.TRANSFORMERS_CACHE || "";
  process.env.HF_HOME = payload.cacheDir || process.env.HF_HOME || "";

  const kokoro = await import(resolveRuntimePackage("kokoro-js"));
  const { KokoroTTS } = kokoro;

  const tts = await KokoroTTS.from_pretrained(payload.modelId, {
    dtype: payload.dtype || "q8",
    device: "cpu",
  });
  const audio = await tts.generate(payload.text, {
    voice: payload.voice || "af_heart",
    speed: Number(payload.speed) || 1,
  });
  await fs.mkdir(path.dirname(payload.output), { recursive: true });
  audio.save(payload.output);
  process.stdout.write(JSON.stringify({
    ok: true,
    output: payload.output,
    sampleRate: audio.sampling_rate || audio.sampleRate || 24000,
  }));
}

main().catch((err) => {
  process.stderr.write(err?.stack || err?.message || String(err));
  process.exit(1);
});
