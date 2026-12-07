/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

// Auto-update for the studio.
//
// The release page publishes the studio as one portable `.tar.gz` bundle (plus
// a Windows executable). Because release assets cannot be attached from this
// environment, both files are committed on the release tag in `dist-release/`
// and `dist-exe/`, and this module downloads them from raw.githubusercontent.
//
// Two runtime flavours are supported:
//
//   • bundle   — running the extracted `.tar.gz` with Node. The new archive is
//                extracted into `app/updates/<version>/` and copied over the
//                program files on the next start (data folders are untouched).
//   • packaged — running the single executable on Windows. The new executable
//                is downloaded, checked (PE header + size) and swapped by a
//                detached helper after the running studio exits.
//
// Nothing here writes outside the studio data folder, and every download is
// size-capped so a bad response cannot fill the USB stick.

const fs = require("fs");
const https = require("https");
const path = require("path");
const zlib = require("zlib");
const { spawn } = require("child_process");

const { VERSION, API_LATEST_RELEASE, RAW_BASE, RELEASES_PAGE, ARTIFACT_PATHS } = require("../version.cjs");
const { unpackTarGz, listTarGz } = require("../shared/tar.cjs");

const MAX_DOWNLOAD_BYTES = 160 * 1024 * 1024;
const CHECK_CACHE_MS = 5 * 60 * 1000;
const BUNDLE_ROOT = "portable-ai-studio";
// Program files an update may replace. Model, output, chat and config folders
// are never touched, and neither are the downloaded backends.
const UPDATEABLE_PREFIXES = ["scripts/", "app/dist/", "docs/", "plugins/", "tools/"];
const UPDATEABLE_FILES = ["README.md", "CHANGELOG.md", "DOCUMENTATION.md", "LICENSE", "package.json", "studio", "studio.cmd"];

let checkCache = null;

function parseVersion(input) {
  const match = /^v?(\d+)\.(\d+)\.(\d+)(?:[-+].*)?$/.exec(String(input || "").trim());
  if (!match) return null;
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

function compareVersions(left, right) {
  const a = parseVersion(left);
  const b = parseVersion(right);
  if (!a || !b) return 0;
  for (let index = 0; index < 3; index += 1) {
    if (a[index] !== b[index]) return a[index] > b[index] ? 1 : -1;
  }
  return 0;
}

function isNewer(candidate, current) {
  return compareVersions(candidate, current) > 0;
}

function targetName(platform = process.platform, arch = process.arch) {
  const normalizedArch = arch === "arm64" ? "arm64" : "x64";
  if (platform === "win32") return { target: `win-${normalizedArch}`, suffix: ".exe", platform: "win32" };
  if (platform === "darwin") return { target: `macos-${normalizedArch}`, suffix: "", platform: "darwin" };
  return { target: `linux-${normalizedArch}`, suffix: "", platform: "linux" };
}

// Asset filenames published by `.github/workflows/release.yml`.
const ASSET_NAMES = {
  bundle: (version) => `PortableAIStudio-${version}.tar.gz`,
  binary: (target, suffix) => `PortableAIStudio-${target}${suffix}`,
};

// GitHub release assets are the first choice: the CI workflow builds them from
// the tagged source. Returns null when the release has no matching asset so the
// caller can fall back to the copy committed on the tag.
function assetFromRelease(release, { version, packaged = Boolean(process.pkg), platform = process.platform, arch = process.arch } = {}) {
  const assets = Array.isArray(release?.assets) ? release.assets : [];
  const find = (names) => assets.find((asset) => asset && names.includes(asset.name) && asset.browser_download_url) || null;
  const spec = targetName(platform, arch);
  const bundleNames = [ASSET_NAMES.bundle(version), ASSET_NAMES.bundle(`v${version}`)];

  if (!packaged) {
    const asset = find(bundleNames);
    return asset ? { kind: "bundle", name: asset.name, url: asset.browser_download_url, target: spec.target, source: "release" } : null;
  }
  if (spec.platform === "win32") {
    const asset = find([ASSET_NAMES.binary(spec.target, spec.suffix)]);
    return asset
      ? { kind: "binary", name: asset.name, url: asset.browser_download_url, target: spec.target, suffix: spec.suffix, source: "release" }
      : null;
  }
  if (spec.platform === "linux") {
    const asset = find([ASSET_NAMES.binary(spec.target, spec.suffix)]);
    if (asset) {
      return { kind: "binary", name: asset.name, url: asset.browser_download_url, target: spec.target, suffix: spec.suffix, source: "release" };
    }
  }
  return null;
}

// Chooses what this runtime can install. `unsupported` still links the bundle so
// the user can download it by hand instead of being told nothing.
function releaseAssetFor({ version, packaged = Boolean(process.pkg), platform = process.platform, arch = process.arch }) {
  const spec = targetName(platform, arch);
  const bundleUrl = `${RAW_BASE}/v${version}/${ARTIFACT_PATHS.bundle(version)}`;
  const bundle = {
    kind: "bundle",
    name: ASSET_NAMES.bundle(version),
    url: bundleUrl,
    target: spec.target,
    source: "raw",
  };
  if (!packaged) return bundle;
  if (spec.platform === "win32") {
    return {
      kind: "binary",
      name: ASSET_NAMES.binary(spec.target, spec.suffix),
      url: `${RAW_BASE}/v${version}/${ARTIFACT_PATHS.binary(spec.target, spec.suffix)}`,
      target: spec.target,
      suffix: spec.suffix,
      source: "raw",
    };
  }
  return {
    ...bundle,
    kind: "unsupported",
    source: "release-required",
    reason:
      "Only the Windows executable is published as a binary; download the portable .tar.gz and run it with Node.js (studio serve).",
  };
}

function requestJson(url, { timeoutMs = 9000 } = {}) {
  return new Promise((resolve, reject) => {
    const request = https.get(
      url,
      {
        headers: {
          "User-Agent": `PortableAIStudio/${VERSION}`,
          Accept: "application/vnd.github+json",
        },
        timeout: timeoutMs,
      },
      (response) => {
        if (response.statusCode === 301 || response.statusCode === 302 || response.statusCode === 307 || response.statusCode === 308) {
          const location = response.headers.location;
          response.resume();
          if (!location) {
            reject(new Error(`Redirect without location from ${url}`));
            return;
          }
          requestJson(location, { timeoutMs }).then(resolve, reject);
          return;
        }
        if (response.statusCode !== 200) {
          response.resume();
          reject(new Error(`GitHub answered HTTP ${response.statusCode} for ${url}`));
          return;
        }
        let body = "";
        response.setEncoding("utf8");
        response.on("data", (chunk) => {
          body += chunk;
          if (body.length > 2 * 1024 * 1024) {
            request.destroy(new Error("Release information is unexpectedly large."));
          }
        });
        response.on("end", () => {
          try {
            resolve(JSON.parse(body));
          } catch (_) {
            reject(new Error("GitHub returned invalid release information."));
          }
        });
      },
    );
    request.on("timeout", () => request.destroy(new Error("Timed out while contacting GitHub.")));
    request.on("error", reject);
  });
}

function downloadToBuffer(url, { maxBytes = MAX_DOWNLOAD_BYTES, timeoutMs = 60000, redirects = 0 } = {}) {
  return new Promise((resolve, reject) => {
    const request = https.get(
      url,
      { headers: { "User-Agent": `PortableAIStudio/${VERSION}` }, timeout: timeoutMs },
      (response) => {
        if ([301, 302, 303, 307, 308].includes(response.statusCode)) {
          const location = response.headers.location;
          response.resume();
          if (!location || redirects > 5) {
            reject(new Error("Too many redirects while downloading the update."));
            return;
          }
          const nextUrl = new URL(location, url).toString();
          downloadToBuffer(nextUrl, { maxBytes, timeoutMs, redirects: redirects + 1 }).then(resolve, reject);
          return;
        }
        if (response.statusCode !== 200) {
          response.resume();
          reject(new Error(`The update download answered HTTP ${response.statusCode}.`));
          return;
        }
        const declared = Number(response.headers["content-length"] || 0);
        if (declared && declared > maxBytes) {
          response.resume();
          reject(new Error(`The update is larger than ${Math.round(maxBytes / 1024 / 1024)} MB.`));
          return;
        }
        const chunks = [];
        let total = 0;
        response.on("data", (chunk) => {
          total += chunk.length;
          if (total > maxBytes) {
            request.destroy(new Error(`The update is larger than ${Math.round(maxBytes / 1024 / 1024)} MB.`));
            return;
          }
          chunks.push(chunk);
        });
        response.on("end", () => resolve(Buffer.concat(chunks)));
      },
    );
    request.on("timeout", () => request.destroy(new Error("Timed out while downloading the update.")));
    request.on("error", reject);
  });
}

function updateRoot(root) {
  return path.join(root, "app", "updates");
}

function pendingMarkerPath(directory) {
  return path.join(directory, "pending.json");
}

function clearUpdateCache() {
  checkCache = null;
}

async function checkForUpdate({
  currentVersion = VERSION,
  packaged = Boolean(process.pkg),
  platform = process.platform,
  arch = process.arch,
  force = false,
  fetchJson = requestJson,
  now = Date.now(),
} = {}) {
  if (!force && checkCache && now - checkCache.at < CHECK_CACHE_MS) return checkCache.payload;

  const release = await fetchJson(API_LATEST_RELEASE);
  const latest = String(release.tag_name || "").replace(/^v/, "");
  if (!parseVersion(latest)) throw new Error("The latest release has no usable version tag.");

  const asset = assetFromRelease(release, { version: latest, packaged, platform, arch }) ||
    releaseAssetFor({ version: latest, packaged, platform, arch });
  const payload = {
    ok: true,
    current: currentVersion,
    latest,
    updateAvailable: isNewer(latest, currentVersion),
    releaseUrl: release.html_url || `${RELEASES_PAGE}/tag/v${latest}`,
    releasesPage: RELEASES_PAGE,
    notes: String(release.body || "").slice(0, 4000),
    publishedAt: release.published_at || "",
    asset,
    packaged: Boolean(packaged),
    platform,
    arch,
  };
  checkCache = { at: now, payload };
  return payload;
}

function verifyBinary(buffer, platform) {
  if (!buffer || buffer.length < 5 * 1024 * 1024) {
    throw new Error("The downloaded executable is suspiciously small — the update was rejected.");
  }
  if (platform === "win32" && buffer.subarray(0, 2).toString("latin1") !== "MZ") {
    throw new Error("The downloaded file is not a Windows executable — the update was rejected.");
  }
  if (platform !== "win32" && buffer.subarray(0, 4).toString("latin1") !== "\u007fELF") {
    throw new Error("The downloaded file is not a Linux/macOS executable — the update was rejected.");
  }
}

function verifyBundle(buffer) {
  let entries;
  try {
    entries = listTarGz(buffer);
  } catch (_) {
    throw new Error("The downloaded update is not a valid .tar.gz archive.");
  }
  const paths = entries.map((entry) => entry.path);
  const required = [
    `${BUNDLE_ROOT}/scripts/server/serve.cjs`,
    `${BUNDLE_ROOT}/scripts/exe/entry.cjs`,
    `${BUNDLE_ROOT}/app/dist/index.html`,
  ];
  for (const item of required) {
    if (!paths.includes(item)) throw new Error(`The update archive is missing ${item}.`);
  }
  return entries;
}

// Downloads and stages an update inside `<root>/app/updates/<version>/`.
// A staged update is applied by the launcher on the next start.
async function stageUpdate({ root, release, download = downloadToBuffer, platform = process.platform } = {}) {
  if (!release?.asset) throw new Error("No update information to install — check for updates first.");
  if (release.asset.kind === "unsupported") {
    throw new Error(release.asset.reason || "This build cannot install updates automatically.");
  }
  const targetDir = path.join(updateRoot(root), release.latest);
  fs.mkdirSync(targetDir, { recursive: true });

  const buffer = await download(release.asset.url);
  const staging = { version: release.latest, kind: release.asset.kind, assetName: release.asset.name, bytes: buffer.length, createdAt: new Date().toISOString() };

  if (release.asset.kind === "binary") {
    verifyBinary(buffer, platform);
    const staged = path.join(targetDir, `studio${release.asset.suffix || ""}`);
    fs.writeFileSync(staged, buffer);
    try { fs.chmodSync(staged, 0o755); } catch (_) {}
    staging.binaryPath = staged;
  } else {
    verifyBundle(buffer);
    const bundleDir = path.join(targetDir, "bundle");
    fs.rmSync(bundleDir, { recursive: true, force: true });
    fs.mkdirSync(bundleDir, { recursive: true });
    unpackTarGz(buffer, { root: bundleDir });
    staging.bundleDir = path.join(bundleDir, BUNDLE_ROOT);
    staging.kind = "bundle";
  }

  fs.writeFileSync(pendingMarkerPath(targetDir), JSON.stringify(staging, null, 2));
  return { ok: true, ...staging, directory: targetDir, message: `Update ${release.latest} downloaded — restart the studio to apply it.` };
}

function readPendingUpdate(root) {
  const folder = updateRoot(root);
  if (!fs.existsSync(folder)) return null;
  const candidates = [];
  for (const name of fs.readdirSync(folder)) {
    const marker = pendingMarkerPath(path.join(folder, name));
    try {
      if (!fs.existsSync(marker)) continue;
      const data = JSON.parse(fs.readFileSync(marker, "utf8"));
      if (!data?.version) continue;
      candidates.push({ ...data, directory: path.join(folder, name) });
    } catch (_) {}
  }
  if (!candidates.length) return null;
  candidates.sort((a, b) => compareVersions(b.version, a.version));
  return candidates[0];
}

function clearPendingUpdate(root, pending) {
  const target = pending?.directory || null;
  if (!target) return;
  const folder = path.resolve(updateRoot(root));
  const resolved = path.resolve(target);
  if (!resolved.startsWith(folder + path.sep)) return;
  fs.rmSync(resolved, { recursive: true, force: true });
}

function isUpdateablePath(relativePath) {
  const normalized = String(relativePath || "").replace(/\\/g, "/");
  if (normalized === "package.json" || normalized === "studio" || normalized === "studio.cmd") return true;
  if (UPDATEABLE_FILES.includes(normalized)) return true;
  return UPDATEABLE_PREFIXES.some((prefix) => normalized.startsWith(prefix));
}

// Copies the staged program files over the running bundle. Data folders and
// backends are left alone; the staged folder is removed afterwards.
function applyBundleUpdate(root, pending) {
  if (!pending?.bundleDir || !fs.existsSync(pending.bundleDir)) {
    throw new Error("The staged update folder is missing — download the update again.");
  }
  const sourceRoot = path.resolve(pending.bundleDir);
  const targetRoot = path.resolve(root);
  let copied = 0;

  const walk = (relative) => {
    const source = path.join(sourceRoot, relative);
    const stats = fs.statSync(source);
    if (stats.isDirectory()) {
      for (const child of fs.readdirSync(source)) {
        walk(relative ? path.join(relative, child) : child);
      }
      return;
    }
    const normalized = relative.split(path.sep).join("/");
    if (!isUpdateablePath(normalized)) return;
    const destination = path.join(targetRoot, relative);
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    fs.copyFileSync(source, destination);
    if (normalized === "studio") {
      try { fs.chmodSync(destination, 0o755); } catch (_) {}
    }
    copied += 1;
  };

  walk("");
  clearPendingUpdate(root, pending);
  return { ok: true, copied, version: pending.version };
}

function buildSwapCommand({ stagedPath, exePath, platform = process.platform }) {
  if (platform === "win32") {
    // cmd waits a moment so the studio can exit and release the file lock.
    return {
      command: "cmd",
      args: [
        "/c",
        `timeout /t 3 /nobreak >nul & move /y "${stagedPath}" "${exePath}" >nul & start "" "${exePath}"`,
      ],
    };
  }
  return {
    command: "/bin/sh",
    args: ["-c", `sleep 3; mv -f "${stagedPath}" "${exePath}" && chmod +x "${exePath}" && "${exePath}" >/dev/null 2>&1 &`],
  };
}

// Replaces the running executable after it exits, then restarts it.
function applyBinaryUpdate(root, pending, { exePath = process.execPath, platform = process.platform, spawnImpl = spawn } = {}) {
  if (!pending?.binaryPath || !fs.existsSync(pending.binaryPath)) {
    throw new Error("The staged executable is missing — download the update again.");
  }
  const { command, args } = buildSwapCommand({ stagedPath: pending.binaryPath, exePath, platform });
  const child = spawnImpl(command, args, { detached: true, stdio: "ignore", windowsHide: true });
  child.unref();
  return { ok: true, restarting: true, version: pending.version };
}

module.exports = {
  MAX_DOWNLOAD_BYTES,
  ASSET_NAMES,
  parseVersion,
  compareVersions,
  isNewer,
  targetName,
  assetFromRelease,
  releaseAssetFor,
  checkForUpdate,
  clearUpdateCache,
  stageUpdate,
  readPendingUpdate,
  clearPendingUpdate,
  isUpdateablePath,
  applyBundleUpdate,
  applyBinaryUpdate,
  buildSwapCommand,
  updateRoot,
  updateablePaths: [...UPDATEABLE_PREFIXES, ...UPDATEABLE_FILES],
};
