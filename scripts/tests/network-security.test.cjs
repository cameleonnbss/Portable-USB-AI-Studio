/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const security = require("../server/network-security.cjs");

const root = path.resolve(__dirname, "..", "..");
const dist = path.join(root, "app", "dist");

test("only loopback addresses count as local", () => {
  for (const address of ["127.0.0.1", "127.0.0.9", "::1", "::ffff:127.0.0.1", "0:0:0:0:0:0:0:1"]) {
    assert.equal(security.isLoopbackAddress(address), true, address);
  }
  for (const address of ["192.168.1.20", "10.0.0.5", "::ffff:192.168.1.20", "172.17.0.1", ""]) {
    assert.equal(security.isLoopbackAddress(address), false, address);
  }
});

test("static requests cannot escape the dist folder", () => {
  for (const url of [
    "/../config/studio-prefs.json",
    "/..%2fconfig%2fstudio-prefs.json",
    "/%2e%2e/%2e%2e/etc/passwd",
    "/assets/../../config/api-keys.json",
    "/%00/index.html",
    "/%E0%A4%A",
  ]) {
    assert.equal(security.resolveStaticRequest(dist, url), null, url);
  }
});

test("normal static requests stay inside the dist folder", () => {
  for (const url of ["/", "/index.html", "/assets/index-abc.js", "/fonts/outfit-latin.woff2", "/gallery/route"]) {
    const resolved = security.resolveStaticRequest(dist, url);
    assert.ok(resolved, url);
    assert.equal(path.relative(dist, resolved.filePath).startsWith(".."), false, url);
  }
  const index = security.resolveStaticRequest(dist, "/");
  assert.equal(path.basename(index.filePath), "index.html");
  assert.equal(security.resolveStaticRequest(dist, "/gallery/route").hasExtension, false);
  assert.equal(security.resolveStaticRequest(dist, "/assets/index-abc.js").hasExtension, true);
});

test("session tokens are signed, time-limited and not forgeable", () => {
  const secret = "a".repeat(64);
  const issued = Date.now();
  const token = security.createSessionToken(secret, issued);
  assert.equal(security.verifySessionToken(token, secret, issued + 1000), true);
  assert.equal(security.verifySessionToken(token, "b".repeat(64), issued + 1000), false);
  assert.equal(security.verifySessionToken(token, secret, issued + security.SESSION_MAX_AGE_MS + 1), false);
  assert.equal(security.verifySessionToken(`${issued}.${"0".repeat(64)}`, secret, issued), false);
  assert.equal(security.verifySessionToken("", secret), false);
});

test("cookies are parsed and the access code has six digits", () => {
  const cookies = security.parseCookies("a=1; studio_lan_session=123.abc; empty=");
  assert.equal(cookies.studio_lan_session, "123.abc");
  assert.equal(cookies.a, "1");
  assert.match(security.createAccessCode(), /^\d{6}$/);
});

test("cross-site requests and foreign origins are rejected", () => {
  assert.equal(security.isCrossSiteRequest({}), false);
  assert.equal(security.isCrossSiteRequest({ "sec-fetch-site": "same-origin" }), false);
  assert.equal(security.isCrossSiteRequest({ "sec-fetch-site": "none" }), false);
  assert.equal(security.isCrossSiteRequest({ "sec-fetch-site": "cross-site" }), true);
  assert.equal(security.isCrossSiteRequest({ "sec-fetch-site": "same-site" }), true);

  assert.equal(security.isAllowedOrigin("", "localhost:1420"), true);
  assert.equal(security.isAllowedOrigin("null", "localhost:1420"), true);
  assert.equal(security.isAllowedOrigin("https://studio.example", "127.0.0.1:1420", ["https://studio.example"]), true);
  assert.equal(security.isAllowedOrigin("https://other.example", "127.0.0.1:1420", ["https://studio.example"]), false);
  assert.equal(security.isAllowedOrigin("http://localhost:1420", "localhost:1420"), true);
  assert.equal(security.isAllowedOrigin("http://192.168.1.5:1420", "192.168.1.5:1420"), true);
  assert.equal(security.isAllowedOrigin("https://evil.example", "localhost:1420"), false);
  assert.equal(security.isAllowedOrigin("http://localhost:9999", "localhost:1420"), false);
  assert.equal(security.isAllowedOrigin("file:///tmp/x", "localhost:1420"), false);
});

test("the hosted preview proxy may post to its own page without opening other sites", () => {
  const preview = "https://pv-abc-agent37.freebuff.site";
  // The proxy forwards the public hostname in X-Forwarded-Host.
  assert.equal(
    security.isAllowedOrigin(preview, "127.0.0.1:3000", [], { "x-forwarded-host": "pv-abc-agent37.freebuff.site" }),
    true,
  );
  // The Freebuff proxy rewrites Host to the container address and keeps no
  // forwarded host, but adds X-Forwarded-Proto: https.
  assert.equal(
    security.isAllowedOrigin(preview, "127.0.0.1:3000", [], { "x-forwarded-proto": "https" }),
    true,
  );
  assert.equal(
    security.isAllowedOrigin(preview, "10.90.129.96:3000", [], { "x-forwarded-proto": "https" }),
    true,
  );
  // Still refused: foreign origins, look-alike suffixes, plain HTTP and a
  // public Host that is not the local preview proxy.
  assert.equal(
    security.isAllowedOrigin("https://evil.example", "127.0.0.1:3000", [], { "x-forwarded-proto": "https" }),
    false,
  );
  assert.equal(
    security.isAllowedOrigin("https://pv-abc.freebuff.site.evil.example", "127.0.0.1:3000", [], { "x-forwarded-proto": "https" }),
    false,
  );
  assert.equal(
    security.isAllowedOrigin("http://pv-abc.freebuff.site", "127.0.0.1:3000", [], { "x-forwarded-proto": "https" }),
    false,
  );
  assert.equal(
    security.isAllowedOrigin(preview, "studio.example.com:3000", [], { "x-forwarded-proto": "https" }),
    false,
  );
  assert.equal(
    security.isAllowedOrigin("https://evil.example", "127.0.0.1:3000", [], { "x-forwarded-host": "pv-abc-agent37.freebuff.site" }),
    false,
  );
  assert.equal(security.isPrivatePreviewHost("127.0.0.1:3000"), true);
  assert.equal(security.isPrivatePreviewHost("10.90.129.96:3000"), true);
  assert.equal(security.isPrivatePreviewHost("192.168.1.4:3000"), true);
  assert.equal(security.isPrivatePreviewHost("8.8.8.8:3000"), false);
});

test("remote devices cannot reach host-control endpoints", () => {
  for (const url of [
    "/api/terminal",
    "/api/terminal/stream",
    "/api/plugins/run",
    "/api/agent/tools",
    "/api/backup/export",
    "/api/network/code",
    "/api/network/login",
    "/api/update/install",
    "/api/desktop/mouse",
    "/api/server/stop",
  ]) {
    assert.equal(security.isRemoteBlockedPath(url), true, url);
  }
  for (const url of ["/api/health", "/api/chat/stream", "/api/llm/start", "/api/outputs", "/api/settings/public", "/api/network"]) {
    assert.equal(security.isRemoteBlockedPath(url), false, url);
  }
});

test("every response carries the security headers", () => {
  const headers = security.securityHeaders();
  assert.equal(headers["X-Frame-Options"], "DENY");
  assert.equal(headers["X-Content-Type-Options"], "nosniff");
  assert.equal(headers["Referrer-Policy"], "no-referrer");
  assert.match(headers["Content-Security-Policy"], /default-src 'self'/);
  assert.match(headers["Content-Security-Policy"], /frame-ancestors 'none'/);
  assert.match(headers["Content-Security-Policy"], /font-src 'self'/);
});

test("the frontend does not call Google Fonts", () => {
  const html = fs.readFileSync(path.join(root, "app", "frontend", "index.html"), "utf8");
  assert.doesNotMatch(html, /fonts\.googleapis\.com/);
  assert.doesNotMatch(html, /fonts\.gstatic\.com/);
  assert.match(html, /\/fonts\/outfit-latin\.woff2/);
});
