/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * End-to-end check of the Music Studio: generate a track, download and decode
 * the WAV it serves, process a copy (fade + speed), list and delete. Runs on a
 * throwaway studio root.
 *
 *   node scripts/dev/music-e2e.cjs
 */

"use strict";

const http = require("http");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawn } = require("child_process");

const audio = require("../server/audio.cjs");

const PORT = Number(process.env.E2E_PORT || 3196);
const ROOT = fs.mkdtempSync(path.join(os.tmpdir(), "studio-music-e2e-"));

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

    const empty = await request("GET", "/api/music");
    check("music list starts empty", empty.status === 200 && empty.data?.tracks?.length === 0);
    check("server advertises the styles", Boolean(empty.data?.styles?.synthwave) && Boolean(empty.data?.styles?.chiptune));

    const plugins = await request("GET", "/api/plugins");
    check("Music Studio is a core plugin", plugins.data?.plugins?.musicGeneration?.enabled === true);

    const generated = await request("POST", "/api/music/generate", {
      style: "synthwave", key: "a", scale: "minor", tempo: 120, bars: 4, seed: 9,
    });
    const track = generated.data?.track;
    check("generate returns a track", generated.status === 200 && Boolean(track?.id), generated.data?.error);
    check("duration matches the tempo and bars", track?.durationSeconds === 8, `${track?.durationSeconds}s`);
    check("chords are reported", Array.isArray(track?.chords) && track.chords.length === 4);

    const served = await request("GET", track.url);
    check("track URL serves a WAV", served.status === 200 && served.raw.toString("ascii", 0, 4) === "RIFF",
      `${served.raw.length} bytes, ${served.headers["content-type"]}`);
    const decoded = audio.decodeWav(served.raw);
    check("served audio decodes to 8 s at 24 kHz",
      decoded.sampleRate === 24000 && Math.abs(decoded.durationSeconds - 8) < 0.01,
      `${decoded.sampleRate} Hz, ${decoded.durationSeconds.toFixed(2)} s`);
    let peak = 0;
    for (const value of decoded.samples) peak = Math.max(peak, Math.abs(value));
    check("audio is audible and not clipped", peak > 0.5 && peak <= 0.86, `peak ${peak.toFixed(3)}`);

    const faded = await request("POST", "/api/music/process", { id: track.id, fadeInMs: 800, fadeOutMs: 800, speed: 2, trim: false });
    check("processing creates a new track", faded.status === 200 && faded.data?.track?.id !== track.id);
    const edited = faded.data?.track;
    check("speed 2 halves the duration", Math.abs((edited?.durationSeconds || 0) - 4) < 0.05, `${edited?.durationSeconds}s`);
    check("edited track keeps its source", edited?.editedFrom === track.id);

    const list = await request("GET", "/api/music");
    check("both tracks are listed", list.data?.tracks?.length === 2, `${list.data?.tracks?.length}`);

    const removed = await request("POST", "/api/music/delete", { id: track.id });
    check("delete removes only that track", removed.status === 200 && removed.data?.tracks?.length === 1);
    const gone = await request("GET", track.url);
    check("deleted audio is no longer served", gone.status === 404);

    console.log(failures === 0 ? "\nAll music checks passed." : `\n${failures} music check(s) failed.`);
    studio.kill("SIGKILL");
    process.exit(failures === 0 ? 0 : 1);
  } catch (err) {
    console.error(`Music e2e error: ${err.message}`);
    console.error(log.split("\n").slice(-20).join("\n"));
    try { studio.kill("SIGKILL"); } catch (_) {}
    process.exit(1);
  }
}

main();
