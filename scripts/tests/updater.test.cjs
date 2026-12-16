/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");

const { VERSION } = require("../version.cjs");
const updater = require("../server/updater.cjs");
const { packTarGz, unpackTarGz, extractTar, createTar, listTarGz } = require("../shared/tar.cjs");

const root = path.resolve(__dirname, "..", "..");

function tempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "studio-update-"));
}

function bundleEntries(version = "9.9.9") {
  return [
    { path: "portable-ai-studio/", type: "dir", mode: 0o755 },
    { path: "portable-ai-studio/scripts/server/serve.cjs", data: "// new server\n" },
    { path: "portable-ai-studio/scripts/exe/entry.cjs", data: "// new entry\n" },
    { path: "portable-ai-studio/app/dist/index.html", data: "<html>new</html>\n" },
    { path: "portable-ai-studio/package.json", data: JSON.stringify({ version }) + "\n" },
    { path: "portable-ai-studio/docs/CLI.md", data: "# CLI\n" },
    { path: "portable-ai-studio/app/models/should-not-copy.bin", data: "weights" },
  ];
}

test("versions compare numerically, not as strings", () => {
  assert.equal(updater.compareVersions("1.10.0", "1.9.9"), 1);
  assert.equal(updater.compareVersions("v1.4.0", "1.4.0"), 0);
  assert.equal(updater.compareVersions("1.4.0", "1.5.0"), -1);
  assert.equal(updater.isNewer("1.5.0", "1.4.9"), true);
  assert.equal(updater.isNewer("1.5.0", "1.5.0"), false);
  assert.equal(updater.parseVersion("garbage"), null);
  assert.equal(updater.compareVersions("garbage", "1.0.0"), 0);
});

test("release assets point at the committed artifact for the runtime", () => {
  const bundle = updater.releaseAssetFor({ version: "1.5.0", packaged: false, platform: "linux", arch: "x64" });
  assert.equal(bundle.kind, "bundle");
  assert.match(bundle.url, /raw\.githubusercontent\.com\/.+\/v1\.5\.0\/dist-release\/PortableAIStudio-1\.5\.0\.tar\.gz$/);

  const windows = updater.releaseAssetFor({ version: "1.5.0", packaged: true, platform: "win32", arch: "x64" });
  assert.equal(windows.kind, "binary");
  assert.match(windows.url, /dist-exe\/PortableAIStudio-win-x64\.exe$/);

  const linuxExe = updater.releaseAssetFor({ version: "1.5.0", packaged: true, platform: "linux", arch: "x64" });
  assert.equal(linuxExe.kind, "unsupported");
  assert.ok(linuxExe.reason.length > 20, "the reason must tell the user what to download instead");
  assert.match(linuxExe.url, /\.tar\.gz$/);
});

test("release assets are preferred over the files committed on the tag", async () => {
  const release = {
    tag_name: "v1.6.0",
    assets: [
      {
        name: "PortableAIStudio-1.6.0.tar.gz",
        browser_download_url: "https://github.com/o/r/releases/download/v1.6.0/PortableAIStudio-1.6.0.tar.gz",
        size: 500000,
      },
      {
        name: "PortableAIStudio-win-x64.exe",
        browser_download_url: "https://github.com/o/r/releases/download/v1.6.0/PortableAIStudio-win-x64.exe",
      },
      {
        name: "PortableAIStudio-linux-x64",
        browser_download_url: "https://github.com/o/r/releases/download/v1.6.0/PortableAIStudio-linux-x64",
      },
    ],
  };

  const bundle = updater.assetFromRelease(release, { version: "1.6.0", packaged: false, platform: "darwin", arch: "arm64" });
  assert.equal(bundle.source, "release");
  assert.match(bundle.url, /releases\/download\/v1\.6\.0\/PortableAIStudio-1\.6\.0\.tar\.gz$/);

  const windows = updater.assetFromRelease(release, { version: "1.6.0", packaged: true, platform: "win32", arch: "x64" });
  assert.equal(windows.kind, "binary");
  assert.match(windows.url, /PortableAIStudio-win-x64\.exe$/);

  const linux = updater.assetFromRelease(release, { version: "1.6.0", packaged: true, platform: "linux", arch: "x64" });
  assert.equal(linux.kind, "binary", "a CI-built Linux executable becomes auto-updatable");

  assert.equal(updater.assetFromRelease({ assets: [] }, { version: "1.6.0", packaged: true, platform: "linux", arch: "x64" }), null);

  updater.clearUpdateCache();
  const checked = await updater.checkForUpdate({
    currentVersion: "1.5.0",
    packaged: true,
    platform: "win32",
    arch: "x64",
    force: true,
    fetchJson: async () => release,
  });
  assert.equal(checked.asset.source, "release");
  assert.equal(checked.updateAvailable, true);
});

test("CI builds and attaches the artifacts the updater looks for", () => {
  const releaseWorkflow = fs.readFileSync(path.join(root, ".github/workflows/release.yml"), "utf8");
  assert.match(releaseWorkflow, /release:/, "the workflow runs when a release is published");
  assert.match(releaseWorkflow, /npm run build:release/);
  assert.match(releaseWorkflow, /node scripts\/build-exe\.cjs --skip-build --targets win-x64,linux-x64/);
  assert.match(releaseWorkflow, /gh release upload/);
  assert.match(releaseWorkflow, /PortableAIStudio-win-x64\.exe/);
  assert.match(releaseWorkflow, /PortableAIStudio-linux-x64/);
  assert.match(releaseWorkflow, /SHA256SUMS\.txt/);
  assert.match(releaseWorkflow, /sha256sum "dist-release\/PortableAIStudio-\$VERSION\.tar\.gz"/, "the bundle has a checksum");
  assert.match(releaseWorkflow, /sha256sum PortableAIStudio-win-x64\.exe PortableAIStudio-linux-x64/, "the Windows and Linux binaries have checksums");
  assert.match(releaseWorkflow, /PortableAIStudio-macos-arm64 PortableAIStudio-macos-x64/, "the macOS binaries have checksums");
  assert.match(releaseWorkflow, /node --test scripts\/tests\/\*\.test\.cjs/);
  assert.match(releaseWorkflow, /VERSION="\$\{TAG#v\}"/, "the upload must use the tag version, not a wildcard");
  assert.match(releaseWorkflow, /PortableAIStudio-\$VERSION\.tar\.gz/);
  assert.doesNotMatch(
    releaseWorkflow,
    /gh release upload[\s\S]{0,200}PortableAIStudio-\*\.tar\.gz/,
    "a wildcard would attach older bundles kept in dist-release/",
  );
  // macOS binaries need an ad-hoc signature, or the arm64 binary is killed at
  // launch by the kernel. ldid is pinned by SHA-256 and checked after the build.
  assert.match(releaseWorkflow, /ldid_linux_x86_64/);
  assert.match(releaseWorkflow, /sha256sum -c -/);
  assert.match(releaseWorkflow, /--targets win-x64,linux-x64,macos-arm64,macos-x64/);
  assert.match(releaseWorkflow, /ldid -e dist-exe\/PortableAIStudio-macos-arm64/);
  assert.match(releaseWorkflow, /PortableAIStudio-macos-x64/);

  const ciWorkflow = fs.readFileSync(path.join(root, ".github/workflows/ci.yml"), "utf8");
  assert.match(ciWorkflow, /npm ci/);
  assert.match(ciWorkflow, /node --test scripts\/tests\/\*\.test\.cjs/);
  assert.match(ciWorkflow, /node scripts\/build-release\.cjs --skip-build/);
});

test("checkForUpdate only offers a strictly newer release", async () => {
  const release = {
    tag_name: "v1.5.0",
    html_url: "https://github.com/cameleonnbss/Portable-USB-AI-Studio/releases/tag/v1.5.0",
    body: "What changed",
    published_at: "2026-12-07T10:00:00Z",
  };
  updater.clearUpdateCache();
  const older = await updater.checkForUpdate({
    currentVersion: "1.4.0",
    packaged: false,
    fetchJson: async () => release,
    force: true,
  });
  assert.equal(older.updateAvailable, true);
  assert.equal(older.latest, "1.5.0");
  assert.equal(older.current, "1.4.0");
  assert.equal(older.notes, "What changed");
  assert.match(older.releaseUrl, /releases\/tag\/v1\.5\.0$/);

  updater.clearUpdateCache();
  const same = await updater.checkForUpdate({
    currentVersion: "1.5.0",
    packaged: false,
    fetchJson: async () => release,
    force: true,
  });
  assert.equal(same.updateAvailable, false);

  updater.clearUpdateCache();
  await assert.rejects(
    updater.checkForUpdate({ fetchJson: async () => ({ tag_name: "nightly" }), force: true }),
    /no usable version tag/,
  );
});

test("tar round trip keeps files, modes and folders", () => {
  const archive = createTar([
    { path: "a", type: "dir" },
    { path: "a/file.txt", data: "hello" },
    { path: "run.sh", data: "#!/bin/sh\n", mode: 0o755 },
  ]);
  const listing = listTarGz(packTarGz([]));
  assert.equal(listing.length, 0, "an empty archive lists nothing");
  const dir = tempDir();
  const restored = extractTar(archive, { root: dir });
  assert.deepEqual(restored.map((entry) => entry.path).sort(), ["a", "a/file.txt", "run.sh"]);
  assert.equal(fs.readFileSync(path.join(dir, "a/file.txt"), "utf8"), "hello");
  assert.ok(fs.statSync(path.join(dir, "run.sh")).mode & 0o100, "the executable bit is kept");
});

test("archive extraction refuses paths outside the target folder", () => {
  const escape = createTar([{ path: "../evil.txt", data: "nope" }]);
  assert.throws(() => extractTar(escape, { root: tempDir() }), /unsafe archive path/);

  const absolute = createTar([{ path: "/etc/passwd", data: "nope" }]);
  assert.throws(() => extractTar(absolute, { root: tempDir() }), /unsafe archive path/);
});

test("stageUpdate verifies the bundle and records a pending update", async () => {
  const dir = tempDir();
  const archive = packTarGz(bundleEntries());
  const release = {
    latest: "9.9.9",
    asset: { kind: "bundle", name: "PortableAIStudio-9.9.9.tar.gz", url: "https://example.test/bundle.tar.gz" },
  };
  const staged = await updater.stageUpdate({ root: dir, release, download: async () => archive });
  assert.equal(staged.ok, true);
  assert.match(staged.message, /restart/i);
  assert.ok(fs.existsSync(path.join(staged.bundleDir, "scripts/server/serve.cjs")));

  const pending = updater.readPendingUpdate(dir);
  assert.equal(pending.version, "9.9.9");
  assert.equal(pending.kind, "bundle");
  assert.ok(fs.existsSync(path.join(dir, "app/updates/9.9.9/pending.json")));
});

test("stageUpdate rejects corrupt archives and tiny executables", async () => {
  const dir = tempDir();
  const release = {
    latest: "9.9.9",
    asset: { kind: "bundle", name: "x.tar.gz", url: "https://example.test/bundle.tar.gz" },
  };
  await assert.rejects(
    updater.stageUpdate({ root: dir, release, download: async () => Buffer.from("definitely not gzip") }),
    /not a valid \.tar\.gz/,
  );

  const incomplete = packTarGz([{ path: "portable-ai-studio/README.md", data: "hi" }]);
  await assert.rejects(
    updater.stageUpdate({ root: dir, release, download: async () => incomplete }),
    /missing portable-ai-studio\/scripts\/server\/serve\.cjs/,
  );

  await assert.rejects(
    updater.stageUpdate({
      root: dir,
      release: { latest: "9.9.9", asset: { kind: "binary", name: "studio.exe", url: "https://example.test/s.exe", suffix: ".exe" } },
      download: async () => Buffer.alloc(1024),
      platform: "win32",
    }),
    /suspiciously small/,
  );
});

test("a staged bundle replaces program files but never user data", async () => {
  const dir = tempDir();
  fs.mkdirSync(path.join(dir, "app/models"), { recursive: true });
  fs.writeFileSync(path.join(dir, "app/models/keep.bin"), "weights");
  fs.mkdirSync(path.join(dir, "scripts/server"), { recursive: true });
  fs.writeFileSync(path.join(dir, "scripts/server/serve.cjs"), "// old server\n");
  fs.writeFileSync(path.join(dir, "package.json"), JSON.stringify({ version: "1.4.0" }) + "\n");

  const archive = packTarGz(bundleEntries());
  const staged = await updater.stageUpdate({
    root: dir,
    release: { latest: "9.9.9", asset: { kind: "bundle", name: "b.tar.gz", url: "https://example.test/b.tar.gz" } },
    download: async () => archive,
  });
  const applied = updater.applyBundleUpdate(dir, updater.readPendingUpdate(dir));
  assert.equal(applied.ok, true);
  assert.ok(applied.copied >= 3);
  assert.match(fs.readFileSync(path.join(dir, "scripts/server/serve.cjs"), "utf8"), /new server/);
  assert.equal(fs.readFileSync(path.join(dir, "app/models/keep.bin"), "utf8"), "weights");
  assert.equal(fs.existsSync(path.join(dir, "app/models/should-not-copy.bin")), false);
  assert.equal(updater.readPendingUpdate(dir), null, "the pending marker is cleared after applying");
  assert.ok(!fs.existsSync(staged.directory));
});

test("installing over the previous version keeps settings and conversations byte-for-byte", async () => {
  const dir = tempDir();
  const write = (rel, data) => {
    const file = path.join(dir, rel);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, data);
    return file;
  };
  // A studio installed with the previous release and already used.
  write("scripts/server/serve.cjs", "// server 1.78.1\n");
  write("app/dist/index.html", "<html>1.78.1</html>\n");
  write("package.json", JSON.stringify({ version: "1.78.1" }) + "\n");
  const userFiles = {
    "app/config/ui-settings.json": JSON.stringify({ theme: "light-originos", language: "de", fontSize: 24, sidebarVisible: true, savedAt: "2026-12-14T09:00:00.000Z" }, null, 2),
    "app/chat-history/chat_keep.json": JSON.stringify({ id: "chat_keep", title: "Important chat", messages: [{ role: "user", content: "keep this conversation intact" }, { role: "assistant", content: "```js\nconst x = 1;\n\n\n```" }] }, null, 2),
    "app/chat-history/chat_second.json": JSON.stringify({ id: "chat_second", messages: [{ role: "user", content: "second" }] }, null, 2),
    "app/profiles/alice/chat-history/chat_alice.json": JSON.stringify({ id: "chat_alice", messages: [{ role: "user", content: "alice" }] }),
    "app/config/plugins.json": JSON.stringify({ appearance: true, jarvisMode: false }),
    "app/backups/auto/ai-studio-auto-2026-12-14.tar.gz": Buffer.from([0x1f, 0x8b, 0x08, 0x00, 0x01, 0x02]),
    "app/llm-models/keep.gguf": Buffer.alloc(2048, 7),
    "app/outputs/gallery.png": Buffer.alloc(512, 3),
  };
  const before = {};
  for (const [rel, data] of Object.entries(userFiles)) {
    write(rel, data);
    before[rel] = fs.readFileSync(path.join(dir, rel));
  }

  // The new bundle carries new program files, but also tries to replace user data.
  const entries = [
    { path: "portable-ai-studio/", type: "dir", mode: 0o755 },
    { path: "portable-ai-studio/scripts/server/serve.cjs", data: "// new server\n" },
    { path: "portable-ai-studio/scripts/server/new-module.cjs", data: "// added\n" },
    { path: "portable-ai-studio/scripts/exe/entry.cjs", data: "// new entry\n" },
    { path: "portable-ai-studio/app/dist/index.html", data: "<html>new</html>\n" },
    { path: "portable-ai-studio/package.json", data: JSON.stringify({ version: "1.79.0" }) + "\n" },
    { path: "portable-ai-studio/plugins/example/index.js", data: "export default {};\n" },
    { path: "portable-ai-studio/app/config/ui-settings.json", data: "{ \"theme\": \"evil\" }\n" },
    { path: "portable-ai-studio/app/config/injected.json", data: "{}" },
    { path: "portable-ai-studio/app/chat-history/chat_keep.json", data: "{ \"messages\": [] }\n" },
    { path: "portable-ai-studio/app/profiles/alice/chat-history/chat_alice.json", data: "{}" },
    { path: "portable-ai-studio/app/backups/auto/ai-studio-auto-2026-12-14.tar.gz", data: "overwrite" },
    { path: "portable-ai-studio/app/llm-models/keep.gguf", data: "overwrite" },
  ];
  const staged = await updater.stageUpdate({
    root: dir,
    release: { latest: "1.79.0", asset: { kind: "bundle", name: "b.tar.gz", url: "https://example.test/b.tar.gz" } },
    download: async () => packTarGz(entries),
  });

  const applied = updater.applyBundleUpdate(dir, updater.readPendingUpdate(dir));
  assert.equal(applied.ok, true);
  assert.equal(applied.version, "1.79.0");
  assert.equal(fs.readFileSync(path.join(dir, "scripts/server/serve.cjs"), "utf8"), "// new server\n");
  assert.equal(fs.readFileSync(path.join(dir, "app/dist/index.html"), "utf8"), "<html>new</html>\n");
  assert.ok(fs.existsSync(path.join(dir, "scripts/server/new-module.cjs")), "new program files arrive");
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, "package.json"), "utf8")).version, "1.79.0");

  for (const [rel, bytes] of Object.entries(before)) {
    assert.deepEqual(fs.readFileSync(path.join(dir, rel)), bytes, `${rel} is unchanged byte-for-byte`);
  }
  assert.equal(fs.existsSync(path.join(dir, "app/config/injected.json")), false, "the update cannot add files in the user data");
  assert.equal(updater.readPendingUpdate(dir), null);
  assert.ok(!fs.existsSync(staged.directory));
});

test("the binary swap waits for the studio to exit before replacing it", () => {
  const windows = updater.buildSwapCommand({ stagedPath: "C:\\studio\\new.exe", exePath: "C:\\studio\\studio.exe", platform: "win32" });
  assert.equal(windows.command, "cmd");
  assert.match(windows.args.join(" "), /move \/y "C:\\studio\\new\.exe" "C:\\studio\\studio\.exe"/);
  assert.ok(windows.args.join(" ").indexOf("timeout") < windows.args.join(" ").indexOf("move"));

  const linux = updater.buildSwapCommand({ stagedPath: "/opt/s/new", exePath: "/opt/s/studio", platform: "linux" });
  assert.equal(linux.command, "/bin/sh");
  assert.match(linux.args.join(" "), /mv -f/);
});

test("only program paths are updatable", () => {
  assert.equal(updater.isUpdateablePath("scripts/server/serve.cjs"), true);
  assert.equal(updater.isUpdateablePath("app/dist/index.html"), true);
  assert.equal(updater.isUpdateablePath("package.json"), true);
  assert.equal(updater.isUpdateablePath("app/models/weights.gguf"), false);
  assert.equal(updater.isUpdateablePath("app/config/settings.json"), false);
  assert.equal(updater.isUpdateablePath("../outside"), false);
});

test("the version is consistent across every manifest", () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
  const frontend = JSON.parse(fs.readFileSync(path.join(root, "app/frontend/package.json"), "utf8"));
  assert.equal(manifest.version, VERSION);
  assert.equal(frontend.version, VERSION);
});

test("the release builder packages the CLI and the built UI", () => {
  const script = fs.readFileSync(path.join(root, "scripts/build-release.cjs"), "utf8");
  assert.match(script, /PortableAIStudio-\$\{VERSION\}\.tar\.gz/);
  assert.match(script, /"dist-release"/);
  assert.match(script, /packTarGz/);
  assert.match(script, /docs\/CLI\.md/, "the bundle must document its own CLI");
});
