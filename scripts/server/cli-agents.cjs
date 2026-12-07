/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * cli-agents.cjs — every coding agent already installed on this PC.
 *
 * The Agents tab could only run the five agents it installed itself, into an
 * app-local npm prefix, with its own prompt box. This module looks at the real
 * machine: PATH, npm/pip global bins, the studio's own bin folder and common
 * install locations, and reports what is actually there — Claude Code, Codex,
 * Qwen Code, OpenCode, Aider, Gemini CLI, Crush, Goose, Cursor Agent, Copilot —
 * so the UI can offer one button per agent that opens a terminal on it.
 *
 * Detection is pure: the caller passes a `found(path)` probe, which makes the
 * scan testable without installing ten CLIs.
 */

"use strict";

const path = require("path");

const AGENTS = [
  {
    id: "claude",
    name: "Claude Code",
    binary: "claude",
    vendor: "Anthropic",
    blurb: "Anthropic's agent — edits files, runs commands, plans. Needs an Anthropic account or API key.",
    install: "npm install -g @anthropic-ai/claude-code",
    docs: "https://docs.anthropic.com/en/docs/claude-code",
    env: { ANTHROPIC_API_KEY: "ANTHROPIC_API_KEY" },
    local: false,
    promptFlag: "-p",
  },
  {
    id: "codex",
    name: "OpenAI Codex CLI",
    binary: "codex",
    vendor: "OpenAI",
    blurb: "OpenAI's terminal agent. Can also be pointed at any OpenAI-compatible local server.",
    install: "npm install -g @openai/codex",
    docs: "https://github.com/openai/codex",
    env: { OPENAI_API_KEY: "OPENAI_API_KEY", OPENAI_BASE_URL: "OPENAI_BASE_URL" },
    local: true,
    promptFlag: "exec",
  },
  {
    id: "qwen",
    name: "Qwen Code",
    binary: "qwen",
    vendor: "Alibaba",
    blurb: "Qwen's open coding agent — works with Qwen models, local or hosted.",
    install: "npm install -g @qwen-code/qwen-code",
    docs: "https://github.com/QwenLM/qwen-code",
    env: { OPENAI_API_KEY: "OPENAI_API_KEY", OPENAI_BASE_URL: "OPENAI_BASE_URL" },
    local: true,
    promptFlag: "-p",
  },
  {
    id: "opencode",
    name: "OpenCode",
    binary: "opencode",
    vendor: "SST",
    blurb: "Open-source terminal agent with a TUI and provider picker; the friendliest with local models.",
    install: "npm install -g opencode-ai",
    docs: "https://opencode.ai",
    env: { OPENAI_API_KEY: "OPENAI_API_KEY", OPENAI_BASE_URL: "OPENAI_BASE_URL" },
    local: true,
    promptFlag: "run",
  },
  {
    id: "aider",
    name: "Aider",
    binary: "aider",
    vendor: "Aider",
    blurb: "Pair programming in the terminal, made for git diffs. Excellent with a local llama.cpp server.",
    install: "python -m pip install aider-install && aider-install",
    docs: "https://aider.chat",
    env: { OPENAI_API_KEY: "OPENAI_API_KEY", OPENAI_API_BASE: "OPENAI_API_BASE" },
    local: true,
    promptFlag: "--message",
  },
  {
    id: "gemini",
    name: "Gemini CLI",
    binary: "gemini",
    vendor: "Google",
    blurb: "Google's open-source terminal agent with a generous free tier.",
    install: "npm install -g @google/gemini-cli",
    docs: "https://github.com/google-gemini/gemini-cli",
    env: { GEMINI_API_KEY: "GEMINI_API_KEY" },
    local: false,
    promptFlag: "-p",
  },
  {
    id: "crush",
    name: "Crush",
    binary: "crush",
    vendor: "Charm",
    blurb: "Charm's glamorous terminal agent — supports many providers including local ones.",
    install: "go install github.com/charmbracelet/crush@latest",
    docs: "https://github.com/charmbracelet/crush",
    env: { OPENAI_API_KEY: "OPENAI_API_KEY", OPENAI_BASE_URL: "OPENAI_BASE_URL" },
    local: true,
    promptFlag: "run",
  },
  {
    id: "goose",
    name: "Goose",
    binary: "goose",
    vendor: "Block",
    blurb: "Block's local-first agent that runs as a CLI and an app.",
    install: "curl -fsSL https://github.com/block/goose/releases/download/stable/download_cli.sh | bash",
    docs: "https://github.com/block/goose",
    env: {},
    local: false,
    promptFlag: "run -t",
  },
  {
    id: "cursor-agent",
    name: "Cursor Agent",
    binary: "cursor-agent",
    vendor: "Cursor",
    blurb: "Cursor's headless agent, if the Cursor CLI is installed.",
    install: "curl https://cursor.com/install -fsS | bash",
    docs: "https://cursor.com",
    env: { CURSOR_API_KEY: "CURSOR_API_KEY" },
    local: false,
    promptFlag: "-p",
  },
  {
    id: "copilot",
    name: "GitHub Copilot CLI",
    binary: "copilot",
    vendor: "GitHub",
    blurb: "GitHub's Copilot in the terminal, with a GitHub Copilot subscription.",
    install: "npm install -g @github/copilot",
    docs: "https://github.com/github/copilot-cli",
    env: { GH_TOKEN: "GH_TOKEN" },
    local: false,
    promptFlag: "-p",
  },
];

const PLATFORM_EXTS = {
  win32: [".cmd", ".exe", ".bat", ".ps1", ""],
  darwin: ["", ".sh"],
  linux: ["", ".sh"],
};

function pathSeparator(platform) {
  return platform === "win32" ? ";" : ":";
}

function splitPath(value, platform) {
  return String(value || "")
    .split(pathSeparator(platform))
    .map((part) => part.trim())
    .filter(Boolean);
}

function candidateNames(agent, platform) {
  const exts = PLATFORM_EXTS[platform] || PLATFORM_EXTS.linux;
  return exts.map((ext) => `${agent.binary}${ext}`);
}

/**
 * Find every installed agent.
 * @param {{platform?:string, env?:object, extraDirs?:string[], found?:(p:string)=>boolean}} options
 * @returns {Array<object>} catalog entries with `installed` (and `path` when found)
 */
function detectAgents(options = {}) {
  const platform = options.platform || process.platform;
  const env = options.env || process.env;
  const found = typeof options.found === "function" ? options.found : () => false;
  const dirs = [
    ...(Array.isArray(options.extraDirs) ? options.extraDirs : []),
    ...splitPath(env.PATH || env.Path || "", platform),
  ];
  const seen = new Set();

  return AGENTS.map((agent) => {
    let binaryPath = "";
    for (const dir of dirs) {
      if (!dir || seen.has(`${dir}:${agent.binary}`)) continue;
      seen.add(`${dir}:${agent.binary}`);
      for (const name of candidateNames(agent, platform)) {
        const full = path.join(dir, name);
        if (found(full)) {
          binaryPath = full;
          break;
        }
      }
      if (binaryPath) break;
    }
    return {
      ...agent,
      installed: Boolean(binaryPath),
      path: binaryPath,
      command: agent.binary,
      launchable: Boolean(binaryPath),
    };
  });
}

/** Build the exact command line the terminal session should spawn. */
function launchSpec(agent, options = {}) {
  if (!agent || !agent.binary) throw new Error("Unknown agent.");
  const args = [];
  const env = {};
  const localBaseUrl = String(options.localBaseUrl || "").trim();
  const model = String(options.model || "").trim();
  const prompt = String(options.prompt || "").trim();

  // Point OpenAI-compatible agents at the studio's local llama.cpp server so
  // the terminal runs offline with the model the user already loaded.
  if (localBaseUrl && agent.local) {
    env.OPENAI_BASE_URL = localBaseUrl;
    env.OPENAI_API_BASE = localBaseUrl;
    env.OPENAI_API_KEY = env.OPENAI_API_KEY || "sk-local-llama";
    env.QWEN_CODE_BASE_URL = localBaseUrl;
    if (agent.id === "aider") {
      args.push("--openai-api-base", localBaseUrl, "--openai-api-key", "sk-local-llama");
      if (model) args.push("--model", `openai/${model.replace(/\.gguf$/i, "")}`);
    } else if (agent.id === "qwen") {
      args.push("--openai-base-url", localBaseUrl, "--openai-api-key", "sk-local-llama");
      if (model) args.push("-m", model);
    } else if (model) {
      env.OPENAI_MODEL = model;
    }
  }

  if (prompt) {
    const flag = agent.promptFlag || "-p";
    if (flag.includes(" ")) args.push(...flag.split(" ").filter(Boolean), prompt);
    else args.push(flag, prompt);
  }

  return {
    agentId: agent.id,
    command: agent.path || agent.binary,
    args,
    env,
    cwd: options.cwd || "",
    display: [agent.binary, ...args].join(" "),
  };
}

function buildInstallCommand(agent, { binDir = "" } = {}) {
  if (!agent) return "";
  if (!binDir) return agent.install;
  // Keep npm installs inside the studio folder so nothing lands system-wide.
  return `${agent.install} --prefix "${binDir}"`;
}

function summarizeAgents(agents) {
  const installed = agents.filter((agent) => agent.installed);
  return {
    total: agents.length,
    installed: installed.length,
    names: installed.map((agent) => agent.name),
  };
}

function findAgent(id) {
  return AGENTS.find((agent) => agent.id === String(id || "").toLowerCase()) || null;
}

module.exports = {
  AGENTS,
  detectAgents,
  launchSpec,
  buildInstallCommand,
  summarizeAgents,
  findAgent,
  candidateNames,
  splitPath,
};
