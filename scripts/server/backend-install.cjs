/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * backend-install.cjs — install the native engines from inside the app.
 *
 * The text, speech and TTS engines are not npm packages: they are llama.cpp
 * and whisper.cpp binaries plus a kokoro-js runtime. Until now the only way to
 * get them was scripts/setup/*.sh / *.ps1 in a terminal. This module downloads
 * the same official releases, extracts them next to the studio, reports real
 * progress and can be cancelled — so a missing backend becomes one button.
 *
 * Everything is pure I/O on purpose: no imports from serve.cjs, so the specs
 * are testable without a server.
 */

"use strict";

const fs = require("fs");
const path = require("path");
const https = require("https");
const { spawn } = require("child_process");

const LLAMA_RELEASE = "b9668";
const WHISPER_RELEASE = "v1.9.1";

const LLAMA_BASE = "https://github.com/ggml-org/llama.cpp/releases/download";
const WHISPER_BASE = "https://github.com/ggml-org/whisper.cpp/releases/download";

/**
 * What to download for one engine on this machine.
 * Returns null when the platform has no portable build.
 */
function installTarget(kind, platform = process.platform, arch = process.arch) {
  const isArm = arch === "arm64" || arch === "aarch64";
  if (kind === "text") {
    const release = process.env.LLAMA_RELEASE || LLAMA_RELEASE;
    if (platform === "win32") {
      return {
        kind,
        release,
        asset: `llama-${release}-bin-win-cpu-x64.zip`,
        url: `${LLAMA_BASE}/${release}/llama-${release}-bin-win-cpu-x64.zip`,
        dest: ["app", "llm-backend", "win", "cpu"],
        binary: "llama-server.exe",
        archive: "zip",
      };
    }
    if (platform === "darwin") {
      const asset = `llama-${release}-bin-macos-${isArm ? "arm64" : "x64"}.tar.gz`;
      return {
        kind,
        release,
        asset,
        url: `${LLAMA_BASE}/${release}/${asset}`,
        dest: ["app", "llm-backend", "mac", isArm ? "arm64" : "x64"],
        binary: "llama-server",
        archive: "tar",
      };
    }
    const asset = `llama-${release}-bin-ubuntu-${isArm ? "arm64" : "x64"}.tar.gz`;
    return {
      kind,
      release,
      asset,
      url: `${LLAMA_BASE}/${release}/${asset}`,
      dest: ["app", "llm-backend", "linux", "cpu"],
      binary: "llama-server",
      archive: "tar",
    };
  }

  if (kind === "speech") {
    const release = process.env.WHISPER_RELEASE || WHISPER_RELEASE;
    if (platform === "win32") {
      return {
        kind,
        release,
        asset: "whisper-bin-x64.zip",
        url: `${WHISPER_BASE}/${release}/whisper-bin-x64.zip`,
        dest: ["app", "speech-backend", "win", "cpu"],
        binary: "whisper-cli.exe",
        archive: "zip",
      };
    }
    if (platform === "darwin") {
      // No portable macOS archive is published; Homebrew is the only route.
      return null;
    }
    const asset = `whisper-bin-ubuntu-${isArm ? "arm64" : "x64"}.tar.gz`;
    return {
      kind,
      release,
      asset,
      url: `${WHISPER_BASE}/${release}/${asset}`,
      dest: ["app", "speech-backend", "linux", "cpu"],
      binary: "whisper-cli",
      archive: "tar",
    };
  }

  if (kind === "tts") {
    return {
      kind,
      release: "kokoro-js",
      asset: "kokoro-js",
      url: "",
      dest: ["app", "tts-runtime"],
      binary: "node_modules/kokoro-js",
      archive: "npm",
    };
  }

  return null;
}

function hasBinary(dir, binary) {
  const full = path.join(dir, ...binary.split("/"));
  try {
    if (!fs.existsSync(full)) return false;
    if (process.platform !== "win32" && !binary.endsWith(".exe")) {
      // Windows may mount archives without the executable bit; only enforce it
      // where chmod is meaningful.
      fs.accessSync(full, fs.constants.X_OK);
    }
    return true;
  } catch (_) {
    return false;
  }
}

/** Is this engine installed for this machine, and where? */
function detect(kind, root, platform = process.platform, arch = process.arch) {
  const target = installTarget(kind, platform, arch);
  if (!target) {
    return {
      kind,
      installed: false,
      supported: false,
      path: "",
      hint: platform === "darwin" && kind === "speech"
        ? "macOS has no portable whisper.cpp build: brew install whisper-cpp, then copy whisper-cli into app/speech-backend/mac/cpu."
        : "No portable build is published for this platform.",
    };
  }
  const dir = path.join(root, ...target.dest);
  const installed = hasBinary(dir, target.binary);
  return {
    kind,
    installed,
    supported: true,
    path: installed ? dir : "",
    expected: dir,
    asset: target.asset,
    release: target.release,
    hint: installed ? "" : `Downloads ${target.asset} from GitHub into ${path.join(...target.dest)}.`,
  };
}

function downloadFile(url, dest, { onProgress, onRedirect } = {}, redirects = 0) {
  return new Promise((resolve, reject) => {
    const mod = String(url).startsWith("https:") ? https : require("http");
    const req = mod.get(url, { headers: { "User-Agent": "Uncensored-AI-Studio" }, timeout: 120000 }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && redirects < 8) {
        res.resume();
        onRedirect?.();
        return resolve(downloadFile(new URL(res.headers.location, url).toString(), dest, { onProgress, onRedirect }, redirects + 1));
      }
      if (res.statusCode !== 200) {
        res.resume();
        return reject(new Error(`HTTP ${res.statusCode} for ${String(url).slice(0, 140)}`));
      }
      const total = Number(res.headers["content-length"]) || 0;
      let received = 0;
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      const out = fs.createWriteStream(`${dest}.part`);
      res.on("data", (chunk) => {
        received += chunk.length;
        onProgress?.(received, total);
      });
      res.pipe(out);
      out.on("finish", () => out.close(() => {
        try {
          fs.renameSync(`${dest}.part`, dest);
          resolve({ bytes: received, total });
        } catch (err) {
          reject(err);
        }
      }));
      out.on("error", reject);
    });
    req.on("timeout", () => req.destroy(new Error("download timed out")));
    req.on("error", reject);
  });
}

/** Copy every file found under `from` into `to` (archives nest their binaries). */
function flattenInto(from, to) {
  fs.mkdirSync(to, { recursive: true });
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      // Follow symlinks: llama.cpp ships libllama-common.so.0 as a link to the
      // versioned file, and skipping links left llama-server unable to load.
      let stat;
      try { stat = fs.statSync(full); } catch (_) { continue; }
      if (stat.isDirectory()) { walk(full); continue; }
      if (!stat.isFile()) continue;
      const target = path.join(to, entry.name);
      if (path.resolve(full) === path.resolve(target)) continue;
      try {
        fs.copyFileSync(full, target);
        fs.chmodSync(target, stat.mode & 0o777);
      } catch (_) {}
    }
  };
  walk(from);
}

function run(command, args, { cwd, onLine, onChild, timeoutMs = 60 * 60 * 1000 } = {}) {
  return new Promise((resolve) => {
    let child;
    try {
      child = spawn(command, args, { cwd, env: { ...process.env, PYTHONUNBUFFERED: "1" }, windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
    } catch (err) {
      return resolve({ ok: false, code: null, stdout: "", stderr: err.message || String(err) });
    }
    try { onChild?.(child); } catch (_) {}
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
        if (line) { try { onLine?.(line); } catch (_) {} }
      }
    };
    child.stdout.on("data", (d) => { stdout += d.toString(); consume(d); });
    child.stderr.on("data", (d) => { stderr += d.toString(); consume(d); });
    child.on("error", (err) => { clearTimeout(timer); resolve({ ok: false, code: null, stdout, stderr: `${stderr}${err.message}` }); });
    child.on("close", (code) => { clearTimeout(timer); resolve({ ok: code === 0, code, stdout, stderr }); });
  });
}

class BackendInstaller {
  constructor(root, { platform = process.platform, arch = process.arch } = {}) {
    this.root = root;
    this.platform = platform;
    this.arch = arch;
    this.state = null;
    this.child = null;
    this.aborted = false;
  }

  list() {
    return ["text", "speech", "tts"].map((kind) => detect(kind, this.root, this.platform, this.arch));
  }

  snapshot() {
    const state = this.state;
    return state ? { ...state, log: [...state.log] } : null;
  }

  cancel() {
    if (!this.state || this.state.status !== "running") return this.snapshot();
    this.aborted = true;
    this.state.status = "cancelled";
    this.state.phase = "Stopped";
    this.state.finishedAt = new Date().toISOString();
    try { this.child?.kill("SIGTERM"); } catch (_) {}
    return this.snapshot();
  }

  log(line) {
    const text = String(line || "").trim();
    if (!text || !this.state) return;
    this.state.log.push(text.slice(0, 220));
    if (this.state.log.length > 40) this.state.log.splice(0, this.state.log.length - 40);
  }

  /** Start installing one engine. Returns immediately; poll snapshot(). */
  start(kind) {
    if (this.state && this.state.status === "running") return this.snapshot();
    const target = installTarget(kind, this.platform, this.arch);
    if (!target) {
      const info = detect(kind, this.root, this.platform, this.arch);
      throw new Error(info.hint || "This engine has no portable build for this platform.");
    }
    this.aborted = false;
    this.state = {
      kind,
      status: "running",
      phase: target.archive === "npm" ? "Installing kokoro-js…" : `Downloading ${target.asset}…`,
      progress: 2,
      bytesDone: 0,
      bytesTotal: 0,
      log: [],
      error: "",
      path: path.join(this.root, ...target.dest),
      startedAt: new Date().toISOString(),
      finishedAt: "",
    };
    const state = this.state;

    (async () => {
      try {
        if (target.archive === "npm") {
          state.phase = "Installing kokoro-js with npm (this pulls onnxruntime)…";
          const npm = await this.resolveNpm();
          if (!npm) throw new Error("npm was not found. Use the bundled node in app/tools, or run: npm install --prefix app/tts-runtime kokoro-js");
          const result = await run(npm.command, [...npm.args, "install", "--prefix", state.path, "kokoro-js"], {
            cwd: this.root,
            onChild: (child) => { this.child = child; },
            onLine: (line) => {
              this.log(line);
              if (/added|added \d+ packages/i.test(line)) state.phase = line;
            },
          });
          if (this.aborted) return;
          if (!result.ok) throw new Error(`npm failed: ${(result.stderr || result.stdout || "").slice(-500)}`);
          state.progress = 96;
        } else {
          const toolsDir = path.join(this.root, "app", "tools");
          fs.mkdirSync(toolsDir, { recursive: true });
          const archivePath = path.join(toolsDir, target.asset);
          await downloadFile(target.url, archivePath, {
            onProgress: (received, total) => {
              if (this.aborted) return;
              state.bytesDone = received;
              state.bytesTotal = total;
              state.progress = total ? Math.min(92, Math.round((received / total) * 90)) : Math.min(90, state.progress + 1);
            },
          });
          if (this.aborted) return;
          state.phase = `Extracting ${target.asset}…`;
          state.progress = 93;
          const staging = path.join(toolsDir, `${target.asset}-extract`);
          try { fs.rmSync(staging, { recursive: true, force: true }); } catch (_) {}
          fs.mkdirSync(staging, { recursive: true });
          const tarArgs = ["-xf", archivePath, "-C", staging];
          const extracted = await run("tar", tarArgs, { onChild: (child) => { this.child = child; }, onLine: (line) => this.log(line) });
          if (this.aborted) return;
          if (!extracted.ok) throw new Error(`Could not extract ${target.asset}: ${(extracted.stderr || "").slice(-300)} (the system tar is required).`);
          flattenInto(staging, path.join(this.root, ...target.dest));
          try { fs.rmSync(staging, { recursive: true, force: true }); } catch (_) {}
          try { fs.unlinkSync(archivePath); } catch (_) {}
          if (this.platform !== "win32") {
            const dir = path.join(this.root, ...target.dest);
            for (const name of fs.readdirSync(dir)) {
              if (/^(llama|whisper|main|server)/.test(name)) {
                try { fs.chmodSync(path.join(dir, name), 0o755); } catch (_) {}
              }
            }
          }
          state.phase = "Checking the engine…";
          state.progress = 96;
        }

        const info = detect(kind, this.root, this.platform, this.arch);
        if (!info.installed) throw new Error(`${target.binary} was not found after installing ${target.asset}.`);
        state.installed = { ...info };
        state.status = "done";
        state.progress = 100;
        state.phase = "Ready.";
        state.finishedAt = new Date().toISOString();
      } catch (err) {
        if (!this.aborted) {
          state.status = "failed";
          state.error = err.message || String(err);
        }
        state.finishedAt = new Date().toISOString();
      } finally {
        this.child = null;
      }
    })();

    return this.snapshot();
  }

  /** npm lives next to node when bundled; fall back to PATH. */
  async resolveNpm() {
    const candidates = [];
    if (process.platform === "win32") {
      candidates.push(path.join(this.root, "app", "tools", "node-win", "npm.cmd"));
    } else {
      candidates.push(path.join(this.root, "app", "tools", "node-linux", "bin", "npm"));
      candidates.push(path.join(this.root, "app", "tools", "node-mac", "bin", "npm"));
    }
    for (const candidate of candidates) {
      if (fs.existsSync(candidate)) return { command: candidate, args: [] };
    }
    const probe = await run(process.platform === "win32" ? "npm.cmd" : "npm", ["--version"], { timeoutMs: 20000 });
    if (probe.ok) return { command: process.platform === "win32" ? "npm.cmd" : "npm", args: [] };
    return null;
  }
}

module.exports = {
  BackendInstaller,
  installTarget,
  detect,
  LLAMA_RELEASE,
  WHISPER_RELEASE,
};
