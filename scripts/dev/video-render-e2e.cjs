/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * End-to-end check of the MP4 pipeline with a real ffmpeg: synthetic PNG frames
 * are encoded to H.264, a generated soundtrack is muxed in as AAC, and ffprobe
 * confirms the result really has both streams. Skips (exit 0) when ffmpeg is not
 * installed, so it can run anywhere.
 *
 *   node scripts/dev/video-render-e2e.cjs
 *   STUDIO_FFMPEG=/path/to/ffmpeg node scripts/dev/video-render-e2e.cjs
 */

"use strict";

const http = require("http");
const fs = require("fs");
const os = require("os");
const path = require("path");
const zlib = require("zlib");
const { spawn, spawnSync } = require("child_process");

const PORT = Number(process.env.E2E_PORT || 3205);
const ROOT = fs.mkdtempSync(path.join(os.tmpdir(), "studio-render-e2e-"));
const SKIP_START = process.env.E2E_NO_SPAWN === "1";

let failures = 0;
function check(label, condition, detail = "") {
  console.log(`${condition ? "PASS" : "FAIL"}  ${label}${detail ? ` — ${detail}` : ""}`);
  if (!condition) failures += 1;
}

function findFfmpeg() {
  if (process.env.STUDIO_FFMPEG && fs.existsSync(process.env.STUDIO_FFMPEG)) return process.env.STUDIO_FFMPEG;
  const probe = spawnSync("ffmpeg", ["-version"], { encoding: "utf8" });
  return probe.status === 0 ? "ffmpeg" : "";
}

function request(method, pathname, payload) {
  return new Promise((resolve, reject) => {
    const body = payload === undefined ? null : JSON.stringify(payload);
    const req = http.request({
      host: "127.0.0.1",
      port: PORT,
      path: pathname,
      method,
      timeout: 120000,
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

// ── Minimal PNG writer (8-bit RGBA, no filtering) ───────────────────────────

const CRC_TABLE = (() => {
  const table = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c;
  }
  return table;
})();

function crc32(buffer) {
  let c = 0xffffffff;
  for (let i = 0; i < buffer.length; i++) c = CRC_TABLE[(c ^ buffer[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const typeBuffer = Buffer.from(type, "ascii");
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])), 0);
  return Buffer.concat([length, typeBuffer, data, crc]);
}

function writePng(file, width, height, pixelAt) {
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0;
    for (let x = 0; x < width; x++) {
      const [r, g, b] = pixelAt(x, y);
      const offset = y * (stride + 1) + 1 + x * 4;
      raw[offset] = r;
      raw[offset + 1] = g;
      raw[offset + 2] = b;
      raw[offset + 3] = 255;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  fs.writeFileSync(file, Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", zlib.deflateSync(raw, { level: 6 })),
    pngChunk("IEND", Buffer.alloc(0)),
  ]));
}

function seedFrames() {
  const dir = path.join(ROOT, "app", "videos", "frames-e2e");
  fs.mkdirSync(dir, { recursive: true });
  const frames = 24;
  for (let i = 0; i < frames; i++) {
    const phase = (i / frames) * Math.PI * 2;
    writePng(path.join(dir, `frame_${String(i).padStart(6, "0")}.png`), 320, 180, (x, y) => [
      Math.round(128 + 100 * Math.sin(phase + x / 40)),
      Math.round(128 + 100 * Math.cos(phase + y / 30)),
      Math.round(160 + 80 * Math.sin(phase * 2)),
    ]);
  }
  return dir;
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

function probe(ffprobe, file) {
  const result = spawnSync(ffprobe, ["-v", "error", "-print_format", "json", "-show_format", "-show_streams", file], { encoding: "utf8", timeout: 30000 });
  if (result.status !== 0) return null;
  try { return JSON.parse(result.stdout); } catch (_) { return null; }
}

async function main() {
  const ffmpeg = findFfmpeg();
  if (!ffmpeg) {
    console.log("SKIP  ffmpeg is not installed — MP4/mux checks need it (set STUDIO_FFMPEG to a binary).");
    process.exit(0);
  }
  const ffprobe = path.join(path.dirname(ffmpeg), process.platform === "win32" ? "ffprobe.exe" : "ffprobe");
  const hasFfprobe = spawnSync(ffprobe, ["-version"], { encoding: "utf8" }).status === 0;

  fs.mkdirSync(path.join(ROOT, "app", "config"), { recursive: true });
  fs.mkdirSync(path.join(ROOT, "app", "videos"), { recursive: true });
  fs.writeFileSync(path.join(ROOT, "app", "config", "plugins.json"), "{\"version\":1,\"plugins\":{}}\n");
  const framesDir = seedFrames();

  let studio = null;
  let log = "";
  if (!SKIP_START) {
    studio = spawn(process.execPath, [path.join(__dirname, "..", "exe", "entry.cjs"), "serve"], {
      cwd: path.join(__dirname, "..", ".."),
      env: { ...process.env, PORT: String(PORT), STUDIO_NO_BROWSER: "1", STUDIO_ROOT: ROOT, STUDIO_FFMPEG: ffmpeg },
      stdio: ["ignore", "pipe", "pipe"],
    });
    studio.stdout.on("data", (chunk) => { log += chunk.toString(); });
    studio.stderr.on("data", (chunk) => { log += chunk.toString(); });
  }

  try {
    if (!SKIP_START) await waitForStudio();

    const catalog = await request("GET", "/api/video/catalog");
    check("ffmpeg is detected by the studio", catalog.data?.ffmpeg?.available === true, catalog.data?.ffmpeg?.version || "");
    check("the PNG sequence has 24 frames", fs.readdirSync(framesDir).filter((file) => file.endsWith(".png")).length === 24);

    const rendered = await request("POST", "/api/video/render", {
      framesDir: "frames-e2e",
      fps: 12,
      seconds: 2,
      prompt: "e2e render",
      audio: { mode: "soundtrack", style: "cinematic" },
    });
    check("frames encode to an MP4", rendered.status === 200 && rendered.data.video?.url, rendered.data.error || "");
    const url = rendered.data?.video?.url;
    if (url) {
      const file = await request("GET", url);
      check("the MP4 is served", file.status === 200 && file.raw.slice(4, 8).toString("ascii") === "ftyp", `${file.raw.length} bytes`);
      const local = path.join(ROOT, "app", "videos", path.basename(url));
      check("the MP4 exists on disk", fs.existsSync(local), local);

      if (hasFfprobe) {
        const info = probe(ffprobe, local);
        const streams = info?.streams || [];
        const video = streams.find((stream) => stream.codec_type === "video");
        const audio = streams.find((stream) => stream.codec_type === "audio");
        check("the video stream is H.264", video?.codec_name === "h264", video?.codec_name || "none");
        check("the resolution was kept", video?.width === 320 && video?.height === 180, `${video?.width}x${video?.height}`);
        check("the clip plays 2 seconds", Math.abs(Number(info?.format?.duration) - 2) < 0.35, `${info?.format?.duration}s`);
        check("the generated soundtrack is muxed in", audio?.codec_name === "aac", audio?.codec_name || "none");
        check("audio and video have the same length", Math.abs(Number(audio?.duration) - Number(video?.duration)) < 0.4, `${audio?.duration} vs ${video?.duration}`);
      } else {
        console.log("SKIP  ffprobe is not available next to ffmpeg — stream checks skipped.");
      }
    }

    const silent = await request("POST", "/api/video/render", { framesDir: "frames-e2e", fps: 12, seconds: 1 });
    check("a silent render also works", silent.status === 200 && silent.data.video?.url, silent.data.error || "");
    if (silent.data?.video?.url && hasFfprobe) {
      const info = probe(ffprobe, path.join(ROOT, "app", "videos", path.basename(silent.data.video.url)));
      check("a silent render has no audio stream", !(info?.streams || []).some((stream) => stream.codec_type === "audio"));
    }
  } finally {
    if (studio) {
      try { studio.kill("SIGTERM"); } catch (_) {}
    }
    if (failures > 0 && log) {
      console.log("\n--- studio log tail ---");
      console.log(log.slice(-2000));
    }
    try { fs.rmSync(ROOT, { recursive: true, force: true }); } catch (_) {}
  }

  console.log(`\n${failures === 0 ? "All render checks passed." : `${failures} render check(s) failed.`}`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error("render e2e failed:", err);
  process.exit(1);
});
