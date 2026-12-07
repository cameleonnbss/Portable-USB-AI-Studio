/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

// Command-line mode of the studio launcher.
//
//   studio serve                 start the server (same as double-clicking)
//   studio status                is a studio answering, on which port?
//   studio models [--json]       list downloaded models and their sizes
//   studio update check|apply    check for / install a newer release
//   studio agent                 run a coding task with the built-in agent
//   studio version|where|help
//
// Every command prints plain ASCII so it stays readable in cmd.exe, PowerShell
// and a Linux terminal, and `--json` is available for scripting.

const fs = require("fs");
const path = require("path");

const runtime = require("./runtime.cjs");
const agentCli = require("./agent-cli.cjs");
const updater = require("../server/updater.cjs");
const { VERSION, RELEASES_PAGE } = require("../version.cjs");

const HELP = `
Portable AI Studio ${VERSION} — command line

Usage:
  studio [command] [options]

Commands:
  serve                  Start the studio (default when no command is given)
  status                 Report whether a studio is running and on which port
  models                 List downloaded models, grouped by kind
  update check           Ask GitHub for a newer release
  update apply           Download and stage the latest release, then restart
  update status          Show a staged but not yet installed update
  agent [task]           Run a coding task with the built-in Code Agent
                         (needs a running studio with a loaded text model)
  version                Print the studio version and runtime
  where                  Print the data folder used by this copy
  help                   Show this help

Options:
  --port <n>             Force the studio port (serve/status)
  --no-browser           Do not open the browser (serve)
  --json                 Machine-readable output (status/models/update/version)
  --kind <image|text|speech|tts|openvino>   Filter \`models\`
  --workspace <dir>      Folder the agent may edit (agent; default: studio folder)
  --allow-commands       Let the agent run shell commands (agent)
  --session <id>         Continue an existing agent session
  --timeout <seconds>    Agent time limit (default 600)
  --list                 List agent sessions and exit
  --review               Ask before each write/edit/command (agent, interactive)
  --yes                  Approve reviewed changes automatically (agent)

Examples:
  studio serve --port 1500 --no-browser
  studio models --kind text --json
  studio update check
  studio agent --allow-commands --workspace ./my-project "run the tests and fix failures"
  studio agent --review "rename the config keys and update the docs"
  STUDIO_ROOT=/media/usb/studio studio serve

Release page: ${RELEASES_PAGE}
`;

function printJson(value) {
  process.stdout.write(`${JSON.stringify(value, null, 2)}\n`);
}

function fail(message, code = 1) {
  process.stderr.write(`${message}\n`);
  return code;
}

async function commandVersion(flags) {
  const payload = {
    name: "Portable AI Studio",
    version: VERSION,
    build: "text-image-v1",
    packaged: Boolean(process.pkg),
    platform: process.platform,
    arch: process.arch,
    node: process.versions.node,
    releaseUrl: `${RELEASES_PAGE}/tag/v${VERSION}`,
  };
  if (flags.json) {
    printJson(payload);
    return 0;
  }
  process.stdout.write(`Portable AI Studio ${payload.version}\n`);
  process.stdout.write(`  Runtime : Node ${payload.node} (${payload.platform}-${payload.arch})\n`);
  process.stdout.write(`  Mode    : ${payload.packaged ? "single executable" : "portable bundle"}\n`);
  process.stdout.write(`  Release : ${payload.releaseUrl}\n`);
  return 0;
}

function commandWhere(flags) {
  const root = runtime.resolveDataRoot();
  if (flags.json) {
    printJson({ root, packaged: Boolean(process.pkg), writable: runtime.canWrite(root) });
    return 0;
  }
  process.stdout.write(`${root}\n`);
  process.stdout.write(`  ${runtime.canWrite(root) ? "writable" : "read-only"} data folder\n`);
  return 0;
}

async function commandStatus(flags) {
  const startPort = Number(flags.port || runtime.DEFAULT_PORT) || runtime.DEFAULT_PORT;
  const port = await runtime.findRunningStudio(startPort);
  if (!port) {
    if (flags.json) printJson({ ok: false, running: false, message: "No studio is running." });
    else process.stdout.write(`No studio is running on ports ${startPort}-${startPort + runtime.PORT_ATTEMPTS - 1}.\n`);
    return 1;
  }
  let health = null;
  try {
    health = await runtime.requestStudioJson(port, "/api/server/status");
  } catch (_) {
    try { health = await runtime.requestStudioJson(port, "/api/health"); } catch (_) {}
  }
  if (flags.json) {
    printJson({ ok: true, running: true, port, url: `http://localhost:${port}`, version: VERSION, status: health });
    return 0;
  }
  process.stdout.write(`Studio is running: http://localhost:${port}\n`);
  if (health?.version) process.stdout.write(`  Version : ${health.version}\n`);
  if (health?.uptimeMs) process.stdout.write(`  Uptime  : ${Math.round(health.uptimeMs / 1000)}s\n`);
  if (health?.health?.ok !== undefined) process.stdout.write(`  Health  : ${health.health.ok ? "ok" : "issues"}\n`);
  return 0;
}

function commandModels(flags) {
  const root = runtime.resolveDataRoot();
  const inventory = runtime.modelInventory(root);
  const filtered = flags.kind
    ? inventory.filter((entry) => entry.kind === String(flags.kind).toLowerCase())
    : inventory;
  if (flags.json) {
    printJson({ root, models: filtered });
    return 0;
  }
  let total = 0;
  for (const group of filtered) {
    total += group.count;
    process.stdout.write(`\n${group.label} — ${group.count} file(s), ${runtime.formatBytes(group.bytes)}\n`);
    if (!group.count) {
      process.stdout.write("  (empty)\n");
      continue;
    }
    for (const file of group.files) {
      process.stdout.write(`  ${file.name}  ${runtime.formatBytes(file.bytes)}\n`);
    }
  }
  process.stdout.write(`\n${total} model file(s) in ${root}\n`);
  return 0;
}

async function commandUpdate(flags, positionals) {
  const action = positionals[0] || "check";
  const root = runtime.resolveDataRoot();

  if (action === "status") {
    const pending = updater.readPendingUpdate(root);
    if (flags.json) {
      printJson({ ok: true, current: VERSION, pending });
      return 0;
    }
    process.stdout.write(`Installed version: ${VERSION}\n`);
    if (pending) {
      process.stdout.write(`Staged update   : ${pending.version} (${pending.kind}) — restart the studio to apply it.\n`);
    } else {
      process.stdout.write("Staged update   : none\n");
    }
    return 0;
  }

  if (action === "check") {
    let result;
    try {
      result = await updater.checkForUpdate({ force: true });
    } catch (err) {
      if (flags.json) printJson({ ok: false, error: err.message });
      return fail(`Could not check for updates: ${err.message}`);
    }
    if (flags.json) {
      printJson(result);
      return 0;
    }
    process.stdout.write(`Installed: ${result.current}\nLatest   : ${result.latest}\n`);
    if (result.updateAvailable) {
      process.stdout.write(`An update is available: ${result.asset?.name || "(no package)"}\n`);
      process.stdout.write(`Download: ${result.releaseUrl}\n`);
    } else {
      process.stdout.write("This studio is up to date.\n");
    }
    return 0;
  }

  if (action === "apply" || action === "install") {
    if (Boolean(process.pkg) && process.platform !== "win32") {
      return fail(
        "Automatic binary updates are only published for Windows.\n" +
        `Download the portable .tar.gz from ${RELEASES_PAGE} and run \`studio serve\` with Node.js.`,
      );
    }
    let release;
    try {
      release = await updater.checkForUpdate({ force: true });
    } catch (err) {
      return fail(`Could not check for updates: ${err.message}`);
    }
    if (!release.updateAvailable) {
      process.stdout.write(`This studio is already up to date (${release.current}).\n`);
      return 0;
    }
    process.stdout.write(`Downloading ${release.asset?.name || release.latest}…\n`);
    try {
      const staged = await updater.stageUpdate({ root, release });
      if (flags.json) printJson(staged);
      else process.stdout.write(`${staged.message}\n`);
      return 0;
    } catch (err) {
      return fail(`The update could not be installed: ${err.message}`);
    }
  }

  return fail(`Unknown update action "${action}". Use check, apply or status.`, 2);
}

async function commandAgent(flags, positionals) {
  const startPort = Number(flags.port || runtime.DEFAULT_PORT) || runtime.DEFAULT_PORT;
  const candidates = await runtime.listRunningStudios(startPort);
  if (!candidates.length) {
    return fail("No studio is running. Start one first (`studio serve`), then retry.", 1);
  }

  // Several studios can run side by side; prefer the one serving this data
  // folder, and skip builds that predate the agent routes entirely.
  const ownRoot = path.resolve(runtime.resolveDataRoot());
  const ordered = [...candidates].sort((a, b) => {
    const aOwn = a.health?.root && path.resolve(a.health.root) === ownRoot ? 0 : 1;
    const bOwn = b.health?.root && path.resolve(b.health.root) === ownRoot ? 0 : 1;
    return aOwn - bOwn;
  });

  const capable = [];
  for (const entry of ordered) {
    const probe = agentCli.createClient(entry.port);
    try {
      const info = await probe.get("/api/agent/tools");
      capable.push({ ...entry, probe, info });
    } catch (_) {
      // Older studio without /api/agent/* — keep looking.
    }
  }

  if (!capable.length) {
    const ports = candidates.map((entry) => entry.port).join(", ");
    return fail(
      `The studio on port ${ports} does not support the Code Agent (it predates 1.7).\n` +
      "Update it with `studio update apply`, or pass --port for a current studio.",
      1,
    );
  }

  const chosen = capable[0];
  const interactive = !flags.yes && Boolean(process.stdin.isTTY);
  const prompt = interactive ? agentCli.createPrompt() : null;
  try {
    return await agentCli.runAgentCommand({
      flags: prompt ? { ...flags, ask: prompt.ask } : flags,
      positionals,
      client: chosen.probe,
      port: chosen.port,
    });
  } catch (err) {
    return fail(`The agent command failed: ${agentCli.friendlyError(err, chosen.port)}`, 1);
  } finally {
    if (prompt) prompt.close();
  }
}

async function run(command, argv = []) {
  const { flags, positionals } = runtime.parseArgs(argv);
  if (!command || command === "help" || command === "--help" || flags.help) {
    process.stdout.write(HELP);
    return 0;
  }
  switch (command) {
    case "version":
    case "--version":
    case "-v":
      return commandVersion(flags);
    case "where":
      return commandWhere(flags);
    case "status":
      return commandStatus(flags);
    case "models":
      return commandModels(flags);
    case "update":
      return commandUpdate(flags, positionals);
    case "agent":
      return commandAgent(flags, positionals);
    default:
      return fail(`Unknown command "${command}". Run \`studio help\` for the available commands.`, 2);
  }
}

module.exports = { run, HELP, commandVersion, commandStatus, commandModels, commandUpdate, commandAgent };
