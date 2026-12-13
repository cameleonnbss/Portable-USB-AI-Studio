/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

// Builds the portable release bundle: ONE `.tar.gz` with the server, the
// prebuilt web UI, the plugins, the docs, the Python tools and the `studio`
// command-line launchers.
//
//   npm run build:release                 # build the frontend, then the bundle
//   npm run build:release -- --skip-build  # reuse app/dist
//
// The archive is meant to be launched from a terminal:
//
//   tar -xzf PortableAIStudio-1.5.0.tar.gz
//   cd portable-ai-studio
//   ./studio serve            # or: ./studio update check
//
// Model weights, downloaded backends and user data are never archived: they
// live beside the extracted folder or inside `app/` after the first download.

const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const { VERSION } = require("./version.cjs");
const { packTarGz, listTarGz } = require("./shared/tar.cjs");

const ROOT = path.resolve(__dirname, "..");
const FRONTEND = path.join(ROOT, "app", "frontend");
const DIST = path.join(ROOT, "app", "dist");
const OUT_DIR = path.join(ROOT, "dist-release");
const PREFIX = "portable-ai-studio";

const args = process.argv.slice(2);

// Everything that is user data, a downloaded backend, a build artifact or a
// repository internal. These never travel in the portable bundle.
const EXCLUDED = [
  ".git/",
  ".freebuff/",
  "node_modules/",
  "dist-exe/",
  "dist-release/",
  // Local captures and a local ffmpeg download are not part of the product.
  // Both are gitignored, so leave them out of a bundle built on a dev machine.
  "shots/",
  "tools/ffmpeg/",
  "app/models/",
  "app/llm-models/",
  "app/speech-models/",
  "app/tts-models/",
  "app/openvino-models/",
  "app/backend/",
  "app/llm-backend/",
  "app/speech-backend/",
  "app/tts-backend/",
  "app/outputs/",
  "app/videos/",
  "app/transcriptions/",
  "app/tts-outputs/",
  "app/tts-cache/",
  "app/tts-runtime/",
  "app/cache/",
  "app/config/",
  "app/chat-history/",
  "app/coach/",
  "app/music/",
  "app/agents/",
  "app/tools/",
];

function isExcluded(relativePath) {
  const normalized = relativePath.split(path.sep).join("/");
  if (normalized.endsWith(".part") || normalized.endsWith(".DS_Store") || normalized.endsWith("Thumbs.db")) return true;
  // Dependencies and repository internals can sit at any depth.
  const segments = normalized.split("/");
  if (segments.some((segment) => ["node_modules", ".git", ".freebuff"].includes(segment))) return true;
  return EXCLUDED.some((prefix) => normalized === prefix.slice(0, -1) || normalized.startsWith(prefix));
}

function collectEntries(directory, relativeBase = "") {
  const entries = [];
  for (const name of fs.readdirSync(directory).sort()) {
    const absolute = path.join(directory, name);
    const relative = relativeBase ? path.join(relativeBase, name) : name;
    if (isExcluded(relative)) continue;
    const stats = fs.lstatSync(absolute);
    if (stats.isSymbolicLink()) continue;
    if (stats.isDirectory()) {
      entries.push({ path: `${PREFIX}/${relative.split(path.sep).join("/")}/`, type: "dir", mode: 0o755 });
      entries.push(...collectEntries(absolute, relative));
    } else if (stats.isFile()) {
      const executable = name === "studio" || name.endsWith(".sh");
      entries.push({
        path: `${PREFIX}/${relative.split(path.sep).join("/")}`,
        data: fs.readFileSync(absolute),
        mode: executable ? 0o755 : 0o644,
      });
    }
  }
  return entries;
}

function ensureFrontendBuild(skipBuild) {
  if (skipBuild) {
    if (!fs.existsSync(path.join(DIST, "index.html"))) {
      throw new Error("app/dist/index.html is missing — run without --skip-build first.");
    }
    return;
  }
  console.log("\n▸ Building the frontend…");
  const result = spawnSync("npm", ["run", "build"], { cwd: FRONTEND, stdio: "inherit" });
  if (result.status !== 0) throw new Error(`The frontend build failed (exit code ${result.status}).`);
}

function validate(archive, entries) {
  const paths = entries.map((entry) => entry.path.replace(/\/$/, ""));
  const required = [
    `${PREFIX}/scripts/server/serve.cjs`,
    `${PREFIX}/scripts/server/updater.cjs`,
    `${PREFIX}/scripts/exe/entry.cjs`,
    `${PREFIX}/scripts/exe/cli.cjs`,
    `${PREFIX}/scripts/shared/tar.cjs`,
    `${PREFIX}/app/dist/index.html`,
    `${PREFIX}/studio`,
    `${PREFIX}/studio.cmd`,
    `${PREFIX}/package.json`,
    `${PREFIX}/docs/CLI.md`,
  ];
  for (const item of required) {
    if (!paths.includes(item)) throw new Error(`The bundle is missing ${item}.`);
  }
  if (entries.length < 40) throw new Error(`The bundle only has ${entries.length} entries — it looks incomplete.`);
  if (!archive.length) throw new Error("The archive is empty.");
  const read = listTarGz(archive);
  if (read.length !== entries.length) {
    throw new Error(`The archive lists ${read.length} entries but ${entries.length} were written.`);
  }
}

function main() {
  const skipBuild = args.includes("--skip-build");
  ensureFrontendBuild(skipBuild);

  const outDirArg = args.find((arg) => arg.startsWith("--out="));
  const outDir = outDirArg ? path.resolve(ROOT, outDirArg.slice("--out=".length)) : OUT_DIR;
  fs.mkdirSync(outDir, { recursive: true });

  console.log("\n▸ Collecting the portable bundle…");
  const entries = collectEntries(ROOT);
  const archive = packTarGz(entries);
  const filename = path.join(outDir, `PortableAIStudio-${VERSION}.tar.gz`);
  fs.writeFileSync(filename, archive);
  validate(archive, entries);

  const checksum = crypto.createHash("sha256").update(archive).digest("hex");
  const files = entries.filter((entry) => entry.type !== "dir").length;
  console.log(`  ✓ ${path.relative(ROOT, filename)} (${(archive.length / 1024 / 1024).toFixed(2)} MB, ${files} files)`);
  console.log(`  sha256 ${checksum}`);
  console.log("\nLaunch it with:");
  console.log(`  tar -xzf ${path.basename(filename)}`);
  console.log(`  cd ${PREFIX} && ./studio serve --no-browser`);
  console.log("  Windows: studio.cmd serve\n");
  return { filename, checksum, bytes: archive.length, files };
}

try {
  main();
} catch (err) {
  console.error(`\n✗ ${err.message}`);
  process.exitCode = 1;
}
