/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

// Entry point of the single-file studio executable.
//
// The .exe carries the server code and the built frontend; this launcher keeps
// the studio portable: it picks a reachable port, makes sure the data folders
// live next to the executable (falling back to the user's app-data folder when
// the exe sits in a read-only location such as Program Files), then hands over
// to the real server and opens the studio in the default browser.

const fs = require("fs");
const http = require("http");
const net = require("net");
const os = require("os");
const path = require("path");
const { spawn } = require("child_process");

const DEFAULT_PORT = 1420;
const READY_TIMEOUT_MS = 30000;

const args = process.argv.slice(2);
const flagValue = (name) => {
  const withValue = args.find((arg) => arg.startsWith(`${name}=`));
  if (withValue) return withValue.slice(name.length + 1);
  const index = args.indexOf(name);
  return index > -1 ? args[index + 1] : null;
};
const noBrowser = args.includes("--no-browser") || process.env.STUDIO_NO_BROWSER === "1";

const requestedPort = Number(flagValue("--port") || process.env.PORT || 0);

function isStudioRunning(port) {
  return new Promise((resolve) => {
    const request = http.get({ host: "127.0.0.1", port, path: "/api/models", timeout: 1200 }, (response) => {
      let body = "";
      response.setEncoding("utf8");
      response.on("data", (chunk) => { if (body.length < 4096) body += chunk; });
      response.on("end", () => {
        try {
          const data = JSON.parse(body);
          resolve(response.statusCode === 200 && Array.isArray(data.models));
        } catch (_) {
          resolve(false);
        }
      });
    });
    request.on("timeout", () => { request.destroy(); resolve(false); });
    request.on("error", () => resolve(false));
  });
}

function isPortFree(port) {
  return new Promise((resolve) => {
    const probe = net.createServer();
    probe.once("error", () => resolve(false));
    probe.once("listening", () => probe.close(() => resolve(true)));
    probe.listen(port, "0.0.0.0");
  });
}

async function pickPort(start) {
  for (let port = start; port < start + 50; port += 1) {
    if (await isPortFree(port)) return port;
  }
  throw new Error(`No free port between ${start} and ${start + 49}.`);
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

// A read-only exe location (Program Files, a mounted image, a locked USB) still
// needs somewhere to keep models and outputs, so fall back to app data.
function resolveDataRoot() {
  if (process.env.STUDIO_ROOT) return path.resolve(process.env.STUDIO_ROOT);
  const exeDir = path.dirname(process.execPath);
  if (canWrite(exeDir)) return exeDir;
  const appData = process.platform === "win32"
    ? process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming")
    : process.platform === "darwin"
      ? path.join(os.homedir(), "Library", "Application Support")
      : process.env.XDG_DATA_HOME || path.join(os.homedir(), ".local", "share");
  return path.join(appData, "Portable-AI-Studio");
}

function openBrowser(url) {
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

function waitUntilReady(port) {
  const url = `http://127.0.0.1:${port}/api/models`;
  const startedAt = Date.now();
  return new Promise((resolve) => {
    const tick = () => {
      if (Date.now() - startedAt > READY_TIMEOUT_MS) { resolve(false); return; }
      http.get(url, { timeout: 1500 }, (response) => {
        response.resume();
        if (response.statusCode === 200) resolve(true);
        else setTimeout(tick, 300);
      }).on("error", () => setTimeout(tick, 300));
    };
    tick();
  });
}

async function main() {
  console.log("");
  console.log("  Portable AI Studio — starting…");

  const dataRoot = resolveDataRoot();
  if (dataRoot !== path.dirname(process.execPath)) {
    console.log(`  Read-only location detected — data goes to ${dataRoot}`);
  }
  fs.mkdirSync(dataRoot, { recursive: true });
  process.env.STUDIO_ROOT = dataRoot;

  const preferred = Number.isFinite(requestedPort) && requestedPort > 0 ? requestedPort : DEFAULT_PORT;

  // Double-clicking the exe twice should focus the running studio, not start a
  // second server on a second port.
  if (!process.env.PORT && await isStudioRunning(preferred)) {
    const url = `http://localhost:${preferred}`;
    console.log(`  Studio already running — opening ${url}`);
    openBrowser(url);
    return;
  }

  const port = process.env.PORT && await isPortFree(preferred) ? preferred : await pickPort(preferred);
  process.env.PORT = String(port);
  console.log(`  Data folder: ${dataRoot}`);
  console.log(`  Studio URL : http://localhost:${port}`);

  require("../server/serve.cjs");

  waitUntilReady(port).then((ready) => {
    if (ready) openBrowser(`http://localhost:${port}`);
    else console.log("  The studio did not answer in time — open the URL above manually.");
  });

  const shutdown = () => {
    console.log("\n  Stopping the studio…");
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

main().catch((err) => {
  console.error("  Could not start the studio:", err?.message || err);
  process.exitCode = 1;
});
