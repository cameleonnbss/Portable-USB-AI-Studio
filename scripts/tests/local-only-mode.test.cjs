/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * A real server in local-only mode: loopback bind, token from the console,
 * cookie after the first token link, and no answer for another interface.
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

function request({ port, host = "127.0.0.1", pathname = "/", headers = {} }) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host, port, path: pathname, timeout: 5000, headers }, (res) => {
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
    req.end();
  });
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function lanAddress() {
  for (const interfaces of Object.values(os.networkInterfaces())) {
    for (const address of interfaces || []) {
      if (address.family === "IPv4" && !address.internal) return address.address;
    }
  }
  return "";
}

test("local-only mode binds loopback and needs the printed token", { timeout: 30000 }, async (t) => {
  const port = await freePort();
  const configDir = fs.mkdtempSync(path.join(os.tmpdir(), "studio-local-only-"));
  const child = spawn(process.execPath, [path.join(root, "scripts", "server", "serve.cjs")], {
    env: {
      ...process.env,
      PORT: String(port),
      STUDIO_CONFIG_DIR: configDir,
      STUDIO_LOCAL_ONLY: "1",
      STUDIO_ALLOW_SHARED_ROOT: "1",
      STUDIO_NO_PREWARM: "1",
      STUDIO_NO_BROWSER: "1",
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

  let up = false;
  for (let attempt = 0; attempt < 60; attempt += 1) {
    try {
      const res = await request({ port, pathname: "/" });
      if (res.status === 401) { up = true; break; }
    } catch (_) {}
    await sleep(200);
  }
  assert.equal(up, true, `server did not start:\n${log.slice(-2000)}`);

  const match = log.match(/Access token:\s*([A-Za-z0-9_-]{20,})/);
  assert.ok(match, "the console must print the access token");
  const token = match[1];
  assert.match(log, /Local-only mode: 127\.0\.0\.1 only/);
  assert.match(log, /Local only: http:\/\/127\.0\.0\.1:\d+\/\?token=/);

  const page = await request({ port, pathname: "/", headers: { Accept: "text/html" } });
  assert.equal(page.status, 401);
  assert.match(page.body, /token/i);
  assert.doesNotMatch(page.body, new RegExp(token));

  const api = await request({ port, pathname: "/api/health", headers: { Accept: "application/json" } });
  assert.equal(api.status, 401);
  assert.match(JSON.parse(api.body).error, /local-only/i);

  const wrong = await request({ port, pathname: `/?token=${token}x` });
  assert.equal(wrong.status, 401);

  const login = await request({ port, pathname: `/?token=${token}` });
  assert.equal(login.status, 303);
  assert.equal(login.headers.location, "/");
  const cookie = String(login.headers["set-cookie"] || "").split(";")[0];
  assert.match(cookie, /^studio_local_token=/);
  assert.match(String(login.headers["set-cookie"]), /HttpOnly/);

  const health = await request({ port, pathname: "/api/health", headers: { Cookie: cookie } });
  assert.equal(health.status, 200);

  const status = await request({ port, pathname: "/api/network", headers: { Cookie: cookie } });
  assert.equal(status.status, 200);
  const network = JSON.parse(status.body);
  assert.equal(network.localOnly, true);
  assert.equal(network.host, "127.0.0.1");
  assert.equal(network.enabled, false);
  assert.equal(JSON.stringify(network).includes(token), false, "the token never enters an API response");

  // A second route cannot open without the token, even with a bearer header typo.
  const badBearer = await request({
    port,
    pathname: "/api/health",
    headers: { Authorization: `Bearer ${token}x` },
  });
  assert.equal(badBearer.status, 401);
  const goodBearer = await request({
    port,
    pathname: "/api/health",
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.equal(goodBearer.status, 200);

  const ip = lanAddress();
  if (ip) {
    const lan = await request({ host: ip, port, pathname: "/" }).then((res) => res.status).catch(() => 0);
    assert.equal(lan, 0, "another interface must not accept a connection");
  }
});
