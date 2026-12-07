"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const devices = require("../server/devices.cjs");

test("a pairing code has six digits and an expiry", () => {
  const pairing = devices.createPairing();
  assert.match(pairing.code, /^\d{6}$/);
  assert.equal(pairing.used, false);
  assert.ok(pairing.expiresAt > pairing.createdAt);
});

test("redeeming the right code returns a device and burns the invitation", () => {
  const pairing = devices.createPairing();
  const result = devices.redeemPairing({ pairing, code: pairing.code, name: "Pixel", platform: "android" });
  assert.equal(result.device.name, "Pixel");
  assert.equal(result.device.platform, "android");
  assert.match(result.device.token, /^[a-z0-9]{32}$/);
  assert.equal(result.pairing.used, true);
  assert.equal(devices.isExpired(result.pairing), true);
});

test("a wrong or empty code is refused", () => {
  const pairing = devices.createPairing();
  assert.throws(() => devices.redeemPairing({ pairing, code: "000000" }), /Wrong pairing code/);
  assert.throws(() => devices.redeemPairing({ pairing, code: "" }), /Wrong pairing code/);
});

test("an expired pairing is refused", () => {
  const pairing = devices.createPairing({ ttlMs: 60000, now: () => 1000 });
  assert.throws(() => devices.redeemPairing({ pairing, code: pairing.code, now: () => 999999999 }), /expired/);
});

test("codes are normalised before comparison", () => {
  const pairing = { ...devices.createPairing(), code: "123456" };
  const result = devices.redeemPairing({ pairing, code: "123 456" });
  assert.equal(result.device.name, "Device");
});

test("tokens verify and unknown tokens do not", () => {
  const pairing = devices.createPairing();
  const { device, devices: list } = devices.redeemPairing({ pairing, code: pairing.code, name: "Mac" });
  assert.equal(devices.verifyToken(list, device.token).id, device.id);
  assert.equal(devices.verifyToken(list, "nope"), null);
  assert.equal(devices.verifyToken(list, ""), null);
});

test("public devices never expose the token", () => {
  const pairing = devices.createPairing();
  const { device } = devices.redeemPairing({ pairing, code: pairing.code, name: "PC" });
  const listed = devices.listDevices([device]);
  assert.equal(listed[0].token, undefined);
  assert.equal(listed[0].name, "PC");
});
