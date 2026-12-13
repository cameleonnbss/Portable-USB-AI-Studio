/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

// Builds the studio as one self-contained executable per target.
//
//   node scripts/build-exe.cjs                 # Windows x64 (what most users want)
//   node scripts/build-exe.cjs --targets win-x64,linux-x64
//   node scripts/build-exe.cjs --skip-build     # reuse app/dist
//
// The exe embeds the server and the built frontend. Models, outputs, chats and
// settings stay in folders next to the exe, so the whole studio can live on a
// USB drive.

const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const ROOT = path.resolve(__dirname, "..");
const DIST = path.join(ROOT, "app", "dist");
const FRONTEND = path.join(ROOT, "app", "frontend");
const MANIFEST = path.join(ROOT, "package.json");
const OUT_DIR = path.join(ROOT, "dist-exe");

const args = process.argv.slice(2);
const valueOf = (name) => {
  const inline = args.find((arg) => arg.startsWith(`${name}=`));
  if (inline) return inline.slice(name.length + 1);
  const index = args.indexOf(name);
  return index > -1 ? args[index + 1] : null;
};

const targets = (valueOf("--targets") || "win-x64")
  .split(",")
  .map((target) => target.trim())
  .filter(Boolean);

const TARGETS = {
  "win-x64": { platform: "win32", step: 1, suffix: ".exe", magic: "MZ" },
  "win-arm64": { platform: "win32", step: 1, suffix: ".exe", magic: "MZ" },
  "linux-x64": { platform: "linux", step: 0, suffix: "", magic: "\u007fELF" },
  "linux-arm64": { platform: "linux", step: 0, suffix: "", magic: "\u007fELF" },
  "macos-x64": { platform: "darwin", step: 0, suffix: "", magic: null },
  "macos-arm64": { platform: "darwin", step: 0, suffix: "", magic: null },
};

function run(command, commandArgs, options = {}) {
  const result = spawnSync(command, commandArgs, {
    cwd: options.cwd || ROOT,
    stdio: "inherit",
    env: { ...process.env, ...(options.env || {}) },
  });
  if (result.status !== 0) {
    throw new Error(`${command} ${commandArgs.join(" ")} failed with exit code ${result.status}`);
  }
}

function ensureFrontendBuild(skipBuild) {
  if (skipBuild) {
    if (!fs.existsSync(path.join(DIST, "index.html"))) {
      throw new Error("app/dist/index.html is missing — run without --skip-build first.");
    }
    return;
  }
  console.log("\n▸ Building the frontend…");
  run("npm", ["run", "build"], { cwd: FRONTEND });
}

function verifyOutput(file, target) {
  const spec = TARGETS[target];
  if (!fs.existsSync(file)) throw new Error(`Expected ${file} to exist after packaging.`);
  const size = fs.statSync(file).size;
  if (size < 5 * 1024 * 1024) {
    throw new Error(`${path.basename(file)} is only ${(size / 1024 / 1024).toFixed(1)} MB — the frontend assets were probably not embedded.`);
  }
  if (spec.magic) {
    const header = fs.readFileSync(file).subarray(0, 4).toString("binary");
    if (!header.startsWith(spec.magic)) {
      throw new Error(`${path.basename(file)} does not look like a ${target} executable.`);
    }
  }
  if (target.startsWith("macos")) {
    // Mach-O 64-bit (little endian) or a universal binary.
    const magic = fs.readFileSync(file).subarray(0, 4).toString("hex");
    if (!["cffaedfe", "cefaedfe", "cafebabe"].includes(magic)) {
      throw new Error(`${path.basename(file)} does not look like a macOS Mach-O executable (magic ${magic}).`);
    }
  }
  return size;
}

function buildTarget(target) {
  const spec = TARGETS[target];
  if (!spec) throw new Error(`Unknown target "${target}". Known targets: ${Object.keys(TARGETS).join(", ")}`);
  const output = path.join(OUT_DIR, `PortableAIStudio-${target}${spec.suffix}`);

  console.log(`\n▸ Packaging ${target}…`);
  run("npx", [
    "--yes",
    "pkg@5.8.1",
    MANIFEST,
    "--targets",
    `node18-${target}`,
    "--output",
    output,
  ]);

  const size = verifyOutput(output, target);
  console.log(`  ✓ ${path.relative(ROOT, output)} (${(size / 1024 / 1024).toFixed(1)} MB)`);
  return { target, output, size };
}

function main() {
  const skipBuild = args.includes("--skip-build");
  fs.mkdirSync(OUT_DIR, { recursive: true });
  ensureFrontendBuild(skipBuild);

  const built = targets.map(buildTarget);

  console.log("\nDone. Copy the executable anywhere — it creates its models, outputs and settings folders next to itself:");
  for (const item of built) {
    console.log(`  • ${item.output}`);
  }
  console.log("");
}

try {
  main();
} catch (err) {
  console.error(`\n✗ ${err.message}`);
  process.exitCode = 1;
}
