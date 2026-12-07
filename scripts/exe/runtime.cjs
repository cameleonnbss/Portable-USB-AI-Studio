/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

// Shared launcher helpers used by `entry.cjs` (start the studio) and
// `cli.cjs` (command-line mode of the same executable / bundle).

const fs = require("fs");
const http = require("http");
const net = require("net");
const os = require("os");
const path = require("path");
const { spawn } = require("child_process");

const DEFAULT_PORT = 1420;
const PORT_ATTEMPTS = 50;
const READY_TIMEOUT_MS = 30000;

/**
 * Ask the studio on this port for its health payload. Resolves with the parsed
 * payload when a studio answers, or null for a closed port / foreign service.
 */
function probeStudio(port, timeoutMs = 1200, bodyLimit = 8192) {
  return new Promise((resolve) => {
    const request = http.get({ host: "127.0.0.1", port, path: "/api/health", timeout: timeoutMs }, (response) => {
      let body = "";
      response.setEncoding("utf8");
      response.on("data", (chunk) => { if (body.length < bodyLimit) body += chunk; });
      response.on("end", () => {
        try {
          const data = JSON.parse(body);
          // `/api/health` reports `ok: false` when optional backends are absent,
          // which is normal before a model is installed — the build field is
          // what proves a studio is answering here.
          if (response.statusCode !== 200 || !data || !(data.build || data.version)) return resolve(null);
          resolve(data);
        } catch (_) {
          resolve(null);
        }
      });
    });
    request.on("timeout", () => { request.destroy(); resolve(null); });
    request.on("error", () => resolve(null));
  });
}

async function isStudioRunning(port) {
  return Boolean(await probeStudio(port));
}

function isPortFree(port) {
  return new Promise((resolve) => {
    const probe = net.createServer();
    probe.once("error", () => resolve(false));
    probe.once("listening", () => probe.close(() => resolve(true)));
    probe.listen(port, "0.0.0.0");
  });
}

async function pickPort(start = DEFAULT_PORT) {
  for (let port = start; port < start + PORT_ATTEMPTS; port += 1) {
    if (await isPortFree(port)) return port;
  }
  throw new Error(`No free port between ${start} and ${start + PORT_ATTEMPTS - 1}.`);
}

function canWrite(directory) {
  const probe = path.join(directory, `.studio-write-test-${process.pid}`);
  try {
    fs.writeFileSync(probe, "ok");
    fs.rmSync(probe, { force: true });
    return true;
  } catch (_) {
    return false;
  }
}

function appDataRoot(platform = process.platform) {
  const base = platform === "win32"
    ? process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming")
    : platform === "darwin"
      ? path.join(os.homedir(), "Library", "Application Support")
      : process.env.XDG_DATA_HOME || path.join(os.homedir(), ".local", "share");
  return path.join(base, "Portable-AI-Studio");
}

// A read-only location (Program Files, a mounted image, a locked USB stick)
// still needs somewhere to keep models and outputs, so fall back to app data.
// When running from source, the project folder is the data folder.
function resolveDataRoot({ env = process.env, execPath = process.execPath, packaged = Boolean(process.pkg) } = {}) {
  if (env.STUDIO_ROOT) return path.resolve(env.STUDIO_ROOT);
  const programDir = packaged ? path.dirname(execPath) : path.join(__dirname, "..", "..");
  if (canWrite(programDir)) return programDir;
  return appDataRoot();
}

function openBrowser(url, { noBrowser = false } = {}) {
  if (noBrowser) return;
  const options = { detached: true, stdio: "ignore" };
  const child = process.platform === "win32"
    ? spawn("cmd", ["/c", "start", "", url], options)
    : process.platform === "darwin"
      ? spawn("open", [url], options)
      : spawn("xdg-open", [url], options);
  child.on("error", () => {});
  child.unref();
}

function waitUntilReady(port, timeoutMs = READY_TIMEOUT_MS) {
  const url = `http://127.0.0.1:${port}/api/health`;
  const startedAt = Date.now();
  return new Promise((resolve) => {
    const tick = () => {
      if (Date.now() - startedAt > timeoutMs) { resolve(false); return; }
      http.get(url, { timeout: 1500 }, (response) => {
        response.resume();
        if (response.statusCode === 200) resolve(true);
        else setTimeout(tick, 300);
      }).on("error", () => setTimeout(tick, 300));
    };
    tick();
  });
}

// Port of the studio already answering, if any.
async function listRunningStudios(startPort = DEFAULT_PORT) {
  const found = [];
  for (let port = startPort; port < startPort + PORT_ATTEMPTS; port += 1) {
    const health = await probeStudio(port);
    if (health) found.push({ port, health });
  }
  return found;
}

async function findRunningStudio(startPort = DEFAULT_PORT, options = {}) {
  const preferred = Number(process.env.PORT || 0);
  if (Number.isInteger(preferred) && preferred > 0) {
    const health = await probeStudio(preferred);
    if (health) return preferred;
  }

  const found = [];
  for (let port = startPort; port < startPort + PORT_ATTEMPTS; port += 1) {
    const health = await probeStudio(port);
    if (health) found.push({ port, health });
  }
  if (!found.length) return null;

  // Several copies of the studio can run side by side (a test copy, an older
  // install). Prefer the one serving the same data folder, so `studio agent`
  // and `studio status` talk to this copy rather than a stranger.
  if (options.root) {
    const wanted = path.resolve(options.root);
    const match = found.find((entry) => entry.health && entry.health.root && path.resolve(entry.health.root) === wanted);
    if (match) return match.port;
  }
  return found[0].port;
}

function requestStudioJson(port, pathname, timeoutMs = 5000) {
  return new Promise((resolve, reject) => {
    const request = http.get({ host: "127.0.0.1", port, path: pathname, timeout: timeoutMs }, (response) => {
      let body = "";
      response.setEncoding("utf8");
      response.on("data", (chunk) => { body += chunk; });
      response.on("end", () => {
        try {
          resolve(JSON.parse(body));
        } catch (_) {
          reject(new Error(`The studio answered something that is not JSON (HTTP ${response.statusCode}).`));
        }
      });
    });
    request.on("timeout", () => request.destroy(new Error(`No answer from the studio on port ${port}.`)));
    request.on("error", reject);
  });
}

function parseArgs(argv = []) {
  const flags = {};
  const positionals = [];
  for (let index = 0; index < argv.length; index += 1) {
    const arg = String(argv[index]);
    if (arg === "-h") {
      flags.help = true;
    } else if (arg.startsWith("--")) {
      const [key, inline] = arg.slice(2).split("=");
      if (inline !== undefined) {
        flags[key] = inline;
      } else if (argv[index + 1] !== undefined && !String(argv[index + 1]).startsWith("--")) {
        flags[key] = argv[index + 1];
        index += 1;
      } else {
        flags[key] = true;
      }
    } else {
      positionals.push(arg);
    }
  }
  return { flags, positionals };
}

function formatBytes(bytes) {
  const value = Number(bytes) || 0;
  if (value >= 1024 ** 4) return `${(value / 1024 ** 4).toFixed(2)} TB`;
  if (value >= 1024 ** 3) return `${(value / 1024 ** 3).toFixed(2)} GB`;
  if (value >= 1024 ** 2) return `${(value / 1024 ** 2).toFixed(1)} MB`;
  if (value >= 1024) return `${(value / 1024).toFixed(1)} KB`;
  return `${value} B`;
}

const MODEL_FOLDERS = [
  { key: "image", label: "Image checkpoints", folder: path.join("app", "models") },
  { key: "text", label: "Text models (GGUF)", folder: path.join("app", "llm-models") },
  { key: "speech", label: "Speech models", folder: path.join("app", "speech-models") },
  { key: "tts", label: "TTS models", folder: path.join("app", "tts-models") },
  { key: "openvino", label: "OpenVINO models", folder: path.join("app", "openvino-models") },
];

function modelInventory(root) {
  return MODEL_FOLDERS.map((entry) => {
    const directory = path.join(root, entry.folder);
    const files = [];
    try {
      for (const name of fs.readdirSync(directory)) {
        const file = path.join(directory, name);
        const stats = fs.statSync(file);
        if (stats.isFile() && !name.endsWith(".part")) {
          files.push({ name, bytes: stats.size });
        }
      }
    } catch (_) {}
    files.sort((left, right) => left.name.localeCompare(right.name));
    return {
      kind: entry.key,
      label: entry.label,
      folder: entry.folder,
      count: files.length,
      bytes: files.reduce((total, file) => total + file.bytes, 0),
      files,
    };
  });
}

module.exports = {
  DEFAULT_PORT,
  PORT_ATTEMPTS,
  READY_TIMEOUT_MS,
  isStudioRunning,
  probeStudio,
  listRunningStudios,
  isPortFree,
  pickPort,
  canWrite,
  appDataRoot,
  resolveDataRoot,
  openBrowser,
  waitUntilReady,
  findRunningStudio,
  requestStudioJson,
  parseArgs,
  formatBytes,
  modelInventory,
  MODEL_FOLDERS,
};
