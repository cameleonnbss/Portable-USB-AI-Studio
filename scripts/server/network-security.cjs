/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * Network hardening helpers, kept free of Express/HTTP state so they can be
 * unit-tested without starting a server.
 */

"use strict";

const crypto = require("crypto");
const path = require("path");

const SESSION_COOKIE = "studio_lan_session";
const SESSION_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
const LOGIN_WINDOW_MS = 5 * 60 * 1000;
const LOGIN_MAX_ATTEMPTS = 8;

// A phone can chat and generate, but it must never open a shell, install or run
// third-party code, drive the desktop, replace the app, or read the secrets.
const REMOTE_BLOCKED_PREFIXES = [
  "/api/terminal",
  "/api/llm/import-path",
  "/api/desktop",
  "/api/plugins",
  "/api/agent",
  "/api/backup",
  "/api/update",
  "/api/network/code",
  "/api/network/login",
  "/api/server",
  "/api/studio/prefs",
  "/api/studio/migrate",
  "/api/usb",
  "/api/products",
];

function normalizeAddress(address) {
  const value = String(address || "").trim().toLowerCase();
  if (value.startsWith("::ffff:")) return value.slice(7);
  return value;
}

function isLoopbackAddress(address) {
  const value = normalizeAddress(address);
  return value === "::1" || value === "0:0:0:0:0:0:0:1" || value === "localhost" || /^127\./.test(value);
}

function parseCookies(header) {
  const cookies = {};
  for (const part of String(header || "").split(";")) {
    const index = part.indexOf("=");
    if (index < 1) continue;
    const name = part.slice(0, index).trim();
    if (!name) continue;
    cookies[name] = decodeURIComponent(part.slice(index + 1).trim());
  }
  return cookies;
}

function createAccessCode() {
  return String(crypto.randomInt(100000, 1000000));
}

function createSessionToken(secret, now = Date.now()) {
  if (!secret) return "";
  const issued = String(now);
  const signature = crypto.createHmac("sha256", secret).update(`lan:${issued}`).digest("hex");
  return `${issued}.${signature}`;
}

function verifySessionToken(token, secret, now = Date.now(), maxAgeMs = SESSION_MAX_AGE_MS) {
  if (!token || !secret) return false;
  const [issued, signature] = String(token).split(".");
  if (!/^\d+$/.test(issued || "") || !/^[a-f0-9]{64}$/.test(signature || "")) return false;
  const expected = crypto.createHmac("sha256", secret).update(`lan:${issued}`).digest("hex");
  const given = Buffer.from(signature, "hex");
  const wanted = Buffer.from(expected, "hex");
  if (given.length !== wanted.length || !crypto.timingSafeEqual(given, wanted)) return false;
  const age = now - Number(issued);
  return age >= 0 && age <= maxAgeMs;
}

// Browsers mark a request made by another site as cross-site. A missing header
// means a local tool (curl, a test, a native client), which has no ambient
// cookie and cannot be used for CSRF.
function isCrossSiteRequest(headers = {}) {
  const site = String(headers["sec-fetch-site"] || "").toLowerCase();
  return Boolean(site) && site !== "same-origin" && site !== "none";
}

function isPrivatePreviewHost(hostHeader) {
  const raw = String(hostHeader || "").trim().toLowerCase();
  if (raw.startsWith("[")) {
    const end = raw.indexOf("]");
    return end > 1 && isLoopbackAddress(raw.slice(1, end));
  }
  const host = raw.split(":")[0];
  if (isLoopbackAddress(host)) return true;
  return /^10\./.test(host)
    || /^192\.168\./.test(host)
    || /^172\.(1[6-9]|2\d|3[01])\./.test(host);
}

function isAllowedOrigin(origin, hostHeader, allowedOrigins = [], headers = {}) {
  if (!origin) return true;
  // A sandboxed preview iframe sends an opaque origin. The cross-site check
  // still runs first, so a real foreign page (Sec-Fetch-Site: cross-site) is
  // rejected before this value can help it.
  if (origin === "null") return true;
  if (Array.isArray(allowedOrigins) && allowedOrigins.includes(origin)) return true;
  let parsed;
  try {
    parsed = new URL(origin);
  } catch (_) {
    return false;
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return false;
  const originHost = parsed.host.toLowerCase();
  if (originHost === String(hostHeader || "").toLowerCase()) return true;
  const safeHeaders = headers && typeof headers === "object" ? headers : {};
  // A reverse proxy can preserve the public hostname in X-Forwarded-Host while
  // it rewrites Host to the local address. Only that same hostname is allowed.
  const forwardedHosts = String(safeHeaders["x-forwarded-host"] || "")
    .split(",")
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean);
  if (forwardedHosts.includes(originHost)) return true;
  // Hosted preview proxy: an HTTPS page on *.freebuff.site / *.style.dev reaches
  // the local server through a loopback/private Host and the proxy does not
  // forward the public host. Cross-site requests were already rejected from
  // Sec-Fetch-Site, so only the same preview page passes this check.
  const forwardedProto = String(safeHeaders["x-forwarded-proto"] || "").split(",")[0].trim().toLowerCase();
  if (parsed.protocol === "https:"
    && forwardedProto === "https"
    && isPrivatePreviewHost(hostHeader)
    && /^([a-z0-9-]+\.)+(freebuff\.site|style\.dev)$/i.test(parsed.hostname)) {
    return true;
  }
  return false;
}

// Resolve a URL to a file inside the built frontend. Returns null for any
// traversal, encoded traversal, NUL byte or malformed escape.
function resolveStaticRequest(distDir, rawUrl) {
  const raw = String(rawUrl || "/").split("?")[0].split("#")[0] || "/";
  let pathname;
  try {
    pathname = decodeURIComponent(raw);
  } catch (_) {
    return null;
  }
  if (!pathname.startsWith("/") || pathname.includes("\0")) return null;
  const relative = pathname.replace(/^\/+/, "");
  const filePath = path.resolve(distDir, relative || "index.html");
  const inside = path.relative(path.resolve(distDir), filePath);
  if (inside.startsWith("..") || path.isAbsolute(inside)) return null;
  return {
    pathname,
    filePath,
    hasExtension: Boolean(path.extname(filePath)),
  };
}

function isRemoteBlockedPath(pathname) {
  const value = String(pathname || "");
  return REMOTE_BLOCKED_PREFIXES.some((prefix) => value === prefix || value.startsWith(`${prefix}/`) || value.startsWith(prefix));
}

function securityHeaders() {
  return {
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
    "Permissions-Policy": "camera=(), geolocation=(), microphone=(self)",
    "Content-Security-Policy": [
      "default-src 'self'",
      "base-uri 'self'",
      "object-src 'none'",
      "frame-ancestors 'none'",
      "form-action 'self'",
      "img-src 'self' data: blob:",
      "media-src 'self' blob:",
      "font-src 'self' data:",
      "style-src 'self' 'unsafe-inline'",
      "script-src 'self'",
      "connect-src 'self'",
      "worker-src 'self' blob:",
    ].join("; "),
  };
}

module.exports = {
  SESSION_COOKIE,
  SESSION_MAX_AGE_MS,
  LOGIN_WINDOW_MS,
  LOGIN_MAX_ATTEMPTS,
  REMOTE_BLOCKED_PREFIXES,
  normalizeAddress,
  isLoopbackAddress,
  parseCookies,
  createAccessCode,
  createSessionToken,
  verifySessionToken,
  isCrossSiteRequest,
  isAllowedOrigin,
  isPrivatePreviewHost,
  resolveStaticRequest,
  isRemoteBlockedPath,
  securityHeaders,
};
