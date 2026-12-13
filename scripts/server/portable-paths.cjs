/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * One place for the paths that must follow a copied studio folder. Tests use
 * path.win32 to prove the Windows layout without claiming a Windows run.
 */

const path = require("path");

function pathForPlatform(platform) {
  return platform === "win32" ? path.win32 : path.posix;
}

function buildPortablePaths(root, platform = process.platform, arch = process.arch) {
  const p = pathForPlatform(platform);
  const appDir = p.join(root, "app");
  const isWindows = platform === "win32";
  const isMac = platform === "darwin";
  const backendRoot = p.join(appDir, "llm-backend");

  const backendCandidates = isWindows
    ? ["cpu", "vulkan", "cuda", "hip", "sycl"].map((kind) =>
      p.join(backendRoot, "win", kind, "llama-server.exe"))
    : isMac
      ? [arch === "arm64" ? "arm64" : "x64", arch === "arm64" ? "x64" : "arm64"].map((kind) =>
        p.join(backendRoot, "mac", kind, "llama-server"))
      : ["cpu", "vulkan", "cuda", "rocm", "sycl"].map((kind) =>
        p.join(backendRoot, "linux", kind, "llama-server"));

  return {
    root,
    appDir,
    distIndex: p.join(appDir, "dist", "index.html"),
    llmModels: p.join(appDir, "llm-models"),
    imageModels: p.join(appDir, "models"),
    chatHistory: p.join(appDir, "chat-history"),
    configDir: p.join(appDir, "config"),
    backendCandidates,
    imageBackend: isWindows
      ? p.join(appDir, "backend", "win", "cpu", "sd-cpu.exe")
      : isMac
        ? p.join(appDir, "backend", "mac", "sd")
        : p.join(appDir, "backend", "linux", "cpu", "sd-server-cpu"),
  };
}

module.exports = { pathForPlatform, buildPortablePaths };
