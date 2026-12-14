/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * Local-only mode keeps the listener on 127.0.0.1 and asks for a long random
 * token, printed in the console. The token is useful when a reverse proxy or a
 * port forward exposes the local port by mistake. Pure helpers only.
 */

"use strict";

const crypto = require("crypto");

const TOKEN_COOKIE = "studio_local_token";
const TOKEN_MIN_LENGTH = 20;

function createLocalToken() {
  return crypto.randomBytes(24).toString("base64url");
}

function normalizeToken(value) {
  const token = String(value || "").trim();
  if (token.length < TOKEN_MIN_LENGTH || token.length > 256) return "";
  return token;
}

function sameToken(a, b) {
  const left = Buffer.from(String(a || ""));
  const right = Buffer.from(String(b || ""));
  if (!left.length || left.length !== right.length) return false;
  return crypto.timingSafeEqual(left, right);
}

function tokenFromHeaders(headers = {}) {
  const auth = String(headers.authorization || "");
  if (/^Bearer\s+/i.test(auth)) return auth.replace(/^Bearer\s+/i, "").trim();
  const direct = String(headers["x-studio-token"] || "").trim();
  if (direct) return direct;
  for (const part of String(headers.cookie || "").split(";")) {
    const index = part.indexOf("=");
    if (index < 1) continue;
    if (part.slice(0, index).trim() !== TOKEN_COOKIE) continue;
    try {
      return decodeURIComponent(part.slice(index + 1).trim());
    } catch (_) {
      return "";
    }
  }
  return "";
}

function tokenAuthorized(headers, expected) {
  const wanted = normalizeToken(expected);
  if (!wanted) return false;
  return sameToken(tokenFromHeaders(headers), wanted);
}

function tokenCookie(token) {
  return `${TOKEN_COOKIE}=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=2592000`;
}

function localOnlyUrl(port, token) {
  return `http://127.0.0.1:${Number(port) || 1420}/?token=${encodeURIComponent(String(token || ""))}`;
}

module.exports = {
  TOKEN_COOKIE,
  TOKEN_MIN_LENGTH,
  createLocalToken,
  normalizeToken,
  tokenFromHeaders,
  tokenAuthorized,
  tokenCookie,
  localOnlyUrl,
};
