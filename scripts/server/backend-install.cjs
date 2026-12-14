/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * backend-install.cjs — install the native engines from inside the app.
 *
 * Four engines are native builds rather than npm packages: llama.cpp (text),
 * whisper.cpp (speech), stable-diffusion.cpp (images) and kokoro-js (voice).
 * Each entry below is the official archive for this platform; the class
 * downloads it, extracts it into the folder the server already looks at, and
 * reports progress. Pure I/O, no imports from serve.cjs, so it is testable.
 */

"use strict";

const fs = require("fs");
const path = require("path");
const http = require("http");
const https = require("https");
const zlib = require("zlib");
const crypto = require("crypto");
const { spawn } = require("child_process");

const LLAMA = {
  release: process.env.LLAMA_RELEASE || "b9668",
  // Published by ggml-org/llama.cpp for b9668. The installer refuses the
  // archive when these bytes do not match, before anything is extracted.
  vulkan: {
    winX64: "76bc136cffe2d340726d629d7f00563c30c6fd27990fab215e563c0bd30baddd",
    linuxX64: "83e1671747f40ba218acd65d19da70e1f1a516e5b1e4d4a057ecf2938e668f55",
    linuxArm64: "a3cd3058c9e8811d186cbf6718a63de5f3a5504e6ffc9b04e0318c9af8d9869d",
  },
};
const WHISPER = { release: process.env.WHISPER_RELEASE || "v1.9.1" };
// Pinned like scripts/setup: Windows and Linux/macOS builds come from different
// stable-diffusion.cpp tags.
const SD_WIN = { release: "master-721-8caa3f9", hash: "8caa3f9" };
const SD_UNIX = { release: "master-685-19bdfe2", hash: "19bdfe2" };

const github = (repo, release, asset) => `https://github.com/${repo}/releases/download/${release}/${asset}`;

/**
 * Every engine, per platform. `rename` maps a shipped binary to the name the
 * server probes for; the rest of the archive (DLLs, .so) is copied as-is.
 */
function installTarget(kind, platform = process.platform, arch = process.arch) {
  const arm = arch === "arm64" || arch === "aarch64";

  if (kind === "text-gpu") {
    if (platform === "darwin") return null; // Metal ships in the macOS llama.cpp build.
    const asset = platform === "win32"
      ? "llama-b9668-bin-win-vulkan-x64.zip"
      : `llama-b9668-bin-ubuntu-vulkan-${arm ? "arm64" : "x64"}.tar.gz`;
    const sha256 = platform === "win32"
      ? LLAMA.vulkan.winX64
      : arm ? LLAMA.vulkan.linuxArm64 : LLAMA.vulkan.linuxX64;
    const dir = platform === "win32" ? ["app", "llm-backend", "win", "vulkan"] : ["app", "llm-backend", "linux", "vulkan"];
    return target(kind, "ggml-org/llama.cpp", LLAMA.release, asset, dir, platform === "win32" ? "llama-server.exe" : "llama-server", [], sha256);
  }

  if (kind === "text") {
    const asset = platform === "win32"
      ? `llama-${LLAMA.release}-bin-win-cpu-x64.zip`
      : platform === "darwin"
        ? `llama-${LLAMA.release}-bin-macos-${arm ? "arm64" : "x64"}.tar.gz`
        : `llama-${LLAMA.release}-bin-ubuntu-${arm ? "arm64" : "x64"}.tar.gz`;
    const dir = platform === "win32" ? ["win", "cpu"] : platform === "darwin" ? ["mac", arm ? "arm64" : "x64"] : ["linux", "cpu"];
    return target(kind, "ggml-org/llama.cpp", LLAMA.release, asset, ["app", "llm-backend", ...dir], "llama-server");
  }

  if (kind === "speech") {
    if (platform === "darwin") return null; // no portable build; Homebrew only
    const asset = platform === "win32" ? "whisper-bin-x64.zip" : `whisper-bin-ubuntu-${arm ? "arm64" : "x64"}.tar.gz`;
    return target(kind, "ggml-org/whisper.cpp", WHISPER.release, asset, ["app", "speech-backend", platform === "win32" ? "win" : "linux", "cpu"], "whisper-cli");
  }

  if (kind === "image") {
    if (platform === "win32") {
      return target(kind, "leejet/stable-diffusion.cpp", SD_WIN.release, `sd-master-${SD_WIN.hash}-bin-win-avx2-x64.zip`, ["app", "backend", "win", "cpu"], "sd-cpu.exe", [
        { from: "sd.exe", to: "sd-cpu.exe" },
        { from: "sd-cli.exe", to: "sd-cpu.exe" },
      ]);
    }
    if (platform === "darwin") {
      if (!arm) return null;
      return target(kind, "leejet/stable-diffusion.cpp", SD_UNIX.release, `sd-master-${SD_UNIX.hash}-bin-Darwin-macOS-15.7.7-arm64.zip`, ["app", "backend", "mac"], "sd", [
        { from: "sd-server", to: "sd" },
      ]);
    }
    if (arm) return null; // only x86_64 Linux archives are published
    return target(kind, "leejet/stable-diffusion.cpp", SD_UNIX.release, `sd-master-${SD_UNIX.hash}-bin-Linux-Ubuntu-24.04-x86_64.zip`, ["app", "backend", "linux", "cpu"], "sd-server-cpu", [
      { from: "sd-server", to: "sd-server-cpu" },
      { from: "sd", to: "sd-cpu" },
      { from: "sd-cli", to: "sd-cpu" },
    ]);
  }

  if (kind === "tts") {
    return { kind, dir: ["app", "tts-runtime"], binary: "node_modules/kokoro-js", archive: "npm", release: "kokoro-js" };
  }

  return null;
}

function target(kind, repo, release, asset, dir, binary, rename = [], sha256 = "") {
  return { kind, release, asset, url: github(repo, release, asset), dir, binary, rename, sha256, archive: asset.endsWith(".zip") ? "zip" : "tar" };
}

function sha256File(file) {
  const hash = crypto.createHash("sha256");
  hash.update(fs.readFileSync(file));
  return hash.digest("hex");
}

function verifyFileSha256(file, expected) {
  if (!expected) return { ok: true, sha256: "" };
  const actual = sha256File(file);
  return { ok: actual === String(expected).toLowerCase(), sha256: actual, expected: String(expected).toLowerCase() };
}

/**
 * The automatic path is one shot per process: a failed download must not run
 * again on every model load. A GPU backend that is already installed wins.
 */
function shouldAutoInstallGpu({ gpu = null, backends = [], platform = process.platform, arch = process.arch, attempted = false } = {}) {
  if (attempted) return false;
  if (platform !== "win32" && platform !== "linux") return false;
  const name = String(gpu?.name || "").trim();
  if (!name || /no gpu|unknown|generic|unavailable/i.test(name)) return false;
  const gpuKeys = new Set(["vulkan", "cuda", "rocm", "hip", "sycl", "metal"]);
  const gpuInstalled = (Array.isArray(backends) ? backends : []).some((item) =>
    item && gpuKeys.has(String(item.key || item.kind || "").toLowerCase()) && item.installed !== false);
  if (gpuInstalled) return false;
  return Boolean(installTarget("text-gpu", platform, arch));
}

function isExecutable(full) {
  try {
    if (process.platform !== "win32") fs.accessSync(full, fs.constants.X_OK);
    return true;
  } catch (_) {
    return false;
  }
}

/** Is this engine installed here, and where? */
function detect(kind, root, platform = process.platform, arch = process.arch) {
  const spec = installTarget(kind, platform, arch);
  if (!spec) {
    return {
      kind,
      installed: false,
      supported: false,
      path: "",
      hint: kind === "speech"
        ? "macOS has no portable whisper.cpp build: brew install whisper-cpp, then copy whisper-cli into app/speech-backend/mac/cpu."
        : "No portable build is published for this platform and architecture.",
    };
  }
  const dir = path.join(root, ...spec.dir);
  const installed = fs.existsSync(path.join(dir, ...spec.binary.split("/"))) && isExecutable(path.join(dir, ...spec.binary.split("/")));
  return {
    kind,
    installed,
    supported: true,
    sha256: spec.sha256 || "",
    path: installed ? dir : "",
    expected: dir,
    asset: spec.asset || "",
    release: spec.release,
    hint: installed ? "" : `Downloads ${spec.asset || spec.release} from GitHub into ${spec.dir.join("/")}.`,
  };
}

function download(url, dest, onProgress, redirects = 0) {
  return new Promise((resolve, reject) => {
    const mod = url.startsWith("https:") ? https : http;
    const req = mod.get(url, { headers: { "User-Agent": "Uncensored-AI-Studio" }, timeout: 120000 }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && redirects < 8) {
        res.resume();
        return resolve(download(new URL(res.headers.location, url).toString(), dest, onProgress, redirects + 1));
      }
      if (res.statusCode !== 200) {
        res.resume();
        return reject(new Error(`HTTP ${res.statusCode} for ${url.slice(0, 140)}`));
      }
      const total = Number(res.headers["content-length"]) || 0;
      let received = 0;
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      const out = fs.createWriteStream(`${dest}.part`);
      res.on("data", (chunk) => { received += chunk.length; onProgress?.(received, total); });
      res.pipe(out);
      out.on("finish", () => out.close(() => {
        try { fs.renameSync(`${dest}.part`, dest); resolve(received); } catch (err) { reject(err); }
      }));
      out.on("error", reject);
    });
    req.on("timeout", () => req.destroy(new Error("download timed out")));
    req.on("error", reject);
  });
}

/**
 * Minimal zip reader: GNU tar cannot open zip, and requiring `unzip` would make
 * the installer fail on machines that only need the one binary. Handles stored
 * and deflated entries, which is what GitHub release zips use.
 */
function extractZip(archive, dest) {
  const buf = fs.readFileSync(archive);
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 66000); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error("not a zip archive");
  const count = buf.readUInt16LE(eocd + 10);
  let offset = buf.readUInt32LE(eocd + 16);
  for (let i = 0; i < count; i++) {
    if (buf.readUInt32LE(offset) !== 0x02014b50) break;
    const method = buf.readUInt16LE(offset + 10);
    const compressedSize = buf.readUInt32LE(offset + 20);
    const nameLength = buf.readUInt16LE(offset + 28);
    const extraLength = buf.readUInt16LE(offset + 30);
    const commentLength = buf.readUInt16LE(offset + 32);
    const localOffset = buf.readUInt32LE(offset + 42);
    const name = buf.toString("utf8", offset + 46, offset + 46 + nameLength);
    offset += 46 + nameLength + extraLength + commentLength;
    const outPath = path.join(dest, name);
    if (name.endsWith("/")) { fs.mkdirSync(outPath, { recursive: true }); continue; }
    const localNameLength = buf.readUInt16LE(localOffset + 26);
    const localExtraLength = buf.readUInt16LE(localOffset + 28);
    const start = localOffset + 30 + localNameLength + localExtraLength;
    const data = buf.subarray(start, start + compressedSize);
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, method === 0 ? data : zlib.inflateRawSync(data));
  }
}

/** Copy files into `to`, following symlinks (llama.cpp ships libs as links). */
function flatten(from, to) {
  fs.mkdirSync(to, { recursive: true });
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      let stat;
      try { stat = fs.statSync(full); } catch (_) { continue; }
      if (stat.isDirectory()) { walk(full); continue; }
      if (!stat.isFile()) continue;
      const copy = path.join(to, entry.name);
      if (path.resolve(full) === path.resolve(copy)) continue;
      try { fs.copyFileSync(full, copy); fs.chmodSync(copy, stat.mode & 0o777); } catch (_) {}
    }
  };
  walk(from);
}

function run(command, args, { cwd, onLine, onChild, timeoutMs = 60 * 60 * 1000 } = {}) {
  return new Promise((resolve) => {
    let child;
    try {
      child = spawn(command, args, { cwd, windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
    } catch (err) {
      return resolve({ ok: false, stderr: err.message || String(err), stdout: "" });
    }
    onChild?.(child);
    let stdout = "";
    let stderr = "";
    let buffer = "";
    const timer = setTimeout(() => { try { child.kill("SIGTERM"); } catch (_) {} }, timeoutMs);
    const consume = (data) => {
      buffer += data.toString();
      let index;
      while ((index = buffer.indexOf("\n")) >= 0) {
        const line = buffer.slice(0, index).trim();
        buffer = buffer.slice(index + 1);
        if (line) onLine?.(line);
      }
    };
    child.stdout.on("data", (d) => { stdout += d.toString(); consume(d); });
    child.stderr.on("data", (d) => { stderr += d.toString(); consume(d); });
    child.on("error", (err) => { clearTimeout(timer); resolve({ ok: false, stdout, stderr: stderr + err.message }); });
    child.on("close", (code) => { clearTimeout(timer); resolve({ ok: code === 0, stdout, stderr }); });
  });
}

class BackendInstaller {
  constructor(root, { platform = process.platform, arch = process.arch } = {}) {
    this.root = root;
    this.platform = platform;
    this.arch = arch;
    this.state = null;
    this.child = null;
  }

  get kinds() {
    return ["text", "text-gpu", "speech", "image", "tts"];
  }

  /** Wait until the current install ends. Resolves with its final snapshot. */
  async wait() {
    while (this.state?.status === "running") {
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
    return this.snapshot();
  }

  list() {
    return this.kinds.map((kind) => detect(kind, this.root, this.platform, this.arch));
  }

  snapshot() {
    return this.state ? { ...this.state, log: [...this.state.log] } : null;
  }

  cancel() {
    const state = this.state;
    if (!state || state.status !== "running") return this.snapshot();
    state.status = "cancelled";
    state.phase = "Stopped";
    state.finishedAt = new Date().toISOString();
    try { this.child?.kill("SIGTERM"); } catch (_) {}
    return this.snapshot();
  }

  start(kind) {
    if (this.state?.status === "running") return this.snapshot();
    const spec = installTarget(kind, this.platform, this.arch);
    if (!spec) throw new Error(detect(kind, this.root, this.platform, this.arch).hint);

    const state = this.state = {
      kind,
      status: "running",
      phase: spec.archive === "npm" ? "Installing kokoro-js…" : `Downloading ${spec.asset}…`,
      progress: 2,
      bytesDone: 0,
      bytesTotal: 0,
      log: [],
      error: "",
      path: path.join(this.root, ...spec.dir),
      startedAt: new Date().toISOString(),
      finishedAt: "",
    };
    const log = (line) => {
      const text = String(line || "").trim();
      if (!text) return;
      state.log.push(text.slice(0, 220));
      if (state.log.length > 40) state.log.splice(0, state.log.length - 40);
      if (!/^(Collecting|Downloading|Using cached|Requirement already satisfied)/i.test(text)) state.phase = text.slice(0, 200);
    };

    (async () => {
      try {
        if (spec.archive === "npm") {
          const npm = await this.npm();
          if (!npm) throw new Error("npm was not found. Install kokoro-js manually: npm install --prefix app/tts-runtime kokoro-js");
          state.phase = "Installing kokoro-js with npm (this pulls onnxruntime)…";
          const result = await run(npm, ["install", "--prefix", state.path, "kokoro-js"], { cwd: this.root, onLine: log, onChild: (child) => { this.child = child; } });
          if (state.status === "cancelled") return;
          if (!result.ok) throw new Error(`npm failed: ${(result.stderr || result.stdout).slice(-500)}`);
        } else {
          const tools = path.join(this.root, "app", "tools");
          const archive = path.join(tools, spec.asset);
          await download(spec.url, archive, (done, total) => {
            if (state.status === "cancelled") return;
            state.bytesDone = done;
            state.bytesTotal = total;
            state.progress = total ? Math.min(92, Math.round((done / total) * 90)) : Math.min(90, state.progress + 1);
          });
          if (state.status === "cancelled") return;
          if (spec.sha256) {
            state.phase = "Checking the SHA-256…";
            state.progress = 92;
            const verified = verifyFileSha256(archive, spec.sha256);
            if (!verified.ok) {
              fs.rmSync(archive, { force: true });
              throw new Error(`SHA-256 mismatch for ${spec.asset}. Expected ${spec.sha256}, got ${verified.sha256}. The archive was deleted and nothing was installed.`);
            }
            log(`SHA-256 verified: ${verified.sha256.slice(0, 16)}…`);
          }
          state.phase = `Extracting ${spec.asset}…`;
          state.progress = 93;
          const staging = path.join(tools, "extract");
          fs.rmSync(staging, { recursive: true, force: true });
          fs.mkdirSync(staging, { recursive: true });
          if (spec.archive === "zip") {
            extractZip(archive, staging);
          } else {
            const tar = await run("tar", ["-xf", archive, "-C", staging], { onLine: log, onChild: (child) => { this.child = child; } });
            if (state.status === "cancelled") return;
            if (!tar.ok) throw new Error(`Could not extract ${spec.asset}: ${tar.stderr.slice(-300)} (a system tar is required).`);
          }
          if (state.status === "cancelled") return;
          const dest = path.join(this.root, ...spec.dir);
          flatten(staging, dest);
          fs.rmSync(staging, { recursive: true, force: true });
          fs.rmSync(archive, { force: true });
          for (const { from, to } of spec.rename || []) {
            const source = path.join(dest, from);
            if (fs.existsSync(source)) fs.copyFileSync(source, path.join(dest, to));
          }
          if (this.platform !== "win32" && fs.existsSync(dest)) {
            for (const name of fs.readdirSync(dest)) {
              if (/^(llama|whisper|sd|main|server)/.test(name)) fs.chmodSync(path.join(dest, name), 0o755);
            }
          }
          state.phase = "Checking the engine…";
          state.progress = 96;
        }

        const info = detect(kind, this.root, this.platform, this.arch);
        if (!info.installed) throw new Error(`${spec.binary} was not found after installing ${spec.asset || spec.release}.`);
        state.installed = info;
        state.status = "done";
        state.progress = 100;
        state.phase = "Ready.";
      } catch (err) {
        if (state.status !== "cancelled") {
          state.status = "failed";
          state.error = err.message || String(err);
        }
      } finally {
        state.finishedAt = new Date().toISOString();
        this.child = null;
      }
    })();

    return this.snapshot();
  }

  /** npm ships next to a bundled node runtime, otherwise use PATH. */
  async npm() {
    const bundled = [
      path.join(this.root, "app", "tools", "node-linux", "bin", "npm"),
      path.join(this.root, "app", "tools", "node-mac", "bin", "npm"),
      path.join(this.root, "app", "tools", "node-win", "npm.cmd"),
    ].find((candidate) => fs.existsSync(candidate));
    if (bundled) return bundled;
    const name = this.platform === "win32" ? "npm.cmd" : "npm";
    const probe = await run(name, ["--version"], { timeoutMs: 20000 });
    return probe.ok ? name : null;
  }
}

module.exports = { BackendInstaller, installTarget, detect, shouldAutoInstallGpu, verifyFileSha256, LLAMA, WHISPER };
