/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * End-to-end check of the phone-access gate. It starts a real server on a
 * temporary config folder, enables LAN access, and proves that a non-loopback
 * client needs the code and can never reach host-control endpoints.
 */

"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");
const { spawn } = require("node:child_process");
const test = require("node:test");

const root = path.resolve(__dirname, "..", "..");

function freePort() {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.once("error", reject);
    probe.listen(0, "127.0.0.1", () => {
      const port = probe.address().port;
      probe.close(() => resolve(port));
    });
  });
}

function lanAddress() {
  for (const interfaces of Object.values(os.networkInterfaces())) {
    for (const address of interfaces || []) {
      if (address.family === "IPv4" && !address.internal) return address.address;
    }
  }
  return "";
}

function request({ port, host = "127.0.0.1", method = "GET", pathname = "/", headers = {}, body = null }) {
  return new Promise((resolve, reject) => {
    const payload = body === null ? null : Buffer.from(body);
    const req = http.request({
      host,
      port,
      method,
      path: pathname,
      timeout: 8000,
      headers: {
        ...headers,
        ...(payload ? { "Content-Length": payload.length } : {}),
      },
    }, (res) => {
      const chunks = [];
      res.on("data", (chunk) => chunks.push(chunk));
      res.on("end", () => resolve({
        status: res.statusCode,
        headers: res.headers,
        body: Buffer.concat(chunks).toString("utf8"),
      }));
    });
    req.on("timeout", () => req.destroy(new Error("request timed out")));
    req.on("error", reject);
    if (payload) req.write(payload);
    req.end();
  });
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

test("LAN access is code-protected and host-only actions stay local", { timeout: 45000 }, async (t) => {
  const ip = lanAddress();
  if (!ip) {
    t.skip("no non-loopback IPv4 interface in this environment");
    return;
  }

  const port = await freePort();
  const configDir = fs.mkdtempSync(path.join(os.tmpdir(), "studio-lan-test-"));
  const child = spawn(process.execPath, [path.join(root, "scripts", "server", "serve.cjs")], {
    env: {
      ...process.env,
      PORT: String(port),
      STUDIO_CONFIG_DIR: configDir,
      STUDIO_HOST: "0.0.0.0",
      STUDIO_NO_PREWARM: "1",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let log = "";
  child.stdout.on("data", (chunk) => { log += chunk.toString(); });
  child.stderr.on("data", (chunk) => { log += chunk.toString(); });

  t.after(() => {
    try { child.kill("SIGTERM"); } catch (_) {}
    try { fs.rmSync(configDir, { recursive: true, force: true }); } catch (_) {}
  });

  // Wait for the HTTP listener.
  let up = false;
  for (let attempt = 0; attempt < 60; attempt += 1) {
    try {
      const res = await request({ port, pathname: "/api/health" });
      if (res.status === 200) { up = true; break; }
    } catch (_) {}
    await sleep(250);
  }
  assert.equal(up, true, `server did not start:\n${log.slice(-2000)}`);

  // LAN is off: a non-loopback request gets a clear refusal.
  const off = await request({ host: ip, port, pathname: "/api/health", headers: { Accept: "application/json" } });
  assert.equal(off.status, 403);

  // Enable it on the host and read the six-digit code.
  const enabled = await request({
    port,
    method: "POST",
    pathname: "/api/network",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ enabled: true }),
  });
  assert.equal(enabled.status, 200);
  const status = JSON.parse(enabled.body);
  assert.equal(status.enabled, true);
  assert.match(status.code, /^\d{6}$/);

  // A phone sees the lock screen, never the app.
  const rootPage = await request({ host: ip, port, pathname: "/", headers: { Accept: "text/html" } });
  assert.equal(rootPage.status, 302);
  assert.equal(rootPage.headers.location, "/lan");

  const loginPage = await request({ host: ip, port, pathname: "/lan", headers: { Accept: "text/html" } });
  assert.equal(loginPage.status, 200);
  assert.match(loginPage.headers["content-security-policy"], /default-src 'none'/);
  assert.match(loginPage.body, /access code/i);
  assert.doesNotMatch(loginPage.body, /fonts\.googleapis\.com/);

  const wrong = await request({
    host: ip,
    port,
    method: "POST",
    pathname: "/api/network/login",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: "code=000000",
  });
  assert.equal(wrong.status, 401);

  const login = await request({
    host: ip,
    port,
    method: "POST",
    pathname: "/api/network/login",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: `code=${status.code}`,
  });
  assert.equal(login.status, 303);
  let cookie = String(login.headers["set-cookie"] || "").split(";")[0];
  assert.match(cookie, /^studio_lan_session=\d+\.[a-f0-9]{64}$/);

  const health = await request({ host: ip, port, pathname: "/api/health", headers: { Cookie: cookie } });
  assert.equal(health.status, 200);

  const remoteStatus = await request({ host: ip, port, pathname: "/api/network", headers: { Cookie: cookie } });
  assert.equal(remoteStatus.status, 200);
  assert.equal(JSON.parse(remoteStatus.body).code, undefined, "the code must never leave the host");

  // A remembered device is not asked again: the same cookie still works.
  const remembered = await request({ host: ip, port, pathname: "/api/health", headers: { Cookie: cookie } });
  assert.equal(remembered.status, 200);

  // Forget all devices: the old cookie stops working, the code does not change.
  const forget = await request({ port, method: "POST", pathname: "/api/network/forget-devices" });
  assert.equal(forget.status, 200);
  const forgotten = await request({ host: ip, port, pathname: "/api/health", headers: { Cookie: cookie } });
  assert.equal(forgotten.status, 401, "a forgotten device must ask for the code again");
  const relogin = await request({
    host: ip,
    port,
    method: "POST",
    pathname: "/api/network/login",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: `code=${status.code}`,
  });
  assert.equal(relogin.status, 303);
  cookie = String(relogin.headers["set-cookie"] || "").split(";")[0];
  assert.equal((await request({ host: ip, port, pathname: "/api/health", headers: { Cookie: cookie } })).status, 200);

  const remoteToggle = await request({
    host: ip,
    port,
    method: "POST",
    pathname: "/api/network",
    headers: { Cookie: cookie, "Content-Type": "application/json" },
    body: JSON.stringify({ enabled: false }),
  });
  assert.equal(remoteToggle.status, 403);

  for (const pathname of ["/api/terminal", "/api/plugins/run", "/api/backup/export", "/api/desktop/mouse"]) {
    const res = await request({ host: ip, port, method: pathname === "/api/terminal" ? "POST" : "GET", pathname, headers: { Cookie: cookie, "Content-Type": "application/json" }, body: pathname === "/api/terminal" ? "{}" : null });
    assert.equal(res.status, 403, pathname);
  }

  // A traversal attempt cannot read the config, even with a valid session.
  const traversal = await request({ host: ip, port, pathname: "/../config/studio-prefs.json", headers: { Cookie: cookie } });
  assert.equal(traversal.status, 404);

  // A foreign site cannot drive the studio, even from localhost.
  const evil = await request({
    port,
    method: "POST",
    pathname: "/api/network",
    headers: { Origin: "https://evil.example", "Content-Type": "application/json" },
    body: JSON.stringify({ enabled: false }),
  });
  assert.equal(evil.status, 403);

  // Every response carries the hardening headers.
  assert.equal(health.headers["x-frame-options"], "DENY");
  assert.equal(health.headers["x-content-type-options"], "nosniff");
  assert.match(health.headers["content-security-policy"], /frame-ancestors 'none'/);

  // Turn it back off and check that the listener returns to loopback.
  const disable = await request({
    port,
    method: "POST",
    pathname: "/api/network",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ enabled: false }),
  });
  assert.equal(disable.status, 200);
  await sleep(1200);
  const closed = await request({ host: ip, port, pathname: "/api/health" }).then(() => false).catch(() => true);
  assert.equal(closed, true, "remote port must close after phone access is turned off");
});
