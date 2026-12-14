/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const {
  TOKEN_COOKIE,
  createLocalToken,
  normalizeToken,
  tokenFromHeaders,
  tokenAuthorized,
  tokenCookie,
  localOnlyUrl,
} = require("../server/local-access.cjs");

test("a local token is long and different on each call", () => {
  const first = createLocalToken();
  const second = createLocalToken();
  assert.ok(first.length >= 30);
  assert.notEqual(first, second);
  assert.equal(normalizeToken(first), first);
  assert.equal(normalizeToken("short"), "");
});

test("the token is read from a cookie, a bearer header or its own header", () => {
  const token = createLocalToken();
  assert.equal(tokenFromHeaders({ cookie: `${TOKEN_COOKIE}=${token}` }), token);
  assert.equal(tokenFromHeaders({ authorization: `Bearer ${token}` }), token);
  assert.equal(tokenFromHeaders({ "x-studio-token": token }), token);
  assert.equal(tokenFromHeaders({ cookie: "other=1" }), "");
});

test("only the exact token opens the studio, and empty expected values never pass", () => {
  const token = createLocalToken();
  assert.equal(tokenAuthorized({ "x-studio-token": token }, token), true);
  assert.equal(tokenAuthorized({ "x-studio-token": token + "x" }, token), false);
  assert.equal(tokenAuthorized({ "x-studio-token": token }, ""), false);
  assert.equal(tokenAuthorized({}, token), false);
});

test("the cookie is HttpOnly and the console link carries the token", () => {
  const token = createLocalToken();
  const cookie = tokenCookie(token);
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /SameSite=Lax/);
  assert.match(cookie, new RegExp(`^${TOKEN_COOKIE}=`));
  assert.equal(localOnlyUrl(3000, token), `http://127.0.0.1:3000/?token=${token}`);
});
