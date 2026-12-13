/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * Read-only installation report for a copied studio folder. It checks the
 * program, the llama.cpp backend, downloaded text models, free space and write
 * access. The only writes are temporary probe files, removed immediately.
 */

const fs = require("fs");
const net = require("net");
const path = require("path");
const { buildPortablePaths } = require("./portable-paths.cjs");

const MIN_FREE_BYTES = 512 * 1024 * 1024;

function formatBytes(bytes) {
  const value = Number(bytes) || 0;
  if (value <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const index = Math.min(units.length - 1, Math.floor(Math.log(value) / Math.log(1024)));
  return `${(value / (1024 ** index)).toFixed(index === 0 ? 0 : 1)} ${units[index]}`;
}

function countByExtension(dir, extension) {
  try {
    return fs.readdirSync(dir).filter((name) => name.toLowerCase().endsWith(extension)).sort();
  } catch (_) {
    return [];
  }
}

function writeProbe(dir) {
  if (!dir || !fs.existsSync(dir)) return false;
  const probe = path.join(dir, `.studio-install-check-${process.pid}-${Date.now()}.tmp`);
  try {
    fs.writeFileSync(probe, "ok", "utf8");
    fs.unlinkSync(probe);
    return true;
  } catch (_) {
    try { fs.unlinkSync(probe); } catch (_) {}
    return false;
  }
}

function freeBytesFor(target) {
  try {
    const stats = fs.statfsSync(target);
    const available = Number(stats.bavail) * Number(stats.bsize);
    return Number.isFinite(available) && available >= 0 ? available : null;
  } catch (_) {
    return null;
  }
}

function diskSpaceFor(target) {
  try {
    const stats = fs.statfsSync(target);
    const blockSize = Number(stats.bsize);
    const total = Number(stats.blocks) * blockSize;
    const free = Number(stats.bavail) * blockSize;
    if (!Number.isFinite(total) || total <= 0) return { freeBytes: null, totalBytes: null, usedBytes: null };
    const safeFree = Number.isFinite(free) && free >= 0 ? free : 0;
    return {
      freeBytes: safeFree,
      totalBytes: total,
      usedBytes: Math.max(0, total - safeFree),
    };
  } catch (_) {
    return { freeBytes: null, totalBytes: null, usedBytes: null };
  }
}

function nodeRuntimeFor(root, platform) {
  const p = platform === "win32" ? path.win32 : path.posix;
  const tools = p.join(root, "app", "tools");
  const file = platform === "win32"
    ? p.join(tools, "node-win", "node.exe")
    : platform === "darwin"
      ? p.join(tools, "node-mac", "bin", "node")
      : p.join(tools, "node-linux", "bin", "node");
  return { path: file, folder: p.dirname(file) };
}

function nodeInstallGesture(platform) {
  if (platform === "win32") return "Close the studio, then run windows.bat again from the USB drive. It downloads the portable Node runtime into app/tools/node-win.";
  if (platform === "darwin") return "Close the studio, then run bash mac.sh again from the USB drive. It downloads the portable Node runtime into app/tools/node-mac.";
  return "Close the studio, then run bash linux.sh again from the USB drive. It downloads the portable Node runtime into app/tools/node-linux.";
}

function backendChoice(paths) {
  const existing = paths.backendCandidates.filter((candidate) => fs.existsSync(candidate));
  return { existing, selected: existing[0] || null };
}

/**
 * @param {object} options
 * @param {string} options.root       Copied studio folder.
 * @param {string} [options.platform] Defaults to this process.
 * @param {string} [options.arch]     Defaults to this process.
 * @param {number|null} [options.freeBytes] Inject for tests; otherwise statfs.
 */
function checkInstallation({ root, platform = process.platform, arch = process.arch, freeBytes = undefined, port = null } = {}) {
  if (!root) throw new Error("root is required");
  const paths = buildPortablePaths(path.resolve(root), platform, arch);
  const checks = [];
  const add = (check) => checks.push(check);

  const appExists = fs.existsSync(paths.appDir);
  add({
    id: "app",
    label: "Studio folder",
    ok: appExists,
    detail: appExists ? paths.root : `Missing folder: ${paths.root}`,
  });

  const distExists = fs.existsSync(paths.distIndex);
  add({
    id: "frontend",
    label: "Interface build",
    ok: distExists,
    detail: distExists ? "app/dist/index.html found" : `Missing ${paths.distIndex}`,
  });

  const backend = backendChoice(paths);
  add({
    id: "backend",
    label: "Text backend",
    ok: backend.existing.length > 0,
    detail: backend.existing.length > 0
      ? backend.existing[0]
      : `No llama.cpp backend found. Checked: ${paths.backendCandidates.join(", ")}`,
  });

  const nodeFile = nodeRuntimeFor(paths.root, platform);
  const nodeOk = fs.existsSync(nodeFile.path);
  const nodeVersion = nodeOk && platform === process.platform ? process.version : "";
  add({
    id: "node",
    label: "Node runtime",
    ok: nodeOk,
    detail: nodeOk
      ? `${nodeVersion || "found"} at ${nodeFile.path}`
      : `Missing ${nodeFile.path}. ${nodeInstallGesture(platform)}`,
  });

  const modelFiles = countByExtension(paths.llmModels, ".gguf");
  add({
    id: "models",
    label: "Text models",
    ok: modelFiles.length > 0,
    detail: modelFiles.length > 0
      ? `${modelFiles.length} model(s): ${modelFiles.slice(0, 4).join(", ")}${modelFiles.length > 4 ? ", …" : ""}`
      : `No .gguf file in ${paths.llmModels}`,
  });

  const disk = freeBytes === undefined ? diskSpaceFor(paths.root) : { freeBytes, totalBytes: null, usedBytes: null };
  const free = disk.freeBytes === undefined ? null : disk.freeBytes;
  add({
    id: "space",
    label: "Free space",
    ok: free !== null && free >= MIN_FREE_BYTES,
    detail: free === null
      ? "Could not read the free space."
      : `${formatBytes(free)} free. At least ${formatBytes(MIN_FREE_BYTES)} is needed.`,
  });

  if (port && Number(port.port) > 0) {
    const ok = port.free === true || port.usedByStudio === true;
    add({
      id: "port",
      label: "Text engine port",
      ok,
      detail: port.free === true
        ? `Port ${port.port} is free.`
        : port.usedByStudio === true
          ? `Port ${port.port} is used by this studio's text engine.`
          : `Port ${port.port} is busy: ${port.error || "another program holds it"}.`,
    });
  }

  const writeTargets = [
    ["root", "Studio folder", paths.root],
    ["models-write", "Models folder", paths.llmModels],
    ["chat-write", "Conversations folder", paths.chatHistory],
  ];
  for (const [id, label, dir] of writeTargets) {
    const exists = fs.existsSync(dir);
    const writable = writeProbe(dir);
    add({
      id,
      label: `${label} write access`,
      ok: exists && writable,
      detail: !exists ? `Missing folder: ${dir}` : writable ? "Write test passed" : `Cannot write in ${dir}`,
    });
  }

  const chatFiles = countByExtension(paths.chatHistory, ".json");
  add({
    id: "conversations",
    label: "Conversations",
    ok: fs.existsSync(paths.chatHistory),
    detail: fs.existsSync(paths.chatHistory)
      ? `${chatFiles.length} saved file(s) in app/chat-history`
      : `Missing folder: ${paths.chatHistory}`,
  });

  const failed = checks.filter((check) => !check.ok);
  return {
    ok: failed.length === 0,
    root: paths.root,
    platform,
    arch,
    freeBytes: free,
    freeSize: free === null ? "unknown" : formatBytes(free),
    totalBytes: disk.totalBytes,
    usedBytes: disk.usedBytes,
    freeFraction: disk.totalBytes ? Math.max(0, Math.min(1, free / disk.totalBytes)) : null,
    minimumFreeBytes: MIN_FREE_BYTES,
    models: { count: modelFiles.length, names: modelFiles },
    node: {
      ok: nodeOk,
      path: nodeFile.path,
      version: nodeVersion,
      source: nodeOk ? "bundled" : "missing",
    },
    installGesture: {
      node: nodeInstallGesture(platform),
      models: "Open Model Manager, choose Qwen2.5 0.5B (0.5 GB), press Download, wait for the end, then press Load.",
      space: `Free at least ${formatBytes(MIN_FREE_BYTES)} on the USB drive, or copy the studio to a larger drive.`,
    },
    backend: backend.selected,
    checks,
    summary: failed.length === 0
      ? "Installation ready: program, backend, models, space and write access are all present."
      : `${failed.length} problem(s): ${failed.map((check) => check.label).join(", ")}.`,
    generatedAt: new Date().toISOString(),
  };
}

function probeLocalPort(port, host = "127.0.0.1") {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.unref();
    server.once("error", (err) => resolve({ port: Number(port), free: false, error: err.code || err.message }));
    server.listen(Number(port), host, () => {
      server.close(() => resolve({ port: Number(port), free: true, error: "" }));
    });
  });
}

function stampFor(date) {
  const pad = (value) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}_${pad(date.getHours())}-${pad(date.getMinutes())}-${pad(date.getSeconds())}`;
}

/** Write the dated text report the Server screen offers for download. */
function writeInstallReport(report, { root, now = new Date(), version = "" } = {}) {
  if (!root) throw new Error("root is required");
  const dir = path.join(root, "app", "reports");
  fs.mkdirSync(dir, { recursive: true });
  const base = `installation-${stampFor(now)}`;
  let name = `${base}.txt`;
  let filePath = path.join(dir, name);
  for (let index = 2; fs.existsSync(filePath) && index < 100; index += 1) {
    name = `${base}-${index}.txt`;
    filePath = path.join(dir, name);
  }

  const lines = [
    "Portable AI Studio - installation report",
    `Version: ${version || "unknown"}`,
    `Date: ${now.toISOString()}`,
    `Folder: ${report.root}`,
    `Platform: ${report.platform}/${report.arch}`,
    `Summary: ${report.summary}`,
    `Node runtime: ${report.node?.ok ? (report.node.version || "found") : "missing"}${report.node?.path ? ` (${report.node.path})` : ""}`,
    `Free space: ${report.freeSize}${report.totalBytes ? ` of ${formatBytes(report.totalBytes)}` : ""}`,
    `Text models: ${report.models?.count || 0}${report.models?.names?.length ? ` (${report.models.names.join(", ")})` : ""}`,
    ...(report.checks || []).filter((check) => check.id === "port").map((check) => `Port: ${check.detail}`),
    "",
    "Checks:",
    ...(report.checks || []).map((check) => `${check.ok ? "[OK]" : "[!!]"} ${check.label}: ${check.detail}`),
    "",
  ];
  const text = lines.join("\n");
  fs.writeFileSync(filePath, text, "utf8");
  return { ok: true, name, path: filePath, text, createdAt: now.toISOString() };
}

module.exports = { checkInstallation, diskSpaceFor, formatBytes, MIN_FREE_BYTES, nodeRuntimeFor, probeLocalPort, writeInstallReport };
