/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * End-to-end check of the gallery thumbnails against a real studio:
 *   - a save with a browser-made thumbnail serves that JPEG;
 *   - an old image without one answers `fallback: true` (or ffmpeg makes one);
 *   - the browser can upload a thumbnail for an old image;
 *   - a bad filename and a non-image payload are rejected;
 *   - deleting the image removes its thumbnail.
 *
 *   node scripts/dev/gallery-thumbs-e2e.cjs
 */

"use strict";

const fs = require("fs");
const http = require("http");
const os = require("os");
const path = require("path");
const zlib = require("zlib");
const { spawn } = require("child_process");

const PORT = Number(process.env.E2E_PORT || 3234);
const ROOT = process.env.E2E_ROOT || fs.mkdtempSync(path.join(os.tmpdir(), "studio-gallery-e2e-"));
const SKIP_START = process.env.E2E_NO_SPAWN === "1";

let failures = 0;
function check(label, condition, detail = "") {
  console.log(`${condition ? "PASS" : "FAIL"}  ${label}${detail ? ` — ${detail}` : ""}`);
  if (!condition) failures += 1;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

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
        const buffer = Buffer.concat(chunks);
        let data = null;
        try { data = JSON.parse(buffer.toString("utf8")); } catch (_) {}
        resolve({ status: res.statusCode, headers: res.headers, buffer, data });
      });
    });
    req.on("timeout", () => req.destroy(new Error("request timed out")));
    req.on("error", reject);
    if (body) req.write(body);
    req.end();
  });
}

async function waitForStudio() {
  const deadline = Date.now() + 60000;
  while (Date.now() < deadline) {
    try {
      const res = await request("GET", "/api/version");
      if (res.status === 200) return;
    } catch (_) {}
    await sleep(250);
  }
  throw new Error("the studio did not start");
}

// ── A real PNG, so the studio and the browser both accept the image ──────────
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buffer) {
  let c = 0xffffffff;
  for (const byte of buffer) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const name = Buffer.from(type, "ascii");
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([name, data])), 0);
  return Buffer.concat([length, name, data, crc]);
}

function makePng(width, height, [r, g, b]) {
  const stride = width * 3 + 1;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y += 1) {
    raw[y * stride] = 0;
    for (let x = 0; x < width; x += 1) {
      const offset = y * stride + 1 + x * 3;
      raw[offset] = r;
      raw[offset + 1] = g;
      raw[offset + 2] = b;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", zlib.deflateSync(raw)),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

const FAKE_JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0xff, 0xd9]);
const jpegDataUrl = `data:image/jpeg;base64,${FAKE_JPEG.toString("base64")}`;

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

    const pngA = makePng(320, 240, [200, 40, 40]);
    const pngB = makePng(240, 320, [40, 120, 200]);
    const saveA = await request("POST", "/api/save-output", {
      image: `data:image/png;base64,${pngA.toString("base64")}`,
      metadata: { prompt: "alpha thumbnail", model: "test-model", seed: 11 },
      thumbnail: jpegDataUrl,
    });
    check("the save with a thumbnail succeeds", saveA.status === 200 && saveA.data?.ok === true, String(saveA.data?.error || ""));
    check("the save response carries a thumbUrl", /\/api\/output-thumb\?filename=/.test(saveA.data?.output?.thumbUrl || ""), saveA.data?.output?.thumbUrl || "");

    const saveB = await request("POST", "/api/save-output", {
      image: `data:image/png;base64,${pngB.toString("base64")}`,
      metadata: { prompt: "beta thumbnail", model: "test-model", seed: 22 },
    });
    check("the save without a thumbnail succeeds", saveB.status === 200 && saveB.data?.ok === true, String(saveB.data?.error || ""));

    const list = await request("GET", "/api/outputs");
    const outputs = list.data?.outputs || [];
    const alpha = outputs.find((item) => item.prompt === "alpha thumbnail");
    const beta = outputs.find((item) => item.prompt === "beta thumbnail");
    check("the list has both images", Boolean(alpha && beta), `${outputs.length} outputs`);
    check("the list gives each image a filename", Boolean(alpha?.filename && beta?.filename));
    check("the list gives each image a thumbUrl", Boolean(alpha?.thumbUrl && beta?.thumbUrl));

    const full = await request("GET", `/api/output-file?filename=${encodeURIComponent(alpha.filename)}`);
    check("the full image is still served", full.status === 200 && full.headers["content-type"] === "image/png", full.headers["content-type"]);

    const thumbA = await request("GET", `/api/output-thumb?filename=${encodeURIComponent(alpha.filename)}`);
    check("the browser thumbnail is served", thumbA.status === 200 && thumbA.headers["content-type"] === "image/jpeg", thumbA.headers["content-type"]);
    check("the browser thumbnail bytes match", thumbA.buffer.equals(FAKE_JPEG), `${thumbA.buffer.length} bytes`);
    check("the thumbnail is cacheable", /immutable/.test(thumbA.headers["cache-control"] || ""), thumbA.headers["cache-control"] || "");

    const thumbB = await request("GET", `/api/output-thumb?filename=${encodeURIComponent(beta.filename)}`);
    if (thumbB.status === 200) {
      check("ffmpeg made a JPEG for the old image", thumbB.headers["content-type"] === "image/jpeg" && thumbB.buffer[0] === 0xff && thumbB.buffer[1] === 0xd8);
    } else {
      check("without ffmpeg the old image asks the client to fall back", thumbB.status === 404 && thumbB.data?.fallback === true, JSON.stringify(thumbB.data));
    }

    const upload = await request("POST", "/api/output-thumb", { filename: beta.filename, image: jpegDataUrl });
    check("the client can upload a thumbnail", upload.status === 200 && upload.data?.ok === true, String(upload.data?.error || ""));
    const thumbB2 = await request("GET", `/api/output-thumb?filename=${encodeURIComponent(beta.filename)}`);
    check("the uploaded thumbnail is served", thumbB2.status === 200 && thumbB2.buffer.equals(FAKE_JPEG));

    const traversal = await request("GET", "/api/output-thumb?filename=..%2Fserve.cjs");
    check("a path traversal is refused", traversal.status === 404, String(traversal.status));
    const badUpload = await request("POST", "/api/output-thumb", { filename: beta.filename, image: "data:text/plain;base64,aGVsbG8=" });
    check("a non-image upload is refused", badUpload.status === 400, String(badUpload.data?.error || ""));

    const removed = await request("POST", "/api/delete-outputs", { outputs: [alpha, beta] });
    check("both images are deleted", removed.status === 200 && removed.data?.ok === true);
    const gone = await request("GET", `/api/output-thumb?filename=${encodeURIComponent(alpha.filename)}`);
    check("the thumbnail is gone with its image", gone.status === 404);
    const cacheFile = path.join(ROOT, "app", "cache", "thumbnails", `${alpha.filename}.jpg`);
    check("the cached file is removed from disk", !fs.existsSync(cacheFile), cacheFile);
  } catch (err) {
    console.error("gallery thumbnail e2e failed:", err.message || err);
    failures += 1;
  } finally {
    if (studio) {
      try { studio.kill("SIGTERM"); } catch (_) {}
    }
    if (failures > 0 && log) {
      console.log("\n--- studio log tail ---");
      console.log(log.slice(-2500));
    }
    if (!process.env.E2E_ROOT) {
      try { fs.rmSync(ROOT, { recursive: true, force: true }); } catch (_) {}
    }
  }

  console.log(`\n${failures === 0 ? "All gallery thumbnail checks passed" : `${failures} gallery thumbnail check(s) failed`}.`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error("gallery thumbnail e2e failed:", err);
  process.exit(1);
});
