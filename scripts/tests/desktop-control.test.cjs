"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const desktop = require("../server/desktop-control.cjs");

test("coordinates are validated", () => {
  assert.equal(desktop.coordinate(12.9, "x"), 12);
  assert.throws(() => desktop.coordinate(-1, "x"), /between 0 and 20000/);
  assert.throws(() => desktop.coordinate("abc", "y"), /between 0 and 20000/);
});

test("windows click builds a PowerShell mouse event", () => {
  const command = desktop.buildCommand("click", { x: 100, y: 200, button: "right" }, { platform: "win32" });
  assert.equal(command.cmd, "powershell");
  const script = command.args.join(" ");
  assert.match(script, /Point\(100,200\)/);
  assert.match(script, /mouse_event\(8,0,0,0,0\)/);
  assert.match(script, /mouse_event\(16,0,0,0,0\)/);
});

test("linux move and click use xdotool argument vectors", () => {
  const move = desktop.buildCommand("move", { x: 5, y: 6 }, { platform: "linux" });
  assert.deepEqual(move, { cmd: "xdotool", args: ["mousemove", "5", "6"] });
  const click = desktop.buildCommand("click", { x: 5, y: 6, button: "middle" }, { platform: "linux" });
  assert.deepEqual(click.args, ["mousemove", "5", "6", "click", "2"]);
});

test("typing is passed as a single argument, never a shell string", () => {
  const command = desktop.buildCommand("type", { text: "hello; rm -rf / && echo" }, { platform: "linux" });
  assert.equal(command.cmd, "xdotool");
  assert.equal(command.args[command.args.length - 1], "hello; rm -rf / && echo");
  assert.equal(command.args.includes(";"), false);
});

test("SendKeys special characters are escaped on Windows", () => {
  assert.equal(desktop.escapeSendKeys("a+b(c)"), "a{+}b{(}c{)}");
  const command = desktop.buildCommand("type", { text: "50% ok" }, { platform: "win32" });
  assert.match(command.args.join(" "), /\{50%\} ok|50\{%\} ok/);
});

test("keys are whitelisted and mapped", () => {
  assert.throws(() => desktop.buildCommand("key", { keys: "'; rm -rf /" }, { platform: "linux" }), /Unsupported key/);
  const linux = desktop.buildCommand("key", { keys: "ctrl+s" }, { platform: "linux" });
  assert.deepEqual(linux.args, ["key", "--clearmodifiers", "ctrl+s"]);
  const windows = desktop.buildCommand("key", { keys: "ctrl+s" }, { platform: "win32" });
  assert.match(windows.args.join(" "), /\^s/);
});

test("screenshots need a path and use the platform tool", () => {
  assert.throws(() => desktop.buildCommand("screenshot", {}, { platform: "linux" }), /output path/);
  const mac = desktop.buildCommand("screenshot", { outputPath: "/tmp/a.png" }, { platform: "darwin" });
  assert.deepEqual(mac, { cmd: "screencapture", args: ["-x", "/tmp/a.png"] });
  const linux = desktop.buildCommand("screenshot", { outputPath: "/tmp/a.png" }, { platform: "linux", screenshotTool: "gnome-screenshot" });
  assert.deepEqual(linux, { cmd: "gnome-screenshot", args: ["-f", "/tmp/a.png"] });
});

test("scroll is clamped", () => {
  const command = desktop.buildCommand("scroll", { amount: 999 }, { platform: "linux" });
  assert.equal(command.args[1], "5");
});

test("unknown actions are refused", () => {
  assert.throws(() => desktop.buildCommand("rm", {}, { platform: "linux" }), /Unknown desktop action/);
});

test("tool detection never claims a capability it lacks", () => {
  const windows = desktop.detectTools({ platform: "win32" });
  assert.equal(windows.available, true);
  assert.equal(windows.mouse, true);
  const linux = desktop.detectTools({ platform: "linux" });
  assert.equal(typeof linux.available, "boolean");
  assert.equal(typeof linux.mouse, "boolean");
});
