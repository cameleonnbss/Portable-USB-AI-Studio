/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * devices.cjs — pair a phone, a Mac or another PC with this studio.
 *
 * A studio is useful on one machine only until another device can join it. This
 * module issues short-lived pairing codes, redeems them for a device token, and
 * verifies that token later. No account, no cloud: the code is shown on the PC
 * and typed (or scanned) on the other device on the same network.
 *
 * Pure state functions with an injectable clock, so the whole flow is testable.
 */

"use strict";

const DEFAULT_TTL_MS = 10 * 60 * 1000;
const MAX_DEVICES = 32;

function randomCode() {
  return String(Math.floor(100000 + Math.random() * 900000));
}

function randomToken() {
  let token = "";
  const alphabet = "abcdefghijklmnopqrstuvwxyz0123456789";
  for (let i = 0; i < 32; i++) token += alphabet[Math.floor(Math.random() * alphabet.length)];
  return token;
}

function normalizeCode(value) {
  return String(value || "").replace(/[^0-9]/g, "").slice(0, 6);
}

/** Create a pairing invitation (code + one-time token material). */
function createPairing({ ttlMs = DEFAULT_TTL_MS, now = Date.now } = {}) {
  const createdAt = now();
  return {
    code: randomCode(),
    secret: randomToken(),
    createdAt,
    expiresAt: createdAt + Math.max(60000, Number(ttlMs) || DEFAULT_TTL_MS),
    used: false,
  };
}

function isExpired(pairing, now = Date.now()) {
  return !pairing || pairing.used === true || now >= Number(pairing.expiresAt || 0);
}

/**
 * Redeem a code. Returns a device with its token; the invitation is single-use.
 * @param {{pairing:object, devices?:Array, code:string, name?:string, platform?:string, now?:Function}} input
 */
function redeemPairing({ pairing, devices = [], code, name = "", platform = "", now = Date.now } = {}) {
  if (isExpired(pairing, now())) throw new Error("This pairing code has expired. Generate a new one on the studio.");
  if (!normalizeCode(code) || normalizeCode(code) !== normalizeCode(pairing.code)) {
    throw new Error("Wrong pairing code.");
  }
  const device = {
    id: `dev_${now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    name: String(name || platform || "Device").slice(0, 60),
    platform: String(platform || "unknown").slice(0, 20),
    token: randomToken(),
    joinedAt: new Date(now()).toISOString(),
    lastSeenAt: new Date(now()).toISOString(),
  };
  const next = [...devices, device].slice(-MAX_DEVICES);
  return { device, devices: next, pairing: { ...pairing, used: true } };
}

function verifyToken(devices, token, now = Date.now) {
  const wanted = String(token || "");
  if (!wanted) return null;
  const device = (devices || []).find((entry) => entry.token === wanted);
  if (!device) return null;
  device.lastSeenAt = new Date(now()).toISOString();
  return device;
}

function publicDevice(device) {
  return { id: device.id, name: device.name, platform: device.platform, joinedAt: device.joinedAt, lastSeenAt: device.lastSeenAt };
}

function listDevices(devices) {
  return (devices || []).map(publicDevice);
}

module.exports = {
  DEFAULT_TTL_MS,
  MAX_DEVICES,
  normalizeCode,
  createPairing,
  isExpired,
  redeemPairing,
  verifyToken,
  publicDevice,
  listDevices,
};
