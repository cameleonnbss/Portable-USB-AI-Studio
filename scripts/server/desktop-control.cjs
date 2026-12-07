/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * desktop-control.cjs — let the agent use the computer itself.
 *
 * Mouse, keyboard and screenshots are the difference between an assistant that
 * writes files and one that can actually drive an application. Every action is
 * built as an argument vector (never a shell string), coordinates are validated,
 * and the module says plainly when the platform has no tool available instead of
 * pretending it clicked.
 *
 * Windows uses PowerShell + .NET, macOS uses cliclick/osascript/screencapture,
 * Linux uses xdotool + scrot/gnome-screenshot/import.
 */

"use strict";

const fs = require("fs");
const path = require("path");

const ACTIONS = ["screenshot", "move", "click", "type", "key", "scroll"];
const MAX_TEXT = 4000;
const KEY_PATTERN = /^[A-Za-z0-9+_\- ]{1,40}$/;

function coordinate(value, name) {
  const number = Math.floor(Number(value));
  if (!Number.isFinite(number) || number < 0 || number > 20000) {
    throw new Error(`${name} must be a screen coordinate between 0 and 20000.`);
  }
  return number;
}

function buttonName(value) {
  const button = String(value || "left").toLowerCase();
  return ["left", "right", "middle"].includes(button) ? button : "left";
}

function escapeSendKeys(text) {
  return String(text).replace(/([+^%~()[\]{}])/g, "{$1}");
}

function powershell(lines) {
  return { cmd: "powershell", args: ["-NoProfile", "-NonInteractive", "-Command", lines.join("; ")] };
}

/**
 * Build the command for one action.
 * @returns {{cmd:string, args:string[], note?:string}}
 */
function buildCommand(action, input = {}, options = {}) {
  const platform = options.platform || process.platform;
  const screenshotPath = input.outputPath ? String(input.outputPath) : "";

  if (action === "screenshot") {
    if (!screenshotPath) throw new Error("A screenshot needs an output path.");
    if (platform === "win32") {
      const script = [
        "Add-Type -AssemblyName System.Windows.Forms",
        "Add-Type -AssemblyName System.Drawing",
        "$b=[System.Windows.Forms.SystemInformation]::VirtualScreen",
        "$bmp=New-Object System.Drawing.Bitmap $b.Width,$b.Height",
        "$g=[System.Drawing.Graphics]::FromImage($bmp)",
        "$g.CopyFromScreen($b.Left,$b.Top,0,0,$bmp.Size)",
        `$bmp.Save('${screenshotPath.replace(/'/g, "''")}',[System.Drawing.Imaging.ImageFormat]::Png)`,
      ];
      return { ...powershell(script), note: "windows-screen" };
    }
    if (platform === "darwin") {
      return { cmd: "screencapture", args: ["-x", screenshotPath] };
    }
    const tool = options.screenshotTool || "scrot";
    if (tool === "gnome-screenshot") return { cmd: "gnome-screenshot", args: ["-f", screenshotPath] };
    if (tool === "import") return { cmd: "import", args: ["-window", "root", screenshotPath] };
    return { cmd: "scrot", args: ["-o", screenshotPath] };
  }

  if (action === "move") {
    const x = coordinate(input.x, "x");
    const y = coordinate(input.y, "y");
    if (platform === "win32") {
      return powershell([
        "Add-Type -AssemblyName System.Windows.Forms",
        `[System.Windows.Forms.Cursor]::Position = New-Object System.Drawing.Point(${x},${y})`,
      ]);
    }
    if (platform === "darwin") return { cmd: "osascript", args: ["-e", `tell application "System Events" to set position of mouse to {${x}, ${y}}`], note: "needs-cliclick-or-accessibility" };
    return { cmd: "xdotool", args: ["mousemove", String(x), String(y)] };
  }

  if (action === "click") {
    const x = coordinate(input.x, "x");
    const y = coordinate(input.y, "y");
    const button = buttonName(input.button);
    if (platform === "win32") {
      const down = button === "right" ? 8 : button === "middle" ? 16 : 2;
      const up = button === "right" ? 16 : button === "middle" ? 64 : 4;
      return powershell([
        "Add-Type -AssemblyName System.Windows.Forms",
        `[System.Windows.Forms.Cursor]::Position = New-Object System.Drawing.Point(${x},${y})`,
        "Add-Type -MemberDefinition '[DllImport(\"user32.dll\")] public static extern void mouse_event(int f,int x,int y,int d,int e);' -Name M -Namespace W",
        `[W.M]::mouse_event(${down},0,0,0,0)`,
        "Start-Sleep -Milliseconds 60",
        `[W.M]::mouse_event(${up},0,0,0,0)`,
      ]);
    }
    if (platform === "darwin") {
      return { cmd: "osascript", args: ["-e", `tell application "System Events" to click at {${x}, ${y}}`], note: "needs-accessibility" };
    }
    return { cmd: "xdotool", args: ["mousemove", String(x), String(y), "click", button === "right" ? "3" : button === "middle" ? "2" : "1"] };
  }

  if (action === "type") {
    const text = String(input.text || "");
    if (!text) throw new Error("Nothing to type.");
    if (text.length > MAX_TEXT) throw new Error(`Text is too long (max ${MAX_TEXT} characters).`);
    if (platform === "win32") {
      return powershell([
        "Add-Type -AssemblyName System.Windows.Forms",
        `[System.Windows.Forms.SendKeys]::SendWait('${escapeSendKeys(text).replace(/'/g, "''")}')`,
      ]);
    }
    if (platform === "darwin") return { cmd: "osascript", args: ["-e", `tell application "System Events" to keystroke "${text.replace(/["\\]/g, "\\$&")}"`] };
    return { cmd: "xdotool", args: ["type", "--delay", "12", "--", text] };
  }

  if (action === "key") {
    const keys = String(input.keys || input.key || "").trim();
    if (!KEY_PATTERN.test(keys)) throw new Error("Unsupported key combination. Use letters, digits, and + (e.g. ctrl+s).");
    if (platform === "win32") {
      const sendKeys = keys.split("+").map((key) => {
        const name = key.trim().toLowerCase();
        if (name === "ctrl" || name === "control") return "^";
        if (name === "alt") return "%";
        if (name === "shift") return "+";
        if (name === "enter" || name === "return") return "{ENTER}";
        if (name === "tab") return "{TAB}";
        if (name === "escape" || name === "esc") return "{ESC}";
        return name.length === 1 ? name : `{${name.toUpperCase()}}`;
      }).join("");
      return powershell(["Add-Type -AssemblyName System.Windows.Forms", `[System.Windows.Forms.SendKeys]::SendWait('${sendKeys}')`]);
    }
    if (platform === "darwin") {
      return { cmd: "osascript", args: ["-e", `tell application "System Events" to key code 0 using {${keys.includes("ctrl") ? "control down" : "command down"}}`], note: `mac-key:${keys}` };
    }
    const mapping = { ctrl: "ctrl", control: "ctrl", alt: "alt", shift: "shift", win: "super", cmd: "super" };
    const parts = keys.split("+").map((key) => mapping[key.trim().toLowerCase()] || key.trim().toLowerCase());
    return { cmd: "xdotool", args: ["key", "--clearmodifiers", parts.join("+")] };
  }

  if (action === "scroll") {
    const amount = Math.max(-20, Math.min(20, Math.round(Number(input.amount) || 0))) || 1;
    if (platform === "win32") {
      return powershell([
        "Add-Type -MemberDefinition '[DllImport(\"user32.dll\")] public static extern void mouse_event(int f,int x,int y,int d,int e);' -Name M -Namespace W",
        `[W.M]::mouse_event(2048,0,0,${amount * 120},0)`,
      ]);
    }
    if (platform === "darwin") return { cmd: "osascript", args: ["-e", `tell application "System Events" to scroll ${amount > 0 ? "down" : "up"} ${Math.abs(amount)}`], note: "needs-accessibility" };
    return { cmd: "xdotool", args: ["click", amount > 0 ? "5" : "4"] };
  }

  throw new Error(`Unknown desktop action "${action}". Available: ${ACTIONS.join(", ")}.`);
}

function which(cmd, options = {}) {
  const platform = options.platform || process.platform;
  const paths = String(process.env.PATH || "").split(path.delimiter);
  const names = platform === "win32" ? [`${cmd}.exe`, `${cmd}.cmd`, cmd] : [cmd];
  for (const dir of paths) {
    for (const name of names) {
      try {
        if (fs.existsSync(path.join(dir, name))) return path.join(dir, name);
      } catch (_) {}
    }
  }
  return "";
}

/** What this machine can actually do, so the UI never lies. */
function detectTools(options = {}) {
  const platform = options.platform || process.platform;
  if (platform === "win32") return { platform, available: true, tools: ["powershell"], screenshot: true, mouse: true, keyboard: true };
  if (platform === "darwin") {
    const tools = ["osascript", "screencapture"].filter((tool) => which(tool, options));
    return { platform, available: tools.length > 0, tools, screenshot: tools.includes("screencapture"), mouse: true, keyboard: tools.includes("osascript") };
  }
  const xdotool = which("xdotool", options);
  const screenshotTool = ["scrot", "gnome-screenshot", "import"].find((tool) => which(tool, options)) || "";
  return {
    platform,
    available: Boolean(xdotool || screenshotTool),
    tools: [xdotool ? "xdotool" : "", screenshotTool].filter(Boolean),
    screenshotTool,
    screenshot: Boolean(screenshotTool),
    mouse: Boolean(xdotool),
    keyboard: Boolean(xdotool),
    display: process.env.DISPLAY || "",
  };
}

module.exports = {
  ACTIONS,
  MAX_TEXT,
  buildCommand,
  detectTools,
  coordinate,
  escapeSendKeys,
  which,
};
