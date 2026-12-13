/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

// Entry point of the single-file studio executable and of the portable bundle.
//
// Without arguments it behaves like a double-clickable app: it picks a
// reachable port, makes sure the data folders live next to the executable
// (falling back to the user's app-data folder when the exe sits in a read-only
// location such as Program Files), applies a staged update, then hands over to
// the real server and opens the studio in the default browser.
//
// With a command (`status`, `models`, `update check`, …) it runs in command-line
// mode — see `scripts/exe/cli.cjs` and `docs/CLI.md`. The server accepts
// `--port <n>` and `--no-browser` (or `STUDIO_NO_BROWSER=1`) like before.

const fs = require("fs");
const { spawn } = require("child_process");
const runtime = require("./runtime.cjs");
const cli = require("./cli.cjs");
const profiles = require("../server/profiles.cjs");
const updater = require("../server/updater.cjs");
const { VERSION } = require("../version.cjs");

const CLI_COMMANDS = new Set(["help", "version", "where", "status", "models", "update", "agent"]);

// A staged update is installed before the server starts, so the running studio
// never serves a half-written file. Data folders (models, outputs, chats,
// config) are outside the update whitelist and stay untouched.
function applyStagedUpdate(dataRoot) {
  const pending = updater.readPendingUpdate(dataRoot);
  if (!pending) return { applied: false };
  try {
    if (pending.kind === "bundle") {
      const result = updater.applyBundleUpdate(dataRoot, pending);
      console.log(`  Update ${pending.version} installed (${result.copied} program files).`);
      return { applied: true, action: "bundle", version: pending.version };
    }
    if (pending.kind === "binary") {
      updater.applyBinaryUpdate(dataRoot, pending);
      console.log(`  Update ${pending.version} downloaded — finishing the install in a few seconds.`);
      return { applied: true, action: "binary", version: pending.version };
    }
  } catch (err) {
    console.log(`  The staged update could not be applied: ${err.message}`);
    updater.clearPendingUpdate(dataRoot, pending);
  }
  return { applied: false };
}

async function startStudio(argv) {
  const { flags } = runtime.parseArgs(argv);
  const requestedProfile = flags.profile !== undefined ? flags.profile : process.env.STUDIO_PROFILE;
  if (requestedProfile !== undefined && requestedProfile !== true) {
    const id = profiles.normalizeProfileId(requestedProfile);
    if (!id) {
      console.error(`  Profile "${requestedProfile}" is not valid. Use 1-32 letters, numbers, dashes or underscores (for example: alice).`);
      process.exitCode = 2;
      return;
    }
    process.env.STUDIO_PROFILE = id;
  }
  const noBrowser = flags["no-browser"] === true || process.env.STUDIO_NO_BROWSER === "1";
  const requestedPort = Number(flags.port || process.env.PORT || 0);

  console.log("");
  console.log(`  Portable AI Studio ${VERSION} — starting…`);

  const dataRoot = runtime.resolveDataRoot();
  fs.mkdirSync(dataRoot, { recursive: true });
  process.env.STUDIO_ROOT = dataRoot;

  const staged = applyStagedUpdate(dataRoot);
  if (staged.action === "binary") return;
  // The bundle update just rewrote scripts/ and app/dist/ on disk, but this
  // process already loaded the old modules (version, updater, server). Re-exec
  // so the freshly installed files are what actually runs.
  if (staged.action === "bundle" && !process.pkg) {
    console.log("  Restarting with the updated files…");
    const child = spawn(process.execPath, [__filename, ...argv], {
      stdio: "inherit",
      env: { ...process.env, STUDIO_UPDATED_AT: String(Date.now()) },
    });
    child.unref();
    return;
  }

  const preferred = Number.isFinite(requestedPort) && requestedPort > 0 ? requestedPort : runtime.DEFAULT_PORT;

  // Double-clicking the exe twice should focus the running studio, not start a
  // second server on a second port.
  if (!process.env.PORT && await runtime.isStudioRunning(preferred)) {
    const url = `http://localhost:${preferred}`;
    console.log(`  Studio already running — opening ${url}`);
    runtime.openBrowser(url, { noBrowser });
    return;
  }

  const port = process.env.PORT && await runtime.isPortFree(preferred) ? preferred : await runtime.pickPort(preferred);
  process.env.PORT = String(port);
  console.log(`  Data folder: ${dataRoot}`);
  if (process.env.STUDIO_PROFILE) {
    console.log(`  Profile    : ${process.env.STUDIO_PROFILE} (separate chats, settings and models)`);
  }
  console.log(`  Studio URL : http://localhost:${port}`);
  console.log("  CLI       : studio help   (status, models, update)");

  require("../server/serve.cjs");

  runtime.waitUntilReady(port).then((ready) => {
    if (ready) runtime.openBrowser(`http://localhost:${port}`, { noBrowser });
    else console.log("  The studio did not answer in time — open the URL above manually.");
  });

  const shutdown = () => {
    console.log("\n  Stopping the studio…");
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

async function main() {
  // `studio models | head` closes the pipe early; without this the write error
  // would crash the CLI with a stack trace instead of exiting quietly.
  for (const stream of [process.stdout, process.stderr]) {
    stream.on("error", (err) => {
      if (err && err.code === "EPIPE") process.exit(0);
    });
  }

  const argv = process.argv.slice(2);
  const first = argv[0];
  const command = first && !first.startsWith("-") ? first : "serve";

  if (CLI_COMMANDS.has(command)) {
    process.exitCode = await cli.run(command, argv.slice(1));
    return;
  }
  if (command !== "serve" && first && !first.startsWith("-")) {
    process.stderr.write(`Unknown command "${command}". Run \`studio help\` for the available commands.\n`);
    process.exitCode = 2;
    return;
  }
  await startStudio(argv);
}

main().catch((err) => {
  console.error("  Could not start the studio:", err?.message || err);
  process.exitCode = 1;
});
