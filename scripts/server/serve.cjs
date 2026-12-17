/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

// serve.cjs — portable static file server + backend process manager
// Serves app/dist/, manages sd-vulkan.exe lifecycle with correct CLI flags
// serve.cjs — portable static file server + backend process manager
// Serves app/dist/, manages sd-vulkan.exe lifecycle with correct CLI flags

const BOOT_STARTED_AT = Date.now();

const http     = require("http");
const https    = require("https");
const fs       = require("fs");
const net      = require("net");
const os       = require("os");
const path     = require("path");
const crypto   = require("crypto");
const zlib     = require("zlib");
const { spawn, spawnSync, execSync, exec, execFile } = require("child_process");
const { comprehensiveWebSearch } = require("../search/core");
const backupLib = require("./backup.cjs");
const { createBackup, restoreBackup, getBackupOverview } = backupLib;
const uiSettingsStore = require("./ui-settings.cjs");
const studioFolders = require("./studio-folders.cjs");
const profiles = require("./profiles.cjs");
const autoBackup = require("./auto-backup.cjs");
const { createChatJobManager } = require("./chat-jobs.cjs");
const updater = require("./updater.cjs");
const { createAgentManager, browseWorkspace, readPreview } = require("./agent.cjs");
const { createCoachManager } = require("./coach.cjs");
const orchestratorLib = require("./orchestrator.cjs");
const migrationLib = require("./migrate.cjs");
const jarvisLib = require("./jarvis.cjs");
const { buildFramePlan, renderFrames, LOOP_MODES } = require("./video-frames.cjs");
const pluginStore = require("./plugins.cjs");
const audioEngine = require("./audio.cjs");
const musicLibrary = require("./music-library.cjs");
const midiEngine = require("./midi.cjs");
const { encodeGif } = require("./video-gif.cjs");
const videoCatalog = require("./video-catalog.cjs");
const videoRender = require("./video-render.cjs");
const motionRender = require("./motion-render.cjs");
const { downloadWithResume, fileSize } = require("./resumable-download.cjs");
const { planDownloadSpace, diskSpaceError, buildStorageReport, systemDiskSpace, formatDiskBytes: formatDiskSpaceBytes } = require("./disk-space.cjs");
const atomicStore = require("./atomic-store.cjs");
const conversationSearch = require("./conversation-search.cjs");
const chatExport = require("./chat-export.cjs");
const llmCompare = require("./llm-compare.cjs");
const modelRecoveryLib = require("./model-recovery.cjs");
const { buildEngineState } = require("./engine-state.cjs");
const studioLock = require("./studio-lock.cjs");
const { missingModelError, missingTextBackendError, isDiskFullError, diskFullMessage } = require("./user-errors.cjs");
const { modelsFolderState, modelsFolderError, assertModelsFolder } = require("./model-storage.cjs");
const { checkInstallation, diskSpaceFor, probeLocalPort, writeInstallReport } = require("./install-check.cjs");
const guidedModelsLib = require("./guided-models.cjs");
const modelPathImport = require("./model-path-import.cjs");
const modelPathBrowser = require("./model-path-browser.cjs");
const benchmarkAll = require("./benchmark-all.cjs");
const memoryPreflight = require("./memory-preflight.cjs");
const { readGgufContextLength } = require("./gguf-metadata.cjs");
const conversationCleanup = require("./conversation-cleanup.cjs");
const chatInterruptions = require("./chat-interruptions.cjs");
const modelMetrics = require("./model-metrics.cjs");
const measurementHistory = require("./measurement-history.cjs");
const modelInventory = require("./model-inventory.cjs");
const contextWindow = require("./context-window.cjs");
const hardwareAcceleration = require("./hardware-acceleration.cjs");
const huggingfaceMetadata = require("./huggingface-metadata.cjs");
const { verifyModelFile, verifyModelAtLoad, writeExpectedChecksum, readExpectedChecksum, sha256File } = require("./model-verify.cjs");
const { applySafeKvCache } = require("./llm-safety.cjs");
const { extractPdfText } = require("./pdf-text.cjs");
const networkSecurity = require("./network-security.cjs");
const localAccess = require("./local-access.cjs");
const cloudChat = require("./cloud-chat.cjs");
const activityLib = require("./activity.cjs");
const thumbnailLib = require("./thumbnails.cjs");
const soundDesign = require("./sound-design.cjs");
const { BackendInstaller, shouldAutoInstallGpu } = require("./backend-install.cjs");
const cliAgentsLib = require("./cli-agents.cjs");
const cliSessionsLib = require("./cli-sessions.cjs");
const pluginRuntime = require("./plugin-runtime.cjs");
const agentMemory = require("./memory.cjs");
const skillLib = require("./skills.cjs");
const connectorLib = require("./connectors.cjs");
const { createTelegramBot } = require("./telegram-bot.cjs");
const autonomyLib = require("./autonomy.cjs");
const modelSuggestions = require("./model-suggestions.cjs");
const gpuCluster = require("./gpu-cluster.cjs");
const desktopControl = require("./desktop-control.cjs");
const subagentsLib = require("./subagents.cjs");
const devicesLib = require("./devices.cjs");
const { VERSION: STUDIO_VERSION } = require("../version.cjs");
const MAX_BACKUP_BYTES = 512 * 1024 * 1024;

// HTTP keep-alive agent for llama-server (eliminates TCP handshake per request)
const llmHttpAgent = new http.Agent({
  keepAlive: true,
  maxSockets: 4,
  keepAliveMsecs: 30000,
});

const HF_MODEL_CACHE_TTL_MS = 5 * 60 * 1000;
const hfModelCache = new Map();
const hfProjectorCache = new Map();

function readPort(value, fallback) {
  const port = parseInt(value, 10);
  return Number.isInteger(port) && port > 0 && port < 65536 ? port : fallback;
}

// Find the first non-internal IPv4 address so users can reach the studio
// from phones/tablets on the same WiFi network.
function getLanIp() {
  try {
    const interfaces = os.networkInterfaces();
    for (const name of Object.keys(interfaces)) {
      for (const iface of interfaces[name] || []) {
        if (iface.family === "IPv4" && !iface.internal) {
          return iface.address;
        }
      }
    }
  } catch (_) {}
  return "";
}

const PORT_FRONTEND = readPort(process.env.PORT || process.env.FRONTEND_PORT, 1420);
const PREFERRED_BACKEND_PORT = readPort(process.env.BACKEND_PORT || process.env.SD_BACKEND_PORT, 8080);
const PREFERRED_LLM_PORT = readPort(process.env.LLM_PORT, 10086);
const PREFERRED_SPEECH_PORT = readPort(process.env.SPEECH_PORT, 10088);
const PREFERRED_TTS_PORT = readPort(process.env.TTS_PORT, 10089);
let PORT_BACKEND = PREFERRED_BACKEND_PORT;
let PORT_LLM = PREFERRED_LLM_PORT;
let PORT_SPEECH = PREFERRED_SPEECH_PORT;
let PORT_TTS = PREFERRED_TTS_PORT;
const MAX_JSON_BODY_BYTES = 64 * 1024 * 1024;
const SERVER_BUILD = "text-image-v1";
// Reverse-proxy deployments (a public HTTPS front end) can name their exact
// origin. Unset by default: a normal local or LAN install needs no entry.
const ALLOWED_ORIGINS = String(process.env.STUDIO_ALLOWED_ORIGINS || "")
  .split(",")
  .map((value) => value.trim())
  .filter(Boolean);
// 127.0.0.1 by default. Settings → Phone & Network Access can rebind this to
// 0.0.0.0 for phones and tablets, with a code-protected session.
let serverHost = "127.0.0.1";
let localOnlyMode = false;
let localOnlyToken = "";
// Packaged as a single executable, the server code and the built frontend live
// inside the binary, while everything the user downloads (models, outputs,
// chats, settings) must stay next to the .exe so the studio remains portable.
const IS_PACKAGED = Boolean(process.pkg);
const ROOT = process.env.STUDIO_ROOT
  ? path.resolve(process.env.STUDIO_ROOT)
  : IS_PACKAGED
    ? path.dirname(process.execPath)
    : path.join(__dirname, "..", "..");
const DIST = IS_PACKAGED
  ? path.join(__dirname, "..", "..", "app", "dist")
  : path.join(ROOT, "app", "dist");

// Separate users on one USB key: every chat, setting and model folder below
// comes from this profile. Without STUDIO_PROFILE the classic shared layout is
// used, so an existing stick keeps working.
let activeProfile;
try {
  activeProfile = profiles.resolveProfile(ROOT);
} catch (err) {
  console.error(`  [profile] ${err.message}`);
  process.exit(1);
}
profiles.ensureProfileDirs(activeProfile);

// Two servers writing the same data would overwrite each other. The lock sits
// in the active profile folder: the shared folders for the default profile,
// the profile folder for an isolated user. A second start on the same data
// says who holds it and stops before it opens a port.
const LOCK_DIR = activeProfile.isolated ? activeProfile.root : path.join(ROOT, "app");
if (process.env.STUDIO_ALLOW_SHARED_ROOT !== "1") {
  let keyLock;
  try {
    keyLock = studioLock.acquireStudioLock(ROOT, { lockDir: LOCK_DIR, version: STUDIO_VERSION, port: PORT_FRONTEND });
  } catch (err) {
    console.error(`  [lock] Could not check the USB key lock: ${err.message || err}`);
    process.exit(1);
  }
  if (!keyLock.ok) {
    console.error("");
    console.error(`  [lock] ${keyLock.message}`);
    console.error(`  [lock] Lock file: ${keyLock.path}`);
    console.error("");
    process.exit(2);
  }
  if (keyLock.tookOver) {
    console.log(`  [lock] Took over a stopped studio lock (${studioLock.describeLock(keyLock.previous)}).`);
  }
  studioLock.startLockHeartbeat(ROOT, { lockDir: LOCK_DIR });
}
let BACKUP_AREAS = activeProfile.backupAreas
  ? [
      ...activeProfile.backupAreas,
      ...backupLib.AREAS.filter((area) => area.scopes.includes("workspace") && !["config", "chatHistory"].includes(area.key)),
    ]
  : null;
let BACKUP_MODEL_DIRS = activeProfile.isolated
  ? [activeProfile.llmModelsDisplay, activeProfile.imageModelsDisplay]
  : undefined;
const TOOLS   = path.join(ROOT, "app", "tools");
// Shipped code (workers, python scripts) is not data: with STUDIO_ROOT pointing
// at a USB folder it still lives beside the program, and a packaged build may
// carry a copy next to the executable. Prefer whichever exists.
function shippedPath(...segments) {
  const besideData = path.join(ROOT, ...segments);
  if (fs.existsSync(besideData)) return besideData;
  return path.join(__dirname, "..", "..", ...segments);
}
// Downloads llama.cpp / whisper.cpp / kokoro-js into the data folder.
const backendInstaller = new BackendInstaller(ROOT);
const osPlatform = process.platform;
const BACKEND_PATHS = {
  cuda: path.join(ROOT, "app", "backend", "win", "cuda", "sd-cuda.exe"),
  vulkan: path.join(ROOT, "app", "backend", "win", "vulkan", "sd-vulkan.exe"),
  cpu: path.join(ROOT, "app", "backend", "win", "cpu", "sd-cpu.exe"),
  mac: path.join(ROOT, "app", "backend", "mac", "sd"),
  linuxCpu: path.join(ROOT, "app", "backend", "linux", "cpu", "sd-server-cpu"),
  linuxVulkan: path.join(ROOT, "app", "backend", "linux", "vulkan", "sd-server-vulkan"),
  linuxRocm: path.join(ROOT, "app", "backend", "linux", "rocm", "sd-server-rocm"),
  linuxCuda: path.join(ROOT, "app", "backend", "linux", "cuda", "sd-server-cuda"),
};
const backendSupportsFlags = {};

/** Pick the best stable-diffusion.cpp binary present on this machine. */
function resolveImageBackend() {
  if (osPlatform === "win32") {
    let hasNvidia = false;
    try {
      execSync("nvidia-smi", { stdio: "ignore" });
      hasNvidia = true;
    } catch (_) {
      hasNvidia = fs.existsSync("C:\\Program Files\\NVIDIA Corporation\\NVSMI\\nvidia-smi.exe");
    }
    // Vulkan beats CPU on any GPU (AMD/Intel/non-CUDA NVIDIA).
    if (hasNvidia && fs.existsSync(BACKEND_PATHS.cuda)) return BACKEND_PATHS.cuda;
    if (fs.existsSync(BACKEND_PATHS.vulkan)) return BACKEND_PATHS.vulkan;
    return BACKEND_PATHS.cpu;
  }
  if (osPlatform === "darwin") return BACKEND_PATHS.mac;
  for (const key of ["linuxCuda", "linuxRocm", "linuxVulkan"]) {
    if (fs.existsSync(BACKEND_PATHS[key])) return BACKEND_PATHS[key];
  }
  return BACKEND_PATHS.linuxCpu;
}

let BACKEND_PATH = resolveImageBackend();

// Installing stable-diffusion.cpp from the UI happens after boot, so the path
// has to be re-resolved or the first image job says "backend missing".
function refreshImageBackend() {
  if (!BACKEND_PATH || !fs.existsSync(BACKEND_PATH)) BACKEND_PATH = resolveImageBackend();
  return BACKEND_PATH;
}
let MODELS = activeProfile.imageModels;
if (!fs.existsSync(MODELS)) {
  fs.mkdirSync(MODELS, { recursive: true });
}
let LLM_MODELS = activeProfile.llmModels;
let LLM_MODELS_DISPLAY = activeProfile.llmModelsDisplay;
if (!fs.existsSync(LLM_MODELS)) {
  fs.mkdirSync(LLM_MODELS, { recursive: true });
}
// Convert an absolute model path into the bare ASCII filename when it lives in
// <dir>, so native llama.cpp EXEs never receive non-ASCII path chars via argv
// (which get corrupted on non-UTF-8 Windows codepages, e.g. an accented username).
function llmSpawnPath(absPath, dir = LLM_MODELS) {
  if (!absPath) return absPath;
  return pathInside(absPath, dir) ? path.basename(absPath) : absPath;
}

let CHAT_HISTORY = activeProfile.chatHistory;
// Every export also lands next to the chats, so the stick keeps a copy.
let EXPORT_DIR = path.join(path.dirname(CHAT_HISTORY), "exports");
function getExportsDir() {
  return EXPORT_DIR;
}
// What the last scan of the conversation folder found. Settings shows it.
let chatHealth = { ok: true, checked: 0, healthy: 0, repaired: [], broken: [], message: "", checkedAt: "" };
function refreshChatHealth() {
  try {
    chatHealth = atomicStore.auditJsonFolder(CHAT_HISTORY);
    if (chatHealth.message) console.log(`  [storage] ${chatHealth.message}`);
  } catch (err) {
    chatHealth = {
      ...chatHealth,
      ok: false,
      message: `The studio could not check the saved conversations: ${err.message || err}`,
      checkedAt: new Date().toISOString(),
    };
    console.error(`  [storage] ${chatHealth.message}`);
  }
  return chatHealth;
}
const CLEANUP_TRASH = path.join(ROOT, "app", "cleanup-trash");
const MAX_CHAT_CONVERSATIONS = 100;
if (!fs.existsSync(CHAT_HISTORY)) {
  fs.mkdirSync(CHAT_HISTORY, { recursive: true });
}
const LLM_BACKEND_PATHS = {
  winCuda: path.join(ROOT, "app", "llm-backend", "win", "cuda", "llama-server.exe"),
  winVulkan: path.join(ROOT, "app", "llm-backend", "win", "vulkan", "llama-server.exe"),
  winSycl: path.join(ROOT, "app", "llm-backend", "win", "sycl", "llama-server.exe"),
  winHip: path.join(ROOT, "app", "llm-backend", "win", "hip", "llama-server.exe"),
  winCpu: path.join(ROOT, "app", "llm-backend", "win", "cpu", "llama-server.exe"),
  linuxCuda: path.join(ROOT, "app", "llm-backend", "linux", "cuda", "llama-server"),
  linuxRocm: path.join(ROOT, "app", "llm-backend", "linux", "rocm", "llama-server"),
  linuxVulkan: path.join(ROOT, "app", "llm-backend", "linux", "vulkan", "llama-server"),
  linuxSycl: path.join(ROOT, "app", "llm-backend", "linux", "sycl", "llama-server"),
  linuxCpu: path.join(ROOT, "app", "llm-backend", "linux", "cpu", "llama-server"),
  macArm64: path.join(ROOT, "app", "llm-backend", "mac", "arm64", "llama-server"),
  macX64: path.join(ROOT, "app", "llm-backend", "mac", "x64", "llama-server"),
};
let LLM_CONFIG_DIR = process.env.STUDIO_CONFIG_DIR
  ? path.resolve(process.env.STUDIO_CONFIG_DIR)
  : activeProfile.configDir;
let LLM_MODEL_SETTINGS_PATH = path.join(LLM_CONFIG_DIR, "llm-model-settings.json");
let LLM_BENCHMARK_PATH = path.join(LLM_CONFIG_DIR, "llm-benchmarks.json");
if (!fs.existsSync(LLM_CONFIG_DIR)) {
  fs.mkdirSync(LLM_CONFIG_DIR, { recursive: true });
}
// The two data folders are portable settings: a relative path follows the
// studio folder, an absolute path can point to another disk. A blank value
// keeps the default. They are read before any model or export is touched.
const bootFolderSettings = uiSettingsStore.readUiSettingsAt(LLM_CONFIG_DIR);
const bootFolders = studioFolders.folderSettings({
  root: ROOT,
  modelsFolder: bootFolderSettings.modelsFolder,
  exportFolder: bootFolderSettings.exportFolder,
  defaults: {
    modelsFolder: activeProfile.llmModels,
    exportFolder: path.join(path.dirname(CHAT_HISTORY), "exports"),
  },
});
if (bootFolders.customModels) {
  LLM_MODELS = bootFolders.modelsFolderResolved;
  LLM_MODELS_DISPLAY = bootFolders.modelsFolder;
  if (!fs.existsSync(LLM_MODELS)) fs.mkdirSync(LLM_MODELS, { recursive: true });
}
if (bootFolders.customExports) {
  EXPORT_DIR = bootFolders.exportFolderResolved;
  if (!fs.existsSync(EXPORT_DIR)) fs.mkdirSync(EXPORT_DIR, { recursive: true });
}
const SPEECH_MODELS = path.join(ROOT, "app", "speech-models");
if (!fs.existsSync(SPEECH_MODELS)) {
  fs.mkdirSync(SPEECH_MODELS, { recursive: true });
}
const TRANSCRIPTIONS = path.join(ROOT, "app", "transcriptions");
if (!fs.existsSync(TRANSCRIPTIONS)) {
  fs.mkdirSync(TRANSCRIPTIONS, { recursive: true });
}
const TTS_MODELS = path.join(ROOT, "app", "tts-models");
if (!fs.existsSync(TTS_MODELS)) {
  fs.mkdirSync(TTS_MODELS, { recursive: true });
}
const TTS_OUTPUTS = path.join(ROOT, "app", "tts-outputs");
const MUSIC_DIR = path.join(ROOT, "app", "music");
if (!fs.existsSync(MUSIC_DIR)) {
  fs.mkdirSync(MUSIC_DIR, { recursive: true });
}
const VIDEOS_DIR = path.join(ROOT, "app", "videos");
if (!fs.existsSync(VIDEOS_DIR)) {
  fs.mkdirSync(VIDEOS_DIR, { recursive: true });
}
let VIDEO_CONFIG_PATH = path.join(LLM_CONFIG_DIR, "video-config.json");
let PLUGINS_CONFIG_PATH = path.join(LLM_CONFIG_DIR, "plugins.json");
let MODEL_HISTORY_PATH = path.join(LLM_CONFIG_DIR, "model-history.json");
if (!fs.existsSync(TTS_OUTPUTS)) {
  fs.mkdirSync(TTS_OUTPUTS, { recursive: true });
}
const TTS_CACHE = path.join(ROOT, "app", "tts-cache");
if (!fs.existsSync(TTS_CACHE)) {
  fs.mkdirSync(TTS_CACHE, { recursive: true });
}
const WEB_SEARCH_CACHE = path.join(ROOT, "app", "cache", "search");
if (!fs.existsSync(WEB_SEARCH_CACHE)) {
  fs.mkdirSync(WEB_SEARCH_CACHE, { recursive: true });
}
const TTS_RUNTIME = path.join(ROOT, "app", "tts-runtime");
const TTS_WORKER = shippedPath("scripts", "workers", "tts-kokoro-worker.mjs");
const SPEECH_BACKEND_ROOT = path.join(ROOT, "app", "speech-backend");
const SPEECH_BACKEND_PATHS = {
  winVulkanCli: path.join(SPEECH_BACKEND_ROOT, "win", "vulkan", "whisper-cli.exe"),
  winVulkanServer: path.join(SPEECH_BACKEND_ROOT, "win", "vulkan", "whisper-server.exe"),
  winCpuCli: path.join(SPEECH_BACKEND_ROOT, "win", "cpu", "whisper-cli.exe"),
  winCpuServer: path.join(SPEECH_BACKEND_ROOT, "win", "cpu", "whisper-server.exe"),
  winCli: path.join(ROOT, "app", "speech-backend", "win", "whisper-cli.exe"),
  winServer: path.join(ROOT, "app", "speech-backend", "win", "whisper-server.exe"),
  linuxVulkanCli: path.join(SPEECH_BACKEND_ROOT, "linux", "vulkan", "whisper-cli"),
  linuxVulkanServer: path.join(SPEECH_BACKEND_ROOT, "linux", "vulkan", "whisper-server"),
  linuxCpuCli: path.join(SPEECH_BACKEND_ROOT, "linux", "cpu", "whisper-cli"),
  linuxCpuServer: path.join(SPEECH_BACKEND_ROOT, "linux", "cpu", "whisper-server"),
  linuxCli: path.join(ROOT, "app", "speech-backend", "linux", "whisper-cli"),
  linuxServer: path.join(ROOT, "app", "speech-backend", "linux", "whisper-server"),
  macMetalCli: path.join(SPEECH_BACKEND_ROOT, "mac", "metal", "whisper-cli"),
  macMetalServer: path.join(SPEECH_BACKEND_ROOT, "mac", "metal", "whisper-server"),
  macCpuCli: path.join(SPEECH_BACKEND_ROOT, "mac", "cpu", "whisper-cli"),
  macCpuServer: path.join(SPEECH_BACKEND_ROOT, "mac", "cpu", "whisper-server"),
  macCli: path.join(ROOT, "app", "speech-backend", "mac", "whisper-cli"),
  macServer: path.join(ROOT, "app", "speech-backend", "mac", "whisper-server"),
};
const SPEECH_MODEL_CATALOG = [
  { id: "tiny.en", name: "Whisper Tiny English", filename: "ggml-tiny.en.bin", size: "75 MB", language: "English", recommended: false },
  { id: "tiny.en-q5_1", name: "Whisper Tiny English Q5", filename: "ggml-tiny.en-q5_1.bin", size: "31 MB", language: "English", recommended: false },
  { id: "base.en", name: "Whisper Base English", filename: "ggml-base.en.bin", size: "142 MB", language: "English", recommended: true },
  { id: "base.en-q5_1", name: "Whisper Base English Q5", filename: "ggml-base.en-q5_1.bin", size: "57 MB", language: "English", recommended: true },
  { id: "small.en", name: "Whisper Small English", filename: "ggml-small.en.bin", size: "466 MB", language: "English", recommended: false },
  { id: "small.en-q5_1", name: "Whisper Small English Q5", filename: "ggml-small.en-q5_1.bin", size: "181 MB", language: "English", recommended: false },
  { id: "tiny", name: "Whisper Tiny Multilingual", filename: "ggml-tiny.bin", size: "75 MB", language: "Multilingual", recommended: false },
  { id: "base", name: "Whisper Base Multilingual", filename: "ggml-base.bin", size: "142 MB", language: "Multilingual", recommended: false },
  { id: "base-q5_1", name: "Whisper Base Multilingual Q5", filename: "ggml-base-q5_1.bin", size: "57 MB", language: "Multilingual", recommended: false },
  { id: "small", name: "Whisper Small Multilingual", filename: "ggml-small.bin", size: "466 MB", language: "Multilingual", recommended: false },
];
const TTS_MODEL_CATALOG = [
  {
    id: "kokoro-onnx-q8",
    name: "Kokoro 82M ONNX Q8",
    filename: "kokoro-onnx-q8.json",
    modelId: "onnx-community/Kokoro-82M-v1.0-ONNX",
    dtype: "q8",
    size: "Model cache managed by kokoro-js",
    format: "Kokoro ONNX",
    recommended: true,
  },
  {
    id: "kokoro-onnx-fp32",
    name: "Kokoro 82M ONNX FP32",
    filename: "kokoro-onnx-fp32.json",
    modelId: "onnx-community/Kokoro-82M-v1.0-ONNX",
    dtype: "fp32",
    size: "Model cache managed by kokoro-js",
    format: "Kokoro ONNX",
    recommended: false,
  },
];
const TTS_VOICES = [
  // en-us — female
  { id: "af_heart", name: "Heart", language: "en-us", gender: "Female", recommended: true },
  { id: "af_bella", name: "Bella", language: "en-us", gender: "Female", recommended: false },
  { id: "af_nicole", name: "Nicole", language: "en-us", gender: "Female", recommended: false },
  { id: "af_sarah", name: "Sarah", language: "en-us", gender: "Female", recommended: false },
  { id: "af_alloy", name: "Alloy", language: "en-us", gender: "Female", recommended: false },
  { id: "af_aoede", name: "Aoede", language: "en-us", gender: "Female", recommended: false },
  { id: "af_jessica", name: "Jessica", language: "en-us", gender: "Female", recommended: false },
  { id: "af_kore", name: "Kore", language: "en-us", gender: "Female", recommended: false },
  { id: "af_nova", name: "Nova", language: "en-us", gender: "Female", recommended: false },
  { id: "af_river", name: "River", language: "en-us", gender: "Female", recommended: false },
  { id: "af_sky", name: "Sky", language: "en-us", gender: "Female", recommended: false },
  // en-us — male
  { id: "am_michael", name: "Michael", language: "en-us", gender: "Male", recommended: false },
  { id: "am_fenrir", name: "Fenrir", language: "en-us", gender: "Male", recommended: false },
  { id: "am_adam", name: "Adam", language: "en-us", gender: "Male", recommended: false },
  { id: "am_echo", name: "Echo", language: "en-us", gender: "Male", recommended: false },
  { id: "am_eric", name: "Eric", language: "en-us", gender: "Male", recommended: false },
  { id: "am_liam", name: "Liam", language: "en-us", gender: "Male", recommended: false },
  { id: "am_onyx", name: "Onyx", language: "en-us", gender: "Male", recommended: false },
  { id: "am_puck", name: "Puck", language: "en-us", gender: "Male", recommended: false },
  { id: "am_santa", name: "Santa", language: "en-us", gender: "Male", recommended: false },
  // en-gb
  { id: "bf_emma", name: "Emma", language: "en-gb", gender: "Female", recommended: false },
  { id: "bf_isabella", name: "Isabella", language: "en-gb", gender: "Female", recommended: false },
  { id: "bf_alice", name: "Alice", language: "en-gb", gender: "Female", recommended: false },
  { id: "bf_lily", name: "Lily", language: "en-gb", gender: "Female", recommended: false },
  { id: "bm_george", name: "George", language: "en-gb", gender: "Male", recommended: false },
  { id: "bm_lewis", name: "Lewis", language: "en-gb", gender: "Male", recommended: false },
  { id: "bm_daniel", name: "Daniel", language: "en-gb", gender: "Male", recommended: false },
  { id: "bm_fable", name: "Fable", language: "en-gb", gender: "Male", recommended: false },
  // French
  { id: "ff_siwis", name: "Siwis", language: "fr-fr", gender: "Female", recommended: true },
  // Spanish
  { id: "ef_dora", name: "Dora", language: "es", gender: "Female", recommended: true },
  { id: "em_alex", name: "Alex", language: "es", gender: "Male", recommended: false },
  // Italian
  { id: "if_sara", name: "Sara", language: "it", gender: "Female", recommended: true },
  { id: "im_nicola", name: "Nicola", language: "it", gender: "Male", recommended: false },
  // Portuguese
  { id: "pf_dora", name: "Dora", language: "pt", gender: "Female", recommended: true },
  { id: "pm_alex", name: "Alex", language: "pt", gender: "Male", recommended: false },
  { id: "pm_santa", name: "Santa", language: "pt", gender: "Male", recommended: false },
  // Japanese
  { id: "jf_alpha", name: "Alpha", language: "ja", gender: "Female", recommended: true },
  { id: "jf_gongitsune", name: "Gongitsune", language: "ja", gender: "Female", recommended: false },
  { id: "jf_nezumi", name: "Nezumi", language: "ja", gender: "Female", recommended: false },
  { id: "jf_tebukuro", name: "Tebukuro", language: "ja", gender: "Female", recommended: false },
  { id: "jm_kumo", name: "Kumo", language: "ja", gender: "Male", recommended: false },
  // Chinese
  { id: "zf_xiaobei", name: "Xiaobei", language: "zh", gender: "Female", recommended: true },
  { id: "zf_xiaoni", name: "Xiaoni", language: "zh", gender: "Female", recommended: false },
  { id: "zf_xiaoxiao", name: "Xiaoxiao", language: "zh", gender: "Female", recommended: false },
  { id: "zf_xiaoyi", name: "Xiaoyi", language: "zh", gender: "Female", recommended: false },
  { id: "zm_yunjian", name: "Yunjian", language: "zh", gender: "Male", recommended: false },
  { id: "zm_yunxi", name: "Yunxi", language: "zh", gender: "Male", recommended: false },
  { id: "zm_yunxia", name: "Yunxia", language: "zh", gender: "Male", recommended: false },
  { id: "zm_yunyang", name: "Yunyang", language: "zh", gender: "Male", recommended: false },
  // Korean
  { id: "kf_alpha", name: "Alpha", language: "ko", gender: "Female", recommended: true },
  { id: "km_han", name: "Han", language: "ko", gender: "Male", recommended: false },
  // Hindi
  { id: "hf_alpha", name: "Alpha", language: "hi", gender: "Female", recommended: true },
  { id: "hf_beta", name: "Beta", language: "hi", gender: "Female", recommended: false },
  { id: "hm_omega", name: "Omega", language: "hi", gender: "Male", recommended: false },
  { id: "hm_psi", name: "Psi", language: "hi", gender: "Male", recommended: false },
];
const OPENVINO_MODELS = path.join(ROOT, "app", "openvino-models");
if (!fs.existsSync(OPENVINO_MODELS)) {
  fs.mkdirSync(OPENVINO_MODELS, { recursive: true });
}
const OUTPUTS = path.join(ROOT, "app", "outputs");
if (!fs.existsSync(OUTPUTS)) {
  fs.mkdirSync(OUTPUTS, { recursive: true });
}
// Small JPEGs for the gallery grid. They are a cache, not user data, so they
// live outside app/outputs and are not part of a backup.
const THUMBS = path.join(ROOT, "app", "cache", "thumbnails");
if (!fs.existsSync(THUMBS)) {
  fs.mkdirSync(THUMBS, { recursive: true });
}

const OPENVINO_NPU_MODELS = [
  {
    id: "lcm-dreamshaper-v7-fp16",
    name: "LCM DreamShaper v7 FP16",
    repo: "OpenVINO/LCM_Dreamshaper_v7-fp16-ov",
    folder: "LCM_Dreamshaper_v7-fp16-ov",
    approxSize: "2.0 GB",
    resolution: "512x512",
    notes: "OpenVINO LCM image model. Uses CPU text encoder, NPU UNet, and GPU or CPU VAE decoder.",
  },
];

// ── Backend process state ─────────────────────────────────────────────────────
let backendProc  = null;
let backendProcSeq = 0;
let backendReady = false;
let backendError = null;
let openvinoProc = null;
let openvinoReady = false;
let openvinoError = null;
let openvinoPort = null;
let openvinoModel = null;
let openvinoWidth = null;
let openvinoHeight = null;
let llmProc = null;
let llmProcSeq = 0;
let llmReady = false;
let llmCrashed = false;

// ---- Built-in coding agent -------------------------------------------------

let agentManager = null;

// The Code Agent can think with any OpenAI-compatible server instead of the
// built-in llama.cpp process: Ollama, LM Studio, a remote llama-server, vLLM…
// Precedence: STUDIO_AGENT_LLM_URL (env) > saved settings > local model.
const agentLlm = require("./agent-llm.cjs");
let AGENT_LLM_CONFIG_PATH = path.join(LLM_CONFIG_DIR, "agent-llm.json");
let agentLlmConfig = agentLlm.readConfig(AGENT_LLM_CONFIG_PATH);

function agentBackend() {
  return agentLlm.resolveBackend({
    envUrl: process.env.STUDIO_AGENT_LLM_URL || "",
    envModel: process.env.STUDIO_AGENT_LLM_MODEL || "",
    envKey: process.env.STUDIO_AGENT_LLM_KEY || "",
    config: agentLlmConfig,
    localModel: llmReady ? (llmSettings.model || "") : "",
    localReady: llmReady,
    localPort: PORT_LLM,
  });
}

/**
 * What the agent really talks to, for the UI: the model name without its path,
 * where it comes from, and the saved server that a studio model overrides.
 */
function agentBackendSummary() {
  const backend = agentBackend();
  const fromStudio = backend.source === "local";
  const usable = fromStudio ? llmReady : true;
  return {
    source: backend.source,
    origin: backend.origin,
    url: fromStudio ? "" : backend.url,
    model: usable ? (fromStudio ? modelName(backend.model) : backend.model) : "",
    modelPath: fromStudio ? backend.model : "",
    studioModel: llmSettings.model ? modelName(llmSettings.model) : "",
    studioReady: llmReady,
    skippedConfig: backend.skippedConfig || null,
  };
}

function agentReady() {
  return agentBackend().source === "external" || llmReady;
}

async function agentLlmChat(messages) {
  const backend = agentBackend();
  if (backend.source === "local" && !llmReady) {
    throw new Error("No local text model is loaded. Load a GGUF model in Model Manager → Text Models first, or set STUDIO_AGENT_LLM_URL to an OpenAI-compatible server.");
  }
  const headers = { "Content-Type": "application/json" };
  if (backend.apiKey) headers.Authorization = `Bearer ${backend.apiKey}`;
  let data;
  try {
    data = await requestJson(`${backend.url}/chat/completions`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        model: backend.model,
        messages,
        temperature: 0.2,
        max_tokens: 900,
        stream: false,
      }),
    }, 300000);
  } catch (err) {
    const text = String((err && err.message) || err || "");
    if (backend.source === "external" && /model|404|not found/i.test(text)) {
      throw new Error(`The agent server at ${backend.url} does not answer for the model "${backend.model}". Load that model there, pick another name in the agent settings, or clear the server fields so the agent uses the model loaded in the studio. Original error: ${text.slice(0, 300)}`);
    }
    if (/context|token/i.test(text)) {
      throw new Error(`The model ran out of context window: ${text.slice(0, 300)}. Load a model with a larger context, or send a shorter request.`);
    }
    throw err;
  }
  const content = data?.choices?.[0]?.message?.content;
  return typeof content === "string" ? content : "";
}

async function agentWebSearch(query) {
  const result = await comprehensiveWebSearch(query, { resultLimit: 4, fetchLimit: 2, contentChars: 1200 });
  const lines = (result.sources || []).map((source) => `[${source.index}] ${source.title} — ${source.url}\n${source.snippet || ""}\n${source.content || ""}`);
  return lines.length ? lines.join("\n\n") : `No results for ${JSON.stringify(query)}.`;
}

// ---- Studio orchestrator: models, setup, migration, Jarvis -----------------

let AGENT_PERMISSIONS_PATH = path.join(LLM_CONFIG_DIR, "agent-permissions.json");
let SETUP_STATE_PATH = path.join(LLM_CONFIG_DIR, "setup.json");
const REPO_URL = "https://github.com/cameleonnbss/Portable-USB-AI-Studio";

// ---- Studio Agent: memory, skills, connectors, remote bot ------------------
const AGENT_MEMORY_PATH = path.join(ROOT, "app", "agent", "memory", "notes.json");
let CONNECTORS_PATH = path.join(LLM_CONFIG_DIR, "connectors.json");
let STUDIO_PREFS_PATH = path.join(LLM_CONFIG_DIR, "studio-prefs.json");
let NETWORK_ACCESS_PATH = path.join(LLM_CONFIG_DIR, "network-access.json");
let API_KEYS_PATH = path.join(LLM_CONFIG_DIR, "api-keys.json");
let CLUSTER_PATH = path.join(LLM_CONFIG_DIR, "gpu-cluster.json");
let DEVICES_PATH = path.join(LLM_CONFIG_DIR, "devices.json");

/**
 * Point every profile-owned folder at `nextProfile`. The server keeps running;
 * only the paths change, so a switch from Settings needs no restart. The
 * managers read these variables at call time, never at startup.
 */
function applyProfilePaths(nextProfile) {
  profiles.ensureProfileDirs(nextProfile);
  activeProfile = nextProfile;
  MODELS = nextProfile.imageModels;
  LLM_MODELS = nextProfile.llmModels;
  LLM_MODELS_DISPLAY = nextProfile.llmModelsDisplay;
  CHAT_HISTORY = nextProfile.chatHistory;
  LLM_CONFIG_DIR = process.env.STUDIO_CONFIG_DIR
    ? path.resolve(process.env.STUDIO_CONFIG_DIR)
    : nextProfile.configDir;
  LLM_MODEL_SETTINGS_PATH = path.join(LLM_CONFIG_DIR, "llm-model-settings.json");
  LLM_BENCHMARK_PATH = path.join(LLM_CONFIG_DIR, "llm-benchmarks.json");
  VIDEO_CONFIG_PATH = path.join(LLM_CONFIG_DIR, "video-config.json");
  PLUGINS_CONFIG_PATH = path.join(LLM_CONFIG_DIR, "plugins.json");
  MODEL_HISTORY_PATH = path.join(LLM_CONFIG_DIR, "model-history.json");
  AGENT_LLM_CONFIG_PATH = path.join(LLM_CONFIG_DIR, "agent-llm.json");
  AGENT_PERMISSIONS_PATH = path.join(LLM_CONFIG_DIR, "agent-permissions.json");
  SETUP_STATE_PATH = path.join(LLM_CONFIG_DIR, "setup.json");
  CONNECTORS_PATH = path.join(LLM_CONFIG_DIR, "connectors.json");
  STUDIO_PREFS_PATH = path.join(LLM_CONFIG_DIR, "studio-prefs.json");
  NETWORK_ACCESS_PATH = path.join(LLM_CONFIG_DIR, "network-access.json");
  API_KEYS_PATH = path.join(LLM_CONFIG_DIR, "api-keys.json");
  CLUSTER_PATH = path.join(LLM_CONFIG_DIR, "gpu-cluster.json");
  DEVICES_PATH = path.join(LLM_CONFIG_DIR, "devices.json");
  BACKUP_AREAS = nextProfile.backupAreas
    ? [
        ...nextProfile.backupAreas,
        ...backupLib.AREAS.filter((area) => area.scopes.includes("workspace") && !["config", "chatHistory"].includes(area.key)),
      ]
    : null;
  BACKUP_MODEL_DIRS = nextProfile.isolated
    ? [nextProfile.llmModelsDisplay, nextProfile.imageModelsDisplay]
    : undefined;
  for (const dir of [MODELS, LLM_MODELS, CHAT_HISTORY, LLM_CONFIG_DIR]) {
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  }
  // The saved agent endpoint belongs to the profile too.
  agentLlmConfig = agentLlm.readConfig(AGENT_LLM_CONFIG_PATH);
  return nextProfile;
}

// Per-browser profile: the profile cookie keeps two browsers on one server in
// their own folders. The browser never sends a raw path, only a safe id.
function profileScope(profile) {
  return profile && profile.id ? profile.id : "default";
}

function profileExportsDir(profile) {
  return path.join(path.dirname(profile.chatHistory), "exports");
}

function profileDisplayRoot(profile) {
  return profile && profile.isolated ? profile.root : ROOT;
}

function backupAreasForProfile(profile) {
  if (!profile || !profile.backupAreas) return BACKUP_AREAS;
  return [
    ...profile.backupAreas,
    ...backupLib.AREAS.filter((area) => area.scopes.includes("workspace") && !["config", "chatHistory"].includes(area.key)),
  ];
}

function backupModelDirsForProfile(profile) {
  return profile && profile.isolated ? [profile.llmModelsDisplay, profile.imageModelsDisplay] : undefined;
}

const SCREENSHOT_DIR = path.join(ROOT, "app", "outputs", "screenshots");
const SKILLS_DIRS = [path.join(ROOT, "skills"), path.join(ROOT, "app", "skills")];
const RECOMMENDED_LANGUAGE = (process.env.STUDIO_LANG || (String(process.env.LANG || "").toLowerCase().startsWith("fr") ? "fr" : "en"));

let studioOrchestrator = null;
let migrationJob = { active: false, phase: "idle", percent: 0 };
// One list of long jobs for the top bar. It remembers what just finished so the
// UI can raise an alert even when the user is on another screen.
const activityTracker = new activityLib.ActivityTracker();
let migrationCancelRequested = false;
let studioTelegramBot = null;
let setupDownloadQueue = [];
let setupDownloadPump = null;

function readJsonFile(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (_) {
    return fallback;
  }
}

function writeJsonFile(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temp = `${file}.tmp`;
  fs.writeFileSync(temp, `${JSON.stringify(value, null, 2)}\n`, { encoding: "utf8", mode: 0o600 });
  fs.renameSync(temp, file);
  // Best effort: FAT/exFAT ignores modes, but on a real disk the config (API
  // keys, Telegram token, LAN code) is readable only by the current user.
  try { fs.chmodSync(file, 0o600); } catch (_) {}
  return value;
}

function readStudioPrefs() {
  const saved = readJsonFile(STUDIO_PREFS_PATH, {});
  return {
    language: String(saved.language || RECOMMENDED_LANGUAGE),
    autonomy: {
      maxSteps: Number(saved.autonomy?.maxSteps) || autonomyLib.DEFAULT_MAX_STEPS,
      maxMinutes: Number(saved.autonomy?.maxMinutes) || autonomyLib.DEFAULT_MAX_MINUTES,
    },
    telegram: {
      enabled: saved.telegram?.enabled === true,
      allowedChatIds: Array.isArray(saved.telegram?.allowedChatIds) ? saved.telegram.allowedChatIds.map(String) : [],
      botToken: String(saved.telegram?.botToken || ""),
    },
    defaultPermissions: saved.defaultPermissions !== false,
  };
}

function writeStudioPrefs(patch = {}) {
  const current = readStudioPrefs();
  const next = {
    ...current,
    ...patch,
    autonomy: { ...current.autonomy, ...(patch.autonomy || {}) },
    telegram: { ...current.telegram, ...(patch.telegram || {}) },
  };
  return writeJsonFile(STUDIO_PREFS_PATH, next);
}

function publicPrefs() {
  const prefs = readStudioPrefs();
  return { ...prefs, telegram: { ...prefs.telegram, botToken: prefs.telegram.botToken ? "••••set" : "" } };
}

// ── Phone & network access ──────────────────────────────────────────────────
// Off by default. When it is on, the listener moves to 0.0.0.0 and every
// non-loopback request needs a signed cookie obtained with the 6-digit code.
// The code and the signing secret live in one local file with mode 0600.
function readNetworkAccess() {
  const saved = readJsonFile(NETWORK_ACCESS_PATH, {});
  const code = typeof saved.code === "string" && /^\d{6}$/.test(saved.code) ? saved.code : "";
  const secret = typeof saved.secret === "string" && saved.secret.length >= 32 ? saved.secret : "";
  return {
    enabled: saved.enabled === true,
    localOnly: saved.localOnly === true,
    localToken: localAccess.normalizeToken(saved.localToken),
    code,
    secret,
    createdAt: Number(saved.createdAt) || 0,
  };
}

function writeNetworkAccess(value) {
  return writeJsonFile(NETWORK_ACCESS_PATH, {
    enabled: value.enabled === true,
    localOnly: value.localOnly === true,
    localToken: localAccess.normalizeToken(value.localToken),
    code: value.code,
    secret: value.secret,
    createdAt: value.createdAt || Date.now(),
  });
}

function ensureNetworkAccess() {
  const current = readNetworkAccess();
  if (current.code && current.secret) return current;
  return writeNetworkAccess({
    ...current,
    code: networkSecurity.createAccessCode(),
    secret: crypto.randomBytes(32).toString("hex"),
    createdAt: Date.now(),
  });
}

function isLoopbackRequest(req) {
  return networkSecurity.isLoopbackAddress(req.socket?.remoteAddress);
}

function getNetworkStatus(req) {
  const access = readNetworkAccess();
  const lanIp = getLanIp();
  const local = isLoopbackRequest(req);
  return {
    ok: true,
    enabled: access.enabled,
    localOnly: localOnlyMode,
    host: serverHost,
    port: PORT_FRONTEND,
    tokenHint: localOnlyMode ? "The access link and token are printed in the server console." : "",
    localUrl: `http://localhost:${PORT_FRONTEND}`,
    lanIp,
    url: lanIp ? `http://${lanIp}:${PORT_FRONTEND}` : "",
    code: local ? access.code : undefined,
    remote: !local,
  };
}

function remoteSessionValid(req, access) {
  if (!access?.secret) return false;
  const cookies = networkSecurity.parseCookies(req.headers.cookie);
  return networkSecurity.verifySessionToken(cookies[networkSecurity.SESSION_COOKIE], access.secret);
}

const loginAttempts = new Map();

function isLoginRateLimited(ip) {
  const entry = loginAttempts.get(ip);
  if (!entry) return false;
  if (Date.now() > entry.resetAt) { loginAttempts.delete(ip); return false; }
  return entry.count >= networkSecurity.LOGIN_MAX_ATTEMPTS;
}

function registerLoginFailure(ip) {
  const now = Date.now();
  const entry = loginAttempts.get(ip);
  if (!entry || now > entry.resetAt) {
    loginAttempts.set(ip, { count: 1, resetAt: now + networkSecurity.LOGIN_WINDOW_MS });
  } else {
    entry.count += 1;
  }
}

function clearLoginFailures(ip) {
  loginAttempts.delete(ip);
}

function readFormBody(req, limit = 4096) {
  return new Promise((resolve) => {
    let size = 0;
    const chunks = [];
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > limit) { resolve(""); req.destroy(); return; }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", () => resolve(""));
  });
}

function lanLoginPage({ error = false, blocked = "" } = {}) {
  const message = blocked || (error
    ? "Wrong code. Check the six digits and try again."
    : "Enter the 6-digit access code shown on the computer that runs the studio.");
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="no-referrer">
<title>Uncensored AI Studio — Locked</title>
<style>
  :root { color-scheme: dark; }
  * { box-sizing: border-box; }
  body { margin: 0; min-height: 100vh; display: grid; place-items: center; padding: 24px;
         font-family: system-ui, -apple-system, "Segoe UI", sans-serif;
         background: radial-gradient(circle at 20% 10%, #1e1b4b, #09090b 60%); color: #f4f4f5; }
  main { width: 100%; max-width: 420px; padding: 32px; border-radius: 20px;
         background: #18181b; border: 1px solid #27272a; box-shadow: 0 24px 60px rgba(0,0,0,.45); }
  .badge { width: 44px; height: 44px; border-radius: 12px; display: grid; place-items: center;
           background: #312e81; color: #c7d2fe; font-size: 22px; margin-bottom: 18px; }
  h1 { font-size: 1.25rem; margin: 0 0 8px; }
  p { margin: 0 0 20px; color: #a1a1aa; font-size: .9rem; line-height: 1.5; }
  label { display: block; font-size: .75rem; text-transform: uppercase; letter-spacing: .08em;
          color: #a1a1aa; margin-bottom: 8px; }
  input { width: 100%; padding: 14px 16px; font-size: 1.4rem; letter-spacing: .35em; text-align: center;
          border-radius: 12px; border: 1px solid #3f3f46; background: #09090b; color: #f4f4f5; }
  input:focus-visible { outline: 2px solid #818cf8; outline-offset: 2px; }
  button { width: 100%; margin-top: 14px; padding: 14px; border: 0; border-radius: 12px;
           background: #818cf8; color: #111827; font-weight: 700; font-size: .95rem; cursor: pointer; }
  .hint { margin: 18px 0 0; font-size: .78rem; color: #71717a; }
  .error { color: #fca5a5; margin: 0 0 18px; }
</style>
</head>
<body>
<main>
  <div class="badge" aria-hidden="true">&#128274;</div>
  <h1>Phone access is locked</h1>
  <p${error ? ' class="error"' : ''}>${message}</p>
  <form method="post" action="/api/network/login">
    <label for="code">Access code</label>
    <input id="code" name="code" inputmode="numeric" pattern="[0-9]{6}" maxlength="6"
           autocomplete="one-time-code" required autofocus>
    <button type="submit">Unlock the studio</button>
  </form>
  <p class="hint">The code is in <strong>Settings → Phone &amp; Network Access</strong> on the host. This page stays on your network.</p>
</main>
</body>
</html>`;
}

function serveLocalOnlyGate(res, status = 401) {
  const body = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Uncensored AI Studio — Local only</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;padding:24px;font-family:system-ui,sans-serif;background:#09090b;color:#f4f4f5}main{max-width:460px;padding:28px;border:1px solid #27272a;border-radius:16px;background:#18181b}h1{font-size:1.15rem;margin:0 0 10px}p{margin:0;color:#a1a1aa;line-height:1.55;font-size:.9rem}code{color:#c7d2fe}</style>
</head><body><main><h1>This studio accepts only a local, token link</h1>
<p>Open the <code>http://127.0.0.1:${PORT_FRONTEND}/?token=…</code> link printed in the terminal that runs the studio. This mode does not answer other devices on the network.</p></main></body></html>`;
  res.writeHead(status, {
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "no-store",
    "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'",
  });
  res.end(body);
}

function serveLanLogin(res, { error = false, status = 200, blocked = "" } = {}) {
  res.writeHead(status, {
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "no-store",
    "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
  });
  res.end(lanLoginPage({ error, blocked }));
}

async function handleLanLogin(req, res, remote) {
  if (!remote) {
    res.writeHead(302, { Location: "/", "Cache-Control": "no-store" });
    return res.end();
  }
  const access = readNetworkAccess();
  if (!access.enabled) {
    return serveLanLogin(res, { status: 403, blocked: "Phone access is off. Turn it on in Settings → Phone & Network Access on the host." });
  }
  const ip = req.socket.remoteAddress || "unknown";
  if (isLoginRateLimited(ip)) {
    return serveLanLogin(res, { status: 429, blocked: "Too many attempts. Wait five minutes, then try again." });
  }
  const raw = await readFormBody(req, 2048);
  const code = String(new URLSearchParams(raw).get("code") || "").trim();
  if (!access.code || code !== access.code) {
    registerLoginFailure(ip);
    return serveLanLogin(res, { status: 401, error: true });
  }
  clearLoginFailures(ip);
  const token = networkSecurity.createSessionToken(access.secret);
  res.writeHead(303, {
    "Set-Cookie": `${networkSecurity.SESSION_COOKIE}=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${Math.floor(networkSecurity.SESSION_MAX_AGE_MS / 1000)}`,
    Location: "/",
    "Cache-Control": "no-store",
  });
  res.end();
}

function readApiKeys() {
  return readJsonFile(API_KEYS_PATH, {});
}

function publicApiKeys() {
  const keys = readApiKeys();
  return Object.fromEntries(Object.entries(keys).map(([name, value]) => [name, value ? (typeof value === "string" ? "••••set" : { ...value, key: "••••set" }) : ""]));
}

// Keys typed at setup become normal environment variables for the agent and the
// LLM providers; they are only ever read from the local config file.
function applyApiKeysToEnv() {
  const keys = readApiKeys();
  const envMap = { openai: "OPENAI_API_KEY", anthropic: "ANTHROPIC_API_KEY", google: "GOOGLE_API_KEY", openrouter: "OPENROUTER_API_KEY", groq: "GROQ_API_KEY", mistral: "MISTRAL_API_KEY" };
  for (const [name, envName] of Object.entries(envMap)) {
    if (typeof keys[name] === "string" && keys[name]) process.env[envName] = keys[name];
  }
  return Object.keys(envMap).filter((name) => keys[name]).length;
}

function readConnectors() {
  const data = readJsonFile(CONNECTORS_PATH, { connectors: [] });
  return Array.isArray(data.connectors) ? data.connectors : [];
}

function writeConnectors(list) {
  return writeJsonFile(CONNECTORS_PATH, { version: 1, connectors: list });
}

function newConnectorId() {
  return `conn_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

function getStudioSkills() {
  return skillLib.discoverSkills(SKILLS_DIRS).skills;
}

function readClusterNodes() {
  const data = readJsonFile(CLUSTER_PATH, { nodes: [] });
  return (Array.isArray(data.nodes) ? data.nodes : []).map((node) => gpuCluster.maskNode(node));
}

function readClusterNodesWithSecrets() {
  const data = readJsonFile(CLUSTER_PATH, { nodes: [] });
  return Array.isArray(data.nodes) ? data.nodes : [];
}

function writeClusterNodes(nodes) {
  return writeJsonFile(CLUSTER_PATH, { version: 1, nodes });
}

const clusterHealth = new Map();
const clusterLoad = {};

async function refreshCluster() {
  const nodes = readClusterNodesWithSecrets();
  const results = await Promise.all(nodes.map((node) => gpuCluster.probeNode(node)));
  for (const result of results) clusterHealth.set(result.id, result);
  return {
    nodes: nodes.map((node) => gpuCluster.maskNode(node)),
    health: Object.fromEntries(results.map((result) => [result.id, result])),
  };
}

let pendingPairing = null;

function readDevices() {
  const data = readJsonFile(DEVICES_PATH, { devices: [] });
  return Array.isArray(data.devices) ? data.devices : [];
}

function writeDevices(list) {
  return writeJsonFile(DEVICES_PATH, { version: 1, devices: list });
}

async function runSubagents({ tasks, goal = "", workspace = "", concurrency = 2 } = {}) {
  const manager = getAgentManager();
  const run = await subagentsLib.runSubagents({
    tasks,
    goal,
    concurrency,
    runTask: async (task, { prompt }) => {
      const session = manager.create({ workspace: workspace || manager.workspaceRoot, autoApprove: true });
      const id = session.id;
      try {
        const final = await manager.send(id, prompt || subagentsLib.childPrompt({ task, goal }));
        const messages = Array.isArray(final?.messages) ? final.messages : [];
        const replies = messages.filter((entry) => entry.role === "assistant" && entry.text);
        const last = replies[replies.length - 1];
        return last ? last.text : `Session ended with status ${final?.status || "unknown"}.`;
      } finally {
        try { manager.remove(id); } catch (_) {}
      }
    },
  });
  return { ...run, report: subagentsLib.formatReport(run) };
}

function runDesktopAction(action, input = {}) {
  const tools = desktopControl.detectTools();
  if (!tools.available) throw new Error("No desktop-control tool is available on this machine (Linux needs xdotool and scrot/gnome-screenshot).");
  const prepared = { ...input };
  if (action === "screenshot" && !prepared.outputPath) {
    fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
    prepared.outputPath = path.join(SCREENSHOT_DIR, `screen-${new Date().toISOString().replace(/[:.]/g, "-")}.png`);
  }
  const command = desktopControl.buildCommand(action, prepared, { platform: tools.platform, screenshotTool: tools.screenshotTool });
  return new Promise((resolve, reject) => {
    execFile(command.cmd, command.args, { timeout: 20000, windowsHide: true }, (err, stdout, stderr) => {
      if (err) return reject(new Error(stderr || err.message));
      resolve({ ok: true, action, command: command.cmd, output: String(stdout || "").slice(0, 1000), path: prepared.outputPath || "", note: command.note || "" });
    });
  });
}

applyApiKeysToEnv();

function ensureTelegramBot({ restart = false } = {}) {
  const prefs = readStudioPrefs();
  if (!prefs.telegram.botToken || prefs.telegram.allowedChatIds.length === 0) return null;
  if (studioTelegramBot && !restart) return studioTelegramBot;
  if (studioTelegramBot) studioTelegramBot.stop();
  studioTelegramBot = createTelegramBot({
    token: prefs.telegram.botToken,
    allowedChatIds: prefs.telegram.allowedChatIds,
    onMessage: async (text) => {
      const result = await executeJarvis(text);
      try {
        agentMemory.addNote(AGENT_MEMORY_PATH, { text: `Remote command: ${text}`, title: "Telegram command", tags: ["telegram", result.intent], source: "telegram", importance: 2 });
      } catch (_) {}
      return { text: result.reply || "…" };
    },
  });
  return studioTelegramBot;
}

// One download at a time: the queue survives a slow link and reports progress.
function pumpSetupDownloads() {
  if (setupDownloadPump) return;
  setupDownloadPump = setInterval(() => {
    if (downloadState.active) return;
    const next = setupDownloadQueue.find((entry) => entry.status === "queued");
    if (!next) {
      setupDownloadQueue = setupDownloadQueue.filter((entry) => entry.status !== "done");
      if (setupDownloadQueue.length === 0) {
        clearInterval(setupDownloadPump);
        setupDownloadPump = null;
      }
      return;
    }
    try {
      if (next.skip) {
        next.status = "skipped";
        return;
      }
      startModelDownload(next.url, next.filename, next.dir, next.kind);
      next.status = downloadState.error ? "failed" : "started";
      next.error = downloadState.error || "";
    } catch (err) {
      next.status = "failed";
      next.error = err.message || String(err);
    }
  }, 2500);
  if (typeof setupDownloadPump.unref === "function") setupDownloadPump.unref();
}

function queueSetupDownload(entry) {
  const model = modelSuggestions.findSuggestion(entry.id || entry.suggestionId);
  if (!model) return { queued: false, reason: "Unknown suggestion." };
  if (model.kind === "video") return { queued: false, reason: `${model.name} is downloaded from Video Generator → Local models.`, id: model.id };
  const dirs = { text: LLM_MODELS, image: MODELS, speech: path.join(ROOT, "app", "speech-models") };
  const dir = dirs[model.kind] || LLM_MODELS;
  const files = [{ url: modelSuggestions.downloadUrlFor(model), filename: model.filename }];
  if (model.projector) files.push({ url: modelSuggestions.projectorUrlFor(model), filename: model.projector });
  let queued = 0;
  for (const file of files) {
    if (!file.url) continue;
    if (fs.existsSync(path.join(dir, file.filename))) continue;
    setupDownloadQueue.push({ ...file, dir, kind: model.kind, status: "queued", modelId: model.id, error: "" });
    queued += 1;
  }
  pumpSetupDownloads();
  return { queued: queued > 0, files: queued, id: model.id };
}

// "Move to another stick": delete the copied source areas once the destination
// has been verified. Built-in skills are never deleted, and nothing is removed
// when the copy reported itself incomplete.
function pruneMigratedSources(plan) {
  const removed = [];
  for (const area of plan.areas) {
    if (area.scope === "skills") continue;
    const target = path.join(plan.source, area.dir);
    if (!fs.existsSync(target)) continue;
    try {
      fs.rmSync(target, { recursive: true, force: true });
      removed.push(area.dir);
    } catch (_) {}
  }
  return removed;
}

function studioHardware() {
  let gpu = {};
  try { gpu = getGpuInfo() || {}; } catch (_) { gpu = {}; }
  return {
    ramGb: os.totalmem() / (1024 ** 3),
    vramGb: Number(gpu.vram_gb) || 0,
    gpu: gpu.name || gpu.gpu_name || "",
    cpu: os.cpus()?.[0]?.model || "",
    cores: os.cpus()?.length || 0,
    platform: osPlatform,
  };
}

function listStudioModels() {
  const models = [];
  try {
    for (const filename of fs.readdirSync(LLM_MODELS)) {
      if (!/\.gguf$/i.test(filename)) continue;
      if (/^mmproj/i.test(filename)) continue;
      try {
        const stat = fs.statSync(path.join(LLM_MODELS, filename));
        if (stat.isFile()) models.push({ filename, sizeBytes: stat.size, kind: "text" });
      } catch (_) {}
    }
  } catch (_) {}
  try {
    for (const filename of fs.readdirSync(MODELS).filter(isModelFile)) {
      try {
        const info = getModelInfo(filename);
        models.push({ filename, sizeBytes: info.sizeBytes, kind: "image" });
      } catch (_) {}
    }
  } catch (_) {}
  return models;
}

function studioRuntime() {
  const imageRunning = (backendReady && backendProc) || (openvinoReady && openvinoProc);
  const imageModel = currentSettings && currentSettings.model ? path.basename(String(currentSettings.model)) : (openvinoModel || "");
  return {
    text: { loaded: llmReady, ready: llmReady, model: llmReady ? (llmSettings.model || "") : "" },
    image: { loaded: Boolean(imageRunning), ready: Boolean(imageRunning), model: imageRunning ? imageModel : "" },
  };
}

async function loadStudioText(filename) {
  await startLlm({ model: filename });
}

async function unloadStudioText() {
  await killLlm();
  llmReady = false;
}

async function loadStudioImage(filename) {
  const settings = {
    ...currentSettings,
    model: path.join(MODELS, path.basename(String(filename))),
  };
  await startBackend(settings);
  if (backendError && !backendReady) throw new Error(backendError);
}

async function unloadStudioImage() {
  await killBackend();
  await killOpenVinoWorker();
}

function getOrchestrator() {
  if (!studioOrchestrator) {
    studioOrchestrator = orchestratorLib.createOrchestrator({
      listModels: listStudioModels,
      hardware: studioHardware,
      runtime: studioRuntime,
      loadText: loadStudioText,
      unloadText: unloadStudioText,
      loadImage: loadStudioImage,
      unloadImage: unloadStudioImage,
      permissionFile: AGENT_PERMISSIONS_PATH,
    });
  }
  return studioOrchestrator;
}

function readSetupState() {
  try {
    const data = JSON.parse(fs.readFileSync(SETUP_STATE_PATH, "utf8"));
    return { completed: data.completed === true, completedAt: data.completedAt || null, lastStep: data.lastStep || "" };
  } catch (_) {
    return { completed: false, completedAt: null, lastStep: "" };
  }
}

function writeSetupState(patch = {}) {
  const current = readSetupState();
  const next = { ...current, ...patch };
  try {
    fs.mkdirSync(path.dirname(SETUP_STATE_PATH), { recursive: true });
    const temp = `${SETUP_STATE_PATH}.tmp`;
    fs.writeFileSync(temp, `${JSON.stringify(next, null, 2)}\n`, "utf8");
    fs.renameSync(temp, SETUP_STATE_PATH);
  } catch (_) {}
  return next;
}

function setupWizardPayload() {
  const state = getOrchestrator().state();
  const status = getSetupStatus();
  const setup = readSetupState();
  const steps = [
    { id: "runtime", label: "Runtime & backends", done: status.components.filter((c) => ["node", "backend", "llm"].includes(c.id)).every((c) => c.installed), detail: `${status.installedCount}/${status.totalCount} components installed` },
    { id: "text", label: "A text model", done: state.counts.text > 0, detail: state.counts.text ? `${state.counts.text} downloaded` : "None yet" },
    { id: "chat", label: "A first conversation", done: Boolean(state.runtime.text.loaded), detail: state.runtime.text.loaded ? state.runtime.text.model : "Load a model to start" },
    { id: "image", label: "An image model", done: state.counts.image > 0, optional: true, detail: state.counts.image ? `${state.counts.image} downloaded` : "Optional" },
  ];
  const prefs = readStudioPrefs();
  const catalog = modelSuggestions.catalogForHardware(state.hardware, { language: prefs.language });
  const permissions = getOrchestrator().permissions();
  return {
    ok: true,
    firstRun: !setup.completed,
    completed: setup.completed,
    completedAt: setup.completedAt,
    version: STUDIO_VERSION,
    repoUrl: REPO_URL,
    platform: osPlatform,
    hardware: state.hardware,
    components: status.components,
    counts: state.counts,
    runtime: state.runtime,
    suggestions: state.suggestions,
    language: prefs.language,
    languages: modelSuggestions.LAUNCH_LANGUAGES,
    catalog,
    defaultPermissions: prefs.defaultPermissions,
    granted: permissions.permissions || [],
    apiKeys: publicApiKeys(),
    steps,
    doneCount: steps.filter((step) => step.done).length,
    stepCount: steps.length,
  };
}

const STUDIO_AGENT_TOOLS = {
  studio_status: {
    capability: "models.list",
    help: "studio_status {} — loaded models, hardware, counts, running video tasks.",
    run: async () => {
      const state = getOrchestrator().state();
      const videos = [...VIDEO_TASKS.values()].filter((task) => task.status === "running" || task.status === "starting").length;
      return JSON.stringify({
        hardware: state.hardware,
        runtime: state.runtime,
        counts: state.counts,
        videoTasksRunning: videos,
        recommendations: state.recommendations,
      }, null, 2);
    },
  },
  models_list: {
    capability: "models.list",
    help: "models_list {kind?} — every downloaded model with size, family, quant and whether it fits this PC.",
    run: async (input = {}) => {
      const state = getOrchestrator().state();
      const kind = String(input.kind || "").toLowerCase();
      const models = state.models
        .filter((model) => !kind || model.kind === kind)
        .map((model) => ({
          filename: model.filename,
          kind: model.kind,
          sizeGb: model.sizeGb,
          family: model.family.label,
          quant: model.quant ? model.quant.label : "",
          vision: model.vision,
          loaded: model.loaded,
          fit: orchestratorLib.fitVerdict(model.footprintGb, state.hardware).label,
        }));
      return JSON.stringify({ models, hardware: state.hardware }, null, 2);
    },
  },
  model_recommend: {
    capability: "models.list",
    help: "model_recommend {task} — best model for task: agent, chat, vision, image or video. Read-only.",
    run: async (input = {}) => {
      const best = getOrchestrator().recommend(input.task || "agent");
      return best.model
        ? `Best for ${best.task}: ${best.model.filename} (score ${best.model.score}/100) — ${best.reason}`
        : best.reason;
    },
  },
  model_auto: {
    capability: "models.auto",
    help: "model_auto {task} — pick the best model for the task and load it (unloads what does not fit).",
    run: async (input = {}) => {
      const result = await getOrchestrator().auto(input.task || "agent", { force: input.force === true });
      return JSON.stringify(result, null, 2);
    },
  },
  model_load: {
    capability: "models.load",
    reviewed: true,
    preview: (input) => `Load model: ${input.model || "?"} (unloads the current one)`,
    help: "model_load {model, kind?} — load a downloaded model by filename.",
    run: async (input = {}) => {
      const result = await getOrchestrator().load(input.model, input.kind);
      return JSON.stringify(result, null, 2);
    },
  },
  model_unload: {
    capability: "models.unload",
    help: "model_unload {kind} — unload text, image or all models to free RAM/VRAM.",
    run: async (input = {}) => {
      const kind = String(input.kind || "text").toLowerCase();
      if (kind === "all") {
        const results = [];
        if (llmReady) results.push(await getOrchestrator().unload("text"));
        if ((backendReady && backendProc) || (openvinoReady && openvinoProc)) results.push(await getOrchestrator().unload("image"));
        return JSON.stringify({ unloaded: results.length > 0, results }, null, 2);
      }
      return JSON.stringify(await getOrchestrator().unload(kind), null, 2);
    },
  },
  generate_video: {
    capability: "media.video",
    reviewed: true,
    preview: (input) => `Generate a video: "${input.prompt || ""}"`,
    help: "generate_video {prompt, duration?, ratio?} — render a video (local frames or the configured API) and return its file. Needs an API key or a vendored video model plus a GPU; use render_motion when neither is available.",
    run: async (input = {}) => {
      const prompt = String(input.prompt || "").trim();
      if (!prompt) throw new Error("A video prompt is required.");
      const config = loadVideoConfig();
      const overrides = {};
      if (input.duration) overrides.duration = Number(input.duration);
      if (input.ratio) overrides.ratio = String(input.ratio);
      const task = await startVideoTask({ prompt, config: { ...config, ...overrides } });
      const started = Date.now();
      while (Date.now() - started < 240000) {
        await new Promise((resolve) => setTimeout(resolve, 2000));
        const current = VIDEO_TASKS.get(task.id);
        if (!current) return `Video finished: ${task.video || task.id}`;
        if (current.status === "succeeded") return `Video ready: ${current.video} (served at /videos/${current.video})${current.provider ? ` — ${current.provider}` : ""}`;
        if (["failed", "timeout", "cancelled"].includes(current.status)) {
          throw new Error(current.error || `Video generation ${current.status}.`);
        }
      }
      return `Video task ${task.id} is still running. Check the Video Generator tab; it keeps rendering after this answer.`;
    },
  },
  render_motion: {
    capability: "media.video",
    reviewed: true,
    preview: (input) => `Render an offline motion video: "${input.prompt || ""}" (${Number(input.seconds) || 4}s)`,
    help: `render_motion {prompt, seconds?, fps?, ratio?, seed?, speed?, soundtrack?} — draw and encode a real video with no model and no GPU. The prompt picks the scene (${motionRender.listScenes().map((scene) => scene.id).join(", ")}) and modifiers (night, neon, winter, autumn, fog). Use this instead of generate_video when no video model is installed or the machine has no GPU.`,
    run: async (input = {}) => {
      const prompt = String(input.prompt || "").trim();
      if (!prompt) throw new Error("render_motion needs a prompt so it knows what to draw.");
      const task = await startMotionVideoTask({
        prompt,
        seconds: Number(input.seconds) || 4,
        fps: Number(input.fps) || 24,
        ratio: input.ratio || "16:9",
        width: input.width ? Number(input.width) : undefined,
        height: input.height ? Number(input.height) : undefined,
        seed: input.seed,
        speed: input.speed,
        soundtrack: input.soundtrack || (input.music ? { mode: "soundtrack", style: input.music } : null),
      });
      const started = Date.now();
      while (Date.now() - started < 300000) {
        await new Promise((resolve) => setTimeout(resolve, 700));
        const current = VIDEO_TASKS.get(task.id);
        if (!current) break;
        if (current.status === "succeeded") {
          const video = current.video || {};
          return [
            `Video ready: ${video.video} (served at /videos/${video.video})`,
            `- scene ${video.sceneLabel || "?"}${video.modifiers?.length ? ` (${video.modifiers.join(", ")})` : ""}, ${video.width}x${video.height}, ${video.fps} fps, ${video.durationSeconds}s, ${video.outputKind}`,
            `- rendered offline by the motion renderer: no model, no GPU, no network`,
            video.audio?.label ? `- soundtrack: ${video.audio.label}` : "- no soundtrack",
          ].join("\n");
        }
        if (["failed", "timeout", "cancelled"].includes(current.status)) {
          throw new Error(current.error || `The motion render ${current.status}.`);
        }
      }
      return `Motion render ${task.id} is still running. Watch it in the Video Generator tab; it keeps rendering after this answer.`;
    },
  },
  generate_image: {
    capability: "media.image",
    help: "generate_image {prompt, negative?, width?, height?, steps?, seed?} — render one image with the local image backend and return its file.",
    run: async (input = {}) => {
      const prompt = String(input.prompt || "").trim();
      if (!prompt) throw new Error("generate_image needs a prompt.");
      if (!backendProc && !openvinoProc) throw new Error("No local image backend is running. Load an image model in the Image Generator tab first.");
      const width = Number(input.width) || 768;
      const height = Number(input.height) || 768;
      const data = await requestJson(`http://127.0.0.1:${PORT_BACKEND}/sdapi/v1/txt2img`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt,
          negative_prompt: String(input.negative || ""),
          width,
          height,
          steps: Number(input.steps) || 24,
          cfg_scale: Number(input.cfg) || 7.0,
          seed: Number(input.seed) || -1,
          sampler_name: "euler_a",
          batch_size: 1,
        }),
      }, 300000);
      const b64 = data?.data?.[0]?.b64_json ?? data?.images?.[0];
      if (!b64) throw new Error("The image backend returned no image.");
      const file = `image_${Date.now()}.png`;
      fs.writeFileSync(path.join(VIDEOS_DIR, file), Buffer.from(String(b64).replace(/^data:[^;]+;base64,/, ""), "base64"));
      return `Image ready: ${file} (served at /videos/${file}) — ${width}x${height}. Prompt: ${prompt.slice(0, 160)}`;
    },
  },

  video_models: {
    capability: "models.list",
    help: "video_models {} — every real local video model (Wan, LTX, CogVideoX…) ranked for this GPU, with download sizes.",
    run: async () => {
      const hardware = videoHardware();
      const ranked = videoCatalog.rankVideoModels(videoCatalog.LOCAL_VIDEO_MODELS, hardware);
      return JSON.stringify({
        hardware,
        ffmpeg: findFfmpeg(),
        models: ranked.slice(0, 8).map((model) => ({
          id: model.id,
          label: model.label,
          sizeGb: model.sizeGb,
          vramGb: model.vramGb,
          resolution: model.resolution,
          fit: model.fit.verdict,
          why: model.fit.reason,
          installed: videoModelStatus(model).installed,
        })),
      }, null, 2);
    },
  },
  generate_sound: {
    capability: "media.audio",
    help: "generate_sound {effect?, style?, seconds?} — render a short sound effect (whoosh, impact, rain…) or an underscore bed offline. For a full track with chords and drums use generate_music.",
    run: async (input = {}) => {
      if (input.effect) {
        const rendered = soundDesign.renderSfx(String(input.effect), { seconds: input.seconds, seed: input.seed });
        const file = `sfx_${rendered.preset.id}_${Date.now()}.wav`;
        fs.writeFileSync(path.join(VIDEOS_DIR, file), rendered.buffer);
        return `Sound effect ready: ${file} (served at /videos/${file}) — ${rendered.preset.label}, ${rendered.seconds}s.`;
      }
      const rendered = videoRender.synthesizeSoundtrack({
        seconds: Number(input.seconds) || 8,
        style: input.style || "cinematic",
        seed: Number(input.seed) || 7,
      });
      const file = `soundtrack_${rendered.style}_${Date.now()}.wav`;
      fs.writeFileSync(path.join(VIDEOS_DIR, file), rendered.buffer);
      return `Music bed ready: ${file} (served at /videos/${file}) — ${rendered.style}, ${rendered.seconds}s.`;
    },
  },
  generate_music: {
    capability: "media.audio",
    help: `generate_music {style?, key?, scale?, tempo?, bars?, seed?} — compose an original stereo track offline and save it in the Music Studio. Styles: ${Object.keys(audioEngine.STYLES).join(", ")}. Keys: ${Object.keys(audioEngine.KEYS).filter((key) => !/[b]/.test(key)).join(", ")}. Scales: ${Object.keys(audioEngine.SCALES).join(", ")}.`,
    run: async (input = {}) => {
      const track = musicLibrary.createMusicTrack(MUSIC_DIR, input);
      pushServerLog(`Music generated by the agent: ${track.style} ${track.key} ${track.scale} (${track.durationSeconds}s)`, "audio");
      return [
        `Music track ready: ${track.id}`,
        `- style ${track.style}, ${String(track.key || "").toUpperCase()} ${track.scale}, ${track.tempo} BPM, ${track.bars} bars, ${track.durationSeconds}s, seed ${track.seed}`,
        `- chords: ${(Array.isArray(track.chords) ? track.chords : []).map((chord) => (Array.isArray(chord.notes) ? chord.notes.join(" ") : String(chord.degree))).join(" → ")}`,
        `- file: ${track.url} — it is already listed in the Music Studio (WAV and MIDI export there).`,
      ].join("\n");
    },
  },
  music_list: {
    capability: "media.audio",
    help: "music_list {limit?} — tracks in the Music Studio library, newest first, with the id to pass to process_music.",
    run: async (input = {}) => {
      const limit = Math.max(1, Math.min(50, Number(input.limit) || 10));
      const tracks = listMusicTracks().slice(0, limit).map((track) => ({
        id: track.id,
        kind: track.kind,
        style: track.style,
        key: track.key,
        scale: track.scale,
        tempo: track.tempo,
        bars: track.bars,
        durationSeconds: track.durationSeconds,
        seed: track.seed,
        editedFrom: track.editedFrom,
        file: track.url,
      }));
      if (!tracks.length) return "The Music Studio library is empty — generate a track with generate_music first.";
      return JSON.stringify({ count: tracks.length, tracks }, null, 2);
    },
  },
  process_music: {
    capability: "media.audio",
    help: "process_music {id, trim?, fadeInMs?, fadeOutMs?, fadeCurve?, gainDb?, speed?, lowpassHz?, highpassHz?, reverse?, loopSeconds?, normalize?} — apply the Music Studio audio tools to a saved track and return a new copy; the original is untouched.",
    run: async (input = {}) => {
      const track = musicLibrary.processSavedTrack(MUSIC_DIR, input);
      pushServerLog(`Music edited by the agent: ${track.id}`, "audio");
      return `Edited track ready: ${track.id} (${track.url}) — ${track.durationSeconds}s, edited from ${track.editedFrom}. The original is untouched; both are in the Music Studio library.`;
    },
  },
  gallery_list: {
    capability: "media.image",
    help: "gallery_list {limit?, query?} — images generated by the studio, newest first, with prompt, model, seed, size and the metadata file. Use it before gallery_delete.",
    run: async (input = {}) => {
      const limit = Math.max(1, Math.min(100, Number(input.limit) || 12));
      const query = String(input.query || "").trim().toLowerCase();
      const images = listGeneratedOutputs()
        .filter((output) => !query || JSON.stringify(output).toLowerCase().includes(query))
        .slice(0, limit)
        .map((output) => ({
          image: output.image,
          metadata: output.metadata,
          prompt: String(output.prompt || "").slice(0, 200),
          negative: String(output.negativePrompt || "").slice(0, 120),
          model: output.model,
          seed: output.seed,
          steps: output.steps,
          size: output.width && output.height ? `${output.width}x${output.height}` : undefined,
          createdAt: output.createdAt,
          url: output.url,
        }));
      if (!images.length) {
        return query ? `No generated image matches "${query}".` : "The gallery is empty — use generate_image first.";
      }
      return JSON.stringify({ count: images.length, images }, null, 2);
    },
  },
  gallery_delete: {
    capability: "files.write",
    reviewed: true,
    preview: (input) => {
      const files = (Array.isArray(input.files) ? input.files : [input.file]).filter(Boolean);
      return `Delete ${files.length} generated image(s)${files.length ? `: ${files.slice(0, 4).join(", ")}` : ""} and their metadata`;
    },
    help: "gallery_delete {files: [\"image_123.png\", ...]} — permanently delete generated images and their metadata JSON. Confirm with the user first; this cannot be undone.",
    run: async (input = {}) => {
      const files = (Array.isArray(input.files) ? input.files : [input.file]).filter(Boolean).map(String);
      if (!files.length) throw new Error("gallery_delete needs the image file names reported by gallery_list.");
      const known = new Set(listGeneratedOutputs().map((output) => path.basename(String(output.image || ""))));
      const unknown = files.filter((file) => !known.has(path.basename(file)));
      const deleted = deleteGeneratedOutputs(files.map((file) => ({ image: file })));
      const wanted = new Set(files.map((file) => path.basename(file)));
      const removedImages = deleted.filter((file) => wanted.has(file));
      const left = listGeneratedOutputs().length;
      return `Deleted ${removedImages.length} image(s) and their metadata${unknown.length ? `; not in the gallery: ${unknown.join(", ")}` : ""}. ${left} image(s) left.`;
    },
  },
  render_local_video: {
    capability: "media.video",
    reviewed: true,
    preview: (input) => `Render a local video with ${input.model || "the recommended model"}: "${input.prompt || ""}"`,
    help: "render_local_video {prompt, model?, seconds?, ratio?, soundtrack?} — real text-to-video with a downloaded local model, muxed with a generated soundtrack.",
    run: async (input = {}) => {
      const prompt = String(input.prompt || "").trim();
      if (!prompt) throw new Error("A video prompt is required.");
      const hardware = videoHardware();
      const model = input.model
        ? videoCatalog.findVideoModel(input.model)
        : videoCatalog.recommendVideoModel(hardware, { capability: "t2v" });
      if (!model) throw new Error("No video model is available.");
      const task = await startLocalModelVideoTask({
        prompt,
        modelId: model.id,
        seconds: Number(input.seconds) || 5,
        ratio: input.ratio || "16:9",
        soundtrack: input.soundtrack === false ? null : { mode: "soundtrack", style: input.style || "cinematic" },
        negativePrompt: input.negativePrompt || "",
      });
      const started = Date.now();
      while (Date.now() - started < 240000) {
        await new Promise((resolve) => setTimeout(resolve, 3000));
        const current = VIDEO_TASKS.get(task.id);
        if (!current) return `Video finished: ${task.video || task.id}`;
        if (current.status === "succeeded") return `Video ready: ${current.video?.video || task.video} (${current.video?.url || ""}) with ${current.video?.soundtrack || "no soundtrack"}.`;
        if (["failed", "timeout"].includes(current.status)) throw new Error(current.error || `Video generation ${current.status}.`);
      }
      return `Video task ${task.id} is still rendering — it keeps going after this answer.`;
    },
  },
  download_model: {
    capability: "models.download",
    reviewed: true,
    preview: (input) => `Download model: ${input.id || input.url || "?"}`,
    help: "download_model {id} — download a suggested model by id (see studio_status) or {url, kind: text|image}.",
    run: async (input = {}) => {
      if (downloadState.active) throw new Error("Another model download is already running. Wait for it to finish.");
      const suggestions = orchestratorLib.suggestedModels(studioHardware(), listStudioModels().map((model) => model.filename));
      const wanted = suggestions.find((entry) => entry.id === String(input.id || "") || entry.filename === String(input.id || ""));
      const url = String(input.url || (wanted && wanted.url) || "");
      if (!/^https?:\/\//i.test(url)) throw new Error("Provide a suggested model id or an http(s) URL.");
      const kind = String(input.kind || (wanted && wanted.kind) || "text").toLowerCase() === "image" ? "image" : "text";
      const filename = path.basename(new URL(url).pathname);
      startModelDownload(url, filename, kind === "text" ? LLM_MODELS : MODELS, kind);
      if (!downloadState.active && downloadState.error) throw new Error(downloadState.error);
      return `Download started: ${filename} (${kind}). It runs in the background; the Model Manager shows progress.`;
    },
  },
  spawn_subagents: {
    capability: "files.write",
    reviewed: true,
    preview: (input) => `Spawn ${(Array.isArray(input.tasks) ? input.tasks.length : 1)} subagent(s)`,
    help: "spawn_subagents {tasks: [..], goal?} — run independent tasks as parallel child agents (up to 4), each with its own session, then get their reports.",
    run: async (input = {}) => {
      const run = await runSubagents({
        tasks: input.tasks || input.task,
        goal: input.goal || "",
        workspace: input.workspace || "",
        concurrency: input.concurrency || 2,
      });
      return run.report;
    },
  },
  cluster_status: {
    capability: "network.fetch",
    help: "cluster_status {} — GPU cluster nodes on the network with online state, models and latency.",
    run: async () => {
      const { nodes, health } = await refreshCluster();
      return JSON.stringify({ nodes, health, summary: gpuCluster.clusterSummary(nodes, health) }, null, 2);
    },
  },
  cluster_chat: {
    capability: "network.fetch",
    reviewed: true,
    preview: (input) => `Remote GPU completion via ${input.nodeId || "best node"}`,
    help: "cluster_chat {prompt, nodeId?, maxTokens?} — send a completion to the least busy remote GPU node (OpenAI-compatible).",
    run: async (input = {}) => {
      const nodes = readClusterNodesWithSecrets();
      const chosen = input.nodeId ? nodes.find((node) => node.id === input.nodeId) : gpuCluster.rankNodes(nodes, { task: input.model, load: clusterLoad })[0];
      if (!chosen) throw new Error("No GPU node configured. Add one in Studio Agent → Cluster.");
      clusterLoad[chosen.id] = (clusterLoad[chosen.id] || 0) + 1;
      try {
        const result = await gpuCluster.chatOnNode(chosen, [{ role: "user", content: String(input.prompt || input.text || "") }], { maxTokens: input.maxTokens, model: input.model });
        return `${result.text}\n\n— ${result.node} · ${result.model} · ${result.latencyMs} ms`;
      } finally {
        clusterLoad[chosen.id] = Math.max(0, (clusterLoad[chosen.id] || 1) - 1);
      }
    },
  },
  computer: {
    capability: "shell.run",
    reviewed: true,
    preview: (input) => `${input.action || "screenshot"} on the desktop${input.x != null ? ` at ${input.x},${input.y}` : ""}`,
    help: "computer {action, x?, y?, text?, keys?, button?, amount?} — drive the real desktop: screenshot, move, click, type, key, scroll.",
    run: async (input = {}) => JSON.stringify(await runDesktopAction(input.action || "screenshot", input)),
  },
  memory_save: {
    capability: "",
    help: "memory_save {text, tags?, importance?} — keep a durable note (decisions, preferences, project state) for future sessions.",
    run: async (input = {}) => {
      const note = agentMemory.addNote(AGENT_MEMORY_PATH, { text: input.text || input.note, tags: input.tags, importance: input.importance, source: "agent" });
      return `Saved note ${note.id} (${note.tags.join(", ") || "no tags"}).`;
    },
  },
  memory_search: {
    capability: "",
    help: "memory_search {query, limit?} — recall what you saved earlier about a topic.",
    run: async (input = {}) => {
      const notes = agentMemory.searchNotes(AGENT_MEMORY_PATH, input.query || "", { limit: input.limit || 8 });
      return notes.length
        ? notes.map((note) => `- ${note.title} (${note.tags.join(",")}): ${String(note.text).slice(0, 300)}`).join("\n")
        : "No matching note.";
    },
  },
  skills_list: {
    capability: "",
    help: "skills_list {query?} — available skill playbooks; match a request to the right one.",
    run: async (input = {}) => {
      const all = getStudioSkills();
      const list = input.query ? skillLib.matchSkills(all, input.query, { limit: 8 }) : all;
      return list.map((skill) => `- ${skill.slug}: ${skill.description}`).join("\n") || "No skill matches.";
    },
  },
  skill_load: {
    capability: "",
    help: "skill_load {name} — load the full playbook of a skill before following it.",
    run: async (input = {}) => {
      const skill = skillLib.findSkill(getStudioSkills(), input.name || input.skill);
      if (!skill) throw new Error(`Unknown skill "${input.name}". Use skills_list first.`);
      return `## ${skill.title}\n${skill.body}`;
    },
  },
  connector_list: {
    capability: "",
    help: "connector_list {} — GitHub/Telegram/Discord/HTTP connectors configured by the user (secrets masked).",
    run: async () => readConnectors().map((entry) => connectorLib.connectorSummary(entry)),
  },
  connector_send: {
    capability: "network.fetch",
    reviewed: true,
    preview: (input) => `Connector ${input.id}: ${input.action || "send"}`,
    help: "connector_send {id, action, payload} — call one configured connector (send a Telegram/Discord message, open a GitHub issue, POST a webhook).",
    run: async (input = {}) => {
      const connector = readConnectors().find((entry) => entry.id === input.id);
      if (!connector) throw new Error(`Unknown connector "${input.id}". Use connector_list.`);
      const result = await connectorLib.executeConnector(connector, input.action || "send", input.payload || {});
      return JSON.stringify(result).slice(0, 4000);
    },
  },
  migrate_studio: {
    capability: "usb.migrate",
    reviewed: true,
    preview: (input) => `Copy studio data to: ${input.target || "?"}`,
    help: "migrate_studio {target, scopes?} — copy data (and optionally models) to another USB drive. The source is never deleted.",
    run: async (input = {}) => {
      if (migrationJob.active) throw new Error("A migration is already running.");
      const scopes = Array.isArray(input.scopes) && input.scopes.length ? input.scopes : ["data", "skills"];
      const plan = migrationLib.planMigration({ root: ROOT, target: input.target, scopes });
      migrationCancelRequested = false;
      migrationJob = { active: true, phase: "Preparing", percent: 0, ...plan };
      const { summary } = await migrationLib.runMigration(plan, {
        onProgress: (progress) => { migrationJob = { ...migrationJob, ...progress }; },
        shouldCancel: () => migrationCancelRequested,
      });
      migrationJob = { ...migrationJob, active: false, summary, phase: summary.cancelled ? "Cancelled" : "Finished" };
      return JSON.stringify({ ...summary, manifest: migrationLib.MANIFEST_NAME }, null, 2);
    },
  },
};

async function executeJarvis(text) {
  const parsed = jarvisLib.parseCommand(text);
  const lang = parsed.lang;
  const fr = lang === "fr";
  const perms = getOrchestrator().permissions();
  const respond = (reply, data = {}, extra = {}) => ({ ok: true, intent: parsed.intent, lang, reply, data, ...extra });
  const needPermission = (capability) => ({
    ok: false,
    intent: parsed.intent,
    lang,
    permissionRequired: capability,
    reply: fr
      ? `Il me faut la permission « ${capability} ». Ouvre Code Agent → Permissions pour l'accorder.`
      : `I need the "${capability}" permission. Open Code Agent → Permissions to grant it.`,
    data: { capability },
  });
  const failure = (message) => ({ ok: false, intent: parsed.intent, lang, reply: message, data: {} });

  try {
    switch (parsed.intent) {
      case "status": {
        const state = getOrchestrator().state();
        return respond(jarvisLib.replyFor("status", { state }, lang), { state });
      }
      case "list_models": {
        const state = getOrchestrator().state();
        return respond(jarvisLib.replyFor("list_models", { models: state.models }, lang), { models: state.models });
      }
      case "recommend": {
        const best = getOrchestrator().recommend(parsed.args.task || "agent");
        const label = orchestratorLib.taskById(parsed.args.task).label;
        return respond(jarvisLib.replyFor("recommend", { best, label }, lang), { best });
      }
      case "load": {
        if (!orchestratorLib.can(perms, "models.load")) return needPermission("models.load");
        const models = getOrchestrator().state().models;
        const query = jarvisLib.normalize(parsed.args.query || "");
        const match = query
          ? models.find((model) => jarvisLib.normalize(model.filename).includes(query) || jarvisLib.normalize(model.label).includes(query))
            || models.find((model) => query.split(" ").every((word) => jarvisLib.normalize(model.filename).includes(word)))
          : null;
        if (!match) {
          const result = await getOrchestrator().auto(parsed.args.task || "chat");
          return respond(jarvisLib.replyFor("load_best", result, lang), result);
        }
        const result = await getOrchestrator().load(match.filename, match.kind);
        return respond(jarvisLib.replyFor("load", result, lang), result);
      }
      case "load_best": {
        if (!orchestratorLib.can(perms, "models.auto")) return needPermission("models.auto");
        const result = await getOrchestrator().auto(parsed.args.task || "agent");
        return respond(jarvisLib.replyFor("load_best", result, lang), result);
      }
      case "unload": {
        if (!orchestratorLib.can(perms, "models.unload")) return needPermission("models.unload");
        const kind = parsed.args.kind || "text";
        if (kind === "all") {
          if (llmReady) await getOrchestrator().unload("text");
          if ((backendReady && backendProc) || (openvinoReady && openvinoProc)) await getOrchestrator().unload("image");
        } else {
          await getOrchestrator().unload(kind);
        }
        return respond(jarvisLib.replyFor("unload", { kind }, lang), { kind });
      }
      case "generate_video": {
        if (!orchestratorLib.can(perms, "media.video")) return needPermission("media.video");
        const prompt = String(parsed.args.prompt || "").trim();
        if (!prompt) return failure(fr ? "Dis-moi ce que la vidéo doit montrer, par exemple : génère une vidéo d'un chat sur la lune." : "Tell me what the video should show, for example: generate a video of a cat on the moon.");
        const videoConfig = loadVideoConfig();
        // With no API key and no local weights, the old path threw an error and
        // Jarvis could never make a video. Fall back to the offline renderer.
        const configured = videoConfig.provider === "local-model"
          ? true
          : videoConfig.provider === "local" || Boolean(videoConfig.apiKey);
        if (!configured) {
          const task = await startMotionVideoTask({ prompt, seconds: 4, fps: 24, ratio: videoConfig.ratio || "16:9", seed: videoConfig.seed });
          return respond(
            fr
              ? `Aucun modèle vidéo configuré : je lance le rendu hors modèle (${motionRender.planMotion({ prompt }).sceneLabel}). Vidéo ${task.id}.`
              : `No video model configured, so I started the offline renderer (${motionRender.planMotion({ prompt }).sceneLabel}). Video ${task.id}.`,
            { taskId: task.id, prompt, renderer: "motion" },
          );
        }
        const task = await startVideoTask({ prompt, config: videoConfig });
        return respond(
          fr ? `Vidéo lancée (${task.id}). Je te préviens quand elle est prête.` : `Video started (${task.id}). I'll tell you when it's ready.`,
          { taskId: task.id, prompt },
        );
      }
      case "setup":
        return respond(jarvisLib.replyFor("setup", {}, lang), { open: "setup" }, { action: { type: "open_setup" } });
      case "migrate": {
        if (!orchestratorLib.can(perms, "usb.migrate")) return needPermission("usb.migrate");
        const target = parsed.args.target;
        if (!target) return respond(fr ? "Vers quel dossier ? Par exemple : migre vers E:\\Studio." : "Which folder? For example: migrate to E:\\Studio.", { open: "migrate" }, { action: { type: "open_migrate" } });
        if (migrationJob.active) return failure(fr ? "Une migration est déjà en cours." : "A migration is already running.");
        const plan = migrationLib.planMigration({ root: ROOT, target, scopes: ["data", "skills"] });
        if (!plan.enoughSpace) {
          return respond(fr ? `Pas assez de place sur ${plan.target} (${Math.round(plan.requiredBytes / 1048576)} MB requis).` : `Not enough space on ${plan.target} (${Math.round(plan.requiredBytes / 1048576)} MB needed).`, { plan }, { action: { type: "open_migrate" } });
        }
        migrationCancelRequested = false;
        migrationJob = { active: true, phase: "Preparing", percent: 0, ...plan };
        migrationLib.runMigration(plan, {
          onProgress: (progress) => { migrationJob = { ...migrationJob, ...progress }; },
          shouldCancel: () => migrationCancelRequested,
        }).then(({ summary }) => {
          migrationJob = { ...migrationJob, active: false, summary, phase: summary.cancelled ? "Cancelled" : "Finished" };
        }).catch((err) => {
          migrationJob = { ...migrationJob, active: false, phase: "Failed", error: err.message || String(err) };
        });
        return respond(fr ? `Copie lancée vers ${plan.target} (${plan.files} fichiers, ${plan.sizeGb} GB). Je ne supprime rien de la clé actuelle.` : `Copy started to ${plan.target} (${plan.files} files, ${plan.sizeGb} GB). Nothing is deleted from the current stick.`, { plan }, { action: { type: "migration_started" } });
      }
      case "permissions_list": {
        const capabilities = orchestratorLib.describePermissions(perms);
        const granted = capabilities.filter((entry) => entry.granted).map((entry) => entry.id);
        return respond(jarvisLib.replyFor("permissions", { permissions: granted }, lang), { capabilities });
      }
      case "permissions": {
        const { capability, grant } = parsed.args;
        if (!capability || !orchestratorLib.capabilityIds().includes(capability)) {
          return failure(fr ? "Quelle permission ? Par exemple : autorise les vidéos." : "Which permission? For example: allow videos.");
        }
        const next = getOrchestrator().setPermissions({ [capability]: grant }, "merge");
        return respond(
          fr ? `${grant ? "Accordé" : "Révoqué"} : ${capability}.` : `${grant ? "Granted" : "Revoked"}: ${capability}.`,
          { permissions: next.permissions },
        );
      }
      case "open": {
        const tab = parsed.args.tab;
        if (!tab) return failure(fr ? "Quel onglet ? Par exemple : ouvre le model manager." : "Which tab? For example: open model manager.");
        return respond(jarvisLib.replyFor("open", { tab }, lang), { tab }, { action: { type: "open_tab", tab } });
      }
      case "help":
      case "thanks":
      case "empty":
        return respond(jarvisLib.replyFor(parsed.intent, {}, lang), {});
      default:
        return respond(jarvisLib.replyFor("unknown", {}, lang), { query: parsed.raw });
    }
  } catch (err) {
    return { ok: false, intent: parsed.intent, lang, reply: err.message || String(err), data: {} };
  }
}

function getAgentManager() {
  if (!agentManager) {
    agentManager = createAgentManager({
      root: ROOT,
      chat: agentLlmChat,
      search: agentWebSearch,
      extraTools: STUDIO_AGENT_TOOLS,
      getPermissions: () => getOrchestrator().permissions(),
      storePath: path.join(LLM_CONFIG_DIR, "agent-sessions.json"),
    });
  }
  return agentManager;
}

// ---- Coach Studio ----------------------------------------------------------

let coachManager = null;

// The coach uses the same model backend as the code agent, with a warmer
// temperature and a larger answer budget.
async function coachLlmChat(messages, options = {}) {
  const backend = agentBackend();
  if (backend.source === "local" && !llmReady) {
    throw new Error("No local text model is loaded.");
  }
  const headers = { "Content-Type": "application/json" };
  if (backend.apiKey) headers.Authorization = `Bearer ${backend.apiKey}`;
  const data = await requestJson(`${backend.url}/chat/completions`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      model: backend.model,
      messages,
      temperature: Number.isFinite(Number(options.temperature)) ? Number(options.temperature) : 0.6,
      max_tokens: Number(options.maxTokens) || 1200,
      stream: false,
    }),
  }, 300000);
  const content = data?.choices?.[0]?.message?.content;
  return typeof content === "string" ? content : "";
}

function getCoachManager() {
  if (!coachManager) {
    coachManager = createCoachManager({
      root: ROOT,
      chat: coachLlmChat,
      search: agentWebSearch,
      llmStatus: () => {
        const backend = agentBackendSummary();
        return {
          ready: agentReady(),
          model: agentReady() ? backend.model : "",
          source: backend.source,
          origin: backend.origin,
        };
      },
    });
  }
  return coachManager;
}
let llmError = null;
const SERVER_STARTED_AT = Date.now();
// In-memory tail of runtime logs (llm + backends) surfaced in the Server tab.
const serverLogTail = [];
function pushServerLog(line, kind = "info") {
  try {
    serverLogTail.push({ t: Date.now(), kind, line: String(line || "").replace(/\s+$/g, "") });
    if (serverLogTail.length > 400) serverLogTail.splice(0, serverLogTail.length - 400);
  } catch (_) {}
}

/* ------------------------------------------------------------------ *
 * Persistent interactive shell for the web Terminal tab.
 * A single long-lived shell process keeps state (cd, export, env) alive
 * across commands, like a real terminal. On Windows it prefers Git Bash
 * so Unix commands (ls, pwd, grep, rm, tar) work out of the box.     *
 * ------------------------------------------------------------------ */
function detectTerminalShell(choice) {
  // choice: "auto" (default) | "powershell" | "cmd" | "bash".
  const win = process.platform === "win32";
  if (choice === "powershell") {
    // Prefer PowerShell Core (pwsh) when installed, else Windows PowerShell 5.1.
    const pwsh = spawnSync("pwsh", ["-NoProfile", "-Command", "$PSVersionTable.PSVersion"], { encoding: "utf8", stdio: "ignore" });
    const isWinPs = win ? ((process.env.ProgramFiles || "") && true) : false;
    if (!pwsh.error && pwsh.status === 0 && !/not recognized/i.test(pwsh.error || "")) {
      return { bin: "pwsh", args: [], name: "pwsh (PowerShell Core)", bash: false, cmd: false, ps: true };
    }
    const tryPs = [
      "powershell.exe",
      path.join(process.env.SystemRoot || "C:\\Windows", "System32", "WindowsPowerShell", "v1.0", "powershell.exe"),
    ];
    for (const cand of tryPs) {
      const t = spawnSync(cand, ["-NoProfile", "-Command", "$true"], { encoding: "utf8", stdio: "ignore" });
      if (!t.error && t.status === 0) return { bin: cand, args: [], name: "PowerShell", bash: false, cmd: false, ps: true };
    }
    return { bin: process.env.ComSpec || "cmd.exe", args: [], name: "cmd (fallback)", bash: false, cmd: true, ps: false };
  }
  if (choice === "cmd") {
    return { bin: process.env.ComSpec || "cmd.exe", args: [], name: "cmd (Windows)", bash: false, cmd: true, ps: false };
  }
  // Default / "auto" / "bash": prefer a real bash.
  if (win) {
    const existing = [
      process.env.GIT_BASH,
      path.join(process.env.ProgramFiles || "C:\\Program Files", "Git", "bin", "bash.exe"),
      path.join(process.env["ProgramFiles(x86)"] || "C:\\Program Files (x86)", "Git", "bin", "bash.exe"),
      path.join(process.env.LOCALAPPDATA || "", "Programs", "Git", "bin", "bash.exe"),
    ].filter(Boolean);
    for (const p of existing) {
      if (fs.existsSync(p)) return { bin: p, args: [], name: "bash (Git Bash)", bash: true, cmd: false, ps: false };
    }
    const found = spawnSync("bash", ["--version"], { encoding: "utf8", stdio: "ignore" });
    if (!found.error && found.status === 0) {
      return { bin: "bash", args: [], name: "bash", bash: true, cmd: false, ps: false };
    }
    return { bin: process.env.ComSpec || "cmd.exe", args: [], name: "cmd (Windows)", bash: false, cmd: true, ps: false };
  }
  try {
    const found = spawnSync("bash", ["--version"], { encoding: "utf8", stdio: "ignore" });
    if (!found.error && found.status === 0) return { bin: "bash", args: [], name: "bash", bash: true, cmd: false, ps: false };
  } catch (_) {}
  return { bin: process.env.SHELL || "/bin/sh", args: [], name: "sh", bash: false, cmd: false, ps: false };
}

const term = {
  proc: null,
  bin: null,
  name: "",
  bash: true,
  cmd: false,
  ps: false,
  requestedShell: "auto",
  buf: "",
  markerSeq: 0,
  busy: false,
};

function startTerminalShell() {
  try {
    const sh = detectTerminalShell(term.requestedShell || "auto");
    term.bin = sh.bin;
    term.name = sh.name;
    term.bash = sh.bash;
    term.cmd = !!sh.cmd;
    term.ps = !!sh.ps;
    const args = sh.bash ? ["--norc", "--noprofile"] : sh.ps ? ["-NoLogo", "-NoProfile", "-Command", "-"] : (sh.args || []);
    const proc = spawn(sh.bin, args, {
      cwd: ROOT,
      windowsHide: true,
      stdio: ["pipe", "pipe", "pipe"],
      shell: false,
    });
    term.proc = proc;
    term.buf = "";
    proc.stdout.on("data", (d) => { term.buf += d.toString("utf8"); });
    proc.stderr.on("data", (d) => { term.buf += d.toString("utf8"); });
    proc.on("error", () => {});
    proc.on("exit", () => { term.proc = null; });
    pushServerLog("Terminal shell started: " + term.name, "term");
    return true;
  } catch (err) {
    pushServerLog("Terminal shell failed to start: " + (err && err.message), "term");
    term.proc = null;
    return false;
  }
}

function killTerminalShell() {
  const p = term.proc;
  term.proc = null;
  term.buf = "";
  if (p) { try { p.kill(); } catch (_) {} }
}

// Run a command in the persistent shell, returning a Promise.
// Optional onChunk(chunk) streams output live as it arrives.
function runInTerminalShell(command, timeoutMs, onChunk) {
  return new Promise((resolve) => {
    term.busy = true;
    if (!term.proc) startTerminalShell();
    if (!term.proc) {
      term.busy = false;
      return resolve({
        ok: true, exitCode: 1, timedout: false, stdout: "", stderr: "",
        error: "Could not start a shell (" + (term.name || "unknown") + ").",
      });
    }
    const seq = ++term.markerSeq;
    // Reset the buffer pointer so we only collect output from this command.
    term.buf = "";
    let payload;
    if (term.cmd) {
      // cmd.exe has no printf/source — feed the command then echo the exit code.
      // Current directory persists inside the long-lived cmd process.
      payload = (command.replace(/\r?\n/g, " && ")) + "\r\n" + `echo __CB_END_${seq}__%ERRORLEVEL%` + "\r\n";
    } else if (term.ps) {
      // Single PowerShell session, one command per line; directory/env persist.
      payload = command + "\r\n" + `Write-Output ('__CB_END_${seq}__' + $LASTEXITCODE)` + "\r\n";
    } else {
      // Write the user's command to a temp script and source it inside the
      // persistent shell. This keeps state (cd, export) alive ACROSS commands
      // while giving interactive programs a clean (empty/EOF) stdin.
      const tmp = path.join(os.tmpdir(), `cb_term_${process.pid}_${seq}.sh`);
      try {
        fs.writeFileSync(tmp, command + "\n");
      } catch (e) {
        term.busy = false;
        return resolve({ ok: true, exitCode: 1, timedout: false, stdout: "", stderr: "", error: "Could not write command file: " + (e.message || "") });
      }
      const line = `source '${tmp}'; __cb=$?; rm -f '${tmp}'; printf '__CB_END_${seq}__%s\\n' "$__cb"`;
      payload = line + "\n";
    }
    let settled = false;
    const done = (info) => { if (settled) return; settled = true; term.busy = false; resolve(info); };
    const timer = setTimeout(() => {
      // Command overran the timeout: return what we have and restart the shell.
      const out = term.buf || "";
      killTerminalShell();
      done({
        ok: true, exitCode: 124, timedout: true, stdout: out, stderr: "",
        error: "Command timed out after " + Math.round(timeoutMs / 1000) + "s (shell restarted).",
      });
    }, timeoutMs);
    let lastPos = 0;
    const poll = () => {
      if (settled) return;
      const marker = `__CB_END_${seq}__`;
      const idx = term.buf.indexOf(marker);
      if (idx === -1) {
        // Stream whatever new output has arrived since the last poll.
        if (onChunk && term.buf.length > lastPos) {
          try { onChunk(term.buf.slice(lastPos)); } catch (_) {}
          lastPos = term.buf.length;
        }
        if (term.proc && term.proc.exitCode === null) { setTimeout(poll, 30); } else { onExit(); }
        return;
      }
      clearTimeout(timer);
      const afterIdx = idx + marker.length;
      // Stream the final part before the marker, then read the exit code digits.
      if (onChunk && idx > lastPos) {
        try { onChunk(term.buf.slice(lastPos, idx)); } catch (_) {}
      }
      let out = term.buf.slice(0, idx);
      const codeMatch = term.buf.slice(afterIdx, afterIdx + 8).match(/^\d+/);
      const exitCode = codeMatch ? parseInt(codeMatch[0], 10) : 0;
      term.buf = term.buf.slice(afterIdx + (codeMatch ? codeMatch[0].length : 0) + 1);
      // Trim the trailing newline/CRLF bash adds before printing the marker.
      out = out.replace(/[\r\n]+$/, "");
      done({ ok: true, exitCode, timedout: false, stdout: out, stderr: "", error: "" });
    };
    const onExit = () => {
      clearTimeout(timer);
      const out = term.buf || "";
      done({ ok: true, exitCode: 1, timedout: false, stdout: out, stderr: "", error: "" });
    };
    try {
      term.proc.stdin.write(payload, "utf8");
    } catch (err) {
      clearTimeout(timer);
      return done({ ok: true, exitCode: 1, timedout: false, stdout: "", stderr: "", error: "Shell stdin closed: " + (err.message || "") });
    }
    // A single listener is enough — only one command runs at a time in this shell.
    term.proc.removeAllListeners("exit");
    term.proc.once("exit", onExit);
    setTimeout(poll, 40);
  });
}
let llmOperationQueue = Promise.resolve();
let speechReady = false;
let speechError = null;
let speechOperationQueue = Promise.resolve();
let speechSettings = {
  model: null,
  language: "auto",
  threads: Math.max(1, Math.min(8, os.cpus().length || 4)),
  backendPreference: "auto",
  backendBinary: "",
  backendMode: "",
};
let speechTranscriptionState = {
  active: false,
  phase: "",
  progress: 0,
  model: "",
  filename: "",
};
let ttsReady = false;
let ttsError = null;
let ttsOperationQueue = Promise.resolve();
let ttsSettings = {
  model: null,
  voice: "af_heart",
  speed: 1,
  dtype: "q8",
  backendMode: "Kokoro ONNX",
};
let ttsGenerationState = {
  active: false,
  phase: "",
  progress: 0,
  model: "",
  voice: "",
  output: "",
};

function modelName(value) {
  return path.basename(String(value || ""));
}

function getActiveHeavyRuntime() {
  if ((backendReady || backendProc || openvinoReady || openvinoProc) && currentSettings.model) {
    return { type: "image", label: "Image", model: modelName(currentSettings.model) };
  }
  if ((llmReady || llmProc) && llmSettings.model) {
    return { type: "text", label: "Text", model: modelName(llmSettings.model) };
  }
  return null;
}

function assertNoOtherActiveRuntime(targetType, targetModel) {
  if (targetType !== "image" && targetType !== "text") return;

  const runtime = getActiveHeavyRuntime();
  const targetName = modelName(targetModel);
  if (!runtime || (runtime.type === targetType && runtime.model === targetName)) return;

  const err = new Error(`"${runtime.model}" is already loaded as a ${runtime.label} model. Unload it before loading "${targetName}".`);
  err.statusCode = 409;
  err.code = "MODEL_ALREADY_ACTIVE";
  err.activeRuntime = runtime;
  err.targetRuntime = { type: targetType, model: targetName };
  throw err;
}

function jsonErrorStatus(err) {
  return Number(err?.statusCode) || (err?.code === "MODEL_ALREADY_ACTIVE" ? 409 : 500);
}
let llmSettings = {
  model: null,
  threads: Math.max(1, Math.min(16, os.cpus().length || 4)),
  contextSize: 4096,
  gpuLayers: -1,
  backendMode: "",
  backendBinary: "",
  supportsVision: false,
  visionMode: "none",
  visionStatus: "Projector not loaded",
  flashAttn: true,
  cacheTypeK: "q8_0",
  cacheTypeV: "q8_0",
  mlock: false,
  mmap: true,
  cachePrompt: true,
  defragThold: 0.1,
  batchSize: 512,
  ubatchSize: 512,
  performanceProfile: "balanced",
};

function runExclusiveLlmOperation(operation) {
  const run = llmOperationQueue.catch(() => {}).then(operation);
  llmOperationQueue = run.catch(() => {});
  return run;
}
let backendLoadState = {
  active: false,
  phase: "",
  progress: 0,
  current: 0,
  total: 0,
  speed: "",
  model: "",
  backendMode: "",
  backendBinary: "",
  device: "",
};
let backendUnloadState = {
  active: false,
  phase: "",
  progress: 0,
};
let currentSettings = {
  model:    null,
  steps:    20,
  cfgScale: 7.0,
  sampler:  "euler_a",
  threads:  8,
  useGpu:   true,
  backendType: "auto",
  vaeTiling: true,
  vaeOnCpu:  false,
  flashAttn: true,
  width: 512,
  height: 512,
};

const BACKEND_RESTART_SETTING_KEYS = [
  "model",
  "steps",
  "cfgScale",
  "sampler",
  "threads",
  "useGpu",
  "backendType",
  "vaeTiling",
  "vaeOnCpu",
  "flashAttn",
  "width",
  "height",
];

function normalizeBackendSettingValue(key, value) {
  if (value === undefined || value === null) return value;
  if (key === "model") return path.resolve(String(value));
  if (["steps", "threads", "width", "height"].includes(key)) return parseInt(value);
  if (key === "cfgScale") return Math.round(parseFloat(value) * 1000) / 1000;
  if (["useGpu", "vaeTiling", "vaeOnCpu", "flashAttn"].includes(key)) return Boolean(value);
  return String(value);
}

function backendSettingsMatch(current, requested) {
  return BACKEND_RESTART_SETTING_KEYS.every((key) => (
    normalizeBackendSettingValue(key, current[key]) === normalizeBackendSettingValue(key, requested[key])
  ));
}

function appleNpuRuntimeMatches(current, requested) {
  return normalizeBackendSettingValue("model", current.model) === normalizeBackendSettingValue("model", requested.model) &&
    current.backendType === "apple-npu" &&
    requested.backendType === "apple-npu" &&
    normalizeBackendSettingValue("useGpu", current.useGpu) === normalizeBackendSettingValue("useGpu", requested.useGpu) &&
    normalizeBackendSettingValue("width", current.width || 512) === normalizeBackendSettingValue("width", requested.width || 512) &&
    normalizeBackendSettingValue("height", current.height || 512) === normalizeBackendSettingValue("height", requested.height || 512);
}

function setBackendLoadStage(phase, progress, extra = {}) {
  if (backendReady) return;
  backendLoadState = {
    ...backendLoadState,
    active: true,
    phase,
    progress: Math.max(backendLoadState.progress || 0, Math.min(99, progress)),
    ...extra,
  };
}

function updateCoreMLLoadProgress(output) {
  if (currentSettings.backendType !== "apple-npu" || backendReady) return;
  const cleanOutput = stripAnsi(output);

  if (cleanOutput.includes("Loading PyTorch reference configuration")) {
    setBackendLoadStage("Loading PyTorch reference configuration...", 8);
  }

  const pipelineMatch = cleanOutput.match(/Loading pipeline components.*?(\d+)%/);
  if (pipelineMatch) {
    const componentProgress = Math.max(0, Math.min(100, Number(pipelineMatch[1]) || 0));
    setBackendLoadStage("Loading pipeline components...", 10 + Math.round(componentProgress * 0.25));
  }

  if (cleanOutput.includes("Loading Core ML models from")) {
    setBackendLoadStage("Loading Core ML model bundle...", 40);
  }
  if (cleanOutput.includes("Loading text_encoder")) {
    setBackendLoadStage("Loading text encoder...", 48);
  }
  if (cleanOutput.includes("Loading unet")) {
    setBackendLoadStage("Loading UNet neural engine model...", 62);
  }
  if (cleanOutput.includes("Loading vae_decoder")) {
    setBackendLoadStage("Loading VAE decoder...", 78);
  }
  if (cleanOutput.includes("Loading safety_checker")) {
    setBackendLoadStage("Loading safety checker...", 88);
  }
  if (cleanOutput.includes("Initializing Core ML pipe")) {
    setBackendLoadStage("Initializing Core ML pipeline...", 94);
  }
  if (cleanOutput.includes("Stable Diffusion configured")) {
    setBackendLoadStage("Configuring image resolution...", 97);
  }
  if (cleanOutput.includes("Core ML models loaded successfully")) {
    setBackendLoadStage("Core ML models loaded successfully.", 99);
  }
}

let lastCpuSample = null;
let cachedGpuInfo = null;
let cachedBackendOptions = null;
let cachedVramInfo = null;

function roundGb(bytes) {
  return Math.round((bytes / (1024 ** 3)) * 100) / 100;
}

// Detect physical CPU cores (not logical/hyperthreaded cores)
// llama.cpp docs: "Do NOT set threads too high — major cause of oversaturation"
function getPhysicalCores() {
  const cpus = os.cpus();
  const logicalCores = cpus.length;
  
  if (logicalCores <= 1) return 1;
  
  // Check if hyperthreading is likely: compare unique core IDs vs total
  // On Windows/Linux, os.cpus() lists each logical core separately
  // Physical cores typically have the same model but different speeds can indicate HT
  const uniqueModels = new Set(cpus.map(c => c.model)).size;
  
  // If we have very few unique models relative to core count, likely HT
  // Also check: if logical cores is exactly 2x a common physical core count
  const commonPhysicalCounts = [2, 4, 6, 8, 10, 12, 16, 20, 24, 32];
  const isLikelyHT = commonPhysicalCounts.some(physical => logicalCores === physical * 2);
  
  if (isLikelyHT || uniqueModels < logicalCores / 2) {
    return Math.max(1, Math.floor(logicalCores / 2));
  }
  
  return logicalCores;
}

// Get optimal thread count for llama.cpp
// GPU mode: fewer threads to avoid CPU-GPU contention (physical/2)
// CPU mode: use physical cores directly
function getOptimalThreads(isGpuMode) {
  const physicalCores = getPhysicalCores();
  if (isGpuMode) {
    // llama.cpp benchmark: 4 threads on 7-core CPU + GPU = 9.1 t/s (optimal)
    // vs 7 threads = 8.7 t/s (oversaturated)
    return Math.max(1, Math.floor(physicalCores / 2));
  }
  return Math.max(1, physicalCores);
}

function getCpuSample() {
  return os.cpus().reduce((acc, cpu) => {
    const times = cpu.times;
    acc.idle += times.idle;
    acc.total += times.user + times.nice + times.sys + times.idle + times.irq;
    return acc;
  }, { idle: 0, total: 0 });
}

function getCpuUsagePercent() {
  const current = getCpuSample();
  if (!lastCpuSample) {
    lastCpuSample = current;
    return 0;
  }

  const idleDelta = current.idle - lastCpuSample.idle;
  const totalDelta = current.total - lastCpuSample.total;
  lastCpuSample = current;

  if (totalDelta <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round((1 - idleDelta / totalDelta) * 1000) / 10));
}

function hasVulkanRuntime() {
  if (osPlatform !== "win32") return true;
  try {
    const sysPaths = [
      path.join(process.env.SystemRoot || "C:\\Windows", "System32", "vulkan-1.dll"),
      path.join(process.env.SystemRoot || "C:\\Windows", "SysWOW64", "vulkan-1.dll"),
    ];
    for (const dllPath of sysPaths) {
      if (fs.existsSync(dllPath)) return true;
    }
    try {
      execSync("where vulkan-1.dll", { stdio: "ignore" });
      return true;
    } catch (_) {}
  } catch (_) {}
  return false;
}

function detectLinuxGpuFromSysfs() {
  try {
    const pciDir = "/sys/bus/pci/devices";
    if (!fs.existsSync(pciDir)) return null;
    const entries = fs.readdirSync(pciDir);
    for (const entry of entries) {
      const vendorFile = path.join(pciDir, entry, "vendor");
      const deviceFile = path.join(pciDir, entry, "device");
      const classFile = path.join(pciDir, entry, "class");
      if (!fs.existsSync(vendorFile)) continue;
      // Only display controllers (PCI class 0x03xxxx) are GPUs. A host bridge
      // from Intel has the same vendor ID but cannot run Vulkan.
      let pciClass = "";
      try { pciClass = fs.readFileSync(classFile, "utf8").trim(); } catch (_) {}
      if (!/^0x03/.test(pciClass)) continue;
      const vendor = fs.readFileSync(vendorFile, "utf8").trim();
      let device = "";
      try { device = fs.readFileSync(deviceFile, "utf8").trim(); } catch (_) {}
      if (vendor === "0x10de") {
        return { name: `NVIDIA GPU (${device || entry})` };
      }
      if (vendor === "0x1002") {
        return { name: `AMD GPU (${device || entry})` };
      }
      if (vendor === "0x8086") {
        return { name: `Intel GPU (${device || entry})` };
      }
    }
  } catch (_) {}
  return null;
}

function isVirtualOrSoftwareGpu(name) {
  const lowercase = String(name || "").toLowerCase();
  return lowercase.includes("virtual desktop") ||
         lowercase.includes("remote display") ||
         lowercase.includes("microsoft basic render") ||
         lowercase.includes("citrix") ||
         lowercase.includes("software rasterizer") ||
         lowercase.includes("virtualbox") ||
         lowercase.includes("vmware");
}

let cachedPreferredVulkanBackend = null;
let cachedPreferredVulkanBackendChecked = false;
function getPreferredVulkanBackendName() {
  const explicit = String(process.env.SD_VULKAN_DEVICE || process.env.UAIS_VULKAN_DEVICE || "").trim();
  if (/^vulkan\d+$/i.test(explicit)) return explicit.toLowerCase();
  if (/^\d+$/.test(explicit)) return `vulkan${explicit}`;

  if (cachedPreferredVulkanBackendChecked) return cachedPreferredVulkanBackend || "vulkan0";
  cachedPreferredVulkanBackendChecked = true;
  cachedPreferredVulkanBackend = "vulkan0";

  if (osPlatform !== "linux") return cachedPreferredVulkanBackend;
  try {
    const result = spawnSync("vulkaninfo", ["--summary"], {
      encoding: "utf8",
      timeout: 5000,
      maxBuffer: 1024 * 1024,
    });
    const output = `${result.stdout || ""}\n${result.stderr || ""}`;
    const devices = [];
    let current = null;
    for (const line of output.split(/\r?\n/)) {
      const gpuMatch = line.match(/^\s*GPU(\d+)\s*:/i);
      if (gpuMatch) {
        current = { index: Number(gpuMatch[1]), name: "", type: "" };
        devices.push(current);
        continue;
      }
      if (!current) continue;
      const nameMatch = line.match(/deviceName\s*=\s*(.+)$/i);
      if (nameMatch) current.name = nameMatch[1].trim();
      const typeMatch = line.match(/deviceType\s*=\s*(.+)$/i);
      if (typeMatch) current.type = typeMatch[1].trim();
    }
    const usable = devices.filter((device) => Number.isInteger(device.index) && !isVirtualOrSoftwareGpu(device.name));
    const discrete = usable.find((device) => /discrete/i.test(device.type));
    const amd = usable.find((device) => /amd|radeon/i.test(device.name));
    const selected = discrete || amd || usable[0];
    if (selected) cachedPreferredVulkanBackend = `vulkan${selected.index}`;
  } catch (_) {}

  return cachedPreferredVulkanBackend;
}

let cachedLlamaCudaGpu = null;
let cachedLlamaCudaGpuChecked = false;
function detectLlamaCudaGpu() {
  if (cachedLlamaCudaGpuChecked) return cachedLlamaCudaGpu;
  cachedLlamaCudaGpuChecked = true;

  const backendPath = osPlatform === "win32"
    ? LLM_BACKEND_PATHS.winCuda
    : osPlatform === "linux"
      ? LLM_BACKEND_PATHS.linuxCuda
      : "";
  if (!backendPath || !fs.existsSync(backendPath)) return null;

  try {
    const result = spawnSync(backendPath, ["--list-devices"], {
      encoding: "utf8",
      windowsHide: true,
      timeout: 10000,
      maxBuffer: 1024 * 1024,
    });
    const output = `${result.stdout || ""}\n${result.stderr || ""}`;
    const devices = [];
    const devicePattern = /CUDA\d+\s*:\s*(.+?)\s+\(([\d.]+)\s+MiB(?:,\s*([\d.]+)\s+MiB free)?\)/gi;
    let match;
    while ((match = devicePattern.exec(output)) !== null) {
      devices.push({
        name: match[1].trim(),
        vram_gb: Math.round((Number(match[2]) / 1024) * 100) / 100,
        free_vram_gb: match[3] ? Math.round((Number(match[3]) / 1024) * 100) / 100 : null,
      });
    }
    let activeDevices = devices.filter(d => !isVirtualOrSoftwareGpu(d.name));
    if (activeDevices.length === 0) {
      activeDevices = devices;
    }
    cachedLlamaCudaGpu = activeDevices.sort((a, b) => b.vram_gb - a.vram_gb)[0] || null;
  } catch (_) {
    cachedLlamaCudaGpu = null;
  }
  return cachedLlamaCudaGpu;
}

let cachedLlamaVulkanGpu = null;
let cachedLlamaVulkanGpuChecked = false;
function detectLlamaVulkanGpu() {
  if (cachedLlamaVulkanGpuChecked) return cachedLlamaVulkanGpu;
  cachedLlamaVulkanGpuChecked = true;

  const backendPath = osPlatform === "win32"
    ? LLM_BACKEND_PATHS.winVulkan
    : osPlatform === "linux"
      ? LLM_BACKEND_PATHS.linuxVulkan
      : "";
  if (!backendPath || !fs.existsSync(backendPath)) return null;

  try {
    const result = spawnSync(backendPath, ["--list-devices"], {
      encoding: "utf8",
      windowsHide: true,
      timeout: 10000,
      maxBuffer: 1024 * 1024,
    });
    const output = `${result.stdout || ""}\n${result.stderr || ""}`;
    const devices = [];
    const devicePattern = /Vulkan\d+\s*:\s*(.+?)\s+\(([\d.]+)\s+MiB(?:,\s*([\d.]+)\s+MiB free)?\)/gi;
    let match;
    while ((match = devicePattern.exec(output)) !== null) {
      devices.push({
        name: match[1].trim(),
        vram_gb: Math.round((Number(match[2]) / 1024) * 100) / 100,
        free_vram_gb: match[3] ? Math.round((Number(match[3]) / 1024) * 100) / 100 : null,
      });
    }
    let activeDevices = devices.filter(d => !isVirtualOrSoftwareGpu(d.name));
    if (activeDevices.length === 0) {
      activeDevices = devices;
    }
    cachedLlamaVulkanGpu = activeDevices.sort((a, b) => b.vram_gb - a.vram_gb)[0] || null;
  } catch (_) {
    cachedLlamaVulkanGpu = null;
  }
  return cachedLlamaVulkanGpu;
}

let cachedLlamaSyclGpu = null;
let cachedLlamaSyclGpuChecked = false;
function detectLlamaSyclGpu() {
  if (cachedLlamaSyclGpuChecked) return cachedLlamaSyclGpu;
  cachedLlamaSyclGpuChecked = true;

  const backendPath = osPlatform === "win32"
    ? LLM_BACKEND_PATHS.winSycl
    : osPlatform === "linux"
      ? LLM_BACKEND_PATHS.linuxSycl
      : "";
  if (!backendPath || !fs.existsSync(backendPath)) return null;

  try {
    const result = spawnSync(backendPath, ["--list-devices"], {
      encoding: "utf8",
      windowsHide: true,
      timeout: 10000,
      maxBuffer: 1024 * 1024,
    });
    const output = `${result.stdout || ""}\n${result.stderr || ""}`;
    const devices = [];
    const devicePattern = /SYCL\d+\s*:\s*(.+?)\s+\(([\d.]+)\s+MiB(?:,\s*([\d.]+)\s+MiB free)?\)/gi;
    let match;
    while ((match = devicePattern.exec(output)) !== null) {
      devices.push({
        name: match[1].trim(),
        vram_gb: Math.round((Number(match[2]) / 1024) * 100) / 100,
        free_vram_gb: match[3] ? Math.round((Number(match[3]) / 1024) * 100) / 100 : null,
      });
    }
    cachedLlamaSyclGpu = devices.sort((a, b) => b.vram_gb - a.vram_gb)[0] || null;
  } catch (_) {
    cachedLlamaSyclGpu = null;
  }
  return cachedLlamaSyclGpu;
}

function getGpuInfo() {
  if (cachedGpuInfo) return cachedGpuInfo;

  if (osPlatform === "win32" || osPlatform === "linux") {
    const llamaCudaGpu = detectLlamaCudaGpu();
    if (llamaCudaGpu) {
      cachedGpuInfo = llamaCudaGpu;
      return cachedGpuInfo;
    }

    const llamaVulkanGpu = detectLlamaVulkanGpu();
    if (llamaVulkanGpu) {
      cachedGpuInfo = llamaVulkanGpu;
      return cachedGpuInfo;
    }

    try {
      const stdout = execSync(
        'powershell -NoProfile -Command "Get-CimInstance Win32_VideoController | ForEach-Object { [PSCustomObject]@{ Name = $_.Name; VRAM = [math]::Round($_.AdapterRAM / 1GB, 2) } } | ConvertTo-Json"',
        { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }
      ).trim();
      if (stdout) {
        let gpus = [];
        try {
          const parsed = JSON.parse(stdout);
          if (Array.isArray(parsed)) {
            gpus = parsed;
          } else if (parsed && typeof parsed === "object") {
            gpus = [parsed];
          }
        } catch (_) {}

        if (gpus.length > 0) {
          const discreteKeywords = ["nvidia", "amd", "arc", "geforce", "radeon", "rtx", "gtx"];
          let activeGpus = gpus.filter(gpu => !isVirtualOrSoftwareGpu(gpu.Name));
          if (activeGpus.length === 0) {
            activeGpus = gpus;
          }
          let selectedGpu = activeGpus.find(gpu => {
            const name = String(gpu.Name || "").toLowerCase();
            return discreteKeywords.some(kw => name.includes(kw));
          });
          if (!selectedGpu) {
            selectedGpu = activeGpus[0];
          }
          cachedGpuInfo = {
            name: selectedGpu.Name || "Unknown GPU",
            vram_gb: typeof selectedGpu.VRAM === "number" ? selectedGpu.VRAM : 0
          };
          return cachedGpuInfo;
        }
      }
    } catch (_) {}
    // Fallback if Powershell fails or returns empty
    try {
      const output = execSync(
        "powershell -NoProfile -Command \"Get-CimInstance Win32_VideoController | Select-Object -First 1 -ExpandProperty Name\"",
        { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] },
      ).trim();
      if (output) {
        cachedGpuInfo = { name: output, vram_gb: 0 };
        return cachedGpuInfo;
      }
    } catch (_) {}
  }

  if (osPlatform === "darwin") {
    try {
      const output = execSync("system_profiler SPDisplaysDataType", {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"],
      });
      const lines = output.split("\n");
      let currentGpu = null;
      const gpus = [];
      for (const line of lines) {
        const trimmed = line.trim();
        if (trimmed.startsWith("Chipset Model:")) {
          if (currentGpu) {
            gpus.push(currentGpu);
          }
          currentGpu = {
            name: trimmed.substring("Chipset Model:".length).trim(),
            vram_gb: 0,
          };
        } else if (currentGpu && (trimmed.startsWith("VRAM (Total):") || trimmed.startsWith("VRAM (Dynamic, Max):"))) {
          const valStr = trimmed.split(":")[1].trim(); // e.g. "2 GB" or "1536 MB"
          let bytesVal = 0;
          const numMatch = valStr.match(/^([\d\.]+)\s*(GB|MB)/i);
          if (numMatch) {
            const val = parseFloat(numMatch[1]);
            const unit = numMatch[2].toUpperCase();
            if (unit === "GB") {
              bytesVal = val;
            } else if (unit === "MB") {
              bytesVal = val / 1024;
            }
          }
          currentGpu.vram_gb = Math.round(bytesVal * 100) / 100;
        }
      }
      if (currentGpu) {
        gpus.push(currentGpu);
      }

      if (gpus.length > 0) {
        const isAppleSilicon = gpus.some(g => {
          const name = g.name.toLowerCase();
          return name.includes("apple") || name.includes("m1") || name.includes("m2") || name.includes("m3") || name.includes("m4");
        }) || (os.arch() === "arm64");

        if (isAppleSilicon) {
          const totalRamGb = Math.round((os.totalmem() / (1024 ** 3)) * 100) / 100;
          let selected = gpus.find(g => g.name.toLowerCase().includes("apple")) || gpus[0];
          cachedGpuInfo = {
            name: selected.name,
            vram_gb: totalRamGb
          };
          return cachedGpuInfo;
        } else {
          const discreteKeywords = ["nvidia", "amd", "radeon", "geforce"];
          let selected = gpus.find(gpu => {
            const name = gpu.name.toLowerCase();
            return discreteKeywords.some(kw => name.includes(kw));
          });
          if (!selected) {
            selected = gpus[0];
          }
          cachedGpuInfo = {
            name: selected.name,
            vram_gb: selected.vram_gb
          };
          return cachedGpuInfo;
        }
      }
    } catch (_) {}
    // Fallback if system_profiler command fails
    const totalRamGb = Math.round((os.totalmem() / (1024 ** 3)) * 100) / 100;
    cachedGpuInfo = { name: "Apple Metal GPU", vram_gb: totalRamGb };
    return cachedGpuInfo;
  }

  if (osPlatform === "linux") {
    // AMD cards: Scan /sys/class/drm/card*/device/vendor and mem_info_vram_total
    try {
      if (fs.existsSync("/sys/class/drm")) {
        const cards = fs.readdirSync("/sys/class/drm").filter(name => name.startsWith("card"));
        for (const card of cards) {
          const vendorPath = `/sys/class/drm/${card}/device/vendor`;
          const vramPath = `/sys/class/drm/${card}/device/mem_info_vram_total`;
          if (fs.existsSync(vendorPath) && fs.existsSync(vramPath)) {
            const vendor = fs.readFileSync(vendorPath, "utf8").trim();
            if (vendor === "0x1002") {
              const vramBytesStr = fs.readFileSync(vramPath, "utf8").trim();
              const vramBytes = parseFloat(vramBytesStr);
              if (!isNaN(vramBytes)) {
                cachedGpuInfo = {
                  name: "AMD Radeon GPU",
                  vram_gb: Math.round((vramBytes / (1024 ** 3)) * 100) / 100
                };
                return cachedGpuInfo;
              }
            }
          }
        }
      }
    } catch (_) {}

    // NVIDIA cards: read /proc/driver/nvidia/gpus/*/information or run nvidia-smi
    try {
      if (fs.existsSync("/proc/driver/nvidia/gpus")) {
        const gpuDirs = fs.readdirSync("/proc/driver/nvidia/gpus");
        for (const gpuDir of gpuDirs) {
          const infoPath = `/proc/driver/nvidia/gpus/${gpuDir}/information`;
          if (fs.existsSync(infoPath)) {
            const info = fs.readFileSync(infoPath, "utf8");
            const modelMatch = info.match(/Model:\s+(.*)/);
            if (modelMatch) {
              const modelName = modelMatch[1].trim();
              let vram_gb = 0;
              try {
                const smiOut = execSync("nvidia-smi --query-gpu=memory.total --format=csv,noheader,nounits", {
                  encoding: "utf8",
                  stdio: ["ignore", "pipe", "ignore"]
                }).trim();
                const parsedVal = parseFloat(smiOut);
                if (!isNaN(parsedVal)) {
                  vram_gb = Math.round((parsedVal / 1024) * 100) / 100;
                }
              } catch (_) {}
              cachedGpuInfo = {
                name: modelName,
                vram_gb: vram_gb || 8.0
              };
              return cachedGpuInfo;
            }
          }
        }
      }
    } catch (_) {}

    try {
      const smiOut = execSync("nvidia-smi --query-gpu=name,memory.total --format=csv,noheader,nounits", {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"]
      }).trim();
      if (smiOut) {
        const lines = smiOut.split("\n");
        if (lines[0]) {
          const [name, totalMb] = lines[0].split(",").map(p => p.trim());
          const parsedVal = parseFloat(totalMb);
          cachedGpuInfo = {
            name: name || "NVIDIA GPU",
            vram_gb: !isNaN(parsedVal) ? Math.round((parsedVal / 1024) * 100) / 100 : 8.0
          };
          return cachedGpuInfo;
        }
      }
    } catch (_) {}

    const linuxGpu = detectLinuxGpuFromSysfs();
    if (linuxGpu) {
      cachedGpuInfo = {
        name: linuxGpu.name,
        vram_gb: 0
      };
      return cachedGpuInfo;
    }
  }

  cachedGpuInfo = { name: "No GPU detected", vram_gb: 0 };
  return cachedGpuInfo;
}

// ── NPU Detection ─────────────────────────────────────────────────────────────
let cachedNpuInfo = null;
let cachedHasNpuHardware = null;

function hasNpuHardware() {
  if (cachedHasNpuHardware !== null) return cachedHasNpuHardware;

  if (osPlatform !== "win32" && osPlatform !== "linux") {
    cachedHasNpuHardware = false;
    return cachedHasNpuHardware;
  }

  try {
    if (osPlatform === "win32") {
      const deviceResult = spawnSync("wmic", [
        "path", "win32_pnpentity", "where", "Name like '%NPU%' or Name like '%Intel%AI%' or Name like '%VPU%'", "get", "Name", "/value"
      ], { encoding: "utf8", timeout: 10000, stdio: ["ignore", "pipe", "pipe"] });
      if (deviceResult.status === 0 && deviceResult.stdout && /NPU|AI Boost|VPU/i.test(deviceResult.stdout)) {
        cachedHasNpuHardware = true;
        return cachedHasNpuHardware;
      }

      const cpuResult = spawnSync("wmic", ["cpu", "get", "Name", "/value"], {
        encoding: "utf8",
        timeout: 10000,
        stdio: ["ignore", "pipe", "pipe"],
      });
      if (cpuResult.status === 0 && cpuResult.stdout) {
        const cpuName = cpuResult.stdout.toLowerCase();
        if (cpuName.includes("ultra") && (cpuName.match(/ultra\s*\d/) || cpuName.includes("core(tm) ultra"))) {
          cachedHasNpuHardware = true;
          return cachedHasNpuHardware;
        }
      }
    } else if (osPlatform === "linux") {
      const lspciResult = spawnSync("lspci", [], { encoding: "utf8", timeout: 10000, stdio: ["ignore", "pipe", "pipe"] });
      if (lspciResult.status === 0 && lspciResult.stdout && lspciResult.stdout.toLowerCase().includes("npu")) {
        cachedHasNpuHardware = true;
        return cachedHasNpuHardware;
      }

      try {
        const sysPci = fs.readdirSync("/sys/bus/pci/devices");
        for (const dev of sysPci) {
          const vendorPath = `/sys/bus/pci/devices/${dev}/vendor`;
          const classPath = `/sys/bus/pci/devices/${dev}/class`;
          if (!fs.existsSync(vendorPath) || !fs.existsSync(classPath)) continue;
          const vendor = fs.readFileSync(vendorPath, "utf8").trim();
          const devClass = fs.readFileSync(classPath, "utf8").trim();
          if (vendor === "0x8086" && (devClass.includes("1180") || devClass.includes("acce"))) {
            cachedHasNpuHardware = true;
            return cachedHasNpuHardware;
          }
        }
      } catch (_) {}

      try {
        const cpuInfo = fs.readFileSync("/proc/cpuinfo", "utf8").toLowerCase();
        if (cpuInfo.includes("ultra") && cpuInfo.includes("intel")) {
          cachedHasNpuHardware = true;
          return cachedHasNpuHardware;
        }
      } catch (_) {}
    }
  } catch (_) {}

  cachedHasNpuHardware = false;
  return cachedHasNpuHardware;
}

function detectNpu() {
  if (cachedNpuInfo !== null) return cachedNpuInfo;
  cachedNpuInfo = { detected: false, vendor: null, name: null };
  
  if (osPlatform === "win32") {
    try {
      const output = execSync(
        'powershell -NoProfile -Command "Get-PnpDevice | Where-Object { $_.FriendlyName -match \'Intel.*NPU\' -or $_.FriendlyName -match \'Neural\' } | Select-Object -First 1 FriendlyName"',
        { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 5000 }
      ).trim();
      if (output && output.includes("NPU")) {
        cachedNpuInfo = { detected: true, vendor: "intel", name: output.trim() };
      }
    } catch (_) {}
  } else if (osPlatform === "linux") {
    try {
      const output = execSync("lspci | grep -i 'neural\|npu' || true", {
        encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 5000
      }).trim();
      if (output) {
        const isIntel = output.toLowerCase().includes("intel");
        cachedNpuInfo = { 
          detected: true, 
          vendor: isIntel ? "intel" : "unknown", 
          name: output.split("\n")[0].trim() 
        };
      }
    } catch (_) {}
  }
  // macOS: Apple Silicon Neural Engine is part of the SoC, not a separate NPU device
  return cachedNpuInfo;
}

// ── GPU Layer Auto-Tuning ─────────────────────────────────────────────────────
// Calculate optimal GPU layer count from free VRAM to prevent OOM
function chooseAutoLayers(modelFilename, freeVramBytes, cacheTypeK = "q8_0", cacheTypeV = "q8_0") {
  let modelSizeGb = 4;
  let layerCount = 32;
  
  try {
    const modelPath = path.join(LLM_MODELS, modelFilename);
    if (fs.existsSync(modelPath)) {
      const stats = fs.statSync(modelPath);
      modelSizeGb = stats.size / (1024 * 1024 * 1024);
    }
  } catch (_) {}
  
  // Estimate layer count from model size (rough heuristic based on common architectures)
  if (modelSizeGb < 2) layerCount = 24;      // Small models (1-2B)
  else if (modelSizeGb < 4) layerCount = 32;   // Medium (3-4B)
  else if (modelSizeGb < 8) layerCount = 40;   // Large (7-8B)
  else if (modelSizeGb < 20) layerCount = 80;    // Very large (13-20B)
  else if (modelSizeGb < 40) layerCount = 100;   // Huge (30-40B)
  else layerCount = 120;                        // Massive (70B+)
  
  // Calculate approximate layer size
  const layerSizeGb = modelSizeGb / layerCount;
  
  // Account for KV cache memory with quantization
  // q8_0 = 0.5x, q4_0 = 0.25x of f16
  const kvCacheMultiplier = (cacheTypeK === "q4_0" || cacheTypeV === "q4_0") ? 0.25 :
                            (cacheTypeK === "q8_0" || cacheTypeV === "q8_0") ? 0.5 : 1.0;
  
  // Leave 15% VRAM headroom for KV cache + overhead + OS
  const usableVram = freeVramBytes * 0.85;
  const maxLayers = Math.floor(usableVram / (layerSizeGb * 1024 * 1024 * 1024));
  
  // Cap at total layers, return -1 if fits fully
  if (maxLayers >= layerCount) return -1;  // All layers fit
  return Math.max(0, maxLayers);
}

function getGgufModelSizeGb(modelFilename) {
  try {
    const modelPath = path.join(LLM_MODELS, modelFilename);
    if (fs.existsSync(modelPath)) {
      return fs.statSync(modelPath).size / (1024 * 1024 * 1024);
    }
  } catch (_) {}
  return 4;
}

function getStableSyclGpuLayers(modelFilename, requestedLayers) {
  if (process.env.LOCALAI_LLM_ALLOW_FULL_SYCL === "1") return requestedLayers;
  if (requestedLayers !== -1) return requestedLayers;

  const syclGpu = detectLlamaSyclGpu();
  const vramGb = syclGpu?.free_vram_gb || syclGpu?.vram_gb || 0;
  const modelSizeGb = getGgufModelSizeGb(modelFilename);
  if (vramGb > 0 && vramGb <= 8.5 && modelSizeGb >= 2.5) {
    return 0;
  }
  if (vramGb > 0 && vramGb <= 12 && modelSizeGb >= 5) {
    return 0;
  }
  return requestedLayers;
}

let nvidiaSmiCmd = "nvidia-smi";
let hasNvidiaSmi = null;

if (osPlatform === "win32") {
  const commonPath = "C:\\Program Files\\NVIDIA Corporation\\NVSMI\\nvidia-smi.exe";
  if (fs.existsSync(commonPath)) {
    nvidiaSmiCmd = `"${commonPath}"`;
  }
}

let isPollingVram = false;
let lastVramPollTime = 0;

function pollNvidiaVram(force = false) {
  if (isPollingVram) return;
  if (hasNvidiaSmi === false) return;

  const now = Date.now();
  // If not forced, skip if backend is running (driver queries conflict & cause display lag),
  // or if it has been polled too recently
  if (!force) {
    if (backendProc !== null) {
      return;
    }
    if (now - lastVramPollTime < 4500) {
      return;
    }
  }

  isPollingVram = true;
  lastVramPollTime = now;
  const cmd = `${nvidiaSmiCmd} --query-gpu=name,memory.used,memory.total --format=csv,noheader,nounits`;
  exec(
    cmd,
    { stdio: ["ignore", "pipe", "ignore"] },
    (error, stdout) => {
      isPollingVram = false;
      if (error) {
        // Only permanently disable if we are not currently running a backend workload
        if (backendProc === null) {
          hasNvidiaSmi = false;
        }
        cachedVramInfo = null;
        return;
      }
      hasNvidiaSmi = true;
      const output = (stdout || "").trim();
      const firstLine = output.split(/\r?\n/)[0];
      if (!firstLine) {
        cachedVramInfo = null;
        return;
      }

      const [name, usedMb, totalMb] = firstLine.split(",").map(part => part.trim());
      cachedVramInfo = {
        gpu_name: name || getGpuInfo().name,
        vram_used_gb: Math.round((parseFloat(usedMb) / 1024) * 100) / 100,
        vram_total_gb: Math.round((parseFloat(totalMb) / 1024) * 100) / 100,
      };
    }
  );
}

// Start background VRAM polling (runs every 5 seconds, only active when backend is idle)
setInterval(() => pollNvidiaVram(false), 5000);
pollNvidiaVram(true);

function getNvidiaVram() {
  return cachedVramInfo;
}

let cachedLlamaVramInfo = null;
let isPollingLlamaVram = false;
let lastLlamaVramPollTime = 0;

function parseLlamaDeviceMemory(output) {
  const devices = [];
  const devicePattern = /(CUDA|Vulkan|SYCL)\d+\s*:\s*(.+?)\s+\(([\d.]+)\s+MiB(?:,\s*([\d.]+)\s+MiB free)?\)/gi;
  let match;
  while ((match = devicePattern.exec(output || "")) !== null) {
    const totalMiB = Number(match[3]);
    const freeMiB = match[4] ? Number(match[4]) : NaN;
    if (!Number.isFinite(totalMiB) || totalMiB <= 0) continue;

    const usedMiB = Number.isFinite(freeMiB) ? Math.max(0, totalMiB - freeMiB) : 0;
    devices.push({
      gpu_name: match[2].trim(),
      vram_used_gb: Math.round((usedMiB / 1024) * 100) / 100,
      vram_total_gb: Math.round((totalMiB / 1024) * 100) / 100,
    });
  }
  return devices.sort((a, b) => b.vram_total_gb - a.vram_total_gb)[0] || null;
}

function getLlamaTelemetryBackendPath() {
  if (osPlatform === "win32") {
    if (fs.existsSync(LLM_BACKEND_PATHS.winVulkan)) return LLM_BACKEND_PATHS.winVulkan;
    if (fs.existsSync(LLM_BACKEND_PATHS.winSycl)) return LLM_BACKEND_PATHS.winSycl;
    if (fs.existsSync(LLM_BACKEND_PATHS.winHip)) return LLM_BACKEND_PATHS.winHip;
    if (fs.existsSync(LLM_BACKEND_PATHS.winCuda)) return LLM_BACKEND_PATHS.winCuda;
  } else if (osPlatform === "linux") {
    if (fs.existsSync(LLM_BACKEND_PATHS.linuxVulkan)) return LLM_BACKEND_PATHS.linuxVulkan;
    if (fs.existsSync(LLM_BACKEND_PATHS.linuxSycl)) return LLM_BACKEND_PATHS.linuxSycl;
    if (fs.existsSync(LLM_BACKEND_PATHS.linuxRocm)) return LLM_BACKEND_PATHS.linuxRocm;
    if (fs.existsSync(LLM_BACKEND_PATHS.linuxCuda)) return LLM_BACKEND_PATHS.linuxCuda;
  }
  return null;
}

function pollLlamaVram(force = false) {
  if (isPollingLlamaVram) return;

  const now = Date.now();
  if (!force && now - lastLlamaVramPollTime < 4500) {
    return;
  }

  const backendPath = getLlamaTelemetryBackendPath();
  if (!backendPath) return;

  isPollingLlamaVram = true;
  lastLlamaVramPollTime = now;
  execFile(
    backendPath,
    ["--list-devices"],
    { windowsHide: true, timeout: 10000, maxBuffer: 1024 * 1024 },
    (error, stdout, stderr) => {
      isPollingLlamaVram = false;
      if (error) {
        cachedLlamaVramInfo = null;
        return;
      }
      cachedLlamaVramInfo = parseLlamaDeviceMemory(`${stdout || ""}\n${stderr || ""}`);
    }
  );
}

setInterval(() => pollLlamaVram(false), 5000);
pollLlamaVram(true);

function getLlamaVram() {
  return cachedLlamaVramInfo;
}

function readJsonFile(filePath, fallback) {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch (_) {
    return fallback;
  }
}

function writeJsonFile(filePath, value) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const temp = `${filePath}.tmp`;
  fs.writeFileSync(temp, JSON.stringify(value, null, 2) + "\n", { encoding: "utf8", mode: 0o600 });
  fs.renameSync(temp, filePath);
  try { fs.chmodSync(filePath, 0o600); } catch (_) {}
  return value;
}

function getPersistedLlmModelSettings() {
  return readJsonFile(LLM_MODEL_SETTINGS_PATH, { models: {} });
}

function savePersistedLlmModelSettings(settings) {
  writeJsonFile(LLM_MODEL_SETTINGS_PATH, settings && typeof settings === "object" ? settings : { models: {} });
}

function getLlmModelSettings(filename) {
  const safeFilename = path.basename(String(filename || ""));
  if (!safeFilename) return {};
  const settings = getPersistedLlmModelSettings();
  return settings.models?.[safeFilename] || {};
}

function updateLlmModelSettings(filename, patch) {
  const safeFilename = path.basename(String(filename || ""));
  if (!safeFilename) return {};
  const allSettings = getPersistedLlmModelSettings();
  if (!allSettings.models || typeof allSettings.models !== "object") allSettings.models = {};
  const previous = allSettings.models[safeFilename] || {};
  const next = {
    ...previous,
    ...patch,
    updatedAt: new Date().toISOString(),
  };
  allSettings.models[safeFilename] = next;
  savePersistedLlmModelSettings(allSettings);
  return next;
}

function getPersistedLlmBenchmarks() {
  return readJsonFile(LLM_BENCHMARK_PATH, { results: [] });
}

function savePersistedLlmBenchmarks(benchmarks) {
  writeJsonFile(LLM_BENCHMARK_PATH, benchmarks && typeof benchmarks === "object" ? benchmarks : { results: [] });
}

function recordLlmBenchmark(result) {
  const benchmarks = getPersistedLlmBenchmarks();
  const results = Array.isArray(benchmarks.results) ? benchmarks.results : [];
  results.unshift({
    ...result,
    createdAt: new Date().toISOString(),
  });
  benchmarks.results = results.slice(0, 100);
  savePersistedLlmBenchmarks(benchmarks);
  return benchmarks.results[0];
}

// A completed local answer is a real measurement too. The small history kept
// for each model makes the displayed speed an average, not one lucky run.
function recordChatModelMeasurement(summary) {
  const model = String(summary?.model || "");
  if (!model || /^cloud:/i.test(model)) return;
  const stats = summary.generationStats || {};
  const tokens = Number(stats.tokens) || 0;
  const seconds = Number(stats.seconds) || 0;
  const tokensPerSecond = Number(stats.tokensPerSecond)
    || (tokens > 0 && seconds > 0 ? tokens / seconds : 0);
  if (!(tokensPerSecond > 0) || tokens <= 0) return;
  recordLlmBenchmark({
    model,
    ok: true,
    source: "chat",
    backendMode: llmSettings.backendMode || "",
    predicted_per_second: Math.round(tokensPerSecond * 100) / 100,
    predicted_n: tokens,
    predicted_ms: Math.round(seconds * 1000),
    firstTokenMs: Number.isFinite(Number(stats.firstTokenMs)) ? Number(stats.firstTokenMs) : null,
    memoryBytes: readProcessRssBytes(llmProc?.pid),
    hardwareHash: modelHardwareHash(),
    hardware: studioHardware(),
  });
}

function parseLlamaDeviceList(output) {
  const devices = [];
  const devicePattern = /(CUDA|Vulkan|SYCL|HIP|ROCm)\d*\s*:\s*(.+?)\s+\(([\d.]+)\s+MiB(?:,\s*([\d.]+)\s+MiB free)?\)/gi;
  let match;
  while ((match = devicePattern.exec(output || "")) !== null) {
    const totalMiB = Number(match[3]);
    const freeMiB = match[4] ? Number(match[4]) : NaN;
    if (!Number.isFinite(totalMiB) || totalMiB <= 0) continue;
    devices.push({
      type: match[1],
      name: match[2].trim(),
      vram_gb: Math.round((totalMiB / 1024) * 100) / 100,
      free_vram_gb: Number.isFinite(freeMiB) ? Math.round((freeMiB / 1024) * 100) / 100 : null,
    });
  }
  return devices.sort((a, b) => b.vram_gb - a.vram_gb);
}

let cachedMacRamUsedGb = null;
function pollMacRam() {
  if (osPlatform !== "darwin") return;
  exec("vm_stat", (err, stdout) => {
    if (err) return;
    try {
      const vmStat = stdout.toString();
      const pageSizeMatch = vmStat.match(/page size of (\d+) bytes/);
      const pageSize = pageSizeMatch ? parseInt(pageSizeMatch[1], 10) : 4096;

      const getVal = (key) => {
        const match = vmStat.match(new RegExp(key + ":\\s+(\\d+)\\."));
        return match ? parseInt(match[1], 10) : 0;
      };

      const freePages = getVal("Pages free");
      const inactivePages = getVal("Pages inactive");
      const speculativePages = getVal("Pages speculative");
      
      const totalFreeBytes = (freePages + inactivePages + speculativePages) * pageSize;
      cachedMacRamUsedGb = roundGb(os.totalmem() - totalFreeBytes);
    } catch (e) {
      // Ignore parsing errors
    }
  });
}

if (osPlatform === "darwin") {
  pollMacRam();
  setInterval(pollMacRam, 5000);
}

function getHardwareSpecs() {
  const cpus = os.cpus();
  const gpu = getGpuInfo();
  const ramTotalGb = roundGb(os.totalmem());
  const gpuVramGb = gpu.vram_gb || 0;
  const physicalCores = getPhysicalCores();
  const logicalCores = cpus.length;
  const npuInfo = detectNpu();

  // Tiering logic
  let tier = "low";
  let tierReason = "";

  const isAppleSilicon = osPlatform === "darwin" && (os.arch() === "arm64" || String(cpus[0]?.model || "").toLowerCase().includes("apple"));

  if (isAppleSilicon) {
    if (ramTotalGb >= 16) {
      tier = "high";
      tierReason = `Apple Silicon Mac with ${ramTotalGb} GB unified memory.`;
    } else if (ramTotalGb >= 8) {
      tier = "mid";
      tierReason = `Apple Silicon Mac with ${ramTotalGb} GB unified memory.`;
    } else {
      tier = "low";
      tierReason = `Apple Silicon Mac with ${ramTotalGb} GB unified memory.`;
    }
  } else {
    if (gpuVramGb >= 12) {
      tier = "high";
      tierReason = `Discrete GPU with ${gpuVramGb} GB VRAM.`;
    } else if (gpuVramGb >= 6) {
      tier = "mid";
      tierReason = `GPU with ${gpuVramGb} GB VRAM.`;
    } else {
      tier = "low";
      tierReason = `GPU with ${gpuVramGb} GB VRAM and ${ramTotalGb} GB RAM.`;
    }
  }

  // Recommended text settings per tier
  const recommendedTextSettings = {
    low: {
      contextSize: 2048,
      threads: Math.max(1, physicalCores),
      gpuLayers: 0,
      cacheTypeK: "q4_0",
      cacheTypeV: "q4_0",
      flashAttn: true,
      mlock: true,
      mmap: true,
      cachePrompt: true,
      batchSize: 256,
      ubatchSize: 256,
      performanceProfile: "potato",
    },
    mid: {
      contextSize: 4096,
      threads: Math.max(1, Math.floor(physicalCores / 2)),
      gpuLayers: -1,
      cacheTypeK: "q8_0",
      cacheTypeV: "q8_0",
      flashAttn: true,
      mlock: false,
      mmap: true,
      cachePrompt: true,
      batchSize: 512,
      ubatchSize: 512,
      performanceProfile: "balanced",
    },
    high: {
      contextSize: 8192,
      threads: Math.max(1, Math.floor(physicalCores / 2)),
      gpuLayers: -1,
      cacheTypeK: "q8_0",
      cacheTypeV: "q8_0",
      flashAttn: true,
      mlock: false,
      mmap: true,
      cachePrompt: true,
      batchSize: 1024,
      ubatchSize: 1024,
      performanceProfile: "high",
    },
  };

  // Recommended models catalog matching contract exactly
  let recommended_models = [];
  if (tier === "high") {
    recommended_models = [
      {
        name: "Llama 3 8B Instruct (Q8_0)",
        filename: "Meta-Llama-3-8B-Instruct-Q8_0.gguf",
        approxSize: "8.5 GB",
        url: "https://huggingface.co/QuantFactory/Meta-Llama-3-8B-Instruct-GGUF/resolve/main/Meta-Llama-3-8B-Instruct-Q8_0.gguf",
        notes: "Near-lossless precision for high quality responses.",
        reason: tierReason
      },
      {
        name: "Mistral 7B Instruct v0.3 (Q8_0)",
        filename: "Mistral-7B-Instruct-v0.3.Q8_0.gguf",
        approxSize: "7.7 GB",
        url: "https://huggingface.co/TheBloke/Mistral-7B-Instruct-v0.3-GGUF/resolve/main/Mistral-7B-Instruct-v0.3.Q8_0.gguf",
        notes: "Superb instruction-following and context window size.",
        reason: tierReason
      }
    ];
  } else if (tier === "mid") {
    recommended_models = [
      {
        name: "Llama 3 8B Instruct (Q4_K_M)",
        filename: "Meta-Llama-3-8B-Instruct-Q4_K_M.gguf",
        approxSize: "4.8 GB",
        url: "https://huggingface.co/QuantFactory/Meta-Llama-3-8B-Instruct-GGUF/resolve/main/Meta-Llama-3-8B-Instruct-Q4_K_M.gguf",
        notes: "Great balance of speed and performance.",
        reason: tierReason
      },
      {
        name: "Phi-3 Mini Instruct (Q4_K_M)",
        filename: "Phi-3-mini-4k-instruct-q4.gguf",
        approxSize: "2.2 GB",
        url: "https://huggingface.co/microsoft/Phi-3-mini-4k-instruct-gguf/resolve/main/Phi-3-mini-4k-instruct-q4.gguf",
        notes: "Lightweight and fast, optimized by Microsoft.",
        reason: tierReason
      }
    ];
  } else {
    recommended_models = [
      {
        name: "Qwen 2.5 Coder 0.5B Instruct (Q4_K_M)",
        filename: "qwen2.5-coder-0.5b-instruct-q4_k_m.gguf",
        approxSize: "491 MB",
        url: "https://huggingface.co/Qwen/Qwen2.5-Coder-0.5B-Instruct-GGUF/resolve/main/qwen2.5-coder-0.5b-instruct-q4_k_m.gguf",
        notes: "Extremely fast, lightweight assistant, perfect for low RAM/VRAM machines.",
        reason: tierReason
      },
      {
        name: "SmolLM2 1.7B Instruct (Q4_K_M)",
        filename: "smollm2-1.7b-instruct-q4_k_m.gguf",
        approxSize: "1.1 GB",
        url: "https://huggingface.co/HuggingFaceTB/SmolLM2-1.7B-Instruct-GGUF/resolve/main/smollm2-1.7b-instruct-q4_k_m.gguf",
        notes: "Excellent lightweight assistant with strong logic, reasoning, and prompt expansion capabilities.",
        reason: tierReason
      }
    ];
  }

  return {
    os_name: `${os.type()} ${os.release()}`,
    cpu_name: cpus[0]?.model || "Unavailable",
    cpu_cores_physical: physicalCores,
    cpu_cores_logical: logicalCores,
    ram_total_gb: ramTotalGb,
    gpu_name: gpu.name,
    gpu_vram_gb: gpuVramGb,
    npu: npuInfo,
    tier,
    recommended_models,
    recommended_text_settings: recommendedTextSettings[tier] || recommendedTextSettings.mid,
  };
}

function getTelemetry() {
  const vram = getNvidiaVram();
  const llamaVram = vram || getLlamaVram();
  let ram_used_gb = roundGb(os.totalmem() - os.freemem());
  if (osPlatform === "darwin" && cachedMacRamUsedGb !== null) {
    ram_used_gb = cachedMacRamUsedGb;
  }
  const gpu = getGpuInfo();
  return {
    cpu_usage: getCpuUsagePercent(),
    ram_used_gb,
    ram_total_gb: roundGb(os.totalmem()),
    gpu_name: llamaVram?.gpu_name || gpu.name,
    vram_used_gb: Number.isFinite(Number(llamaVram?.vram_used_gb)) ? llamaVram.vram_used_gb : 0,
    vram_total_gb: llamaVram?.vram_total_gb || gpu.vram_gb || 0,
  };
}

function formatBytes(bytes) {
  const value = Number(bytes) || 0;
  if (value <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const idx = Math.min(units.length - 1, Math.floor(Math.log(value) / Math.log(1024)));
  return `${(value / (1024 ** idx)).toFixed(idx === 0 ? 0 : 1)} ${units[idx]}`;
}

function getPathInfo(label, targetPath, type = "file") {
  const exists = fs.existsSync(targetPath);
  return {
    label,
    path: targetPath,
    type,
    exists,
    ok: exists,
  };
}

function isDirWritable(dirPath) {
  try {
    fs.mkdirSync(dirPath, { recursive: true });
    const testFile = path.join(dirPath, `.uncensored-ai-studio-write-test-${Date.now()}.tmp`);
    fs.writeFileSync(testFile, "ok", "utf8");
    fs.unlinkSync(testFile);
    return true;
  } catch (_) {
    return false;
  }
}

function getDirInfo(label, targetPath) {
  const exists = fs.existsSync(targetPath);
  const writable = exists ? isDirWritable(targetPath) : false;
  return {
    label,
    path: targetPath,
    type: "directory",
    exists,
    writable,
    ok: exists && writable,
  };
}

function getPathSize(targetPath) {
  try {
    if (!fs.existsSync(targetPath)) return 0;
    const stat = fs.statSync(targetPath);
    if (stat.isFile()) return stat.size;
    if (!stat.isDirectory()) return 0;
    return fs.readdirSync(targetPath).reduce((sum, name) => sum + getPathSize(path.join(targetPath, name)), 0);
  } catch (_) {
    return 0;
  }
}

function getOpenVinoPythonCandidates() {
  const candidates = [];
  if (process.env.OPENVINO_PYTHON) candidates.push(process.env.OPENVINO_PYTHON);
  if (osPlatform === "win32") {
    candidates.push(path.join(ROOT, "app", "tools", "python-win", "python.exe"));
  } else {
    candidates.push(path.join(ROOT, "app", "tools", "openvino-venv-linux", "bin", "python"));
    candidates.push(path.join(ROOT, "app", "tools", "openvino-venv", "bin", "python")); // legacy fallback
  }
  return [...new Set(candidates)];
}

function getOpenVinoPython() {
  for (const candidate of getOpenVinoPythonCandidates()) {
    try {
      const result = spawnSync(candidate, [
        "-c",
        "import openvino, openvino_genai, PIL; print(openvino.__version__)",
      ], { encoding: "utf8", timeout: 10000, stdio: ["ignore", "pipe", "pipe"] });
      if (result.status === 0) return candidate;
    } catch (_) {}
  }
  return null;
}

let cachedOpenVinoNpuInfo = null;

function getOpenVinoNpuInfo() {
  if (cachedOpenVinoNpuInfo) return cachedOpenVinoNpuInfo;

  if (osPlatform !== "win32" && osPlatform !== "linux") {
    cachedOpenVinoNpuInfo = { supported: false, reason: "OpenVINO NPU backend is supported on Windows and Linux Intel Core Ultra systems." };
    return cachedOpenVinoNpuInfo;
  }
  const python = getOpenVinoPython();
  if (!python) {
    const setupScript = osPlatform === "win32"
      ? "scripts/setup/setup-openvino-npu.ps1"
      : "bash scripts/setup/setup-openvino-npu.sh";
    cachedOpenVinoNpuInfo = {
      supported: false,
      reason: `OpenVINO GenAI runtime is not installed. Run ${setupScript} first.`,
    };
    return cachedOpenVinoNpuInfo;
  }
  try {
    const script = [
      "import json, openvino as ov",
      "core=ov.Core()",
      "devices=core.available_devices",
      "info={'devices':devices,'npu':None}",
      "if 'NPU' in devices:",
      "    info['npu']={'name':core.get_property('NPU','FULL_DEVICE_NAME'),'capabilities':core.get_property('NPU','OPTIMIZATION_CAPABILITIES')}",
      "print(json.dumps(info))",
    ].join("\n");
    const result = spawnSync(python, ["-c", script], { encoding: "utf8", timeout: 15000, stdio: ["ignore", "pipe", "pipe"] });
    if (result.status !== 0) {
      cachedOpenVinoNpuInfo = { supported: false, python, reason: result.stderr.trim() || "OpenVINO NPU probe failed." };
      return cachedOpenVinoNpuInfo;
    }
    const info = JSON.parse(result.stdout.trim());
    if (!info.devices.includes("NPU")) {
      cachedOpenVinoNpuInfo = { supported: false, python, reason: `OpenVINO is installed, but NPU is not available. Devices: ${info.devices.join(", ")}` };
      return cachedOpenVinoNpuInfo;
    }
    cachedOpenVinoNpuInfo = { supported: true, platform: osPlatform, python, devices: info.devices, npu: info.npu };
    return cachedOpenVinoNpuInfo;
  } catch (err) {
    cachedOpenVinoNpuInfo = { supported: false, python, reason: err.message || String(err) };
    return cachedOpenVinoNpuInfo;
  }
}

function getOpenVinoModelInfo() {
  return OPENVINO_NPU_MODELS.map((model) => {
    const modelPath = path.join(OPENVINO_MODELS, model.folder);
    const requiredFiles = [
      path.join(modelPath, "model_index.json"),
      path.join(modelPath, "text_encoder", "openvino_model.xml"),
      path.join(modelPath, "unet", "openvino_model.xml"),
      path.join(modelPath, "vae_decoder", "openvino_model.xml"),
    ];
    const installed = requiredFiles.every((file) => fs.existsSync(file));
    return {
      ...model,
      filename: model.id,
      path: modelPath,
      installed,
      sizeBytes: getPathSize(modelPath),
      size: formatBytes(getPathSize(modelPath)),
      format: "OpenVINO",
    };
  });
}

function findOpenVinoModel(modelId) {
  return getOpenVinoModelInfo().find((model) => model.id === modelId || model.folder === modelId || model.name === modelId);
}

function pathInside(childPath, parentPath) {
  const relative = path.relative(path.resolve(parentPath), path.resolve(childPath));
  return relative === "" || (!!relative && !relative.startsWith("..") && !path.isAbsolute(relative));
}

function checkPort(port) {
  return new Promise((resolve) => {
    const tester = net.createServer()
      .once("error", () => resolve({ port, available: false, inUse: true }))
      .once("listening", () => {
        tester.close(() => resolve({ port, available: true, inUse: false }));
      })
      .listen(port, "127.0.0.1");
  });
}

async function waitForPortAvailable(port, timeoutMs = 5000) {
  const startedAt = Date.now();
  while (Date.now() - startedAt < timeoutMs) {
    const status = await checkPort(port);
    if (status.available) return true;
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  return false;
}

async function findAvailableBackendPort() {
  const preferred = await checkPort(PREFERRED_BACKEND_PORT);
  if (preferred.available) return PREFERRED_BACKEND_PORT;

  for (let port = 28088; port <= 28120; port += 1) {
    const candidate = await checkPort(port);
    if (candidate.available) {
      console.log(`  [backend] Preferred port ${PREFERRED_BACKEND_PORT} is busy; using ${port} instead.`);
      return port;
    }
  }

  throw new Error(`No free backend port found. Tried ${PREFERRED_BACKEND_PORT} and 28088-28120.`);
}

async function findAvailableLlmPort() {
  const preferred = await checkPort(PREFERRED_LLM_PORT);
  if (preferred.available) return PREFERRED_LLM_PORT;

  for (let port = 28121; port <= 28160; port += 1) {
    const candidate = await checkPort(port);
    if (candidate.available) {
      console.log(`  [llm] Preferred port ${PREFERRED_LLM_PORT} is busy; using ${port} instead.`);
      return port;
    }
  }

  throw new Error(`No free LLM port found. Tried ${PREFERRED_LLM_PORT} and 28121-28160.`);
}

async function findAvailableSpeechPort() {
  const preferred = await checkPort(PREFERRED_SPEECH_PORT);
  if (preferred.available) return PREFERRED_SPEECH_PORT;

  for (let port = 28161; port <= 28190; port += 1) {
    const candidate = await checkPort(port);
    if (candidate.available) {
      console.log(`  [speech] Preferred port ${PREFERRED_SPEECH_PORT} is busy; using ${port} instead.`);
      return port;
    }
  }

  throw new Error(`No free speech port found. Tried ${PREFERRED_SPEECH_PORT} and 28161-28190.`);
}

function getLlmBackend() {
  return getLlmBackendCandidates()[0] || null;
}

let cachedLlmBackendProbe = null;
let cachedLlmBackendProbeAt = 0;

function resolveSystemLlamaServer() {
  const configured = process.env.LOCALAI_LLM_SYSTEM_SERVER || process.env.LLAMA_SERVER_PATH || "";
  if (configured && fs.existsSync(configured)) return configured;
  return "";
}

function probeLlmBackend(backend) {
  if (!backend?.path || !fs.existsSync(backend.path)) {
    return {
      ...backend,
      installed: false,
      detected: false,
      devices: [],
      error: "Backend binary not installed.",
    };
  }

  try {
    const result = spawnSync(backend.path, ["--list-devices"], {
      encoding: "utf8",
      windowsHide: true,
      timeout: 10000,
      maxBuffer: 1024 * 1024,
    });
    const output = `${result.stdout || ""}\n${result.stderr || ""}`;
    const devices = parseLlamaDeviceList(output);
    const detected = backend.key === "cpu" || backend.key === "metal" || backend.key === "system" || devices.length > 0;
    return {
      ...backend,
      installed: true,
      detected,
      devices,
      device: devices[0] || null,
      error: result.status && !detected ? output.trim().slice(-600) : "",
    };
  } catch (err) {
    return {
      ...backend,
      installed: true,
      detected: backend.key === "cpu",
      devices: [],
      device: null,
      error: err.message || String(err),
    };
  }
}

function getAllLlmBackendCandidates() {
  const systemPath = resolveSystemLlamaServer();
  const candidates = [];
  const add = (key, backendPath, mode, portable = true) => {
    if (!backendPath) return;
    if (candidates.some((item) => item.path === backendPath)) return;
    candidates.push({ key, path: backendPath, mode, portable });
  };

  if (systemPath) add("system", systemPath, "System llama.cpp", false);
  if (osPlatform === "win32") {
    add("cuda", LLM_BACKEND_PATHS.winCuda, "Auto (CUDA/CPU)");
    add("hip", LLM_BACKEND_PATHS.winHip, "Auto (HIP/CPU)");
    add("vulkan", LLM_BACKEND_PATHS.winVulkan, "Auto (Vulkan/CPU)");
    add("sycl", LLM_BACKEND_PATHS.winSycl, "Auto (SYCL/CPU)");
    add("cpu", LLM_BACKEND_PATHS.winCpu, "CPU");
  } else if (osPlatform === "darwin") {
    add("metal", process.arch === "arm64" ? LLM_BACKEND_PATHS.macArm64 : LLM_BACKEND_PATHS.macX64, process.arch === "arm64" ? "Metal GPU" : "CPU");
  } else {
    add("cuda", LLM_BACKEND_PATHS.linuxCuda, "Auto (CUDA/CPU)");
    add("rocm", LLM_BACKEND_PATHS.linuxRocm, "Auto (ROCm/CPU)");
    add("sycl", LLM_BACKEND_PATHS.linuxSycl, "Auto (SYCL/CPU)");
    add("vulkan", LLM_BACKEND_PATHS.linuxVulkan, "Auto (Vulkan/CPU)");
    add("cpu", LLM_BACKEND_PATHS.linuxCpu, "CPU");
  }
  return candidates;
}

function getLlmBackendProbe(force = false) {
  const now = Date.now();
  if (!force && cachedLlmBackendProbe && now - cachedLlmBackendProbeAt < 60000) return cachedLlmBackendProbe;

  const probed = getAllLlmBackendCandidates().map(probeLlmBackend);
  const available = hardwareAcceleration.sortAvailableBackends(
    probed.filter((item) => item.installed && item.detected),
    osPlatform,
  );

  cachedLlmBackendProbe = {
    generatedAt: new Date().toISOString(),
    candidates: probed,
    available,
    selected: available[0] || null,
  };
  cachedLlmBackendProbeAt = now;
  return cachedLlmBackendProbe;
}

function getLlmBackendCandidates() {
  const includeUndetectedGpu = process.env.LOCALAI_LLM_TRY_UNDETECTED_GPU === "1";
  const probe = getLlmBackendProbe();
  if (includeUndetectedGpu) {
    return probe.candidates.filter((item) => item.installed);
  }
  return probe.available;
}

// One label for the Model Manager and the startup log. It is a description,
// not a load request: a missing GPU backend always ends as CPU with 0 layers.
function getLlmHardwareProfile(probe = null) {
  const backendProbe = probe || getLlmBackendProbe();
  let gpu = null;
  try { gpu = getGpuInfo() || null; } catch (_) { gpu = null; }
  return hardwareAcceleration.describeAcceleration({
    availableBackends: backendProbe.available || [],
    selectedBackend: backendProbe.selected || null,
    gpu,
    requestedGpuLayers: llmSettings.gpuLayers,
  });
}

function contextGuardError(estimatedTokens, contextSize) {
  return {
    ok: false,
    code: "CONTEXT_OVERFLOW",
    error: `This request needs about ${Math.round(estimatedTokens)} tokens, but the loaded model accepts ${Math.round(contextSize)}. Summarize older messages in Chat before sending.`,
    details: { estimatedTokens: Math.round(estimatedTokens), contextSize: Math.round(contextSize) },
  };
}

function modelHardwareHash() {
  const cpus = os.cpus();
  let gpu = {};
  try { gpu = getGpuInfo() || {}; } catch (_) { gpu = {}; }
  return `${cpus.length}-${cpus[0]?.model || "unknown"}-${gpu.name || ""}-${os.totalmem()}`;
}

function readProcessRssBytes(pid) {
  if (!pid) return null;
  try {
    if (process.platform === "linux") {
      const status = fs.readFileSync(`/proc/${pid}/status`, "utf8");
      const match = status.match(/^VmRSS:\s+(\d+)\s+kB/m);
      if (match) return Number(match[1]) * 1024;
    }
    if (process.platform === "win32") {
      const out = spawnSync("powershell", ["-NoProfile", "-Command", `(Get-Process -Id ${Number(pid)}).WorkingSet64`], { encoding: "utf8", timeout: 4000 });
      const bytes = Number(String(out.stdout || "").trim());
      return Number.isFinite(bytes) && bytes > 0 ? bytes : null;
    }
    // macOS exposes the resident set size in KiB through ps.
    const out = spawnSync("ps", ["-o", "rss=", "-p", String(Number(pid))], { encoding: "utf8", timeout: 4000 });
    const kib = Number(String(out.stdout || "").trim());
    return Number.isFinite(kib) && kib > 0 ? kib * 1024 : null;
  } catch (_) {
    return null;
  }
}

function freshDiskFor(target) {
  const space = systemDiskSpace(target, { fresh: true });
  if (!space) return diskSpaceFor(target);
  return {
    freeBytes: Math.max(0, space.free),
    totalBytes: Math.max(0, space.total),
    usedBytes: Math.max(0, space.total - space.free),
  };
}

// Which saved conversation uses which model. One scan serves the whole list.
function buildModelUsageIndex() {
  const index = new Map();
  let conversations = [];
  try { conversations = listChatConversations(); } catch (_) { conversations = []; }
  for (const conversation of conversations) {
    const names = new Set();
    if (conversation.model) names.add(String(conversation.model));
    if (conversation.chatSettings?.model) names.add(String(conversation.chatSettings.model));
    for (const message of Array.isArray(conversation.messages) ? conversation.messages : []) {
      if (message?.model) names.add(String(message.model));
    }
    for (const filename of names) {
      if (!index.has(filename)) index.set(filename, []);
      index.get(filename).push({
        id: conversation.id,
        title: conversation.title || "Untitled conversation",
        lastUsedAt: Number(conversation.timestamp) || null,
      });
    }
  }
  for (const list of index.values()) list.sort((a, b) => (b.lastUsedAt || 0) - (a.lastUsedAt || 0));
  return index;
}

function modelUsageFor(filename) {
  return buildModelUsageIndex().get(String(filename || "")) || [];
}

const LLM_CONTEXT_CHOICES = [2048, 4096, 8192, 16384, 32768];
const ggufContextCache = new Map();

function getModelContextInfo(filePath) {
  try {
    const stats = fs.statSync(filePath);
    const key = `${filePath}:${stats.size}:${stats.mtimeMs}`;
    if (ggufContextCache.has(key)) return ggufContextCache.get(key);
    const info = readGgufContextLength(filePath) || { architecture: "", contextLength: null, maxContext: null };
    ggufContextCache.set(key, info);
    if (ggufContextCache.size > 200) {
      const first = ggufContextCache.keys().next().value;
      ggufContextCache.delete(first);
    }
    return info;
  } catch (_) {
    return { architecture: "", contextLength: null, maxContext: null };
  }
}

function validateRequestedContextSize(filePath, filename, requestedContextSize) {
  const requested = Number(requestedContextSize);
  if (!Number.isFinite(requested) || requested <= 0) return;
  const info = getModelContextInfo(filePath);
  if (!info.maxContext || requested <= info.maxContext) return;
  const err = new Error(
    `This model supports at most ${info.maxContext} tokens of context. ` +
    `${Math.round(requested)} tokens were requested. Choose ${info.maxContext} tokens or less.`
  );
  err.code = "CONTEXT_NOT_SUPPORTED";
  err.statusCode = 400;
  err.details = { model: filename, maxContext: info.maxContext, requestedContextSize: Math.round(requested) };
  throw err;
}

function getLlmModels() {
  try {
    const hardwareHash = modelHardwareHash();
    const usage = buildModelUsageIndex();
    const benchmarks = getPersistedLlmBenchmarks();
    return fs.readdirSync(LLM_MODELS)
      .filter((filename) => filename.toLowerCase().endsWith(".gguf"))
      .map((filename) => {
        const fullPath = path.join(LLM_MODELS, filename);
        const stats = fs.statSync(fullPath);
        const lower = filename.toLowerCase();
        const metrics = modelMetrics.summarizeModelMeasurements(benchmarks.results, {
          model: filename,
          hardwareHash,
        });
        const checksum = readExpectedChecksum(fullPath);
        const contextInfo = getModelContextInfo(fullPath);
        return {
          filename,
          name: filename,
          sizeBytes: stats.size,
          size: formatBytes(stats.size),
          sha256: checksum?.sha256 || "",
          maxContext: contextInfo.maxContext,
          contextLength: contextInfo.contextLength,
          architecture: contextInfo.architecture,
          memoryEstimates: LLM_CONTEXT_CHOICES.map((contextSize) => {
            const requiredBytes = memoryPreflight.estimateRequiredMemoryBytes(stats.size, contextSize);
            return { contextSize, requiredBytes, requiredLabel: memoryPreflight.formatMemory(requiredBytes) };
          }),
          addedAt: modelInventory.addedAtFromStats(stats, checksum?.verifiedAt),
          usedBy: usage.get(filename) || [],
          format: "GGUF",
          isProjector: lower.includes("mmproj"),
          measured: metrics ? {
            tokensPerSecond: metrics.tokensPerSecond,
            latestTokensPerSecond: metrics.latestTokensPerSecond,
            firstTokenMs: metrics.firstTokenMs,
            latestFirstTokenMs: metrics.latestFirstTokenMs,
            samples: metrics.samples,
            history: metrics.history,
            memoryBytes: metrics.latest.memoryBytes,
            backendMode: metrics.latest.backendMode || "",
            createdAt: metrics.latest.createdAt || null,
          } : null,
        };
      });
  } catch (err) {
    console.error("  [llm] Failed to list models:", err.message || err);
    return [];
  }
}

function findExistingFile(candidates) {
  return candidates.find((candidate) => candidate && fs.existsSync(candidate)) || "";
}

function getSpeechBackendCandidates() {
  if (osPlatform === "win32") {
    return [
      {
        key: "vulkan",
        label: "Vulkan GPU",
        mode: "whisper.cpp Vulkan GPU",
        cli: findExistingFile([SPEECH_BACKEND_PATHS.winVulkanCli, path.join(SPEECH_BACKEND_ROOT, "win", "vulkan", "main.exe")]),
        server: findExistingFile([SPEECH_BACKEND_PATHS.winVulkanServer, path.join(SPEECH_BACKEND_ROOT, "win", "vulkan", "server.exe")]),
        pathHint: path.join(SPEECH_BACKEND_ROOT, "win", "vulkan"),
      },
      {
        key: "cpu",
        label: "CPU",
        mode: "whisper.cpp CPU",
        cli: findExistingFile([SPEECH_BACKEND_PATHS.winCpuCli, SPEECH_BACKEND_PATHS.winCli, path.join(SPEECH_BACKEND_ROOT, "win", "cpu", "main.exe"), path.join(SPEECH_BACKEND_ROOT, "win", "main.exe")]),
        server: findExistingFile([SPEECH_BACKEND_PATHS.winCpuServer, SPEECH_BACKEND_PATHS.winServer, path.join(SPEECH_BACKEND_ROOT, "win", "cpu", "server.exe"), path.join(SPEECH_BACKEND_ROOT, "win", "server.exe")]),
        pathHint: path.join(SPEECH_BACKEND_ROOT, "win", "cpu"),
      },
    ];
  }
  if (osPlatform === "darwin") {
    return [
      {
        key: "metal",
        label: "Metal GPU",
        mode: "whisper.cpp Metal GPU",
        cli: findExistingFile([SPEECH_BACKEND_PATHS.macMetalCli, path.join(SPEECH_BACKEND_ROOT, "mac", "metal", "main")]),
        server: findExistingFile([SPEECH_BACKEND_PATHS.macMetalServer, path.join(SPEECH_BACKEND_ROOT, "mac", "metal", "server")]),
        pathHint: path.join(SPEECH_BACKEND_ROOT, "mac", "metal"),
      },
      {
        key: "cpu",
        label: "CPU",
        mode: "whisper.cpp CPU",
        cli: findExistingFile([SPEECH_BACKEND_PATHS.macCpuCli, SPEECH_BACKEND_PATHS.macCli, path.join(SPEECH_BACKEND_ROOT, "mac", "cpu", "main"), path.join(SPEECH_BACKEND_ROOT, "mac", "main")]),
        server: findExistingFile([SPEECH_BACKEND_PATHS.macCpuServer, SPEECH_BACKEND_PATHS.macServer, path.join(SPEECH_BACKEND_ROOT, "mac", "cpu", "server"), path.join(SPEECH_BACKEND_ROOT, "mac", "server")]),
        pathHint: path.join(SPEECH_BACKEND_ROOT, "mac", "cpu"),
      },
    ];
  }
  return [
    {
      key: "vulkan",
      label: "Vulkan GPU",
      mode: "whisper.cpp Vulkan GPU",
      cli: findExistingFile([SPEECH_BACKEND_PATHS.linuxVulkanCli, path.join(SPEECH_BACKEND_ROOT, "linux", "vulkan", "main")]),
      server: findExistingFile([SPEECH_BACKEND_PATHS.linuxVulkanServer, path.join(SPEECH_BACKEND_ROOT, "linux", "vulkan", "server")]),
      pathHint: path.join(SPEECH_BACKEND_ROOT, "linux", "vulkan"),
    },
    {
      key: "cpu",
      label: "CPU",
      mode: "whisper.cpp CPU",
      cli: findExistingFile([SPEECH_BACKEND_PATHS.linuxCpuCli, SPEECH_BACKEND_PATHS.linuxCli, path.join(SPEECH_BACKEND_ROOT, "linux", "cpu", "main"), path.join(SPEECH_BACKEND_ROOT, "linux", "main")]),
      server: findExistingFile([SPEECH_BACKEND_PATHS.linuxCpuServer, SPEECH_BACKEND_PATHS.linuxServer, path.join(SPEECH_BACKEND_ROOT, "linux", "cpu", "server"), path.join(SPEECH_BACKEND_ROOT, "linux", "server")]),
      pathHint: path.join(SPEECH_BACKEND_ROOT, "linux", "cpu"),
    },
  ];
}

function normalizeSpeechBackendPreference(value) {
  const raw = String(value || "auto").trim().toLowerCase();
  if (["auto", "cpu", "vulkan", "metal"].includes(raw)) return raw;
  return "auto";
}

function getSpeechBackend(preference = speechSettings.backendPreference) {
  const candidates = getSpeechBackendCandidates().map((candidate) => ({
    ...candidate,
    installed: Boolean(candidate.cli),
  }));
  const preferred = normalizeSpeechBackendPreference(preference);
  const selected = preferred === "auto"
    ? candidates.find((candidate) => candidate.installed) || candidates[candidates.length - 1]
    : candidates.find((candidate) => candidate.key === preferred) || candidates.find((candidate) => candidate.installed) || candidates[candidates.length - 1];
  return {
    ...(selected || { key: "cpu", label: "CPU", mode: "whisper.cpp CPU", cli: "", server: "" }),
    preference: preferred,
    candidates,
  };
}

function getSpeechModels() {
  const catalog = SPEECH_MODEL_CATALOG.map((model) => {
    const modelPath = path.join(SPEECH_MODELS, model.filename);
    const installed = fs.existsSync(modelPath);
    return {
      ...model,
      installed,
      sizeBytes: installed ? getPathSize(modelPath) : 0,
      addedAt: installed ? modelInventory.addedAtFromStats(fs.statSync(modelPath)) : "",
      localSize: installed ? formatBytes(getPathSize(modelPath)) : "",
      url: `https://huggingface.co/ggerganov/whisper.cpp/resolve/main/${model.filename}`,
    };
  });

  const known = new Set(catalog.map((model) => model.filename.toLowerCase()));
  let custom = [];
  try {
    custom = fs.readdirSync(SPEECH_MODELS)
      .filter((filename) => filename.toLowerCase().endsWith(".bin") && !known.has(filename.toLowerCase()))
      .map((filename) => {
        const sizeBytes = getPathSize(path.join(SPEECH_MODELS, filename));
        return {
          id: filename,
          name: filename,
          filename,
          size: formatBytes(sizeBytes),
          localSize: formatBytes(sizeBytes),
          sizeBytes,
          addedAt: modelInventory.addedAtFromStats(fs.statSync(path.join(SPEECH_MODELS, filename))),
          language: "Custom",
          installed: true,
          recommended: false,
          custom: true,
        };
      });
  } catch (_) {}
  return [...catalog, ...custom];
}

function resolveSpeechModel(value) {
  const raw = String(value || "").trim();
  const model = getSpeechModels().find((item) => item.id === raw || item.filename === raw) ||
    getSpeechModels().find((item) => item.installed);
  if (!model) throw new Error("Download or import a Whisper model first.");
  const modelPath = path.join(SPEECH_MODELS, path.basename(model.filename));
  if (!pathInside(modelPath, SPEECH_MODELS) || !fs.existsSync(modelPath)) {
    throw new Error(`Speech model is not installed: ${model.filename}`);
  }
  return { ...model, path: modelPath };
}

function getTtsManifestPath(filename) {
  const manifestPath = path.join(TTS_MODELS, path.basename(String(filename || "")));
  return pathInside(manifestPath, TTS_MODELS) ? manifestPath : "";
}

function readTtsManifest(filename) {
  const manifestPath = getTtsManifestPath(filename);
  if (!manifestPath || !fs.existsSync(manifestPath)) return null;
  try {
    return JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  } catch (_) {
    return null;
  }
}

function installTtsCatalogModel(modelIdOrFilename) {
  const raw = String(modelIdOrFilename || "").trim();
  const catalogModel = TTS_MODEL_CATALOG.find((model) => model.id === raw || model.filename === raw) || TTS_MODEL_CATALOG[0];
  if (!catalogModel) throw new Error("Unknown TTS model.");
  const manifestPath = getTtsManifestPath(catalogModel.filename);
  const manifest = {
    ...catalogModel,
    installed: true,
    createdAt: new Date().toISOString(),
    notes: "Kokoro model files are cached under app/tts-cache by kokoro-js on first generation.",
  };
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2), "utf8");
  return manifest;
}

function getTtsModels() {
  const catalog = TTS_MODEL_CATALOG.map((model) => {
    const manifest = readTtsManifest(model.filename);
    const installed = Boolean(manifest);
    const manifestPath = getTtsManifestPath(model.filename);
    const sizeBytes = installed ? getPathSize(manifestPath) : 0;
    return {
      ...model,
      ...(manifest || {}),
      installed,
      sizeBytes,
      localSize: installed ? formatBytes(sizeBytes) : "",
      url: `kokoro://install/${model.id}`,
    };
  });

  const known = new Set(catalog.map((model) => model.filename.toLowerCase()));
  let custom = [];
  try {
    custom = fs.readdirSync(TTS_MODELS)
      .filter((filename) => filename.toLowerCase().endsWith(".json") && !known.has(filename.toLowerCase()))
      .map((filename) => {
        const manifest = readTtsManifest(filename) || {};
        const sizeBytes = getPathSize(path.join(TTS_MODELS, filename));
        return {
          id: manifest.id || filename,
          name: manifest.name || filename,
          filename,
          modelId: manifest.modelId || "onnx-community/Kokoro-82M-v1.0-ONNX",
          dtype: manifest.dtype || "q8",
          format: manifest.format || "Kokoro ONNX",
          size: formatBytes(sizeBytes),
          localSize: formatBytes(sizeBytes),
          sizeBytes,
          installed: true,
          recommended: false,
          custom: true,
        };
      });
  } catch (_) {}
  return [...catalog, ...custom];
}

function resolveTtsModel(value) {
  const raw = String(value || "").trim();
  const model = getTtsModels().find((item) => item.id === raw || item.filename === raw) ||
    getTtsModels().find((item) => item.installed);
  if (!model) throw new Error("Download or import a Kokoro TTS model from Model Manager first.");
  const manifestPath = getTtsManifestPath(model.filename);
  if (!manifestPath || !fs.existsSync(manifestPath)) {
    throw new Error(`TTS model is not installed: ${model.filename}`);
  }
  return { ...model, path: manifestPath };
}

function getTtsRuntimeStatus() {
  const nodeModules = path.join(TTS_RUNTIME, "node_modules");
  const installed = fs.existsSync(path.join(nodeModules, "kokoro-js"));
  return {
    installed: installed && fs.existsSync(TTS_WORKER),
    worker: TTS_WORKER,
    runtime: TTS_RUNTIME,
    cache: TTS_CACHE,
    backendMode: "Kokoro ONNX",
  };
}

function runExclusiveTtsOperation(operation) {
  const run = ttsOperationQueue.catch(() => {}).then(operation);
  ttsOperationQueue = run.catch(() => {});
  return run;
}

async function startTts(settings = {}) {
  const runtime = getTtsRuntimeStatus();
  if (!runtime.installed) {
    throw new Error("Kokoro TTS runtime is not installed. Run scripts/setup/setup-tts for this platform.");
  }
  const model = resolveTtsModel(settings.model || ttsSettings.model);
  PORT_TTS = PREFERRED_TTS_PORT;
  ttsError = null;
  ttsReady = true;
  ttsSettings = {
    ...ttsSettings,
    model: model.filename,
    voice: settings.voice || ttsSettings.voice || "af_heart",
    speed: Math.max(0.5, Math.min(2, Number(settings.speed) || ttsSettings.speed || 1)),
    dtype: model.dtype || settings.dtype || ttsSettings.dtype || "q8",
    backendMode: runtime.backendMode,
  };
}

async function stopTts() {
  ttsReady = false;
  ttsError = null;
  ttsGenerationState = { active: false, phase: "", progress: 0, model: "", voice: "", output: "" };
}

function convertFloatWavToPcm16(buffer) {
  if (!isWaveBuffer(buffer)) return buffer;

  let offset = 12;
  let fmt = null;
  let data = null;

  while (offset + 8 <= buffer.length) {
    const id = buffer.toString("ascii", offset, offset + 4);
    const size = buffer.readUInt32LE(offset + 4);
    const start = offset + 8;
    const end = start + size;
    if (end > buffer.length) break;

    if (id === "fmt ") {
      fmt = {
        audioFormat: buffer.readUInt16LE(start),
        channels: buffer.readUInt16LE(start + 2),
        sampleRate: buffer.readUInt32LE(start + 4),
        bitsPerSample: buffer.readUInt16LE(start + 14),
      };
    } else if (id === "data") {
      data = { start, size };
    }

    offset = end + (size % 2);
  }

  if (!fmt || !data || fmt.audioFormat !== 3 || fmt.bitsPerSample !== 32 || fmt.channels < 1) {
    return buffer;
  }

  const samples = Math.floor(data.size / 4);
  const pcmDataSize = samples * 2;
  const output = Buffer.alloc(44 + pcmDataSize);
  output.write("RIFF", 0, "ascii");
  output.writeUInt32LE(36 + pcmDataSize, 4);
  output.write("WAVE", 8, "ascii");
  output.write("fmt ", 12, "ascii");
  output.writeUInt32LE(16, 16);
  output.writeUInt16LE(1, 20);
  output.writeUInt16LE(fmt.channels, 22);
  output.writeUInt32LE(fmt.sampleRate, 24);
  output.writeUInt32LE(fmt.sampleRate * fmt.channels * 2, 28);
  output.writeUInt16LE(fmt.channels * 2, 32);
  output.writeUInt16LE(16, 34);
  output.write("data", 36, "ascii");
  output.writeUInt32LE(pcmDataSize, 40);

  for (let i = 0; i < samples; i += 1) {
    const floatValue = buffer.readFloatLE(data.start + i * 4);
    const clamped = Math.max(-1, Math.min(1, Number.isFinite(floatValue) ? floatValue : 0));
    const intValue = clamped < 0 ? Math.round(clamped * 32768) : Math.round(clamped * 32767);
    output.writeInt16LE(intValue, 44 + i * 2);
  }

  return output;
}

function ensureBrowserCompatibleTtsWav(filePath) {
  try {
    const original = fs.readFileSync(filePath);
    const converted = convertFloatWavToPcm16(original);
    if (converted !== original) {
      fs.writeFileSync(filePath, converted);
    }
  } catch (_) {}
}

function saveTtsOutput(result) {
  const createdAt = new Date().toISOString();
  const stamp = createdAt.replace(/[:.]/g, "-");
  const base = `tts-${stamp}-${safeOutputName(result.voice || "voice")}`;
  const wavFilename = `${base}.wav`;
  const jsonFilename = `${base}.json`;
  const wavPath = path.join(TTS_OUTPUTS, wavFilename);
  const wavBuffer = convertFloatWavToPcm16(fs.readFileSync(result.wavPath));
  fs.writeFileSync(wavPath, wavBuffer);
  const metadata = {
    text: result.text || "",
    model: result.model,
    modelName: result.modelName,
    voice: result.voice,
    voiceName: result.voiceName,
    speed: result.speed,
    durationMs: result.durationMs,
    sampleRate: result.sampleRate || 24000,
    createdAt,
    audioFile: wavFilename,
    metadata: jsonFilename,
    displayName: result.displayName || `${result.voiceName || result.voice} - ${createdAt}`,
  };
  fs.writeFileSync(path.join(TTS_OUTPUTS, jsonFilename), JSON.stringify(metadata, null, 2), "utf8");
  return {
    ...metadata,
    filename: jsonFilename,
    url: `/tts-outputs/${encodeURIComponent(wavFilename)}`,
  };
}

function listTtsOutputs() {
  try {
    return fs.readdirSync(TTS_OUTPUTS)
      .filter((file) => file.toLowerCase().endsWith(".json"))
      .map((file) => {
        const filePath = path.join(TTS_OUTPUTS, file);
        try {
          const metadata = JSON.parse(fs.readFileSync(filePath, "utf8"));
          const stat = fs.statSync(filePath);
          if (metadata.audioFile) {
            const audioPath = path.join(TTS_OUTPUTS, path.basename(String(metadata.audioFile)));
            if (pathInside(audioPath, TTS_OUTPUTS) && fs.existsSync(audioPath)) {
              ensureBrowserCompatibleTtsWav(audioPath);
            }
          }
          return {
            ...metadata,
            filename: file,
            displayName: metadata.displayName || metadata.text?.slice(0, 48) || metadata.audioFile || file,
            sizeBytes: stat.size,
            size: formatBytes(stat.size),
            modifiedAt: stat.mtime.toISOString(),
            createdAt: metadata.createdAt || stat.mtime.toISOString(),
            url: metadata.audioFile ? `/tts-outputs/${encodeURIComponent(metadata.audioFile)}` : "",
          };
        } catch (_) {
          return null;
        }
      })
      .filter(Boolean)
      .sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")));
  } catch (_) {
    return [];
  }
}

function synthesizeTts(text, options = {}) {
  return new Promise((resolve, reject) => {
    const cleanedText = String(text || "").trim();
    if (!cleanedText) {
      reject(new Error("Enter text to synthesize."));
      return;
    }
    if (cleanedText.length > 5000) {
      reject(new Error("TTS text is too long. Limit is 5000 characters for V1."));
      return;
    }
    const runtime = getTtsRuntimeStatus();
    if (!runtime.installed) {
      reject(new Error("Kokoro TTS runtime is not installed."));
      return;
    }
    const model = resolveTtsModel(options.model || ttsSettings.model);
    const voice = String(options.voice || ttsSettings.voice || "af_heart");
    const voiceInfo = TTS_VOICES.find((item) => item.id === voice) || { id: voice, name: voice };
    const speed = Math.max(0.5, Math.min(2, Number(options.speed) || ttsSettings.speed || 1));
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    const tempWav = path.join(TTS_OUTPUTS, `.tts-${stamp}.wav`);
    const payload = {
      text: cleanedText,
      modelId: model.modelId || "onnx-community/Kokoro-82M-v1.0-ONNX",
      dtype: model.dtype || "q8",
      voice,
      speed,
      output: tempWav,
      cacheDir: TTS_CACHE,
    };

    ttsGenerationState = {
      active: true,
      phase: "Generating speech...",
      progress: -1,
      model: model.filename,
      voice,
      output: "",
    };

    const startedAt = Date.now();
    const proc = spawn(process.execPath, [TTS_WORKER], {
      cwd: ROOT,
      stdio: "pipe",
      windowsHide: true,
      env: {
        ...process.env,
        NODE_PATH: path.join(TTS_RUNTIME, "node_modules"),
        TTS_RUNTIME,
      },
    });
    let stdout = "";
    let stderr = "";
    proc.stdout.on("data", (data) => { stdout += data.toString(); });
    proc.stderr.on("data", (data) => {
      stderr += data.toString();
      process.stderr.write("  [tts] " + data.toString());
    });
    proc.on("error", (err) => {
      ttsGenerationState = { active: false, phase: "Failed", progress: 0, model: model.filename, voice, output: "" };
      reject(err);
    });
    proc.on("exit", (code) => {
      ttsGenerationState = { active: false, phase: code === 0 ? "Complete" : "Failed", progress: code === 0 ? 100 : 0, model: model.filename, voice, output: "" };
      if (code !== 0) {
        try { fs.unlinkSync(tempWav); } catch (_) {}
        const message = (stderr || stdout || `Kokoro TTS exited with code ${code}`).trim().slice(-1400);
        ttsError = message;
        reject(new Error(message));
        return;
      }
      try {
        const workerResult = JSON.parse(stdout.trim() || "{}");
        if (!workerResult.ok || !fs.existsSync(tempWav)) {
          throw new Error(workerResult.error || "Kokoro TTS did not produce a WAV file.");
        }
        const saved = saveTtsOutput({
          text: cleanedText,
          model: model.filename,
          modelName: model.name,
          voice,
          voiceName: voiceInfo.name,
          speed,
          durationMs: Date.now() - startedAt,
          sampleRate: workerResult.sampleRate || 24000,
          wavPath: tempWav,
          displayName: `${voiceInfo.name || voice} - ${cleanedText.slice(0, 40)}`,
        });
        try { fs.unlinkSync(tempWav); } catch (_) {}
        ttsError = null;
        resolve(saved);
      } catch (err) {
        try { fs.unlinkSync(tempWav); } catch (_) {}
        ttsError = err.message || String(err);
        reject(err);
      }
    });
    proc.stdin.end(JSON.stringify(payload));
  });
}

function runExclusiveSpeechOperation(operation) {
  const run = speechOperationQueue.catch(() => {}).then(operation);
  speechOperationQueue = run.catch(() => {});
  return run;
}

async function startSpeech(settings = {}) {
  const backendPreference = normalizeSpeechBackendPreference(settings.backendPreference || speechSettings.backendPreference);
  const backend = getSpeechBackend(backendPreference);
  if (!backend.cli) {
    throw new Error(`${backend.label || "Selected"} whisper.cpp backend is not installed. Run setup or copy a compatible binary to ${backend.pathHint || "app/speech-backend"}.`);
  }
  const model = resolveSpeechModel(settings.model);
  PORT_SPEECH = await findAvailableSpeechPort();
  speechError = null;
  speechReady = true;
  speechSettings = {
    ...speechSettings,
    model: model.filename,
    language: settings.language || speechSettings.language || "auto",
    threads: Math.max(1, Math.min(32, Number(settings.threads) || speechSettings.threads || 4)),
    backendPreference,
    backendBinary: path.basename(backend.cli),
    backendMode: backend.mode,
  };
}

async function stopSpeech() {
  speechReady = false;
  speechError = null;
  speechTranscriptionState = { active: false, phase: "", progress: 0, model: "", filename: "" };
}

function readBinaryBody(req, limitBytes = 250 * 1024 * 1024, label = "Audio file") {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let bytes = 0;
    req.on("data", (chunk) => {
      bytes += chunk.length;
      if (bytes > limitBytes) {
        reject(new Error(`${label} is too large. Limit is ${Math.round(limitBytes / (1024 * 1024))} MB.`));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

const MAX_PDF_ATTACHMENT_BYTES = 10 * 1024 * 1024;

function isWaveBuffer(buffer) {
  return buffer?.length > 44 &&
    buffer.toString("ascii", 0, 4) === "RIFF" &&
    buffer.toString("ascii", 8, 12) === "WAVE";
}

function saveTranscript(result) {
  const createdAt = new Date().toISOString();
  const stamp = createdAt.replace(/[:.]/g, "-");
  const base = `transcript-${stamp}-${safeOutputName(result.sourceFilename || "audio")}`;
  const textFilename = `${base}.txt`;
  const jsonFilename = `${base}.json`;
  fs.writeFileSync(path.join(TRANSCRIPTIONS, textFilename), result.text || "", "utf8");
  const metadata = {
    ...result,
    createdAt,
    textFile: textFilename,
    metadata: jsonFilename,
  };
  fs.writeFileSync(path.join(TRANSCRIPTIONS, jsonFilename), JSON.stringify(metadata, null, 2), "utf8");
  return metadata;
}

function listTranscriptions() {
  try {
    return fs.readdirSync(TRANSCRIPTIONS)
      .filter((file) => file.toLowerCase().endsWith(".json"))
      .map((file) => {
        const filePath = path.join(TRANSCRIPTIONS, file);
        try {
          const metadata = JSON.parse(fs.readFileSync(filePath, "utf8"));
          const stat = fs.statSync(filePath);
          return {
            ...metadata,
            filename: file,
            displayName: metadata.sourceFilename || metadata.textFile || file,
            sizeBytes: stat.size,
            size: formatBytes(stat.size),
            modifiedAt: stat.mtime.toISOString(),
            createdAt: metadata.createdAt || stat.mtime.toISOString(),
            url: `/transcriptions/${encodeURIComponent(file)}`,
            textUrl: metadata.textFile ? `/transcriptions/${encodeURIComponent(metadata.textFile)}` : "",
          };
        } catch (_) {
          return null;
        }
      })
      .filter(Boolean)
      .sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")));
  } catch (_) {
    return [];
  }
}

function transcribeWavBuffer(buffer, options = {}) {
  return new Promise((resolve, reject) => {
    if (!isWaveBuffer(buffer)) {
      reject(new Error("Speech transcription currently accepts WAV audio only."));
      return;
    }
    const backendPreference = normalizeSpeechBackendPreference(options.backendPreference || speechSettings.backendPreference);
    const backend = getSpeechBackend(backendPreference);
    if (!backend.cli) {
      reject(new Error(`${backend.label || "Selected"} whisper.cpp CLI backend is not installed.`));
      return;
    }
    const model = resolveSpeechModel(options.model || speechSettings.model);
    const language = String(options.language || speechSettings.language || "auto");
    const sourceFilename = safeOutputName(options.filename || "recording.wav") || "recording.wav";
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    const tempBase = path.join(TRANSCRIPTIONS, `.speech-${stamp}-${sourceFilename.replace(/\.[^.]+$/, "")}`);
    const wavPath = `${tempBase}.wav`;
    const outBase = `${tempBase}-out`;
    fs.writeFileSync(wavPath, buffer);

    speechTranscriptionState = {
      active: true,
      phase: "Transcribing audio...",
      progress: -1,
      model: model.filename,
      filename: sourceFilename,
    };

    const args = [
      "-m", model.path,
      "-f", wavPath,
      "-otxt",
      "-oj",
      "-of", outBase,
      "-t", String(Math.max(1, Math.min(32, Number(options.threads) || speechSettings.threads || 4))),
    ];
    if (language && language !== "auto") {
      args.push("-l", language);
    } else {
      args.push("-l", "auto");
    }
    if (options.translate) {
      args.push("-tr");
    }

    const startedAt = Date.now();
    console.log("  [speech] Starting:", backend.cli, args.join(" "));
    const proc = spawn(backend.cli, args, {
      stdio: "pipe",
      windowsHide: true,
      env: {
        ...process.env,
        ...(osPlatform === "win32" ? { PATH: path.dirname(backend.cli) + (process.env.PATH ? `;${process.env.PATH}` : "") } : {}),
        ...(osPlatform === "linux" ? { LD_LIBRARY_PATH: path.dirname(backend.cli) + (process.env.LD_LIBRARY_PATH ? `:${process.env.LD_LIBRARY_PATH}` : "") } : {}),
        ...(osPlatform === "darwin" ? { DYLD_LIBRARY_PATH: path.dirname(backend.cli) + (process.env.DYLD_LIBRARY_PATH ? `:${process.env.DYLD_LIBRARY_PATH}` : "") } : {}),
      },
    });
    let stdout = "";
    let stderr = "";
    proc.stdout.on("data", (data) => {
      stdout += data.toString();
      process.stdout.write("  [speech] " + data.toString());
    });
    proc.stderr.on("data", (data) => {
      stderr += data.toString();
      process.stderr.write("  [speech-err] " + data.toString());
    });
    proc.on("exit", (code) => {
      try { fs.unlinkSync(wavPath); } catch (_) {}
      speechTranscriptionState = { active: false, phase: code === 0 ? "Complete" : "Failed", progress: code === 0 ? 100 : 0, model: model.filename, filename: sourceFilename };
      if (code !== 0) {
        const message = (stderr || stdout || `whisper.cpp exited with code ${code}`).trim().slice(-1200);
        speechError = message;
        reject(new Error(message));
        return;
      }
      const txtPath = `${outBase}.txt`;
      const jsonPath = `${outBase}.json`;
      const text = fs.existsSync(txtPath) ? fs.readFileSync(txtPath, "utf8").trim() : stdout.trim();
      let raw = null;
      try {
        raw = fs.existsSync(jsonPath) ? JSON.parse(fs.readFileSync(jsonPath, "utf8")) : null;
      } catch (_) {}
      try { fs.unlinkSync(txtPath); } catch (_) {}
      try { fs.unlinkSync(jsonPath); } catch (_) {}
      const saved = saveTranscript({
        text,
        model: model.filename,
        modelName: model.name,
        language,
        backend: backend.key,
        backendMode: backend.mode,
        sourceFilename,
        durationMs: Date.now() - startedAt,
        raw,
      });
      speechError = null;
      resolve(saved);
    });
  });
}

function pingLlmReady(expectedModel = "", port = PORT_LLM) {
  return new Promise((resolve) => {
    const req = http.get(`http://127.0.0.1:${port}/v1/models`, (res) => {
      let body = "";
      res.setEncoding("utf8");
      res.on("data", (chunk) => { body += chunk; });
      res.on("end", () => {
        if (res.statusCode < 200 || res.statusCode >= 500) {
          resolve(false);
          return;
        }
        if (!expectedModel) {
          resolve(true);
          return;
        }
        try {
          const parsed = JSON.parse(body || "{}");
          const servedIds = Array.isArray(parsed.data)
            ? parsed.data.map((item) => String(item.id || item.model || ""))
            : [];
          const expectedBase = path.basename(expectedModel).toLowerCase();
          resolve(servedIds.some((id) => {
            const lower = id.toLowerCase();
            return lower === expectedBase || lower.includes(expectedBase);
          }));
        } catch (_) {
          resolve(false);
        }
      });
    });
    req.setTimeout(1000, () => {
      req.destroy();
      resolve(false);
    });
    req.on("error", () => resolve(false));
  });
}

async function waitForLlmReady(maxAttempts = 240, expectedProc = llmProc, expectedModel = "") {
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    if (!expectedProc || llmProc !== expectedProc) throw new Error(llmError || "llama.cpp exited during startup.");
    if (await pingLlmReady(expectedModel)) {
      llmReady = true;
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`llama.cpp did not become ready within ${Math.round(maxAttempts / 120)} minutes.`);
}

function waitForChildExit(proc, timeoutMs) {
  return new Promise((resolve) => {
    if (!proc || proc.exitCode !== null || proc.signalCode !== null) {
      resolve(true);
      return;
    }
    let done = false;
    const finish = (exited) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      proc.off("exit", onExit);
      resolve(exited);
    };
    const onExit = () => finish(true);
    const timer = setTimeout(() => finish(false), timeoutMs);
    proc.once("exit", onExit);
  });
}

async function killLlm() {
  llmReady = false;
  llmCrashed = false;
  llmSettings.supportsVision = false;
  llmSettings.visionMode = "none";
  llmSettings.visionStatus = "Projector not loaded";
  llmSettings.mmproj = null;
  if (!llmProc) {
    await waitForPortAvailable(PORT_LLM, 1500);
    return;
  }

  const proc = llmProc;
  const procPort = PORT_LLM;
  llmProc = null;

  try { proc.kill("SIGTERM"); } catch (_) {}
  const exitedAfterTerm = await waitForChildExit(proc, 2500);
  if (!exitedAfterTerm) {
    try { proc.kill("SIGKILL"); } catch (_) {}
    await waitForChildExit(proc, 2500);
  }

  const released = await waitForPortAvailable(procPort, 5000);
  if (!released) {
    console.warn(`  [llm] Port ${procPort} is still busy after stopping llama.cpp.`);
  }
}

function getSetupPaths() {
  const appDir = path.join(ROOT, "app");
  if (osPlatform === "win32") {
    return {
      node: path.join(appDir, "tools", "node-win", "node.exe"),
      npm: path.join(appDir, "tools", "node-win", "npm.cmd"),
      distIndex: path.join(DIST, "index.html"),
      cudaBackend: BACKEND_PATHS.cuda,
      vulkanBackend: BACKEND_PATHS.vulkan,
      cpuBackend: BACKEND_PATHS.cpu,
      models: MODELS,
      outputs: OUTPUTS,
      chatHistory: CHAT_HISTORY,
      transcriptions: TRANSCRIPTIONS,
      ttsOutputs: TTS_OUTPUTS,
    };
  } else if (osPlatform === "darwin") {
    return {
      node: path.join(appDir, "tools", "node-mac", "bin", "node"),
      npm: path.join(appDir, "tools", "node-mac", "bin", "npm"),
      distIndex: path.join(DIST, "index.html"),
      macBackend: BACKEND_PATHS.mac,
      models: MODELS,
      outputs: OUTPUTS,
      chatHistory: CHAT_HISTORY,
      transcriptions: TRANSCRIPTIONS,
      ttsOutputs: TTS_OUTPUTS,
    };
  } else {
    // Linux / WSL
    return {
      node: path.join(appDir, "tools", "node-linux", "bin", "node"),
      npm: path.join(appDir, "tools", "node-linux", "bin", "npm"),
      distIndex: path.join(DIST, "index.html"),
      linuxCpuBackend: BACKEND_PATHS.linuxCpu,
      linuxVulkanBackend: BACKEND_PATHS.linuxVulkan,
      linuxRocmBackend: BACKEND_PATHS.linuxRocm,
      models: MODELS,
      outputs: OUTPUTS,
      chatHistory: CHAT_HISTORY,
      transcriptions: TRANSCRIPTIONS,
      ttsOutputs: TTS_OUTPUTS,
    };
  }
}

async function getHealth() {
  const paths = getSetupPaths();
  const checks = [
    getPathInfo("Portable Node.js", paths.node),
    getPathInfo("Portable npm", paths.npm),
    getPathInfo("Frontend build", paths.distIndex),
    getDirInfo("Models folder", paths.models),
    getDirInfo("Outputs folder", paths.outputs),
    getDirInfo("Chat history folder", paths.chatHistory),
    getDirInfo("Transcriptions folder", paths.transcriptions),
    getDirInfo("TTS outputs folder", paths.ttsOutputs),
  ];

  if (osPlatform === "win32") {
    checks.push(getPathInfo("CUDA backend", paths.cudaBackend));
    checks.push(getPathInfo("Vulkan backend", paths.vulkanBackend));
    checks.push(getPathInfo("CPU backend", paths.cpuBackend));
  } else if (osPlatform === "darwin") {
    checks.push(getPathInfo("Mac backend", paths.macBackend));
  } else {
    checks.push(getPathInfo("Linux CPU backend", paths.linuxCpuBackend));
    checks.push(getPathInfo("Linux Vulkan backend", paths.linuxVulkanBackend));
    checks.push(getPathInfo("Linux ROCm backend", paths.linuxRocmBackend));
  }

  let backendInstalled = false;
  if (osPlatform === "win32") {
    backendInstalled = checks.find((check) => check.label === "CUDA backend")?.exists ||
      checks.find((check) => check.label === "Vulkan backend")?.exists ||
      checks.find((check) => check.label === "CPU backend")?.exists;
  } else if (osPlatform === "darwin") {
    backendInstalled = checks.find((check) => check.label === "Mac backend")?.exists;
  } else {
    backendInstalled =
      checks.find((check) => check.label === "Linux CPU backend")?.exists ||
      checks.find((check) => check.label === "Linux CPU backend")?.exists ||
      checks.find((check) => check.label === "Linux Vulkan backend")?.exists ||
      checks.find((check) => check.label === "Linux ROCm backend")?.exists;
  }

  const criticalOk = checks
    .filter((check) => !["CUDA backend", "Vulkan backend", "CPU backend", "Linux CPU backend", "Linux Vulkan backend", "Linux ROCm backend", "Mac backend"].includes(check.label))
    .every((check) => check.ok) && backendInstalled;

  const ports = {
    frontend: { ...(await checkPort(PORT_FRONTEND)), expectedInUse: true },
    backend: { ...(await checkPort(PORT_BACKEND)), expectedInUse: backendProc !== null || openvinoProc !== null },
  };
  ports.frontend.ok = !ports.frontend.available;
  ports.backend.preferred = PREFERRED_BACKEND_PORT;
  ports.backend.selected = PORT_BACKEND;
  ports.backend.ok = true;

  const issues = checks
    .filter((check) => !check.ok && !["CUDA backend", "Vulkan backend", "CPU backend", "Linux CPU backend", "Linux Vulkan backend", "Linux ROCm backend", "Mac backend"].includes(check.label))
    .map((check) => `${check.label} is missing or not writable.`);
  if (!backendInstalled) {
    issues.push(`No ${osPlatform === "win32" ? "Windows" : osPlatform === "darwin" ? "macOS" : "Linux"} backend binary is installed.`);
  }
  return {
    ok: criticalOk && ports.backend.ok,
    build: SERVER_BUILD,
    root: ROOT,
    platform: osPlatform,
    checks,
    ports,
    backend: {
      ready: backendReady || openvinoReady,
      running: backendProc !== null || openvinoProc !== null,
      error: backendError,
      settings: currentSettings,
      options: getBackendOptions(),
    },
    models: {
      count: fs.existsSync(MODELS) ? fs.readdirSync(MODELS).filter(isModelFile).length : 0,
      totalBytes: getPathSize(MODELS),
      totalSize: formatBytes(getPathSize(MODELS)),
    },
    outputs: {
      count: fs.existsSync(OUTPUTS) ? fs.readdirSync(OUTPUTS).filter((file) => file.toLowerCase().endsWith(".json")).length : 0,
      totalBytes: getPathSize(OUTPUTS),
      totalSize: formatBytes(getPathSize(OUTPUTS)),
    },
    chat: {
      count: fs.existsSync(CHAT_HISTORY) ? fs.readdirSync(CHAT_HISTORY).filter((file) => file.toLowerCase().endsWith(".json")).length : 0,
      totalBytes: getPathSize(CHAT_HISTORY),
      totalSize: formatBytes(getPathSize(CHAT_HISTORY)),
    },
    speech: {
      transcriptions: fs.existsSync(TRANSCRIPTIONS) ? fs.readdirSync(TRANSCRIPTIONS).filter((file) => file.toLowerCase().endsWith(".json")).length : 0,
      totalBytes: getPathSize(TRANSCRIPTIONS),
      totalSize: formatBytes(getPathSize(TRANSCRIPTIONS)),
    },
    tts: {
      models: fs.existsSync(TTS_MODELS) ? fs.readdirSync(TTS_MODELS).filter((file) => file.toLowerCase().endsWith(".json")).length : 0,
      outputs: fs.existsSync(TTS_OUTPUTS) ? fs.readdirSync(TTS_OUTPUTS).filter((file) => file.toLowerCase().endsWith(".json")).length : 0,
      runtimeInstalled: getTtsRuntimeStatus().installed,
      totalBytes: getPathSize(TTS_MODELS) + getPathSize(TTS_OUTPUTS) + getPathSize(TTS_CACHE),
      totalSize: formatBytes(getPathSize(TTS_MODELS) + getPathSize(TTS_OUTPUTS) + getPathSize(TTS_CACHE)),
    },
    issues,
  };
}

function addCleanupCandidate(candidates, id, targetPath, reason, options = {}) {
  if (!fs.existsSync(targetPath)) return;
  if (!options.allowUserData && (
    pathInside(targetPath, MODELS) ||
    pathInside(targetPath, OUTPUTS) ||
    pathInside(targetPath, CHAT_HISTORY) ||
    pathInside(targetPath, TRANSCRIPTIONS) ||
    pathInside(targetPath, TTS_MODELS) ||
    pathInside(targetPath, TTS_OUTPUTS)
  )) return;
  const sizeBytes = getPathSize(targetPath);
  candidates.push({
    id,
    path: targetPath,
    name: path.basename(targetPath),
    reason,
    sizeBytes,
    size: formatBytes(sizeBytes),
  });
}

async function buildInstallationReport() {
  const preferred = PREFERRED_LLM_PORT;
  const probe = await probeLocalPort(preferred);
  const usedByStudio = Boolean(llmProc) && Number(PORT_LLM) === Number(preferred);
  return checkInstallation({
    root: ROOT,
    port: { port: preferred, free: probe.free, usedByStudio, error: probe.error },
  });
}

function getCleanupCandidates() {
  const candidates = [];
  const toolsDir = path.join(ROOT, "app", "tools");
  const frontendDir = path.join(ROOT, "app", "frontend");
  addCleanupCandidate(candidates, "scratch-invalid", path.join(ROOT, "scratch_invalid.txt"), "Scratch/debug file.");
  addCleanupCandidate(candidates, "vite-cache", path.join(frontendDir, "node_modules", ".vite"), "Vite dependency cache; it can be regenerated.");

  if (fs.existsSync(toolsDir)) {
    for (const item of fs.readdirSync(toolsDir)) {
      const itemPath = path.join(toolsDir, item);
      if (item.toLowerCase().endsWith(".zip")) {
        addCleanupCandidate(candidates, `setup-zip-${item}`, itemPath, "Setup download archive.");
      } else if (/^sd-.+-temp$/i.test(item)) {
        addCleanupCandidate(candidates, `setup-temp-${item}`, itemPath, "Temporary backend extraction folder.");
      }
    }
  }

  if (fs.existsSync(MODELS)) {
    for (const item of fs.readdirSync(MODELS)) {
      if (item.toLowerCase().endsWith(".part") || item.toLowerCase().endsWith(".tmp")) {
        addCleanupCandidate(candidates, `partial-model-${item}`, path.join(MODELS, item), "Incomplete model download/import file.", { allowUserData: true });
      }
    }
  }

  return candidates.sort((a, b) => b.sizeBytes - a.sizeBytes);
}

function cleanupSelected(ids = []) {
  const allowed = new Map(getCleanupCandidates().map((candidate) => [candidate.id, candidate]));
  const deleted = [];
  for (const id of ids) {
    const candidate = allowed.get(id);
    if (!candidate) continue;
    if (!fs.existsSync(candidate.path)) continue;
    const stat = fs.statSync(candidate.path);
    if (stat.isDirectory()) {
      fs.rmSync(candidate.path, { recursive: true, force: true });
    } else {
      fs.unlinkSync(candidate.path);
    }
    deleted.push(candidate);
  }
  return deleted;
}

function hasNvidiaGpu() {
  const info = getGpuInfo().name.toLowerCase();
  if (info.includes("nvidia")) return true;
  try {
    execSync("nvidia-smi", { stdio: "ignore" });
    return true;
  } catch (_) {
    return false;
  }
}

function hasAmdGpu() {
  const info = getGpuInfo().name.toLowerCase();
  return info.includes("amd") || info.includes("advanced micro devices") || info.includes("radeon");
}

// Detect whether we are running inside WSL2 (Windows Subsystem for Linux).
// WSL2's GPU paravirtualization (GPU-PV) only exposes a D3D12/DirectX interface
// to Linux. Vulkan hardware passthrough is only supported for NVIDIA (via CUDA).
// Intel Arc and AMD GPUs in WSL2 fall back to llvmpipe (CPU software rendering).
function isRunningInWSL() {
  if (osPlatform !== "linux") return false;
  try {
    const procVersion = fs.readFileSync("/proc/version", "utf8").toLowerCase();
    return procVersion.includes("microsoft") || procVersion.includes("wsl");
  } catch (_) {
    return false;
  }
}

function getVulkanUnavailableReason() {
  if (osPlatform === "win32" && !hasVulkanRuntime()) {
    return "The Vulkan runtime (vulkan-1.dll) is missing. Install or update your GPU vendor driver with Vulkan support, then run setup again so the Vulkan backend folder is repaired.";
  }
  if (osPlatform === "linux" && isRunningInWSL()) {
    const gpuName = getGpuInfo().name;
    const lowerGpu = gpuName.toLowerCase();
    if (lowerGpu.includes("intel") || lowerGpu.includes("arc")) {
      return `Vulkan GPU is not available in WSL2 for Intel ${gpuName}. WSL2's GPU paravirtualization only exposes a DirectX interface — Intel Arc Vulkan requires running natively on Windows.`;
    }
    return "Vulkan GPU is not available in WSL2. WSL2's GPU paravirtualization does not support hardware Vulkan for this GPU. Run natively on Windows or Linux for GPU acceleration.";
  }
  return "Installed, but this binary did not register a Vulkan backend on this machine.";
}

let cachedCoreMLPythonPath = null;
let cachedCoreMLAvailable = null;

function getCoreMLPythonPath() {
  if (cachedCoreMLAvailable !== null) {
    return cachedCoreMLPythonPath;
  }

  if (osPlatform !== "darwin") {
    cachedCoreMLAvailable = false;
    cachedCoreMLPythonPath = null;
    return null;
  }

  // 1. Check environment variable COREML_PYTHON
  if (process.env.COREML_PYTHON && fs.existsSync(process.env.COREML_PYTHON)) {
    cachedCoreMLPythonPath = process.env.COREML_PYTHON;
    cachedCoreMLAvailable = true;
    return cachedCoreMLPythonPath;
  }

  // 2. Check local/in-project venvs
  const localPaths = [
    path.join(ROOT, "app", "backend", "mac", "coreml_venv", "bin", "python"),
    path.join(ROOT, "app", "backend", "mac", "venv", "bin", "python"),
    path.join(ROOT, "venv", "bin", "python"),
  ];

  for (const p of localPaths) {
    if (fs.existsSync(p)) {
      cachedCoreMLPythonPath = p;
      cachedCoreMLAvailable = true;
      return p;
    }
  }

  // 3. Check dynamically in home directory (as fallback to user's setup)
  const homeDir = os.homedir();
  const homePaths = [
    path.join(homeDir, "workspace", "coreml_conversion", "venv", "bin", "python"),
    path.join(homeDir, "ml-stable-diffusion", "venv", "bin", "python"),
  ];

  for (const p of homePaths) {
    if (fs.existsSync(p)) {
      cachedCoreMLPythonPath = p;
      cachedCoreMLAvailable = true;
      return p;
    }
  }

  // 4. Fallback: Probe system python3 if it has required imports
  try {
    const probeResult = spawnSync("python3", [
      "-c",
      "import python_coreml_stable_diffusion, diffusers, transformers"
    ], { timeout: 2000 });
    
    if (probeResult.status === 0) {
      // Find absolute path of python3
      const whichResult = spawnSync("which", ["python3"], { encoding: "utf8" });
      const python3Path = whichResult.stdout ? whichResult.stdout.trim() : "python3";
      cachedCoreMLPythonPath = python3Path;
      cachedCoreMLAvailable = true;
      return python3Path;
    }
  } catch (err) {
    // python3 not in path or crashed
  }

  cachedCoreMLAvailable = false;
  cachedCoreMLPythonPath = null;
  return null;
}

function getCoreMLNpuInfo() {
  const isAppleSilicon = osPlatform === "darwin" && os.arch() === "arm64";
  if (!isAppleSilicon) {
    return { supported: false, reason: "Apple Silicon ANE (NPU) is only available on Apple Silicon macOS devices." };
  }

  const pythonPath = getCoreMLPythonPath();
  if (!pythonPath) {
    return {
      supported: true,
      ready: false,
      reason: "CoreML Python environment is not set up. Run scripts/setup/setup-coreml-npu.sh first.",
    };
  }

  return {
    supported: true,
    ready: true,
    python: pythonPath,
  };
}

function getBackendOptions() {
  if (cachedBackendOptions) return cachedBackendOptions;

  const cudaInstalled = (osPlatform === "win32" && fs.existsSync(BACKEND_PATHS.cuda)) ||
                        (osPlatform === "linux" && fs.existsSync(BACKEND_PATHS.linuxCuda));
  const cudaAvailable = cudaInstalled && hasNvidiaGpu() && backendAccepts(
    osPlatform === "win32" ? BACKEND_PATHS.cuda : BACKEND_PATHS.linuxCuda,
    "cuda"
  );
  const vulkanInstalled = (osPlatform === "win32" && fs.existsSync(BACKEND_PATHS.vulkan)) ||
                          (osPlatform === "linux" && fs.existsSync(BACKEND_PATHS.linuxVulkan));
  const vulkanRuntimeAvailable = osPlatform !== "win32" || hasVulkanRuntime();
  const vulkanAvailable = vulkanInstalled && vulkanRuntimeAvailable && backendAccepts(
    osPlatform === "win32" ? BACKEND_PATHS.vulkan : BACKEND_PATHS.linuxVulkan,
    "vulkan"
  );
  const rocmInstalled = osPlatform === "linux" && fs.existsSync(BACKEND_PATHS.linuxRocm);
  const rocmAvailable = rocmInstalled && hasAmdGpu() && backendAccepts(BACKEND_PATHS.linuxRocm, "rocm");
  const cpuInstalled = (osPlatform === "linux" && fs.existsSync(BACKEND_PATHS.linuxCpu)) ||
                        (osPlatform === "win32" && fs.existsSync(BACKEND_PATHS.cpu));
  const metalInstalled = osPlatform === "darwin" && fs.existsSync(BACKEND_PATHS.mac);
  const metalAvailable = metalInstalled;
  const coremlNpu = getCoreMLNpuInfo();
  const openvinoNpu = getOpenVinoNpuInfo();
  const openvinoModels = getOpenVinoModelInfo();
  const openvinoNpuAvailable = openvinoNpu.supported && openvinoModels.some((model) => model.installed);

  const options = [];
  if (cpuInstalled) options.push({ id: "cpu", label: "CPU", available: true });
  if (metalAvailable) options.push({ id: "metal", label: "Metal GPU", available: true });
  if (coremlNpu.supported && coremlNpu.ready) options.push({ id: "apple-npu", label: "Apple Neural Engine (NPU)", available: true });
  if (vulkanAvailable) options.push({ id: "vulkan", label: "Vulkan GPU", available: true });
  if (rocmAvailable) options.push({ id: "rocm", label: "ROCm GPU (AMD)", available: true });
  if (cudaAvailable) options.push({ id: "cuda", label: "CUDA GPU", available: true });
  if (openvinoNpuAvailable) options.push({ id: "openvino-npu", label: "NPU (OpenVINO)", available: true });

  const unavailable = [];
  if (vulkanInstalled && !vulkanAvailable) {
    unavailable.push({ id: "vulkan", label: "Vulkan GPU", reason: getVulkanUnavailableReason() });
  }
  if (cudaInstalled && !cudaAvailable) {
    unavailable.push({ id: "cuda", label: "CUDA GPU", reason: "Installed, but CUDA backend validation failed." });
  }
  if (rocmInstalled && !rocmAvailable) {
    unavailable.push({ id: "rocm", label: "ROCm GPU (AMD)", reason: "Installed, but ROCm backend validation failed." });
  }
  if (metalInstalled && !metalAvailable) {
    unavailable.push({ id: "metal", label: "Metal GPU", reason: "Installed, but Metal backend validation failed." });
  }
  if (coremlNpu.supported && !coremlNpu.ready) {
    unavailable.push({ id: "apple-npu", label: "Apple Neural Engine (NPU)", reason: coremlNpu.reason });
  }
  if (!cpuInstalled && (osPlatform === "win32" || osPlatform === "linux")) {
    unavailable.push({
      id: "cpu",
      label: "CPU",
      reason: osPlatform === "win32"
        ? "Windows CPU backend is not installed. Run scripts/setup/setup.ps1 to install app/backend/win/cpu."
        : "Linux CPU backend is not installed. Run setup again to install app/backend/linux/cpu.",
    });
  }
  if (openvinoNpu.supported && !openvinoNpuAvailable) {
    unavailable.push({ id: "openvino-npu", label: "NPU (OpenVINO)", reason: "Runtime is ready, but no OpenVINO NPU model is downloaded." });
  } else if (!openvinoNpu.supported && hasNpuHardware() && (osPlatform === "win32" || osPlatform === "linux")) {
    unavailable.push({ id: "openvino-npu", label: "NPU (OpenVINO)", reason: openvinoNpu.reason });
  }

  let defaultBackend = "cpu";
  if (coremlNpu.supported && coremlNpu.ready) {
    defaultBackend = "apple-npu";
  } else if (metalAvailable) {
    defaultBackend = "metal";
  } else if (cudaAvailable) {
    const gpuName = String(getGpuInfo().name).toLowerCase();
    const isGtxCard = gpuName.includes("gtx");
    if (isGtxCard && vulkanAvailable) {
      defaultBackend = "vulkan"; // Default to Vulkan for GTX cards because of lack of Tensor Cores
    } else {
      defaultBackend = "cuda";
    }
  } else if (rocmAvailable) {
    defaultBackend = "rocm";
  } else if (vulkanAvailable) {
    defaultBackend = "vulkan";
  }

  cachedBackendOptions = {
    options,
    unavailable,
    cudaAvailable,
    vulkanAvailable,
    rocmAvailable,
    metalAvailable,
    openvinoNpuAvailable,
    openvinoNpu,
    openvinoModels,
    coremlNpu,
    defaultBackendType: defaultBackend,
  };
  return cachedBackendOptions;
}

function backendAccepts(binaryPath, backendName) {
  if (!binaryPath || !fs.existsSync(binaryPath)) return false;
  try {
    const cliBackendName = backendName;
    let probeArgs = [
      "--backend", cliBackendName,
      "--params-backend", cliBackendName,
      "--model", path.join(MODELS, "__backend_probe_missing__.safetensors"),
      "--listen-port", "18082",
    ];
    if (cliBackendName === "metal") {
      probeArgs = [
        "--model", path.join(MODELS, "__backend_probe_missing__.safetensors"),
        "--listen-port", "18082",
      ];
    }
    const spawnEnv = { ...process.env };
    if (osPlatform === "linux") {
      const dir = path.dirname(binaryPath);
      const existing = spawnEnv.LD_LIBRARY_PATH || "";
      spawnEnv.LD_LIBRARY_PATH = dir + (existing ? ":" + existing : "");
    } else if (osPlatform === "darwin") {
      const dir = path.dirname(binaryPath);
      const existing = spawnEnv.DYLD_LIBRARY_PATH || "";
      spawnEnv.DYLD_LIBRARY_PATH = dir + (existing ? ":" + existing : "");
    }
    let result = spawnSync(binaryPath, probeArgs, { env: spawnEnv, encoding: "utf8", timeout: 5000 });
    let output = `${result.stdout || ""}\n${result.stderr || ""}`;

    let supportsFlags = true;
    // Some binaries do not support --backend. If we see "unknown argument",
    // retry without backend flags so we can still verify the binary launches.
    if (output.includes("unknown argument") && output.includes("--backend")) {
      supportsFlags = false;
      const fallbackArgs = [
        "--model", path.join(MODELS, "__backend_probe_missing__.safetensors"),
        "--listen-port", "18082",
      ];
      result = spawnSync(binaryPath, fallbackArgs, { env: spawnEnv, encoding: "utf8", timeout: 5000 });
      output = `${result.stdout || ""}\n${result.stderr || ""}`;
    }

    const lower = output.toLowerCase();
    if (lower.includes("backend config failed") || output.includes(`backend '${backendName}' was not found`) || output.includes(`backend '${cliBackendName}' was not found`)) {
      return false;
    }
    // Reject binaries that fail at the dynamic linker / glibc level.
    if (lower.includes("glibc") || lower.includes("libc.so") || lower.includes("libstdc++") || lower.includes("cannot open shared object")) {
      return false;
    }
    // A healthy binary prints project-specific log lines when it tries to load the model.
    const isOk = lower.includes("stable-diffusion.cpp") || lower.includes("loading model");
    if (isOk) {
      backendSupportsFlags[binaryPath] = supportsFlags;
    }
    return isOk;
  } catch (_) {
    return false;
  }
}

function selectBackendPath(useGpu, backendType = "auto", modelPath = "") {
  const resolvedType = resolveBackendType(useGpu, backendType, modelPath);
  if (osPlatform === "win32") {
    if (resolvedType === "cuda" && fs.existsSync(BACKEND_PATHS.cuda)) return BACKEND_PATHS.cuda;
    if (resolvedType === "cpu" && fs.existsSync(BACKEND_PATHS.cpu)) return BACKEND_PATHS.cpu;
    if (resolvedType === "vulkan" && fs.existsSync(BACKEND_PATHS.vulkan)) return BACKEND_PATHS.vulkan;
    if (fs.existsSync(BACKEND_PATHS.cuda)) return BACKEND_PATHS.cuda;
    if (fs.existsSync(BACKEND_PATHS.cpu)) return BACKEND_PATHS.cpu;
    if (fs.existsSync(BACKEND_PATHS.vulkan)) return BACKEND_PATHS.vulkan;
    return BACKEND_PATH;
  }
  if (osPlatform === "linux") {
    let finalType = resolvedType;
    if (finalType === "cuda") {
      if (fs.existsSync(BACKEND_PATHS.linuxCuda)) {
        return BACKEND_PATHS.linuxCuda;
      }
      finalType = "vulkan";
    }
    if (finalType === "rocm" && fs.existsSync(BACKEND_PATHS.linuxRocm)) return BACKEND_PATHS.linuxRocm;
    if (resolvedType === "vulkan" && fs.existsSync(BACKEND_PATHS.linuxVulkan)) return BACKEND_PATHS.linuxVulkan;
    if (resolvedType === "cpu" && fs.existsSync(BACKEND_PATHS.linuxCpu)) return BACKEND_PATHS.linuxCpu;
    if (fs.existsSync(BACKEND_PATHS.linuxVulkan)) return BACKEND_PATHS.linuxVulkan;
    if (fs.existsSync(BACKEND_PATHS.linuxCpu)) return BACKEND_PATHS.linuxCpu;
    return BACKEND_PATH;
  }
  if (osPlatform === "darwin") {
    if (resolvedType === "apple-npu") return getCoreMLPythonPath();
    if (fs.existsSync(BACKEND_PATHS.mac)) return BACKEND_PATHS.mac;
    return BACKEND_PATH;
  }
  // generic fallback
  if (fs.existsSync(BACKEND_PATHS.mac)) return BACKEND_PATHS.mac;
  return BACKEND_PATH;
}

function resolveBackendType(useGpu, backendType = "auto", modelPath = "") {
  const options = getBackendOptions();
  let requestedType = useGpu === false ? "cpu" : backendType === "auto" ? options.defaultBackendType : backendType;

  if (modelPath && osPlatform === "darwin") {
    const lower = modelPath.toLowerCase();
    const isDir = fs.existsSync(modelPath) && fs.statSync(modelPath).isDirectory();
    if (lower.endsWith(".safetensors") || lower.endsWith(".gguf")) {
      if (requestedType === "apple-npu") requestedType = "metal";
    } else if (lower.endsWith(".coreml") || lower.endsWith(".mlpackage") || lower.endsWith(".mlmodelc") || isDir) {
      if (requestedType === "metal") requestedType = "apple-npu";
    }
  }

  const available = new Set(options.options.map(option => option.id));
  return available.has(requestedType) ? requestedType : options.defaultBackendType;
}

function getBackendMode(backendPath, useGpu, backendType = "auto") {
  if (useGpu === false || backendType === "cpu") return "CPU";
  const name = path.basename(backendPath || "").toLowerCase();
  if (name.includes("cuda")) return "CUDA GPU";
  if (name.includes("rocm")) return "ROCm GPU";
  if (name.includes("vulkan")) return "Vulkan GPU";
  if (backendType === "apple-npu") return "Apple NPU";
  if (osPlatform === "darwin" || backendType === "metal") return "Metal GPU";
  return "GPU";
}

function stripAnsi(value) {
  return String(value || "").replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, "").replace(/\x1b\[[A-Z]/g, "");
}

function markBackendReady() {
  if (backendReady) return;
  backendReady = true;
  backendLoadState = {
    ...backendLoadState,
    active: false,
    phase: "Model ready",
    progress: 100,
  };
  console.log("  [backend] READY on port", PORT_BACKEND);

  // Force a single VRAM poll after the model settles in memory
  setTimeout(() => pollNvidiaVram(true), 1500);
}

function pingBackendReady() {
  return new Promise(resolve => {
    const req = http.get(`http://127.0.0.1:${PORT_BACKEND}/v1/models`, res => {
      res.resume();
      resolve(res.statusCode >= 200 && res.statusCode < 500);
    });
    req.setTimeout(1000, () => {
      req.destroy();
      resolve(false);
    });
    req.on("error", () => resolve(false));
  });
}

function requestJson(url, payload = null, timeoutMs = 120000) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(url);
    const data = payload ? Buffer.from(JSON.stringify(payload), "utf8") : null;
    const req = http.request({
      hostname: parsed.hostname,
      port: parsed.port,
      path: parsed.pathname + parsed.search,
      method: data ? "POST" : "GET",
      headers: data ? {
        "Content-Type": "application/json",
        "Content-Length": data.length,
      } : {},
      timeout: timeoutMs,
    }, (res) => {
      let body = "";
      res.setEncoding("utf8");
      res.on("data", (chunk) => { body += chunk; });
      res.on("end", () => {
        try {
          const jsonBody = JSON.parse(body || "{}");
          if (res.statusCode < 200 || res.statusCode >= 300 || jsonBody.ok === false) {
            const message = typeof jsonBody.error === "string"
              ? jsonBody.error
              : jsonBody.error?.message || `HTTP ${res.statusCode}`;
            reject(Object.assign(new Error(message), { statusCode: res.statusCode, details: jsonBody }));
            return;
          }
          resolve(jsonBody);
        } catch (err) {
          reject(err);
        }
      });
    });
    req.on("error", reject);
    req.on("timeout", () => req.destroy(new Error("Request timed out")));
    if (data) req.write(data);
    req.end();
  });
}

function proxyImageBackendRequest(req, res) {
  const headers = { ...req.headers };
  delete headers.host;
  headers.host = `127.0.0.1:${PORT_BACKEND}`;

  const proxyReq = http.request({
    hostname: "127.0.0.1",
    port: PORT_BACKEND,
    path: req.url,
    method: req.method,
    headers,
    // CPU generation and VAE decoding can legitimately take well over five
    // minutes on low-memory systems. Let the browser/user control cancellation.
    timeout: 0,
  }, (proxyRes) => {
    const proxyHeaders = { ...proxyRes.headers };
    delete proxyHeaders["access-control-allow-origin"];
    res.writeHead(proxyRes.statusCode || 502, proxyHeaders);
    proxyRes.pipe(res);
  });

  proxyReq.on("error", (err) => {
    // The proxied response may already have been piped (headers sent): writing a
    // JSON error then would throw ERR_HTTP_HEADERS_SENT and crash the server.
    if (res.headersSent) {
      try { res.end(); } catch (_) {}
      return;
    }
    json(res, 502, { ok: false, error: `Image backend is not reachable: ${err.message}` });
  });
  proxyReq.on("timeout", () => {
    proxyReq.destroy(new Error("Image backend request timed out"));
  });

  req.pipe(proxyReq);
}

function requestHttpsJson(url, timeoutMs = 30000, redirects = 0) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, {
      headers: {
        "Accept": "application/json",
        "User-Agent": "Uncensored-AI-Studio/1.0",
      },
      timeout: timeoutMs,
    }, (res) => {
      // Hugging Face answers 307 for renamed orgs (THUDM → zai-org, for one),
      // and an un-followed redirect made "download" fail for those repos.
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && redirects < 5) {
        res.resume();
        const next = new URL(res.headers.location, url).toString();
        return resolve(requestHttpsJson(next, timeoutMs, redirects + 1));
      }
      let body = "";
      res.setEncoding("utf8");
      res.on("data", (chunk) => { body += chunk; });
      res.on("end", () => {
        try {
          const parsed = JSON.parse(body || "null");
          if (res.statusCode < 200 || res.statusCode >= 300) {
            reject(new Error(parsed?.error || `Hugging Face returned HTTP ${res.statusCode}`));
            return;
          }
          resolve(parsed);
        } catch (err) {
          reject(new Error(`Hugging Face returned invalid JSON: ${err.message}`));
        }
      });
    });
    req.on("error", reject);
    req.on("timeout", () => req.destroy(new Error("Hugging Face request timed out")));
  });
}

function getModelParameterBillions(value) {
  const text = String(value || "");
  const matches = [...text.matchAll(/(?:^|[-_/ ])(\d+(?:\.\d+)?)\s*b(?:[-_/ ]|$)/gi)];
  if (matches.length === 0) return null;
  return Math.min(...matches.map((match) => Number(match[1])).filter(Number.isFinite));
}

function selectGgufFile(siblings = [], tier = "low") {
  const files = siblings
    .map((item) => typeof item === "string" ? item : item?.rfilename)
    .filter((name) => name && /\.gguf$/i.test(name))
    .filter((name) => !/(?:^|\/)(?:mmproj|mtp)(?:[-_/]|$)|-\d{5}-of-\d{5}\.gguf$/i.test(name));
  const preferences = tier === "high"
    ? [/q6_k\.gguf$/i, /q5_k_m\.gguf$/i, /q4_k_m\.gguf$/i, /q8_0\.gguf$/i]
    : [/q4_k_m\.gguf$/i, /q4_k_s\.gguf$/i, /q4_0\.gguf$/i, /q3_k_m\.gguf$/i, /iq4_xs\.gguf$/i];
  for (const pattern of preferences) {
    const match = files.find((name) => pattern.test(name));
    if (match) return match;
  }
  return files[0] || "";
}

function selectMmprojFile(siblings = [], modelFilename = "") {
  const files = siblings
    .map((item) => typeof item === "string" ? item : item?.rfilename)
    .filter((name) => name && /\.gguf$/i.test(name))
    .filter((name) => /(?:^|[-_/])mmproj(?:[-_.\/]|$)|mmproj/i.test(name));
  if (files.length === 0) return "";

  const modelBase = path.basename(modelFilename).toLowerCase();
  const modelStem = modelBase.replace(/\.gguf$/i, "").replace(/\.(q\d(?:_k_[ms])?|iq\d_[a-z0-9]+|bf16|f16|f32)$/i, "");
  const scored = files.map((name) => {
    const lower = name.toLowerCase();
    let score = 0;
    if (/bf16/i.test(lower)) score += 6;
    if (/f16/i.test(lower)) score += 5;
    if (/mmproj-model-f16/i.test(lower)) score += 4;
    if (modelStem && lower.includes(modelStem)) score += 10;
    return { name, score };
  });
  scored.sort((a, b) => b.score - a.score || a.name.length - b.name.length);
  return scored[0]?.name || "";
}

function parseHuggingFaceResolveUrl(fileUrl) {
  try {
    const parsed = new URL(fileUrl);
    if (!/^(?:www\.)?huggingface\.co$/i.test(parsed.hostname)) return null;
    const parts = parsed.pathname.split("/").filter(Boolean);
    const resolveIndex = parts.findIndex((part) => part === "resolve" || part === "blob");
    if (resolveIndex < 2 || resolveIndex + 2 >= parts.length) return null;
    const repoId = `${decodeURIComponent(parts[0])}/${decodeURIComponent(parts[1])}`;
    const revision = decodeURIComponent(parts[resolveIndex + 1] || "main");
    const repositoryFilename = parts.slice(resolveIndex + 2).map(decodeURIComponent).join("/");
    return { repoId, revision, repositoryFilename };
  } catch (_) {
    return null;
  }
}

async function resolveHuggingFaceProjector(fileUrl, localModelFilename = "") {
  const parsed = parseHuggingFaceResolveUrl(fileUrl);
  if (!parsed) return null;

  const cacheKey = `${parsed.repoId}|${parsed.revision}|${parsed.repositoryFilename}`;
  const cached = hfProjectorCache.get(cacheKey);
  if (cached && Date.now() - cached.createdAt < HF_MODEL_CACHE_TTL_MS) return cached.projector;

  try {
    const treeUrl = `https://huggingface.co/api/models/${parsed.repoId}/tree/${encodeURIComponent(parsed.revision)}?recursive=true`;
    const tree = await requestHttpsJson(treeUrl);
    const projectorRepositoryFilename = selectMmprojFile(tree, parsed.repositoryFilename || localModelFilename);
    const projector = projectorRepositoryFilename
      ? {
          url: `https://huggingface.co/${parsed.repoId}/resolve/${encodeURIComponent(parsed.revision)}/${projectorRepositoryFilename.split("/").map(encodeURIComponent).join("/")}`,
          filename: `${parsed.repoId.replace(/\//g, "--")}--${path.basename(projectorRepositoryFilename)}`,
          repositoryFilename: projectorRepositoryFilename,
        }
      : null;
    hfProjectorCache.set(cacheKey, { createdAt: Date.now(), projector });
    return projector;
  } catch (err) {
    console.warn(`  [download] Could not resolve vision projector for ${parsed.repoId}: ${err.message || err}`);
    hfProjectorCache.set(cacheKey, { createdAt: Date.now(), projector: null });
    return null;
  }
}

function classifyHuggingFaceModel(model, filename) {
  const searchable = `${model.id || ""} ${filename || ""} ${(model.tags || []).join(" ")}`.toLowerCase();
  const parameters = getModelParameterBillions(searchable);
  return {
    potato: parameters !== null && parameters <= 3,
    vision: /(?:vision|llava|multimodal|(?:^|[-_/ ])vl(?:[-_/ ]|$)|moondream)/i.test(searchable),
    uncensored: /uncensored|abliterated|heretic/i.test(searchable),
    parameters,
  };
}

function getTextModelFit(sizeBytes, specs = getHardwareSpecs()) {
  if (!sizeBytes) {
    return { recommended: false, mode: "unknown", label: "", reason: "File size is unavailable, so compatibility cannot be estimated." };
  }

  const ramBytes = Math.max(0, Number(specs.ram_total_gb) || 0) * (1024 ** 3);
  const vramBytes = Math.max(0, Number(specs.gpu_vram_gb) || 0) * (1024 ** 3);
  const isAppleSilicon = osPlatform === "darwin" && /apple/i.test(String(specs.cpu_name || ""));
  const systemReserve = Math.max(4 * (1024 ** 3), ramBytes * 0.3);
  const usableRam = Math.max(0, ramBytes - systemReserve);
  const runtimeNeed = (sizeBytes * 1.25) + (1.5 * (1024 ** 3));
  const fastGpuFit = vramBytes >= runtimeNeed;
  const cpuOrOffloadFit = usableRam >= runtimeNeed;
  const unifiedMemoryFit = isAppleSilicon && usableRam >= runtimeNeed;
  const hybridFit = !fastGpuFit && vramBytes > 0 && cpuOrOffloadFit;
  const recommended = fastGpuFit || cpuOrOffloadFit || unifiedMemoryFit;

  if (recommended) {
    const mode = fastGpuFit
      ? "GPU memory"
      : isAppleSilicon
        ? "unified memory"
        : hybridFit
          ? "combined GPU and system memory"
          : "system RAM";
    return {
      recommended: true,
      mode: fastGpuFit ? "gpu" : isAppleSilicon ? "unified" : hybridFit ? "hybrid" : "ram",
      label: fastGpuFit ? "GPU Fit" : isAppleSilicon ? "Fits Unified Memory" : hybridFit ? "GPU + RAM Fit" : "Fits in RAM",
      reason: `${formatBytes(sizeBytes)} weights fit the estimated ${mode} budget with runtime headroom.`,
    };
  }

  return {
    recommended: false,
    mode: "too-large",
    label: "",
    reason: `${formatBytes(sizeBytes)} weights need about ${formatBytes(runtimeNeed)} including runtime headroom; this computer has about ${formatBytes(usableRam)} usable RAM and ${formatBytes(vramBytes)} VRAM.`,
  };
}

async function addHuggingFaceFileSize(model) {
  try {
    const detail = await requestHttpsJson(`https://huggingface.co/api/models/${model.id}?blobs=true`);
    const file = (detail.siblings || []).find((item) => item?.rfilename === model.repositoryFilename);
    const sizeBytes = Number(file?.size || file?.lfs?.size || 0);
    const fit = getTextModelFit(sizeBytes);
    return {
      ...model,
      sizeBytes,
      size: sizeBytes > 0 ? formatBytes(sizeBytes) : "Unknown",
      approxSize: sizeBytes > 0 ? formatBytes(sizeBytes) : model.approxSize,
      recommendedFit: fit.recommended,
      fitMode: fit.mode,
      fitLabel: fit.label,
      fitReason: fit.reason,
    };
  } catch (_) {
    return {
      ...model,
      sizeBytes: 0,
      size: "Unknown",
      recommendedFit: false,
      fitMode: "unknown",
      fitLabel: "",
      fitReason: "File size is unavailable, so compatibility cannot be estimated.",
    };
  }
}

async function searchHuggingFaceModels(query, filters) {
  const specs = getHardwareSpecs();
  const tier = specs.gpu_vram_gb >= 10 || specs.ram_total_gb >= 32
    ? "high"
    : specs.gpu_vram_gb >= 5 || specs.ram_total_gb >= 16 ? "mid" : "low";
  const defaultSearch = tier === "low" ? "1B instruct" : tier === "mid" ? "7B instruct" : "8B instruct";
  let searchTerms = "";
  if (query.trim()) {
    searchTerms = [
      query.trim(),
      filters.includes("vision") ? "vision" : "",
      filters.includes("uncensored") ? "uncensored" : "",
    ].filter(Boolean).join(" ");
  } else {
    if (filters.includes("vision") && filters.includes("uncensored")) {
      searchTerms = "vision uncensored gguf";
    } else if (filters.includes("vision")) {
      searchTerms = "vision gguf";
    } else if (filters.includes("uncensored")) {
      searchTerms = "uncensored gguf";
    } else {
      searchTerms = defaultSearch;
    }
  }
  const cacheKey = `${tier}|${searchTerms}|${filters.sort().join(",")}`;
  const cached = hfModelCache.get(cacheKey);
  if (cached && Date.now() - cached.createdAt < HF_MODEL_CACHE_TTL_MS) return cached.models;

  const params = new URLSearchParams({
    filter: "gguf",
    search: searchTerms,
    sort: "downloads",
    direction: "-1",
    limit: "50",
    full: "true",
  });
  const results = await requestHttpsJson(`https://huggingface.co/api/models?${params.toString()}`);
  const models = [];

  for (const model of Array.isArray(results) ? results : []) {
    if (model.private || model.gated || model.disabled) continue;
    const filename = selectGgufFile(model.siblings, tier);
    if (!filename) continue;
    const projectorFilename = selectMmprojFile(model.siblings, filename);
    const traits = classifyHuggingFaceModel(model, filename);
    if (filters.includes("vision") && !traits.vision) continue;
    if (filters.includes("uncensored") && !traits.uncensored) continue;

    const isLikelyChatModel = /instruct|chat|assistant|coder|uncensored|abliterated|vision|llava|\bvl\b/i.test(`${model.id} ${filename}`);
    if (!query.trim() && !isLikelyChatModel) continue;
    const normalizedQuery = query.trim().toLowerCase().replace(/[-_/]+/g, " ").replace(/\s+/g, " ");
    const normalizedModelName = `${model.id} ${filename}`.toLowerCase().replace(/[-_/]+/g, " ").replace(/\s+/g, " ");
    const queryWords = normalizedQuery.split(" ").filter(Boolean);
    const exactPhraseMatch = normalizedQuery && normalizedModelName.includes(normalizedQuery);
    const matchedQueryWords = queryWords.filter((word) => normalizedModelName.includes(word)).length;
    const score = Number(model.downloads || 0)
      + (traits.parameters && traits.parameters <= 3 && tier === "low" ? 10000000 : 0)
      + (traits.parameters && tier === "mid" && traits.parameters >= 4 && traits.parameters <= 9 ? 10000000 : 0)
      + (traits.parameters && tier === "high" && traits.parameters >= 7 && traits.parameters <= 14 ? 10000000 : 0)
      + (exactPhraseMatch ? 100000000 : 0)
      + (matchedQueryWords * 5000000);
    models.push({
      id: model.id,
      name: String(model.id || "").split("/").pop().replace(/[-_]+/g, " "),
      filename: `${model.id.replace(/\//g, "--")}--${path.basename(filename)}`,
      repositoryFilename: filename,
      format: "GGUF",
      approxSize: traits.parameters ? `~${traits.parameters}B parameters` : "Size shown before download",
      resolution: "N/A",
      notes: `Community GGUF from ${String(model.id || "").split("/")[0]}. ${Number(model.downloads || 0).toLocaleString()} Hugging Face downloads.`,
      url: `https://huggingface.co/${model.id}/resolve/main/${filename.split("/").map(encodeURIComponent).join("/")}`,
      projectorUrl: projectorFilename ? `https://huggingface.co/${model.id}/resolve/main/${projectorFilename.split("/").map(encodeURIComponent).join("/")}` : "",
      projectorFilename: projectorFilename ? `${model.id.replace(/\//g, "--")}--${path.basename(projectorFilename)}` : "",
      pageUrl: `https://huggingface.co/${model.id}`,
      downloads: Number(model.downloads || 0),
      likes: Number(model.likes || 0),
      tags: Object.entries(traits).filter(([key, value]) => key !== "parameters" && value).map(([key]) => key),
      score,
    });
  }

  const ranked = models.sort((a, b) => b.score - a.score);
  hfModelCache.set(cacheKey, { createdAt: Date.now(), models: ranked });
  return ranked;
}

async function killOpenVinoWorker() {
  if (!openvinoProc) {
    openvinoReady = false;
    return;
  }
  console.log("  [openvino-npu] Stopping worker...");
  try { openvinoProc.kill("SIGTERM"); } catch (_) {}
  await new Promise((resolve) => setTimeout(resolve, 800));
  try { openvinoProc.kill("SIGKILL"); } catch (_) {}
  openvinoProc = null;
  openvinoReady = false;
}

function getOpenVinoResolution(settings = {}) {
  const width = Number(settings.width) || 512;
  const height = Number(settings.height) || 512;
  const supported = (width === 512 && height === 512) || (width === 1024 && height === 1024);
  if (!supported) {
    throw new Error("OpenVINO NPU supports 512x512 generation or 1024x1024 HD upscale.");
  }
  return { width, height };
}

async function startOpenVinoWorker(settings = {}) {
  const npuInfo = getOpenVinoNpuInfo();
  if (!npuInfo.supported) throw new Error(npuInfo.reason || "OpenVINO NPU is not available.");
  const requestedModel = settings.model ? findOpenVinoModel(settings.model) : null;
  if (settings.model && !requestedModel) {
    throw new Error("OpenVINO NPU requires a downloaded OpenVINO model. Standard .safetensors/.ckpt weights must use Vulkan, CUDA, or CPU.");
  }
  const model = requestedModel || getOpenVinoModelInfo().find((item) => item.installed);
  if (!model || !model.installed) {
    throw new Error("OpenVINO NPU model is not downloaded. Download an OpenVINO NPU model from Model Manager first.");
  }
  const { width, height } = getOpenVinoResolution(settings);
  if (openvinoProc &&
      openvinoReady &&
      openvinoModel === model.id) {
    currentSettings = { ...currentSettings, ...settings, model: model.id, width, height };
    return;
  }

  await killBackend();
  await killOpenVinoWorker();
  openvinoError = null;
  openvinoReady = false;
  openvinoModel = model.id;
  openvinoWidth = 512;
  openvinoHeight = 512;
  openvinoPort = await findAvailableBackendPort();
  PORT_BACKEND = openvinoPort;

  currentSettings = { ...currentSettings, ...settings };
  currentSettings.backendType = "openvino-npu";
  currentSettings.useGpu = true;
  currentSettings.backendMode = "NPU (OpenVINO)";
  currentSettings.backendBinary = "openvino_npu_worker.py";
  currentSettings.backendDevice = npuInfo.npu?.name || "Intel AI Boost";
  currentSettings.model = model.id;
  currentSettings.width = width;
  currentSettings.height = height;

  backendError = null;
  backendLoadState = {
    active: true,
    phase: "Compiling OpenVINO NPU pipeline (512x512)...",
    progress: 5,
    current: 0,
    total: 0,
    speed: "",
    model: model.name,
    backendMode: "NPU (OpenVINO)",
    backendBinary: "openvino_npu_worker.py",
    device: currentSettings.backendDevice,
  };

  const workerPath = shippedPath("scripts", "workers", "openvino_npu_worker.py");
  const cacheDir = path.join(ROOT, "app", "tools", "openvino-cache", "512x512");
  console.log(`  [openvino-npu] Starting 512x512 worker on port ${openvinoPort}`);
  openvinoProc = spawn(npuInfo.python, [
    workerPath,
    "--model-dir", model.path,
    "--port", String(openvinoPort),
    "--width", "512",
    "--height", "512",
    "--cache-dir", cacheDir,
  ], { stdio: "pipe" });

  let openvinoStdoutBuffer = "";
  openvinoProc.stdout.on("data", (data) => {
    const text = data.toString();
    process.stdout.write("  " + text);
    openvinoStdoutBuffer += text;
    const lines = openvinoStdoutBuffer.split(/\r?\n/);
    openvinoStdoutBuffer = lines.pop() || "";
    for (const line of lines) {
      if (line.includes("READY")) {
        openvinoReady = true;
        backendReady = true;
        backendLoadState = { ...backendLoadState, active: false, phase: "OpenVINO NPU model ready", progress: 100 };
      }
      const progressMatch = line.match(/PROGRESS\s+(\d+)\/(\d+)\s+(.+)$/);
      if (progressMatch) {
        generationState.active = true;
        generationState.step = Number(progressMatch[1]);
        generationState.steps = Number(progressMatch[2]);
        generationState.speed = progressMatch[3].trim();
        generationState.decoding = false;
      } else if (line.includes("DECODING") && generationState.active) {
        generationState.step = generationState.steps;
        generationState.decoding = true;
        generationState.speed = "";
      }
    }
  });
  openvinoProc.stderr.on("data", (data) => {
    const text = data.toString();
    process.stderr.write("  " + text);
    const cleanText = stripAnsi(text).trim();
    if (cleanText && (cleanText.includes("ERROR") || cleanText.includes("Traceback") || cleanText.includes("Exception"))) {
      openvinoError = cleanText;
      backendError = openvinoError;
    }
  });
  openvinoProc.on("exit", (code) => {
    console.log("  [openvino-npu] worker exited with code", code);
    openvinoProc = null;
    openvinoReady = false;
    backendReady = false;
    if (code !== 0 && code !== null && !backendError) backendError = `OpenVINO NPU worker exited with code ${code}`;
    backendLoadState.active = false;
  });

  const startedAt = Date.now();
  while (Date.now() - startedAt < 360000) {
    if (openvinoReady) return;
    if (backendError) throw new Error(backendError);
    if (!openvinoProc) throw new Error("OpenVINO NPU worker exited during startup.");
    const elapsed = Math.round((Date.now() - startedAt) / 1000);
    backendLoadState.progress = Math.min(95, 5 + Math.round(elapsed / 2));
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  await killOpenVinoWorker();
  throw new Error("OpenVINO NPU 512x512 compile timed out after 6 minutes.");
}

async function generateWithOpenVino(body) {
  if (!openvinoReady || !openvinoPort) throw new Error("OpenVINO NPU worker is not ready. Load an OpenVINO NPU model first.");
  const steps = Math.max(1, Math.min(8, Number(body.steps) || 4));
  generationState = { active: true, step: 0, steps, speed: "", decoding: false };
  try {
    const result = await requestJson(`http://127.0.0.1:${openvinoPort}/generate`, {
      prompt: body.prompt,
      negative_prompt: body.negative_prompt || "",
      width: Number(body.width) || currentSettings.width || 512,
      height: Number(body.height) || currentSettings.height || 512,
      steps,
      cfg_scale: Number(body.cfg_scale) || 1.0,
      seed: body.seed,
    }, 300000);
    resetGenerationState();
    return result;
  } catch (err) {
    resetGenerationState();
    throw err;
  }
}

function startBackendReadyPoll() {
  let attempts = 0;
  const isNpu = currentSettings.backendType === "apple-npu" || currentSettings.backendType === "openvino-npu";
  const maxAttempts = isNpu ? 1200 : 240;
  const interval = setInterval(async () => {
    attempts += 1;
    if (!backendProc || backendReady || attempts > maxAttempts) {
      clearInterval(interval);
      return;
    }
    if (await pingBackendReady()) {
      markBackendReady();
      clearInterval(interval);
    }
  }, 500);
}

function startCoreMLLoadHeartbeat(proc) {
  if (currentSettings.backendType !== "apple-npu") return null;
  const startedAt = Date.now();
  const interval = setInterval(() => {
    if (backendProc !== proc || backendReady || !backendLoadState.active) {
      clearInterval(interval);
      return;
    }
    const elapsedSec = (Date.now() - startedAt) / 1000;
    const targetProgress = Math.min(96, Math.round(8 + 88 * (1 - Math.exp(-elapsedSec / 55))));
    if (targetProgress > (backendLoadState.progress || 0)) {
      backendLoadState = {
        ...backendLoadState,
        active: true,
        phase: backendLoadState.phase || "Loading Core ML model...",
        progress: targetProgress,
      };
    }
  }, 1000);
  return interval;
}

function getDefaultModel() {
  try {
    const files = fs.readdirSync(MODELS).filter(isModelFile);
    return files.length ? path.join(MODELS, files[0]) : null;
  } catch (_) { return null; }
}

function killBackend() {
  return new Promise(resolve => {
    resetGenerationState();
    const proc = backendProc;
    if (!proc) {
      backendUnloadState = { active: false, phase: "", progress: 0 };
      resolve();
      return;
    }
    backendUnloadState = { active: true, phase: "Stopping backend process...", progress: 10 };
    backendReady = false;
    try { proc.kill("SIGTERM"); } catch (_) {}
    backendUnloadState = { active: true, phase: "Waiting for process exit...", progress: 50 };
    setTimeout(() => {
      try { proc.kill("SIGKILL"); } catch (_) {}
      if (backendProc === proc) backendProc = null;
      backendUnloadState = { active: false, phase: "Backend unloaded", progress: 100 };
      resolve();
    }, 2000);
  });
}

function chooseAutoContext(modelFilename, isGpu) {
  let modelSizeGb = 4;
  try {
    const modelPath = path.join(LLM_MODELS, modelFilename);
    if (fs.existsSync(modelPath)) {
      const stats = fs.statSync(modelPath);
      modelSizeGb = stats.size / (1024 * 1024 * 1024);
    }
  } catch (_) {}

  const lowerFilename = String(modelFilename || "").toLowerCase();
  const isVisionModel = isVisionModelFilename(lowerFilename);
  let projectorSizeGb = 0;
  if (isVisionModel) {
    try {
      const files = fs.readdirSync(LLM_MODELS);
      const projector = files.find((file) => {
        const lower = file.toLowerCase();
        return lower.endsWith(".gguf") && lower.includes("mmproj");
      });
      if (projector) {
        projectorSizeGb = fs.statSync(path.join(LLM_MODELS, projector)).size / (1024 * 1024 * 1024);
      }
    } catch (_) {}
  }

  const systemRamGb = os.totalmem() / (1024 * 1024 * 1024);
  let vramGb = 0;
  try {
    const gpu = getGpuInfo();
    if (gpu && gpu.vram_gb) {
      vramGb = gpu.vram_gb;
    }
  } catch (_) {}

  let availableGb = 0;
  let bufferGb = 2.0;

  if (isGpu && vramGb > 0) {
    availableGb = vramGb;
    bufferGb = 1.5;
  } else {
    availableGb = systemRamGb;
    bufferGb = 2.5;
  }

  if (isGpu && vramGb > 0) {
    const gpuBudgetGb = Math.max(0.5, vramGb - modelSizeGb - projectorSizeGb - bufferGb);
    const maxFastContext = vramGb < 10 ? 8192 : vramGb < 16 ? 16384 : 32768;
    if (isVisionModel) {
      return Math.min(maxFastContext, gpuBudgetGb >= 2.5 ? 8192 : 4096);
    }
    if (gpuBudgetGb < 1.5) return 4096;
    if (gpuBudgetGb < 3.0) return Math.min(maxFastContext, 8192);
    return Math.min(maxFastContext, 16384);
  }

  const usableGb = Math.max(0.5, availableGb - modelSizeGb - projectorSizeGb - bufferGb);

  let kvPer4096Gb = 0.55;
  if (modelSizeGb >= 5.5) {
    kvPer4096Gb = 1.05;
  } else if (modelSizeGb >= 4.0) {
    kvPer4096Gb = 0.85;
  }

  const estimatedMaxCtx = (usableGb / kvPer4096Gb) * 4096;
  const contextLadder = [32768, 24576, 16384, 12288, 8192, 4096, 2048];
  
  for (const limit of contextLadder) {
    if (limit <= estimatedMaxCtx) {
      return limit;
    }
  }
  return 2048;
}

function isVisionModelFilename(filename = "") {
  const lower = String(filename || "").toLowerCase();
  return lower.includes("llava") ||
    lower.includes("vision") ||
    lower.includes("qwen2vl") ||
    lower.includes("qwen2-vl") ||
    lower.includes("qwen3.5-4b-vision") ||
    lower.includes("gemma-4") ||
    lower.includes("gemma4") ||
    lower.includes("-e2b-") ||
    lower.includes("e2b-it") ||
    lower.includes("paligemma") ||
    lower.includes("minicpm-v") ||
    lower.includes("internvl") ||
    lower.includes("phi-3-vision") ||
    lower.includes("phi3-vision") ||
    lower.includes("smolvlm") ||
    lower.includes("moondream") ||
    lower === "ggml-model-q4_k.gguf";
}

function buildLlmLoadProfiles(settings = {}, backend = {}) {
  const requestedContext = Number(settings.contextSize);
  const safeContext = requestedContext && requestedContext > 0
    ? Math.max(512, Math.min(4096, requestedContext))
    : 4096;
  const isCpu = backend.key === "cpu" || backend.mode === "CPU";
  const profiles = [
    { name: "requested", gpuLayers: isCpu ? 0 : undefined },
    {
      name: "safe",
      contextSize: safeContext,
      gpuLayers: isCpu ? 0 : 0,
      flashAttn: false,
      cacheTypeK: "q8_0",
      cacheTypeV: "q8_0",
      batchSize: 256,
      ubatchSize: 256,
      enableThinking: false,
    },
  ];
  return profiles;
}

let gpuBackendAutoAttempted = false;

/**
 * First model load on a machine with a GPU tries the official Vulkan build.
 * The archive has a pinned SHA-256. A failure never blocks the CPU path: the
 * next load uses the CPU backend and reports the reason.
 */
async function ensureGpuBackendForFirstUse() {
  if (gpuBackendAutoAttempted) return null;
  if (backendInstaller.snapshot()?.status === "running") return null;
  const probe = getLlmBackendProbe();
  const gpu = (() => { try { return getGpuInfo(); } catch (_) { return null; } })();
  if (!shouldAutoInstallGpu({ gpu, backends: probe.candidates, platform: osPlatform, arch: process.arch, attempted: gpuBackendAutoAttempted })) return null;

  gpuBackendAutoAttempted = true;
  console.log(`  [gpu] ${gpu.name}: installing the Vulkan llama.cpp backend for the first use…`);
  const started = backendInstaller.start("text-gpu");
  if (!started || started.status === "failed") {
    console.warn(`  [gpu] Vulkan backend install could not start: ${started?.error || "unknown error"}`);
    return null;
  }
  const finished = await backendInstaller.wait();
  cachedLlmBackendProbe = null;
  cachedLlmBackendProbeAt = 0;
  cachedLlamaVulkanGpu = null;
  cachedLlamaVulkanGpuChecked = false;
  cachedGpuInfo = null;
  if (finished?.status !== "done") {
    console.warn(`  [gpu] Vulkan backend install failed: ${finished?.error || finished?.phase || "unknown error"}. Keeping CPU.`);
    return finished;
  }
  const next = getLlmBackendProbe(true);
  console.log(next.selected?.key === "vulkan"
    ? `  [gpu] Vulkan ready: ${next.selected.device?.name || "device detected"}.`
    : "  [gpu] Vulkan build installed, but it lists no usable device. Keeping CPU with 0 layers.");
  return finished;
}

const textModelRecovery = modelRecoveryLib.createModelRecovery({
  isReady: () => llmReady,
  reload: async () => {
    if (!llmSettings.model) throw new Error("No previous model is known.");
    await startLlm({ ...llmSettings, model: llmSettings.model });
  },
});

/** One automatic reload after llama.cpp stops. A manual stop is not a crash. */
async function recoverTextModelAfterCrash() {
  if (llmReady) return { ok: true, reloaded: false, alreadyReady: true, message: "" };
  if (!llmCrashed || !llmSettings.model) {
    return { ok: false, reloaded: false, message: llmError || "Load a text model before sending a message." };
  }
  console.log(`  [llm] Crash detected for ${llmSettings.model}; trying one automatic reload.`);
  const result = await textModelRecovery.recover();
  if (result.ok) {
    llmCrashed = false;
    llmError = null;
    console.log(`  [llm] ${result.message}`);
  } else {
    console.warn(`  [llm] ${result.message}`);
  }
  return result;
}

async function startLlm(settings = {}) {
  assertModelsFolder(LLM_MODELS, LLM_MODELS_DISPLAY);
  await ensureGpuBackendForFirstUse();
  const filename = path.basename(String(settings.model || ""));
  const modelPath = path.join(LLM_MODELS, filename);
  if (!filename || !pathInside(modelPath, LLM_MODELS) || !fs.existsSync(modelPath)) {
    throw missingModelError(filename);
  }
  if (!filename.toLowerCase().endsWith(".gguf")) {
    throw new Error("Text generation requires a .gguf model.");
  }
  validateRequestedContextSize(modelPath, filename, settings.contextSize);

  const candidates = getLlmBackendCandidates();
  if (candidates.length === 0) {
    throw missingTextBackendError();
  }
  const persistedSettings = getLlmModelSettings(filename);
  const preferredBackend = String(settings.preferredBackend || persistedSettings.preferredBackend || "").toLowerCase();
  const sortedCandidates = preferredBackend
    ? [...candidates].sort((a, b) => {
        if (a.key === preferredBackend && b.key !== preferredBackend) return -1;
        if (b.key === preferredBackend && a.key !== preferredBackend) return 1;
        return 0;
      })
    : candidates;

  const failures = [];
  for (const backend of sortedCandidates) {
    for (const profile of buildLlmLoadProfiles(settings, backend)) {
      try {
        await startLlmWithBackend({ ...settings, __loadProfile: profile }, backend);
        llmSettings.backendFallbacks = failures;
        updateLlmModelSettings(filename, {
          preferredBackend: backend.key,
          lastBackendMode: llmSettings.backendMode,
          lastBackendBinary: llmSettings.backendBinary,
          lastSettings: {
            threads: llmSettings.threads,
            contextSize: llmSettings.contextSize,
            gpuLayers: llmSettings.gpuLayers,
            cacheTypeK: llmSettings.cacheTypeK,
            cacheTypeV: llmSettings.cacheTypeV,
            batchSize: llmSettings.batchSize,
            ubatchSize: llmSettings.ubatchSize,
            flashAttn: llmSettings.flashAttn,
          },
        });
        return;
      } catch (err) {
        if (err.code === "MODEL_CORRUPTED") throw err;
        const message = err.message || String(err);
        failures.push({
          backend: backend.mode,
          binary: path.basename(backend.path),
          profile: profile.name,
          error: message.slice(-500),
        });
        console.warn(`  [llm] Load failed on ${backend.mode} (${profile.name}): ${message}`);
        await killLlm();
      }
    }
  }

  const last = failures[failures.length - 1];
  llmSettings.backendFallbacks = failures;
  throw new Error(`Text model failed on all available llama.cpp backends. Last failure: ${last?.error || "unknown error"}`);
}

async function startLlmWithBackend(settings = {}, backend) {
  assertModelsFolder(LLM_MODELS, LLM_MODELS_DISPLAY);
  const filename = path.basename(String(settings.model || ""));
  const modelPath = path.join(LLM_MODELS, filename);
  if (!filename || !pathInside(modelPath, LLM_MODELS) || !fs.existsSync(modelPath)) {
    throw missingModelError(filename);
  }
  if (!filename.toLowerCase().endsWith(".gguf")) {
    throw new Error("Text generation requires a .gguf model.");
  }
  validateRequestedContextSize(modelPath, filename, settings.__loadProfile?.contextSize ?? settings.contextSize);

  if (!backend) {
    throw missingTextBackendError();
  }

  // A complete file can still be damaged. Check it before the current model is
  // unloaded, so a bad file never leaves the user without a working model.
  const integrity = await verifyModelAtLoad(modelPath);
  if (integrity.baselineCreated) {
    console.log(`  [llm] First load of ${filename}: SHA-256 ${integrity.sha256.slice(0, 12)}… recorded.`);
  } else {
    console.log(`  [llm] SHA-256 verified for ${filename}: ${integrity.sha256.slice(0, 12)}…`);
  }

  assertNoOtherActiveRuntime("text", filename);
  await killBackend();
  await killOpenVinoWorker();
  await killLlm();
  PORT_LLM = await findAvailableLlmPort();
  llmError = null;

  const loadProfile = settings.__loadProfile || {};
  let contextSize = Number(loadProfile.contextSize ?? settings.contextSize);
  if (!contextSize || contextSize <= 0) {
    const isGpu = backend.mode.includes("GPU") || backend.mode.includes("CUDA") || backend.mode.includes("Vulkan") || backend.mode.includes("Metal") || backend.mode.startsWith("Auto");
    contextSize = chooseAutoContext(filename, isGpu);
    console.log(`  [llm] Auto-selected context size: ${contextSize} tokens based on memory limits.`);
  } else {
    contextSize = Math.max(512, Math.min(32768, contextSize));
  }

  const isSyclBackend = backend.mode.includes("SYCL") || path.basename(path.dirname(backend.path)).toLowerCase() === "sycl";
  const requestedGpuLayers = Number.isFinite(Number(loadProfile.gpuLayers ?? settings.gpuLayers)) ? Number(loadProfile.gpuLayers ?? settings.gpuLayers) : -1;
  const effectiveGpuLayers = isSyclBackend ? getStableSyclGpuLayers(filename, requestedGpuLayers) : requestedGpuLayers;
  const effectiveFlashAttn = isSyclBackend ? false : (loadProfile.flashAttn ?? (settings.flashAttn !== false));
  const requestedCacheTypeK = isSyclBackend ? "q8_0" : loadProfile.cacheTypeK || settings.cacheTypeK || llmSettings.cacheTypeK || "q8_0";
  const requestedCacheTypeV = isSyclBackend ? "q8_0" : loadProfile.cacheTypeV || settings.cacheTypeV || llmSettings.cacheTypeV || "q8_0";
  const safeCache = applySafeKvCache({ cacheTypeK: requestedCacheTypeK, cacheTypeV: requestedCacheTypeV });
  const effectiveCacheTypeK = safeCache.cacheTypeK;
  const effectiveCacheTypeV = safeCache.cacheTypeV;
  if (safeCache.kvCacheNotice) console.log(`  [llm] ${safeCache.kvCacheNotice}`);
  const effectiveBatchSize = isSyclBackend ? Math.min(256, Number(loadProfile.batchSize ?? settings.batchSize) || llmSettings.batchSize || 512) : Number(loadProfile.batchSize ?? settings.batchSize) || llmSettings.batchSize || 512;
  const effectiveUbatchSize = isSyclBackend ? Math.min(256, Number(loadProfile.ubatchSize ?? settings.ubatchSize) || llmSettings.ubatchSize || 512) : Number(loadProfile.ubatchSize ?? settings.ubatchSize) || llmSettings.ubatchSize || 512;
  const effectiveEnableThinking = isSyclBackend && effectiveGpuLayers === 0 ? false : (loadProfile.enableThinking ?? (settings.enableThinking === true));

  llmSettings = {
    ...llmSettings,
    model: filename,
    threads: Math.max(1, Math.min(64, Number(settings.threads) || llmSettings.threads)),
    contextSize: contextSize,
    gpuLayers: effectiveGpuLayers,
    requestedGpuLayers,
    backendMode: backend.mode,
    backendBinary: path.basename(backend.path),
    loadProfile: loadProfile.name || "requested",
    enableThinking: effectiveEnableThinking,
    supportsThinking: /deepseek|qwen3|gemma-4|gemma4|think|r1|e2b|reasoning/i.test(filename),
    // New performance settings
    flashAttn: effectiveFlashAttn,
    cacheTypeK: effectiveCacheTypeK,
    cacheTypeV: effectiveCacheTypeV,
    kvCacheNotice: safeCache.kvCacheNotice,
    modelSha256: integrity.sha256,
    modelSha256Source: integrity.expectedSource,
    mlock: settings.mlock || llmSettings.mlock || false,
    mmap: settings.mmap !== false && llmSettings.mmap !== false,
    cachePrompt: settings.cachePrompt !== false && llmSettings.cachePrompt !== false,
    defragThold: Number(settings.defragThold) || llmSettings.defragThold || 0.1,
    batchSize: Math.max(128, Math.min(2048, effectiveBatchSize)),
    ubatchSize: Math.max(128, Math.min(2048, effectiveUbatchSize)),
    performanceProfile: settings.performanceProfile || llmSettings.performanceProfile || "balanced",
  };

  let mmprojPath = null;
  const lowerFilename = filename.toLowerCase();
  const isMultimodal = isVisionModelFilename(lowerFilename);

  if (isMultimodal) {
    if (settings.mmproj) {
      const customProjPath = path.join(LLM_MODELS, path.basename(settings.mmproj));
      if (fs.existsSync(customProjPath)) {
        mmprojPath = customProjPath;
      }
    }
    if (!mmprojPath) {
      try {
        const files = fs.readdirSync(LLM_MODELS);
        let bestMatch = null;
        
        // 1. Match by Hugging Face repository prefix (e.g., "unsloth--gemma-4-E2B-it-qat-GGUF--")
        if (filename.includes("--")) {
          const lastIndex = filename.lastIndexOf("--");
          const repoPrefix = filename.substring(0, lastIndex + 2);
          bestMatch = files.find(file => {
            const lower = file.toLowerCase();
            return file.startsWith(repoPrefix) && lower.includes("mmproj") && lower.endsWith(".gguf");
          });
        }
        
        // 2. Match by model family keyword (e.g. matching model containing "gemma-4" with projector containing "gemma-4")
        if (!bestMatch) {
          const keywords = ["gemma-4", "gemma4", "llava", "qwen2vl", "qwen2-vl", "paligemma", "minicpm", "internvl", "phi-3", "phi3", "smolvlm", "moondream"];
          const matchedKeyword = keywords.find(kw => lowerFilename.includes(kw));
          if (matchedKeyword) {
            bestMatch = files.find(file => {
              const lower = file.toLowerCase();
              return lower.endsWith(".gguf") && lower.includes("mmproj") && lower.includes(matchedKeyword);
            });
          }
        }
        
        // 3. General fallback
        if (!bestMatch) {
          bestMatch = files.find(file => {
            const lower = file.toLowerCase();
            return lower.endsWith(".gguf") && (lower === "mmproj-model-f16.gguf" || lower.includes("mmproj"));
          });
        }
        
        if (bestMatch) {
          mmprojPath = path.join(LLM_MODELS, bestMatch);
        }
      } catch (_) {}
    }
  }

  const args = [
    // Pass the model by its bare (ASCII) filename and run the server with
    // cwd in the models dir. Native llama.cpp EXEs on Windows corrupt non-ASCII
    // path chars (e.g. the 'é' in 'C:\\Users\\camélon\...'), so a short ASCII
    // name + cwd avoids "failed to open GGUF file" on such systems entirely.
    "--model", llmSpawnPath(modelPath),
    "--host", "127.0.0.1",
    "--port", String(PORT_LLM),
    "-lv", "1",
    "--ctx-size", String(llmSettings.contextSize),
    "--threads", String(llmSettings.threads),
    "--n-gpu-layers", String(llmSettings.gpuLayers),
    "--parallel", "1",
    "--cache-type-k", String(llmSettings.cacheTypeK),   // ✅ KV cache quantization K
    "--cache-type-v", String(llmSettings.cacheTypeV),   // ✅ KV cache quantization V
    "--cache-prompt",                        // ✅ Prompt caching for multi-turn (major UX win)
    "--ctx-checkpoints", "8",                // ✅ Context shifting recovery
    "--poll", "30",                          // ✅ More aggressive polling
    "--metrics",                             // ✅ Metrics endpoint for tuning
    "--batch-size", String(llmSettings.batchSize),       // ✅ Prompt processing batch
    "--ubatch-size", String(llmSettings.ubatchSize),     // ✅ Micro-batch size
  ];
  if (llmSettings.flashAttn) {
    args.push("--flash-attn", "on");
  }
  if (isSyclBackend) {
    args.push("--no-warmup");
  }
  
  // CPU mode: lock memory to prevent OS paging (critical for consistent speed)
  const isGpuMode = backend.mode.includes("GPU") || backend.mode.includes("CUDA") ||
                    backend.mode.includes("HIP") || backend.mode.includes("ROCm") ||
                    backend.mode.includes("Vulkan") || backend.mode.includes("Metal") ||
                    backend.mode.includes("SYCL");
  if (!isGpuMode && llmSettings.mlock) {
    args.push("--mlock");                    // ✅ Prevent OS swapping on CPU
  }
  
  // All modes: memory-mapped loading for faster startup
  if (llmSettings.mmap) {
    args.push("--mmap");                     // ✅ Faster model loading
  }
  
  if (llmSettings.enableThinking === false) {
    args.push("--reasoning", "off");           // ✅ Disable reasoning/thinking completely
  } else if (llmSettings.supportsThinking) {
    args.push("--reasoning", "on");            // ✅ Enable reasoning for supported models
  }
  if (llmSettings.enableThinking === true && llmSettings.supportsThinking) {
    args.push("--reasoning-format", "deepseek"); // ✅ Extract thoughts into reasoning_content
  }
  if (mmprojPath) {
    args.push("--mmproj", llmSpawnPath(mmprojPath));
  }
  llmSettings.supportsVision = Boolean(mmprojPath);
  llmSettings.mmproj = mmprojPath ? path.basename(mmprojPath) : null;
  llmSettings.visionMode = mmprojPath ? "mmproj" : "none";
  llmSettings.visionStatus = mmprojPath
    ? `Using projector ${path.basename(mmprojPath)}`
    : (isMultimodal ? "Matching mmproj projector not found" : "Model is text-only");
  const spawnEnv = { ...process.env };
  const backendDir = path.dirname(backend.path);
  
  // Platform library paths
  if (osPlatform === "linux") {
    spawnEnv.LD_LIBRARY_PATH = backendDir + (spawnEnv.LD_LIBRARY_PATH ? `:${spawnEnv.LD_LIBRARY_PATH}` : "");
  } else if (osPlatform === "darwin") {
    spawnEnv.DYLD_LIBRARY_PATH = backendDir + (spawnEnv.DYLD_LIBRARY_PATH ? `:${spawnEnv.DYLD_LIBRARY_PATH}` : "");
  }
  
  // CUDA-specific optimizations
  if (backend.mode.includes("CUDA")) {
    // Multi-GPU: increase command buffer size (reduces CPU stalls)
    spawnEnv.CUDA_SCALE_LAUNCH_QUEUES = spawnEnv.CUDA_SCALE_LAUNCH_QUEUES || "4x";
    
    // Linux: allow swapping to system RAM when VRAM exhausted
    if (osPlatform === "linux") {
      spawnEnv.GGML_CUDA_ENABLE_UNIFIED_MEMORY = spawnEnv.GGML_CUDA_ENABLE_UNIFIED_MEMORY || "1";
    }
  }
  
  // SYCL-specific optimizations (Intel Arc/Graphics)
  if (backend.mode.includes("SYCL")) {
    spawnEnv.ZES_ENABLE_SYSMAN = "1";
  }

  console.log("  [llm] Starting:", backend.path, args.join(" "));
  const proc = spawn(backend.path, args, { stdio: "pipe", env: spawnEnv, cwd: LLM_MODELS });
  const procSeq = ++llmProcSeq;
  llmProc = proc;
  proc.stdout.on("data", (data) => {
    if (llmProc !== proc) return;
    pushServerLog(data.toString(), "llm");
    process.stdout.write("  [llm] " + data.toString());
  });
  proc.stderr.on("data", (data) => {
    if (llmProc !== proc) return;
    const output = data.toString();
    pushServerLog(output, "llm");
    process.stderr.write("  [llm-err] " + output);
    if (/Vulkan\d+\s*:/i.test(output)) llmSettings.backendMode = "Vulkan GPU";
    else if (/CUDA\d+\s*:/i.test(output)) llmSettings.backendMode = "CUDA GPU";
    else if (/(HIP|ROCm)\d*\s*:/i.test(output)) llmSettings.backendMode = "ROCm GPU";
    else if (/SYCL\d+\s*:/i.test(output)) llmSettings.backendMode = "SYCL GPU";
    else if (/Metal/i.test(output) && /GPU|device/i.test(output)) llmSettings.backendMode = "Metal GPU";
    else if (/\-\s+CPU\s+:/i.test(output) && llmSettings.backendMode.startsWith("Auto")) llmSettings.backendMode = "CPU";
    if (/error|failed/i.test(output) && !/no error/i.test(output)) {
      llmError = output.trim().slice(-1200);
    }
  });
  proc.on("exit", (code, signal) => {
    if (llmProc !== proc) {
      console.log("  [llm] stale process exited with code", code);
      return;
    }
    llmReady = false;
    llmProc = null;
    llmCrashed = true;
    if (code !== 0 && code !== null && !llmError) llmError = `llama.cpp exited with code ${code}`;
    console.log("  [llm] exited with code", code, signal ? `(signal ${signal})` : `(process ${procSeq})`);
  });

  await waitForLlmReady(backend.key === "cpu" ? 720 : 360, proc, filename);
  llmCrashed = false;
  textModelRecovery.reset();
}

async function startBackend(settings = {}) {
  const requestedSettings = { ...currentSettings, ...settings };
  if (!requestedSettings.model) requestedSettings.model = getDefaultModel();
  assertNoOtherActiveRuntime("image", requestedSettings.model);

  await killLlm();
  if (settings.backendType === "openvino-npu") {
    await startOpenVinoWorker(settings);
    return;
  }
  await killOpenVinoWorker();
  backendError = null;
  currentSettings = requestedSettings;
  if (!currentSettings.model) {
    console.log("  [backend] No model found in app/models/ — backend not started");
    return;
  }

  const modelLoadIssue = getModelLoadIssue(currentSettings.model);
  if (modelLoadIssue) {
    backendError = modelLoadIssue;
    backendLoadState = {
      active: false,
      phase: "Model load blocked",
      progress: 0,
      current: 0,
      total: 0,
      speed: "",
      model: path.basename(currentSettings.model),
      backendMode: "",
      backendBinary: "",
      device: "",
    };
    throw new Error(modelLoadIssue);
  }

  PORT_BACKEND = Number(settings.backendPort) > 0 ? Number(settings.backendPort) : await findAvailableBackendPort();

  const resolvedBackendType = resolveBackendType(currentSettings.useGpu, currentSettings.backendType, currentSettings.model);
  currentSettings.backendType = resolvedBackendType;
  currentSettings.useGpu = resolvedBackendType !== "cpu";
  const backendPath = selectBackendPath(currentSettings.useGpu, currentSettings.backendType, currentSettings.model);
  if (!backendPath) {
    const setupHint = resolvedBackendType === "apple-npu"
      ? "CoreML Python environment is not set up. Run scripts/setup/setup-coreml-npu.sh first."
      : resolvedBackendType === "cpu" && osPlatform === "win32"
        ? "Windows CPU backend is not installed. Run scripts/setup.ps1 again so app/backend/win/cpu is created."
        : "No compatible backend executable was found.";
    throw new Error(setupHint);
  }
  const backendMode = getBackendMode(backendPath, currentSettings.useGpu, currentSettings.backendType);
  currentSettings.backendMode = backendMode;
  currentSettings.backendBinary = path.basename(backendPath);

  backendLoadState = {
    active: true,
    phase: "Starting backend...",
    progress: 0,
    current: 0,
    total: 0,
    speed: "",
    model: path.basename(currentSettings.model),
    backendMode,
    backendBinary: path.basename(backendPath),
    device: "",
  };

  let runThreads = parseInt(currentSettings.threads) || 4;
  if (currentSettings.useGpu) {
    runThreads = Math.min(4, runThreads);
  }

  let args = [];
  const requestedBackend = resolveBackendType(currentSettings.useGpu, currentSettings.backendType, currentSettings.model);
  const selectedVulkanBackend = requestedBackend === "vulkan" ? getPreferredVulkanBackendName() : "";

  const supportsFlags = backendSupportsFlags[backendPath] !== false;

  if (requestedBackend === "apple-npu") {
    args = [
      shippedPath("scripts", "workers", "coreml_server.py"),
      "--listen-port", String(PORT_BACKEND),
      "--model",       llmSpawnPath(currentSettings.model, MODELS),
      "--steps",       String(currentSettings.steps),
      "--cfg-scale",   String(currentSettings.cfgScale),
    ];
  } else {
    args = [
      "--listen-port", String(PORT_BACKEND),
      "--model",       llmSpawnPath(currentSettings.model, MODELS),
      "--steps",       String(currentSettings.steps),
      "--cfg-scale",   String(currentSettings.cfgScale),
      "--sampling-method", currentSettings.sampler,
      "--threads",     String(runThreads),
    ];

    if (requestedBackend === "cpu") {
      if (supportsFlags) {
        args.push("--backend", "cpu", "--params-backend", "cpu");
      }
      args.push("--rng", "cpu", "--sampler-rng", "cpu");
  } else if (requestedBackend === "vulkan") {
    if (supportsFlags) {
      args.push("--backend", selectedVulkanBackend, "--params-backend", selectedVulkanBackend);
    }
    args.push("--rng", "cpu", "--sampler-rng", "cpu");
  } else if (requestedBackend === "cuda") {
    if (supportsFlags) {
      args.push("--backend", "cuda0", "--params-backend", "cuda0");
    }
    args.push("--rng", "cuda", "--sampler-rng", "cuda");
  } else if (requestedBackend === "rocm") {
    if (supportsFlags) {
      args.push("--backend", "rocm0", "--params-backend", "rocm0");
    }
    args.push("--rng", "cpu", "--sampler-rng", "cpu");
  } else if (requestedBackend === "metal") {
    args.push("--rng", "cpu", "--sampler-rng", "cpu");
  }

  }

  if (requestedBackend === "vulkan" && selectedVulkanBackend) {
    currentSettings.backendDevice = selectedVulkanBackend;
    backendLoadState.device = selectedVulkanBackend;
  }

  if (requestedBackend !== "apple-npu") {
    if (currentSettings.vaeTiling) {
      args.push("--vae-tiling");
    }
    if (currentSettings.vaeOnCpu) {
      args.push("--vae-on-cpu");
    }
    if (currentSettings.flashAttn) {
      if (requestedBackend === "cuda") {
        args.push("--diffusion-fa");
      } else {
        args.push("--fa");
      }
    }
  }

  // Build environment for Linux backends so bundled .so libraries are found.
  // Official Linux releases ship libstable-diffusion.so next to the executable.
  const spawnEnv = { ...process.env };
  if (osPlatform === "linux") {
    const extraLibs = [];
    if (requestedBackend === "rocm") {
      extraLibs.push(path.dirname(BACKEND_PATHS.linuxRocm));
    } else if (requestedBackend === "vulkan") {
      extraLibs.push(path.dirname(BACKEND_PATHS.linuxVulkan));
    } else if (requestedBackend === "cpu") {
      extraLibs.push(path.dirname(BACKEND_PATHS.linuxCpu));
    } else if (requestedBackend === "cuda") {
      extraLibs.push(path.dirname(BACKEND_PATHS.linuxCuda));
    }
    if (extraLibs.length > 0) {
      const existing = spawnEnv.LD_LIBRARY_PATH || "";
      spawnEnv.LD_LIBRARY_PATH = extraLibs.join(":") + (existing ? ":" + existing : "");
    }
  } else if (osPlatform === "darwin" && requestedBackend !== "apple-npu") {
    const existing = spawnEnv.DYLD_LIBRARY_PATH || "";
    const backendDir = path.dirname(BACKEND_PATHS.mac);
    spawnEnv.DYLD_LIBRARY_PATH = backendDir + (existing ? ":" + existing : "");
  }

  console.log("  [backend] Starting:", path.basename(backendPath), args.join(" "));
  backendReady = false;

  const procSeq = ++backendProcSeq;
  const proc = spawn(backendPath, args, { stdio: "pipe", env: spawnEnv, cwd: MODELS });
  backendProc = proc;
  startBackendReadyPoll();
  const coremlLoadHeartbeat = startCoreMLLoadHeartbeat(proc);

  proc.stdout.on("data", d => {
    const output = d.toString();
    process.stdout.write("  [sd] " + output);
    updateCoreMLLoadProgress(output);
    const cleanOutput = stripAnsi(output);
    if (cleanOutput.includes("listening on")) {
      markBackendReady();
    }
    
    const lines = output.split(/[\r\n]+/);
    for (const line of lines) {
      const cleanLine = stripAnsi(line);
      if (!cleanLine.trim()) continue;
      
      if (cleanLine.includes("listening on")) {
        markBackendReady();
      }

      if (cleanLine.includes("loading model from")) {
        backendLoadState.active = true;
        backendLoadState.phase = "Loading model weights...";
        backendLoadState.progress = Math.max(backendLoadState.progress, 1);
      }

      if (cleanLine.includes("model files processing completed")) {
        backendLoadState.active = true;
        backendLoadState.phase = "Initializing model...";
        backendLoadState.progress = Math.max(backendLoadState.progress, 95);
      }

      const loadMatch = cleanLine.match(/\|\s*(\d+)\/(\d+)\s*-\s*([^|]+)$/);
      if (loadMatch && !cleanLine.includes("it/s") && !cleanLine.includes("s/it")) {
        const current = parseInt(loadMatch[1], 10);
        const total = parseInt(loadMatch[2], 10);
        const progress = total > 0 ? Math.round((current / total) * 100) : 0;
        const isCoreML = currentSettings.backendType === "apple-npu" || total <= 10;
        const phaseDesc = isCoreML ? stripAnsi(loadMatch[3]).trim() : "Loading model weights...";
        const speedDesc = isCoreML ? "" : stripAnsi(loadMatch[3]).trim();
        backendLoadState = {
          ...backendLoadState,
          active: !backendReady,
          phase: phaseDesc,
          progress: Math.max(backendLoadState.progress, Math.min(99, progress)),
          current,
          total,
          speed: speedDesc,
        };
      }
      
      if (cleanLine.includes("generate_image") || cleanLine.includes("generating image")) {
        generationState.active = true;
        generationState.step = 0;
        generationState.steps = 0;
        generationState.speed = "";
        generationState.decoding = false;
      }
      
      if (cleanLine.includes("decoding") && generationState.active) {
        generationState.decoding = true;
      }
      
      const match = cleanLine.match(/\|\s*[^|]*\s*\|\s*(\d+)\/(\d+)\s*-\s*([\d.]+\s*(?:it\/s|s\/it))/);
      if (match) {
        generationState.active = true;
        if (!generationState.decoding) {
          generationState.step = parseInt(match[1], 10);
          generationState.steps = parseInt(match[2], 10);
          generationState.speed = match[3].trim();
        }
      }
      
      if (cleanLine.includes("generate_image completed")) {
        generationState.active = false;
        generationState.step = 0;
        generationState.steps = 0;
        generationState.speed = "";
        generationState.decoding = false;
      }
    }
  });

  proc.stderr.on("data", d => {
    const output = d.toString();
    process.stderr.write("  [sd-err] " + output);
    updateCoreMLLoadProgress(output);
    const cleanOutput = stripAnsi(output);
    const runtimeLinkerError = describeLinuxRuntimeLinkerError(cleanOutput);
    if (runtimeLinkerError) {
      backendError = runtimeLinkerError;
      backendLoadState.phase = "Linux runtime is too old for this backend";
    }
    const deviceMatch = cleanOutput.match(/Device\s+\d+:\s*([^,\r\n]+)/);
    if (deviceMatch) {
      backendLoadState.device = deviceMatch[1].trim();
      currentSettings.backendDevice = backendLoadState.device;
    }
    const metalDeviceMatch = cleanOutput.match(/GPU name:\s*([^\r\n]+)/);
    if (metalDeviceMatch) {
      backendLoadState.device = metalDeviceMatch[1].trim();
      currentSettings.backendDevice = backendLoadState.device;
    }
    if (cleanOutput.includes("ggml_cuda_init")) {
      backendLoadState.backendMode = "CUDA GPU";
      currentSettings.backendMode = "CUDA GPU";
    }
    if (cleanOutput.includes("ggml_vulkan")) {
      backendLoadState.backendMode = "Vulkan GPU";
      currentSettings.backendMode = "Vulkan GPU";
    }
    if (cleanOutput.includes("ggml_hip") || cleanOutput.includes("ggml_rocm")) {
      backendLoadState.backendMode = "ROCm GPU";
      currentSettings.backendMode = "ROCm GPU";
    }
    if (cleanOutput.includes("ggml_metal")) {
      backendLoadState.backendMode = "Metal GPU";
      currentSettings.backendMode = "Metal GPU";
    }
    if (cleanOutput.includes("[ERROR]")) {
      const nextError = describeBackendError(cleanOutput.trim(), currentSettings.model);
      const hasSpecificFileError = String(backendError || "").includes("incomplete or corrupted");
      const isGenericContextError = cleanOutput.includes("new_sd_ctx_t failed");
      if (!(hasSpecificFileError && isGenericContextError)) {
        backendError = nextError;
      }
    }
  });
  proc.on("exit", (code, signal) => {
    if (coremlLoadHeartbeat) clearInterval(coremlLoadHeartbeat);
    if (backendProc !== proc) {
      console.log("  [backend] stale process exited with code", code, signal ? `(signal ${signal})` : "", `(process ${procSeq})`);
      return;
    }
    backendReady = false;
    backendProc  = null;
    console.log("  [backend] exited with code", code, signal ? `(signal ${signal})` : "", `(process ${procSeq})`);
    if (code !== null && code !== 0) {
      if (!backendError) {
        backendError = describeBackendExitCode(code, currentSettings.backendBinary || BACKEND_PATH);
      }
    }
    backendLoadState.active = false;
    generationState.active = false;
    generationState.step = 0;
    generationState.steps = 0;
    generationState.speed = "";
    generationState.decoding = false;

    // Force a VRAM poll to update free memory space
    setTimeout(() => pollNvidiaVram(true), 1000);
  });
}

// ── Model Downloader ─────────────────────────────────────────────────────────
let downloadState = {
  active: false,
  filename: "",
  progress: 0,
  speed: "0 MB/s",
  eta: 0,
  totalBytes: 0,
  downloadedBytes: 0,
  error: null
};
let activeDownload = null;
// The last request stays here so Resume can continue the .part file.
let lastDownloadRequest = null;
let downloadRun = 0;

function startOpenVinoModelDownload(modelId) {
  if (downloadState.active) return;
  const npuInfo = getOpenVinoNpuInfo();
  if (!npuInfo.supported) throw new Error(npuInfo.reason || "OpenVINO NPU runtime is not available.");
  const model = OPENVINO_NPU_MODELS.find((item) => item.id === modelId);
  if (!model) throw new Error("Unknown OpenVINO model.");

  const destDir = path.join(OPENVINO_MODELS, model.folder);
  fs.mkdirSync(destDir, { recursive: true });
  downloadState = {
    active: true,
    filename: model.name,
    progress: -1,
    speed: "Downloading snapshot",
    eta: 0,
    totalBytes: 0,
    downloadedBytes: 0,
    error: null,
  };

  const script = [
    "from huggingface_hub import snapshot_download",
    `snapshot_download(repo_id=${JSON.stringify(model.repo)}, local_dir=${JSON.stringify(destDir)}, ignore_patterns=['safety_checker/*','feature_extractor/*','*.safetensors'])`,
    "print('DONE')",
  ].join("\n");
  console.log(`  [openvino-download] Downloading ${model.repo} -> ${destDir}`);
  const proc = spawn(npuInfo.python, ["-c", script], { stdio: "pipe" });
  activeDownload = { process: proc, destPath: destDir, openvino: true };
  proc.stdout.on("data", (data) => process.stdout.write("  [openvino-download] " + data.toString()));
  proc.stderr.on("data", (data) => process.stderr.write("  [openvino-download] " + data.toString()));
  proc.on("exit", (code) => {
    activeDownload = null;
    if (String(downloadState.error || "").toLowerCase().includes("cancelled")) {
      return;
    }
    downloadState.active = false;
    if (code === 0) {
      downloadState.progress = 100;
      downloadState.downloadedBytes = getPathSize(destDir);
      downloadState.totalBytes = downloadState.downloadedBytes;
      downloadState.speed = "Complete";
      cachedBackendOptions = null;
    } else {
      downloadState.error = `OpenVINO model download failed with code ${code}`;
    }
  });
}

const IMAGE_BACKEND_DOWNLOADS = {
  "cpu": {
    id: "cpu",
    label: "CPU",
    url: "https://github.com/leejet/stable-diffusion.cpp/releases/download/master-721-8caa3f9/sd-master-8caa3f9-bin-win-avx2-x64.zip",
    destDir: path.join(ROOT, "app", "backend", "win", "cpu"),
    exeName: "sd-cpu.exe",
    requiredDll: "stable-diffusion.dll",
  },
  "vulkan": {
    id: "vulkan",
    label: "Vulkan GPU",
    url: "https://github.com/leejet/stable-diffusion.cpp/releases/download/master-669-2d40a8b/sd-master-2d40a8b-bin-win-vulkan-x64.zip",
    destDir: path.join(ROOT, "app", "backend", "win", "vulkan"),
    exeName: "sd-vulkan.exe",
    requiredDll: "stable-diffusion.dll",
  },
  "cuda": {
    id: "cuda",
    label: "CUDA GPU",
    url: "https://github.com/leejet/stable-diffusion.cpp/releases/download/master-721-8caa3f9/sd-master-8caa3f9-bin-win-cuda12-x64.zip",
    destDir: path.join(ROOT, "app", "backend", "win", "cuda"),
    exeName: "sd-cuda.exe",
    requiredDll: "stable-diffusion.dll",
  },
};

function listFilesRecursive(dir) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...listFilesRecursive(full));
    } else if (entry.isFile()) {
      out.push(full);
    }
  }
  return out;
}

function installImageBackendArchive(zipPath, backend) {
  const tempDir = path.join(TOOLS, `image-backend-${backend.id}-extract-${Date.now()}`);
  try {
    fs.rmSync(tempDir, { recursive: true, force: true });
    fs.mkdirSync(tempDir, { recursive: true });
    fs.mkdirSync(backend.destDir, { recursive: true });

    const tar = spawnSync("tar.exe", ["-xf", zipPath, "-C", tempDir], { encoding: "utf8" });
    if (tar.status !== 0) {
      throw new Error((tar.stderr || tar.stdout || "Could not extract backend archive.").trim());
    }

    const files = listFilesRecursive(tempDir);
    const exeSource = files.find((file) => ["sd-server.exe", "sd.exe"].includes(path.basename(file).toLowerCase()));
    const dllSource = files.find((file) => path.basename(file).toLowerCase() === backend.requiredDll.toLowerCase());
    if (!exeSource || !dllSource) {
      throw new Error("Backend archive did not contain the expected stable-diffusion executable and DLL.");
    }

    fs.copyFileSync(exeSource, path.join(backend.destDir, backend.exeName));
    fs.copyFileSync(dllSource, path.join(backend.destDir, backend.requiredDll));
    for (const file of files) {
      const ext = path.extname(file).toLowerCase();
      if (ext !== ".dll" && ext !== ".exe") continue;
      if (file === exeSource) continue;
      fs.copyFileSync(file, path.join(backend.destDir, path.basename(file)));
    }

    if (!fs.existsSync(path.join(backend.destDir, backend.exeName)) || !fs.existsSync(path.join(backend.destDir, backend.requiredDll))) {
      throw new Error(`Backend install did not create ${backend.exeName} and ${backend.requiredDll}.`);
    }
    cachedBackendOptions = null;
  } finally {
    try { fs.rmSync(tempDir, { recursive: true, force: true }); } catch (_) {}
  }
}

function startImageBackendDownload(backendId, redirectCount = 0, redirectUrl = "") {
  if (downloadState.active && redirectCount === 0) {
    throw new Error("Another download is already active.");
  }
  if (osPlatform !== "win32") {
    throw new Error("In-app backend downloads are currently available for Windows image backends.");
  }
  const backend = IMAGE_BACKEND_DOWNLOADS[String(backendId || "").toLowerCase()];
  if (!backend) {
    throw new Error("This backend cannot be installed from the app yet. Use the platform setup script.");
  }

  fs.mkdirSync(TOOLS, { recursive: true });
  const url = redirectUrl || backend.url;
  const filename = `${backend.id}-backend.zip`;
  const destPath = path.join(TOOLS, filename);
  const tempPath = `${destPath}.part`;
  if (redirectCount === 0) {
    try { fs.unlinkSync(tempPath); } catch (_) {}
    downloadState = {
      active: true,
      filename: backend.label,
      progress: 0,
      speed: "0 MB/s",
      eta: 0,
      totalBytes: 0,
      downloadedBytes: 0,
      error: null,
      kind: "backend",
      backendId: backend.id,
    };
  }

  console.log(`  [backend-download] Downloading ${backend.label} backend from ${url}`);
  let downloadFinalized = false;
  const fileStream = fs.createWriteStream(tempPath);
  const failDownload = (message, err = null) => {
    if (downloadFinalized) return;
    downloadFinalized = true;
    downloadState.active = false;
    downloadState.error = message;
    if (err) console.error("  [backend-download]", message, err);
    else console.error("  [backend-download] Failed:", message);
    try { fileStream.close(); } catch (_) {}
    try { fs.unlinkSync(tempPath); } catch (_) {}
    activeDownload = null;
  };

  fileStream.on("error", (err) => failDownload(`Could not write ${filename}: ${err.message}`, err));
  const client = url.startsWith("https") ? https : http;
  const request = client.get(url, {
    headers: {
      "User-Agent": "Uncensored-AI-Studio/1.0 (+https://github.com/techjarves/Uncensored-AI-Studio)",
      "Accept": "application/zip, application/octet-stream, */*",
    },
  }, (response) => {
    activeDownload = { request, fileStream, destPath, tempPath };
    if ([301, 302, 303, 307, 308].includes(response.statusCode)) {
      const nextUrl = response.headers.location ? new URL(response.headers.location, url).toString() : "";
      if (!nextUrl) return failDownload("Redirect response did not include a Location header.");
      if (redirectCount > 10) return failDownload("Too many redirects.");
      downloadState.speed = "Following redirect";
      request.removeAllListeners("error");
      request.destroy();
      response.resume();
      fileStream.close();
      try { fs.unlinkSync(tempPath); } catch (_) {}
      activeDownload = null;
      startImageBackendDownload(backend.id, redirectCount + 1, nextUrl);
      return;
    }
    if (response.statusCode !== 200) {
      return failDownload(describeDownloadHttpError(response.statusCode, url, response.headers));
    }

    const totalBytes = parseInt(response.headers["content-length"], 10) || 0;
    downloadState.totalBytes = totalBytes;
    let downloadedBytes = 0;
    let lastTime = Date.now();
    let lastDownloaded = 0;

    response.on("data", (chunk) => {
      downloadedBytes += chunk.length;
      downloadState.downloadedBytes = downloadedBytes;
      fileStream.write(chunk);
      const now = Date.now();
      const elapsed = (now - lastTime) / 1000;
      if (elapsed >= 0.5) {
        const chunkSpeed = (downloadedBytes - lastDownloaded) / elapsed;
        lastDownloaded = downloadedBytes;
        lastTime = now;
        downloadState.speed = `${(chunkSpeed / (1024 * 1024)).toFixed(1)} MB/s`;
        if (totalBytes > 0) {
          downloadState.progress = Math.round((downloadedBytes / totalBytes) * 100);
          downloadState.eta = Math.round((totalBytes - downloadedBytes) / Math.max(1, chunkSpeed));
        } else {
          downloadState.progress = -1;
          downloadState.eta = -1;
        }
      }
    });

    response.on("aborted", () => failDownload(`Download interrupted before ${backend.label} backend finished.`));
    response.on("error", (err) => failDownload(`Download stream failed before ${backend.label} backend finished.`, err));
    response.on("end", () => {
      if (downloadFinalized) return;
      if (totalBytes > 0 && downloadedBytes !== totalBytes) {
        failDownload(`Download incomplete for ${backend.label}: received ${formatBytes(downloadedBytes)} of ${formatBytes(totalBytes)}.`);
        return;
      }
      fileStream.end(() => {
        try {
          try { fs.unlinkSync(destPath); } catch (_) {}
          fs.renameSync(tempPath, destPath);
          downloadState.speed = "Installing";
          downloadState.progress = 95;
          installImageBackendArchive(destPath, backend);
          try { fs.unlinkSync(destPath); } catch (_) {}
          downloadFinalized = true;
          downloadState.active = false;
          downloadState.progress = 100;
          downloadState.downloadedBytes = downloadedBytes;
          downloadState.error = null;
          downloadState.speed = "Complete";
          activeDownload = null;
          console.log(`  [backend-download] Installed ${backend.label} backend`);
        } catch (err) {
          failDownload(`Could not install ${backend.label} backend: ${err.message}`, err);
        }
      });
    });
  });

  request.on("error", (err) => failDownload(err.message, err));
  activeDownload = { request, fileStream, destPath, tempPath };
}

// ── Generation State (Real-time progress parser) ─────────────────────────────
let generationState = {
  active: false,
  step: 0,
  steps: 0,
  speed: "",
  decoding: false,
  backendMode: "",
  backendDevice: "",
};

function resetGenerationState() {
  generationState = {
    active: false,
    step: 0,
    steps: 0,
    speed: "",
    decoding: false,
    backendMode: "",
    backendDevice: "",
  };
}

function describeDownloadHttpError(statusCode, url, headers = {}) {
  const host = (() => {
    try { return new URL(url).hostname; } catch (_) { return ""; }
  })();
  const isHuggingFace = host.includes("huggingface.co") || host.includes("hf.co");
  const hfErrorCode = headers["x-error-code"];
  const hfErrorMessage = headers["x-error-message"];

  if (isHuggingFace && hfErrorCode === "GatedRepo") {
    return `HTTP ${statusCode}: Hugging Face says this model is gated. Open the model page in your browser, accept access/login, then use a Hugging Face token or download the file manually.`;
  }
  if (isHuggingFace && hfErrorMessage) {
    return `HTTP ${statusCode}: Hugging Face rejected the download request: ${hfErrorMessage}`;
  }

  if (statusCode === 401 || statusCode === 403) {
    return isHuggingFace
      ? `HTTP ${statusCode}: Hugging Face rejected the download request. If this model is public, retry after restarting the app; otherwise open the model page in your browser and accept any license/login requirement.`
      : `HTTP ${statusCode}: This download URL requires authorization or permission. Use a public direct download URL.`;
  }
  if (statusCode === 404) {
    return `HTTP 404: Model file not found. Check that the URL points directly to a .safetensors, .gguf, or .ckpt file.`;
  }
  return `HTTP ${statusCode}`;
}

function startModelDownload(url, overrideFilename = null, targetDir = MODELS, kind = "image", verification = {}) {
  // An "active" state with no live handle (server restarted, stream died) must
  // never block every later download for the rest of the session.
  if (downloadState.active && !activeDownload) {
    console.warn("  [download] Clearing an interrupted download state");
    downloadState = {
      active: false,
      filename: downloadState.filename || "",
      progress: 0,
      speed: "0 MB/s",
      eta: 0,
      totalBytes: 0,
      downloadedBytes: 0,
      error: "Previous download was interrupted",
      kind: downloadState.kind || "image",
    };
  }

  if (downloadState.active && !overrideFilename) {
    console.log("  [download] Already downloading a model");
    return;
  }

  // Convert HuggingFace viewer URL (/blob/) to direct download URL (/resolve/)
  if (url.includes("huggingface.co") && url.includes("/blob/")) {
    url = url.replace("/blob/", "/resolve/");
  }

  let filename = overrideFilename;
  if (!filename) {
    try {
      const parsed = new URL(url);
      filename = path.basename(decodeURIComponent(parsed.pathname));
    } catch (e) {
      console.error("Failed to parse URL filename:", e);
      filename = "";
    }
  }

  // Only real model files may be saved: a wrong, expired or login-protected
  // link must never drop an HTML error page into the models folder.
  const MODEL_FILE_EXTENSIONS = /\.(gguf|safetensors|ckpt|bin)$/i;
  const safeFilename = path.basename(String(filename || ""));
  if (!safeFilename || safeFilename !== String(filename || "") || !MODEL_FILE_EXTENSIONS.test(safeFilename)) {
    const message = `Refusing to download "${filename || url}": expected a direct .gguf, .safetensors, .ckpt or .bin model file.`;
    console.error("  [download]", message);
    downloadState = {
      active: false,
      filename: String(filename || ""),
      progress: 0,
      speed: "0 MB/s",
      eta: 0,
      totalBytes: 0,
      downloadedBytes: 0,
      error: message,
      kind,
    };
    return;
  }
  filename = safeFilename;
  // A missing USB folder must not be recreated on the internal disk at the old
  // mount point. Refuse first, keep the conversations, and let the folder come
  // back before anything is written.
  if (targetDir === LLM_MODELS) assertModelsFolder(LLM_MODELS, LLM_MODELS_DISPLAY);
  try { fs.mkdirSync(targetDir, { recursive: true }); } catch (_) {}

  const destPath = path.join(targetDir, filename);
  const tempPath = `${destPath}.part`;
  const expectedSha256 = String(verification.sha256 || "").trim().toLowerCase();
  const expectedBytes = Number(verification.sizeBytes) || 0;
  // The catalog usually knows the exact size before the first request. Refuse
  // now with the real numbers, instead of failing after a partial write.
  checkDownloadSpace(targetDir, destPath, expectedBytes);
  downloadState = {
    active: true,
    filename: filename,
    progress: 0,
    paused: false,
    speed: "0 MB/s",
    eta: 0,
    totalBytes: expectedBytes,
    downloadedBytes: 0,
    resumedFrom: 0,
    retrying: 0,
    retryMax: 0,
    error: null,
    kind,
    verified: false,
    expectedSha256,
    expectedBytes,
    actualSha256: "",
    startedAt: new Date().toISOString(),
    finishedAt: "",
  };

  console.log(`  [download] Starting download of ${filename} from ${url}`);

  const runId = ++downloadRun;
  let pausedByUser = false;
  lastDownloadRequest = { url, filename, targetDir, kind, verification };
  let downloadFinalized = false;
  const controller = downloadWithResume({
    url,
    destPath,
    headers: {
      "User-Agent": "Uncensored-AI-Studio/1.0 (+https://github.com/techjarves/Uncensored-AI-Studio)",
      "Accept": "application/octet-stream, application/x-safetensors, */*",
      "Referer": "https://huggingface.co/",
    },
    describeHttpError: (status, headers) => describeDownloadHttpError(status, url, headers),
    shouldAbort: () => pausedByUser,
    onHeaders: ({ totalBytes, resumedFrom }) => {
      downloadState.totalBytes = totalBytes;
      downloadState.downloadedBytes = resumedFrom;
      downloadState.resumedFrom = resumedFrom;
      if (resumedFrom > 0) {
        downloadState.speed = "Resuming";
        console.log(`  [download] Resuming ${filename} at ${formatBytes(resumedFrom)}`);
      }
      if (totalBytes > 0) {
        // The Content-Length can differ from the catalog size (or be unknown
        // for a pasted link), so check again before the first chunk is written.
        checkDownloadSpace(path.dirname(destPath), destPath, totalBytes);
      }
    },
    onProgress: ({ downloadedBytes, totalBytes, bytesPerSecond }) => {
      downloadState.downloadedBytes = downloadedBytes;
      downloadState.totalBytes = totalBytes;
      if (downloadState.retrying) downloadState.retrying = 0;
      if (bytesPerSecond > 0) downloadState.speed = `${(bytesPerSecond / (1024 * 1024)).toFixed(1)} MB/s`;
      if (totalBytes > 0) {
        downloadState.progress = Math.min(99, Math.round((downloadedBytes / totalBytes) * 100));
        downloadState.eta = bytesPerSecond > 0 ? Math.round((totalBytes - downloadedBytes) / bytesPerSecond) : 0;
      } else {
        downloadState.progress = -1; // Indeterminate: the server sent no length.
        downloadState.eta = -1;
      }
    },
    onRetry: ({ error, attempt, maxRetries, delayMs }) => {
      downloadState.speed = "Waiting to retry";
      downloadState.retrying = attempt;
      downloadState.retryMax = maxRetries;
      console.warn(`  [download] ${filename}: ${error.message} — retry ${attempt}/${maxRetries} in ${delayMs} ms`);
    },
  });
  activeDownload = {
    cancel: () => controller.cancel(),
    destPath,
    tempPath,
    pause: () => {
      pausedByUser = true;
      controller.cancel();
    },
  };

  controller.promise.then(async ({ bytes, resumedFrom }) => {
    if (runId !== downloadRun) return;
    if (destPath.toLowerCase().endsWith(".zip")) {
      try {
        const { execSync } = require("child_process");
        execSync(`unzip -o "${destPath}" -d "${path.dirname(destPath)}"`, { stdio: "ignore" });
        fs.unlinkSync(destPath);
      } catch (err) {
        console.error("Failed to unzip", err);
      }
    }

    // A complete transfer can still be a corrupted file. Check the exact size
    // and SHA-256 before the model becomes loadable, and remove a bad file so
    // the next try starts clean.
    if (expectedBytes > 0 || expectedSha256) {
      downloadState.speed = expectedSha256 ? "Verifying SHA-256" : "Verifying size";
      downloadState.progress = 99;
      try {
        const check = await verifyModelFile(destPath, { sizeBytes: expectedBytes, sha256: expectedSha256 });
        downloadState.verified = check.shaVerified || check.sizeVerified;
        downloadState.actualSha256 = check.sha256;
        downloadState.bytes = check.bytes;
        if (check.shaVerified) {
          writeExpectedChecksum(destPath, { sha256: check.sha256, sizeBytes: check.bytes, source: "download" });
        }
        console.log(`  [download] Verified ${filename}: ${formatBytes(check.bytes)}${check.shaVerified ? ` sha256 ${check.sha256.slice(0, 12)}…` : ""}`);
      } catch (verifyErr) {
        try { fs.unlinkSync(destPath); } catch (_) {}
        throw verifyErr;
      }
    }

    downloadState.active = false;
    downloadFinalized = true;
    downloadState.progress = 100;
    downloadState.downloadedBytes = bytes;
    downloadState.error = null;
    downloadState.code = null;
    downloadState.speed = "Complete";
    downloadState.finishedAt = new Date().toISOString();
    activeDownload = null;
    console.log(`  [download] Completed download of ${filename}${resumedFrom > 0 ? ` (resumed at ${formatBytes(resumedFrom)})` : ""}`);
  }).catch((err) => {
    if (runId !== downloadRun) return;
    const cancelled = err?.cancelled === true;
    if (cancelled && pausedByUser) {
      // Pause keeps the .part file: Resume asks for the rest with a Range.
      downloadState = {
        ...downloadState,
        active: false,
        paused: true,
        speed: "Paused",
        eta: 0,
        error: null,
        finishedAt: "",
      };
      activeDownload = null;
      console.log(`  [download] Paused ${filename} at ${formatBytes(fileSize(tempPath))}`);
      return;
    }
    if (cancelled) {
      try { fs.unlinkSync(tempPath); } catch (_) {}
      lastDownloadRequest = null;
    }
    downloadState.active = false;
    downloadState.paused = false;
    downloadState.code = cancelled ? "DOWNLOAD_CANCELLED" : (err?.code || (isDiskFullError(err) ? "DISK_FULL" : "DOWNLOAD_FAILED"));
    downloadState.error = cancelled
      ? "Download cancelled"
      : isDiskFullError(err)
        ? diskFullMessage(filename, err)
        : (err?.message || String(err));
    downloadState.speed = "";
    downloadState.verified = false;
    downloadState.finishedAt = new Date().toISOString();
    activeDownload = null;
    downloadFinalized = true;
    console.error(`  [download] ${downloadState.error}`);
  });
}

function pauseModelDownload() {
  if (!downloadState.active || !activeDownload || typeof activeDownload.pause !== "function") return false;
  const filename = downloadState.filename;
  downloadState.paused = true;
  downloadState.active = false;
  downloadState.speed = "Paused";
  downloadState.eta = 0;
  downloadRun += 1;
  activeDownload.pause();
  console.log(`  [download] Pause requested for ${filename}`);
  return true;
}

function resumeModelDownload() {
  if (!downloadState.paused || !lastDownloadRequest) return false;
  const request = lastDownloadRequest;
  downloadState.paused = false;
  downloadState.active = false;
  startModelDownload(request.url, request.filename, request.targetDir, request.kind, request.verification || {});
  return true;
}

function cancelModelDownload() {
  if (!downloadState.active) {
    // Cancel must also clean a paused download: its .part file is still there.
    if (downloadState.paused && lastDownloadRequest) {
      const request = lastDownloadRequest;
      try { fs.unlinkSync(path.join(request.targetDir, `${request.filename}.part`)); } catch (_) {}
      activeDownload = null;
      lastDownloadRequest = null;
      downloadRun += 1;
      downloadState = {
        ...downloadState,
        active: false,
        paused: false,
        progress: 0,
        speed: "0 MB/s",
        eta: 0,
        totalBytes: 0,
        downloadedBytes: 0,
        error: "Download cancelled",
        finishedAt: new Date().toISOString(),
      };
      console.log(`  [download] Cancelled paused download of ${request.filename}`);
      return true;
    }
    return false;
  }
  const filename = downloadState.filename;
  if (activeDownload) {
    if (activeDownload.process) {
      try { activeDownload.process.kill("SIGTERM"); } catch (_) {}
      setTimeout(() => { try { activeDownload?.process?.kill("SIGKILL"); } catch (_) {} }, 1000);
    } else {
      try { activeDownload.cancel?.(); } catch (_) {}
      try { activeDownload.request?.destroy(new Error("Download cancelled by user")); } catch (_) {}
      try { activeDownload.fileStream?.destroy(); } catch (_) {}
      // Stop means stop: the partial file goes too, so the next run starts clean.
      try { fs.unlinkSync(activeDownload.tempPath || activeDownload.destPath); } catch (_) {}
    }
  } else if (filename) {
    const targetDir = downloadState.kind === "text"
      ? LLM_MODELS
      : downloadState.kind === "speech"
        ? SPEECH_MODELS
        : downloadState.kind === "tts"
          ? TTS_MODELS
          : MODELS;
    try { fs.unlinkSync(`${path.join(targetDir, filename)}.part`); } catch (_) {}
  }
  activeDownload = null;
  lastDownloadRequest = null;
  downloadRun += 1;
  downloadState = {
    active: false,
    paused: false,
    filename,
    progress: 0,
    speed: "0 MB/s",
    eta: 0,
    totalBytes: 0,
    downloadedBytes: 0,
    error: "Download cancelled",
    kind: downloadState.kind || "image",
    startedAt: downloadState.startedAt || "",
    finishedAt: new Date().toISOString(),
  };
  console.log(`  [download] Cancelled download of ${filename}`);
  return true;
}

// ── Parallel batch downloader (multi-model, concurrent) ───────────────────────
// Lets the app download several models at once. Each item streams independently
// and up to PARALLEL_LIMIT run at the same time; the next queued item starts as
// soon as a slot frees up. State is keyed by filename so progress is per-model.
const PARALLEL_LIMIT = 3;
const parallelDownloads = new Map(); // filename -> state
const parallelActive = new Map();    // filename -> { request, fileStream, tempPath, destPath }
let parallelBatchState = { running:false, total:0, completed:0, failed:0, cancelled:false, startedAt:0 };

function parallelTargetDir(kind) {
  if (kind === "text") return LLM_MODELS;
  if (kind === "speech") return SPEECH_MODELS;
  if (kind === "tts") return TTS_MODELS;
  return MODELS;
}

// Starts one file download and resolves when it fully finishes (or fails).
function startParallelItemDownload({ filename, url, kind }) {
  return new Promise((resolveItem) => {
    if (parallelDownloads.has(filename)) { resolveItem(); return; }
    const targetDir = parallelTargetDir(kind);
    const destPath = path.join(targetDir, filename);
    const tempPath = `${destPath}.part`;
    if (fs.existsSync(destPath)) {
      parallelDownloads.set(filename, { filename, url, kind, active:false, progress:100, speed:"Complete", eta:0, totalBytes:0, downloadedBytes:0, error:null, startedAt: new Date().toISOString(), finishedAt: new Date().toISOString() });
      parallelBatchState.completed++;
      resolveItem();
      return;
    }

    const state = { filename, url, kind, active:true, progress:0, speed:"0 MB/s", eta:0, totalBytes:0, downloadedBytes:0, error:null, startedAt: new Date().toISOString(), finishedAt:"" };
    parallelDownloads.set(filename, state);

    const controller = downloadWithResume({
      url,
      destPath,
      headers: {
        "User-Agent": "Uncensored-AI-Studio/1.0 (+https://github.com/techjarves/Uncensored-AI-Studio)",
        "Accept": "application/octet-stream, application/x-safetensors, */*",
        "Referer": "https://huggingface.co/",
      },
      describeHttpError: (status, headers, target) => describeDownloadHttpError(status, target || url, headers),
      onHeaders: ({ totalBytes, resumedFrom }) => {
        state.totalBytes = totalBytes;
        state.downloadedBytes = resumedFrom;
        state.resumedFrom = resumedFrom;
        if (resumedFrom > 0) {
          console.log(`  [parallel-download] Resuming ${filename} at ${formatBytes(resumedFrom)}`);
        }
        if (totalBytes > 0) checkDownloadSpace(path.dirname(destPath), destPath, totalBytes);
      },
      onProgress: ({ downloadedBytes, totalBytes, bytesPerSecond }) => {
        if (parallelBatchState.cancelled) return;
        state.downloadedBytes = downloadedBytes;
        state.totalBytes = totalBytes;
        if (state.retrying) state.retrying = 0;
        if (bytesPerSecond > 0) state.speed = `${(bytesPerSecond / (1024 * 1024)).toFixed(1)} MB/s`;
        if (totalBytes > 0) {
          state.progress = Math.min(99, Math.round((downloadedBytes / totalBytes) * 100));
          state.eta = bytesPerSecond > 0 ? Math.round((totalBytes - downloadedBytes) / bytesPerSecond) : 0;
        } else {
          state.progress = -1;
          state.eta = -1;
        }
      },
      onRetry: ({ error, attempt, maxRetries }) => {
        if (parallelBatchState.cancelled) return;
        state.speed = "Waiting to retry";
        state.retrying = attempt;
        state.retryMax = maxRetries;
        console.warn(`  [parallel-download] ${filename}: ${error.message} — retry ${attempt}/${maxRetries}`);
      },
    });

    parallelActive.set(filename, { cancel: () => controller.cancel(), tempPath, destPath });

    controller.promise.then(({ bytes, resumedFrom }) => {
      if (destPath.toLowerCase().endsWith(".zip")) {
        try {
          const { execSync } = require("child_process");
          execSync(`unzip -o "${destPath}" -d "${path.dirname(destPath)}"`, { stdio: "ignore" });
          fs.unlinkSync(destPath);
        } catch (err) { console.error("Failed to unzip", err); }
      }
      state.active = false;
      state.progress = 100;
      state.downloadedBytes = bytes;
      state.speed = "Complete";
      state.error = null;
      state.finishedAt = new Date().toISOString();
      parallelBatchState.completed++;
      parallelActive.delete(filename);
      console.log(`  [parallel-download] Completed ${filename}${resumedFrom > 0 ? ` (resumed at ${formatBytes(resumedFrom)})` : ""}`);
      resolveItem();
    }).catch((err) => {
      const cancelled = err?.cancelled === true || parallelBatchState.cancelled;
      state.active = false;
      state.error = cancelled ? "Download cancelled" : (err?.message || String(err));
      state.speed = "";
      state.finishedAt = new Date().toISOString();
      parallelActive.delete(filename);
      if (cancelled) {
        try { fs.unlinkSync(tempPath); } catch (_) {}
      } else {
        parallelBatchState.failed++;
      }
      console.error("  [parallel-download]", state.error);
      resolveItem();
    });
  });
}

async function runParallelBatch(items, kind) {
  parallelBatchState = { running:true, total:items.length, completed:0, failed:0, cancelled:false, startedAt:Date.now() };
  parallelDownloads.clear();
  let cursor = 0;
  const worker = async () => {
    while (cursor < items.length && parallelBatchState.running) {
      const item = items[cursor++];
      await startParallelItemDownload({ filename:item.filename, url:item.url, kind:item.kind || kind });
    }
  };
  const workerCount = Math.max(1, Math.min(PARALLEL_LIMIT, items.length));
  await Promise.all(Array.from({ length: workerCount }, () => worker()));
  parallelBatchState.running = false;
}

function startParallelBatch(items, kind) {
  if (!Array.isArray(items) || items.length === 0) return { ok:false, error:"No files to download." };
  if (parallelBatchState.running) return { ok:false, error:"A parallel batch is already downloading." };
  runParallelBatch(items, kind); // background
  return { ok:true, total:items.length, limit:PARALLEL_LIMIT };
}

function cancelParallelBatch() {
  const wasActive = parallelBatchState.running || parallelActive.size > 0;
  parallelBatchState.cancelled = true;
  parallelBatchState.running = false;
  for (const [filename, handle] of parallelActive) {
    try { handle.cancel?.(); } catch (_) {}
    try { handle.request?.destroy(new Error("Download cancelled by user")); } catch (_) {}
    try { handle.fileStream?.destroy(); } catch (_) {}
    try { fs.unlinkSync(handle.tempPath); } catch (_) {}
    const st = parallelDownloads.get(filename);
    if (st) { st.active = false; st.error = "Download cancelled"; }
  }
  parallelActive.clear();
  return wasActive;
}

function getParallelBatchProgress() {
  return {
    running: parallelBatchState.running,
    cancelled: parallelBatchState.cancelled,
    limit: PARALLEL_LIMIT,
    total: parallelBatchState.total,
    completed: parallelBatchState.completed,
    failed: parallelBatchState.failed,
    startedAt: parallelBatchState.startedAt,
    items: [...parallelDownloads.values()],
  };
}

// Resolve a pasted Hugging Face page/link into the best downloadable model file(s).
// Accepts a repo page URL (https://huggingface.co/owner/repo) or a direct file URL.
async function resolveHuggingFaceLink(link) {
  const raw = String(link || "").trim();
  if (!raw) throw new Error("Paste a Hugging Face link first.");
  const parsed = new URL(raw);
  const host = parsed.hostname.toLowerCase().replace(/^www\./i, "");
  if (host !== "huggingface.co" && host !== "hf.co") {
    throw new Error("Only huggingface.co links are supported here. For other hosts, use the direct download box.");
  }
  const parts = parsed.pathname.split("/").filter(Boolean);
  if (parts.length < 2) throw new Error("Could not read the model repo from that link.");
  const repoId = `${decodeURIComponent(parts[0])}/${decodeURIComponent(parts[1])}`;

  // Direct file URL (/resolve/ or /blob/) — return that single file.
  const fileIndex = parts.findIndex((p) => p === "resolve" || p === "blob");
  if (fileIndex >= 0 && fileIndex + 2 < parts.length) {
    const revision = decodeURIComponent(parts[fileIndex + 1] || "main");
    const repositoryFilename = parts.slice(fileIndex + 2).map(decodeURIComponent).join("/");
    const filename = path.basename(repositoryFilename);
    return {
      kind: classifyHfUrl(raw),
      sourceUrl: raw,
      files: [{
        filename,
        url: `https://huggingface.co/${repoId}/resolve/${encodeURIComponent(revision)}/${repositoryFilename.split("/").map(encodeURIComponent).join("/")}`,
        size: 0,
        notes: "",
      }],
    };
  }

  // Repo page — list files and pick the best single-file weights.
  const tree = await requestHttpsJson(`https://huggingface.co/api/models/${repoId}/tree/main?recursive=true`);
  const entries = Array.isArray(tree) ? tree : [];
  const allFiles = entries
    .filter((e) => e && (e.type === "file" || e.lfs)) // lfs-only entries may omit type
    .filter((e) => typeof (e.path || e.rfilename) === "string")
    .map((e) => ({ name: e.path || e.rfilename, size: Number(e.lfs?.size || e.size || 0) }));

  const ggufs = allFiles.filter((f) => f.name.toLowerCase().endsWith(".gguf"));
  const safetensors = allFiles.filter((f) => f.name.toLowerCase().endsWith(".safetensors"));
  const ckpts = allFiles.filter((f) => f.name.toLowerCase().endsWith(".ckpt"));
  const bins = allFiles.filter((f) => f.name.toLowerCase().endsWith(".bin"));

  const pick = (list) => list.slice().sort((a, b) => b.size - a.size)[0];
  const buildUrl = (repositoryFilename) =>
    `https://huggingface.co/${repoId}/resolve/main/${repositoryFilename.split("/").map(encodeURIComponent).join("/")}`;

  let kind; let main;
  if (ggufs.length > 0) {
    kind = "text";
    const prefer = ["q4_k_m", "q5_k_m", "q4_k_s", "q4_0", "q3_k_m", "q6_k", "q8_0"];
    main = ggufs.find((f) => prefer.includes(f.name.toLowerCase().match(/(q\d(?:_k_[ms])?|q\d_\d)/)?.[0]))
      || ggufs.find((f) => /q4|q5/i.test(f.name))
      || pick(ggufs);
    if (!main) main = pick(ggufs);
  } else if (safetensors.length > 0 || ckpts.length > 0) {
    kind = "image";
    const weights = safetensors.length > 0 ? safetensors : ckpts;
    // Prefer the full UNet checkpoint, never aux components.
    main = weights.find((f) => !/(^|\/)(vae|text_encoder|text-encoder|feature_extractor|tokenizer)/i.test(f.name))
      || pick(weights);
  } else if (bins.length > 0) {
    kind = "speech";
    main = pick(bins);
  } else {
    throw new Error("No single-file weights (.gguf/.safetensors/.ckpt/.bin) found in that model repo.");
  }

  // Vision / multimodal text repos: the server auto-detects and downloads the
  // matching mmproj companion when the main .gguf is requested, so we only need
  // to return the main file here and avoid double-downloading the projector.
  return {
    kind,
    sourceUrl: raw,
    files: [{
      filename: path.basename(main.name),
      url: buildUrl(main.name),
      size: main.size,
      notes: "",
    }],
  };
}

// ── MIME types ────────────────────────────────────────────────────────────────
const MIME = {
  ".html": "text/html", ".js": "application/javascript",
  ".css":  "text/css",  ".png": "image/png",
  ".jpg":  "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".svg": "image/svg+xml",
  ".ico":  "image/x-icon", ".json": "application/json", ".webmanifest": "application/manifest+json",
  ".wav": "audio/wav", ".txt": "text/plain",
  ".woff2":"font/woff2", ".woff": "font/woff", ".ttf": "font/ttf",
  ".mp4":  "video/mp4", ".webm": "video/webm", ".mov": "video/quicktime",
};

function isModelFile(filename) {
  const lower = String(filename || "").toLowerCase();
  if (lower.endsWith(".safetensors") || lower.endsWith(".gguf") || lower.endsWith(".ckpt") || lower.endsWith(".coreml") || lower.endsWith(".coreml.zip")) {
    return true;
  }
  const fullPath = path.join(MODELS, filename);
  try {
    const stat = fs.statSync(fullPath);
    if (stat.isDirectory()) {
      const files = fs.readdirSync(fullPath).map(f => f.toLowerCase());
      const hasTextEncoder = files.includes("text_encoder.mlpackage") || 
                             files.includes("text_encoder.mlmodelc") ||
                             files.includes("textencoder.mlpackage") || 
                             files.includes("textencoder.mlmodelc");
      
      const hasUnet = files.includes("unet.mlpackage") || 
                      files.includes("unet.mlmodelc");
                      
      if (hasTextEncoder && hasUnet) return true;
      
      const checkSubdirs = ["split_einsum/packages", "split_einsum/compiled", "original/packages", "original/compiled", "split_einsum", "original"];
      for (const subdir of checkSubdirs) {
        const subPath = path.join(fullPath, subdir);
        if (fs.existsSync(subPath)) {
          const subFiles = fs.readdirSync(subPath).map(f => f.toLowerCase());
          const subTextEncoder = subFiles.includes("text_encoder.mlpackage") || 
                                 subFiles.includes("text_encoder.mlmodelc") ||
                                 subFiles.includes("textencoder.mlpackage") || 
                                 subFiles.includes("textencoder.mlmodelc");
          const subUnet = subFiles.includes("unet.mlpackage") || 
                          subFiles.includes("unet.mlmodelc");
          if (subTextEncoder && subUnet) return true;
        }
      }
    }
  } catch (_) {}
  return false;
}

function formatBytes(bytes) {
  const value = Number(bytes) || 0;
  if (value <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const idx = Math.min(units.length - 1, Math.floor(Math.log(value) / Math.log(1024)));
  return `${(value / (1024 ** idx)).toFixed(idx === 0 ? 0 : 1)} ${units[idx]}`;
}

function getModelLoadIssue(modelPath) {
  const filename = path.basename(modelPath || "");
  const lower = filename.toLowerCase();
  const ext = path.extname(lower);
  if (!modelPath || !fs.existsSync(modelPath)) {
    return `Model file not found: ${filename || "unknown model"}`;
  }

  const size = getPathSize(modelPath);
  if (size < 128 * 1024 * 1024) {
    return `${filename} is too small to be a complete image model (${formatBytes(size)}). Delete it and download/import it again.`;
  }

  if (ext === ".gguf") {
    const knownDiffusionOnlyGguf =
      lower === "stable-diffusion-xl-base-1.0-q4_0.gguf" ||
      lower.includes("stable-diffusion-xl-base-1.0");
    const requiresSeparateComponents =
      knownDiffusionOnlyGguf ||
      lower.includes("z_image") ||
      lower.includes("z-image") ||
      lower.includes("zimage") ||
      lower.includes("qwen") ||
      lower.includes("hidream") ||
      lower.includes("hunyuan") ||
      lower.includes("wan") ||
      lower.includes("flux");

    if (requiresSeparateComponents) {
      if (knownDiffusionOnlyGguf) {
        return `${filename} is not supported as a one-click model in this app. This SDXL GGUF is a diffusion-only component and needs matching VAE/text encoder files instead of being loaded with --model. Use one of the recommended Safetensors SDXL/SD 1.5 checkpoints, or import a complete single-file GGUF checkpoint.`;
      }
      return `${filename} looks like a multi-file diffusion GGUF. This app currently loads single-file SD 1.5/SDXL checkpoints directly. Models like Z-Image, Qwen, Flux, HiDream, Hunyuan, and Wan usually need extra files such as VAE/text encoders and must be launched with --diffusion-model instead of --model.`;
    }
  }

  return null;
}

function describeBackendError(rawError, modelPath) {
  const raw = String(rawError || "").trim();
  const filename = path.basename(modelPath || "");
  const lower = filename.toLowerCase();

  if (raw.includes("read tensor data failed") || raw.includes("load tensors from file failed")) {
    return `${raw}\n\n${filename || "The selected model"} is present but appears incomplete or corrupted. Delete it from Local Models and download/import it again.`;
  }

  if (!raw.includes("new_sd_ctx_t failed")) return raw;

  if (lower.endsWith(".gguf")) {
    if (lower === "stable-diffusion-xl-base-1.0-q4_0.gguf" || lower.includes("stable-diffusion-xl-base-1.0")) {
      return `${raw}\n\n${filename} is not supported as a one-click model in this app. This SDXL GGUF is a diffusion-only component and needs matching VAE/text encoder files instead of being loaded with --model. Use one of the recommended Safetensors SDXL/SD 1.5 checkpoints, or import a complete single-file GGUF checkpoint.`;
    }
    return `${raw}\n\n${filename} could not be loaded as a single checkpoint. Some GGUF files are only the diffusion part of a larger workflow and need separate VAE/text encoder files. Try a recommended SD 1.5/SDXL model, or re-download/import the file if this is meant to be a single-file SD/SDXL GGUF.`;
  }

  return `${raw}\n\nThe backend could not create the model context. Common causes are a corrupt/incomplete model file, unsupported checkpoint type, or not enough free RAM/VRAM. Delete and re-download the model, then try CPU or Vulkan mode at 512x512.`;
}

function describeLinuxRuntimeLinkerError(rawError) {
  const raw = String(rawError || "").trim();
  const lower = raw.toLowerCase();
  if (osPlatform !== "linux") return null;
  if (!lower.includes("glibc") && !lower.includes("libstdc++") && !lower.includes("libc.so.6")) return null;

  const needsGlibc = raw.match(/GLIBC_([0-9.]+)/)?.[1];
  const needsGlibcxx = raw.match(/GLIBCXX_([0-9.]+)/)?.[1];
  const requirements = [];
  if (needsGlibc) requirements.push(`glibc ${needsGlibc}+`);
  if (needsGlibcxx) requirements.push(`GLIBCXX_${needsGlibcxx}+`);
  const requirementText = requirements.length ? requirements.join(" and ") : "newer glibc/libstdc++ runtime libraries";

  return `${raw}\n\nThe selected model is not the problem. The Linux backend binary cannot start because this OS is missing ${requirementText}. The bundled Linux backends are built for Ubuntu 24.04-era systems. Use Ubuntu 24.04+, Fedora 40+, another glibc 2.38+ distro, or build stable-diffusion.cpp from source on this machine.`;
}

function describeBackendExitCode(code, backendPath) {
  const numericCode = Number(code);
  if (osPlatform === "win32" && numericCode === 3221225781) {
    const backendName = path.basename(backendPath || BACKEND_PATH || "backend");
    const lowerBackend = backendName.toLowerCase();
    const isVulkan = lowerBackend.includes("vulkan");
    const isCuda = lowerBackend.includes("cuda");
    const likelyMissing = isVulkan
      ? "the Vulkan runtime/driver DLL, such as vulkan-1.dll"
      : isCuda
        ? "a CUDA runtime DLL or NVIDIA driver component"
        : "a required backend DLL";
    const driverHint = isVulkan
      ? "Install or update the GPU vendor driver with Vulkan support, then run setup again so the Vulkan backend folder is repaired."
      : isCuda
        ? "Install or update the NVIDIA driver, then run setup again so the CUDA backend folder is repaired."
        : "Update the GPU driver, then run setup again so the backend folder is repaired.";

    return `exited with code ${code} (0xC0000135: required DLL not found).\n\nWindows could not start ${backendName} because ${likelyMissing} is missing or not loadable. ${driverHint}\n\nIf you are using an AMD/Intel GPU, update the AMD/Intel graphics driver first. If the GPU is too old for the current Vulkan backend, switch the backend to CPU.`;
  }

  return `exited with code ${code}`;
}

function getModelInfo(filename) {
  const safeFilename = path.basename(filename || "");
  const fullPath = path.join(MODELS, safeFilename);
  const stats = fs.statSync(fullPath);
  
  if (stats.isDirectory()) {
    const dirSize = getPathSize(fullPath);
    return {
      filename: safeFilename,
      sizeBytes: dirSize,
      size: formatBytes(dirSize),
      format: "CoreML",
    };
  }

  return {
    filename: safeFilename,
    sizeBytes: stats.size,
    size: formatBytes(stats.size),
    addedAt: modelInventory.addedAtFromStats(stats),
  };
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = "";
    let bytes = 0;
    req.on("data", chunk => {
      bytes += chunk.length;
      if (bytes > MAX_JSON_BODY_BYTES) {
        reject(new Error(`Request body is too large. Limit is ${Math.round(MAX_JSON_BODY_BYTES / (1024 * 1024))} MB.`));
        req.destroy();
        return;
      }
      data += chunk;
    });
    req.on("end",  () => { try { resolve(JSON.parse(data || "{}")); } catch(e) { reject(new Error("Invalid JSON request body")); } });
    req.on("error", reject);
  });
}

async function readJsonBody(req, res) {
  try {
    return await readBody(req);
  } catch (err) {
    json(res, err.message.includes("too large") ? 413 : 400, { ok: false, error: err.message });
    return null;
  }
}

function safeOutputName(value) {
  return String(value || "")
    .replace(/[^a-z0-9._-]/gi, "_")
    .replace(/_+/g, "_")
    .slice(0, 120);
}

function sanitizeChatMessageForStorage(message) {
  if (!message || typeof message !== "object") return null;
  const role = String(message.role || "").trim();
  if (!["system", "user", "assistant"].includes(role)) return null;
  let content = message.content;
  if (Array.isArray(content)) {
    content = content.map((item) => {
      if (!item || typeof item !== "object") return item;
      if (item.type === "image_url") {
        return { type: "text", text: "[Attached image omitted from saved chat history]" };
      }
      return item;
    });
  } else if (typeof content !== "string") {
    content = content === undefined || content === null ? "" : String(content);
  }
  return {
    ...message,
    role,
    content,
  };
}

function sanitizeChatSettingsForStorage(value = {}) {
  const source = value && typeof value === "object" ? value : {};
  const temperature = Number(source.temperature);
  const topP = Number(source.topP);
  const maxTokens = Number(source.maxTokens);
  return {
    systemPrompt: String(source.systemPrompt ?? "").slice(0, 8000),
    temperature: Number.isFinite(temperature) ? Math.min(2, Math.max(0, temperature)) : 0.7,
    topP: Number.isFinite(topP) ? Math.min(1, Math.max(0.05, topP)) : 0.95,
    maxTokens: Number.isFinite(maxTokens) ? Math.min(8192, Math.max(16, Math.round(maxTokens))) : 1024,
    model: String(source.model ?? "").trim().slice(0, 260),
  };
}

function sanitizeConversationTags(value) {
  const list = Array.isArray(value) ? value : String(value ?? "").split(/[,;]+/);
  const seen = new Set();
  const tags = [];
  for (const item of list) {
    const tag = String(item ?? "").replace(/[,;]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 32);
    const key = tag.toLocaleLowerCase();
    if (!tag || seen.has(key)) continue;
    seen.add(key);
    tags.push(tag);
    if (tags.length >= 8) break;
  }
  return tags;
}

function sanitizeChatConversationForStorage(conversation = {}) {
  const now = Date.now();
  const id = safeOutputName(conversation.id || `chat_${now}`) || `chat_${now}`;
  const messages = Array.isArray(conversation.messages)
    ? conversation.messages.map(sanitizeChatMessageForStorage).filter(Boolean)
    : [];
  const timestamp = Number(conversation.timestamp) || now;
  return {
    id,
    title: String(conversation.title || "Chat Session").slice(0, 160),
    model: String(conversation.model || ""),
    chatSettings: sanitizeChatSettingsForStorage(conversation.chatSettings),
    tags: sanitizeConversationTags(conversation.tags),
    tagsUpdatedAt: Math.max(0, Number(conversation.tagsUpdatedAt) || 0),
    messages,
    timestamp,
    // A pinned conversation stays at the top of every list.
    pinned: conversation.pinned === true,
    pinnedAt: conversation.pinned === true ? (Number(conversation.pinnedAt) || now) : null,
    // An archived conversation keeps its messages and leaves the main list.
    archived: conversation.archived === true,
    archivedAt: conversation.archived === true ? (Number(conversation.archivedAt) || now) : null,
    createdAt: conversation.createdAt || new Date(timestamp).toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

function getChatConversationPath(id, chatHistoryDir = CHAT_HISTORY) {
  const safeId = safeOutputName(id);
  if (!safeId) throw new Error("A chat id is required.");
  const filePath = path.join(chatHistoryDir, `${safeId}.json`);
  if (!pathInside(filePath, chatHistoryDir)) {
    throw new Error("Invalid chat id.");
  }
  return filePath;
}

function storageWriteError(err, what) {
  if (!err) return err;
  if (["ENOSPC", "EROFS", "EIO", "ENODEV", "ENOENT", "EBUSY"].includes(err.code)) {
    const message = err.code === "ENOSPC"
      ? `The disk is full. Could not save the ${what} on the USB key. The previous copy is still intact. Free space on the key, then try again.`
      : `Could not save the ${what} on the USB key (${err.code}). The previous copy is still intact. Check that the key is plugged in and has free space, then try again.`;
    const next = new Error(message);
    next.code = err.code;
    next.statusCode = err.code === "ENOSPC" ? 507 : 503;
    return next;
  }
  return err;
}

function saveChatConversation(conversation = {}, chatHistoryDir = CHAT_HISTORY) {
  const saved = sanitizeChatConversationForStorage(conversation);
  const filePath = getChatConversationPath(saved.id, chatHistoryDir);
  try {
    // Temporary file, flush, rename: a pulled stick leaves the old chat whole.
    atomicStore.writeJsonAtomic(filePath, saved);
  } catch (err) {
    throw storageWriteError(err, "conversation");
  }
  // Keep the app folder within the same limit as the browser copy.
  try {
    const all = listChatConversations(chatHistoryDir);
    if (all.length > MAX_CHAT_CONVERSATIONS) {
      for (const old of all.slice(MAX_CHAT_CONVERSATIONS)) deleteChatConversation(old.id, chatHistoryDir);
    }
  } catch (_) {}
  return saved;
}

function listChatConversations(chatHistoryDir = CHAT_HISTORY) {
  try {
    return fs.readdirSync(chatHistoryDir)
      .filter((file) => file.toLowerCase().endsWith(".json"))
      .map((file) => {
        try {
          const filePath = path.join(chatHistoryDir, file);
          if (!pathInside(filePath, chatHistoryDir)) return null;
          // A damaged file is repaired from its backup or moved aside here, so
          // one bad save never hides every other conversation.
          const read = atomicStore.readJsonRecovering(filePath);
          if (!read.ok) return null;
          const conversation = read.data;
          const stat = fs.statSync(filePath);
          return {
            ...conversation,
            filename: file,
            modifiedAt: stat.mtime.toISOString(),
            sizeBytes: stat.size,
            size: formatBytes(stat.size),
          };
        } catch (_) {
          return null;
        }
      })
      .filter(Boolean)
      .sort((a, b) => {
        const pinnedA = a.pinned ? 1 : 0;
        const pinnedB = b.pinned ? 1 : 0;
        if (pinnedA !== pinnedB) return pinnedB - pinnedA;
        return Number(b.timestamp || 0) - Number(a.timestamp || 0);
      });
  } catch (_) {
    return [];
  }
}

function deleteChatConversation(id, chatHistoryDir = CHAT_HISTORY) {
  const filePath = getChatConversationPath(id, chatHistoryDir);
  if (fs.existsSync(filePath)) {
    fs.unlinkSync(filePath);
    return true;
  }
  return false;
}

function clearChatConversations(chatHistoryDir = CHAT_HISTORY) {
  let removed = 0;
  try {
    for (const file of fs.readdirSync(chatHistoryDir)) {
      if (!file.toLowerCase().endsWith(".json")) continue;
      const filePath = path.join(chatHistoryDir, file);
      if (!pathInside(filePath, chatHistoryDir)) continue;
      fs.unlinkSync(filePath);
      removed += 1;
    }
  } catch (_) {}
  return removed;
}

function saveGeneratedOutput(imageDataUrl, metadata = {}, thumbnailDataUrl = "") {
  const match = String(imageDataUrl || "").match(/^data:(image\/(?:png|jpeg|jpg|webp));base64,(.+)$/);
  if (!match) {
    throw new Error("Expected a real base64 PNG, JPEG, or WebP image data URL");
  }

  const mime = match[1];
  const extByMime = {
    "image/png": ".png",
    "image/jpeg": ".jpg",
    "image/jpg": ".jpg",
    "image/webp": ".webp",
  };
  const ext = extByMime[mime] || ".png";
  const imageBuffer = Buffer.from(match[2], "base64");
  const isPng = imageBuffer.length > 8 &&
    imageBuffer[0] === 0x89 &&
    imageBuffer[1] === 0x50 &&
    imageBuffer[2] === 0x4e &&
    imageBuffer[3] === 0x47;
  const isJpeg = imageBuffer.length > 3 &&
    imageBuffer[0] === 0xff &&
    imageBuffer[1] === 0xd8 &&
    imageBuffer[2] === 0xff;
  const isWebp = imageBuffer.length > 12 &&
    imageBuffer.toString("ascii", 0, 4) === "RIFF" &&
    imageBuffer.toString("ascii", 8, 12) === "WEBP";
  if ((mime === "image/png" && !isPng) ||
      ((mime === "image/jpeg" || mime === "image/jpg") && !isJpeg) ||
      (mime === "image/webp" && !isWebp)) {
    throw new Error("Generated image payload did not match its declared image format.");
  }
  const createdAt = new Date().toISOString();
  const stamp = createdAt.replace(/[:.]/g, "-");
  const seed = metadata.seed !== undefined && metadata.seed !== null ? `-${safeOutputName(metadata.seed)}` : "";
  const baseName = `output-${stamp}${seed}`;
  const imageFilename = `${baseName}${ext}`;
  const metadataFilename = `${baseName}.json`;
  const imagePath = path.join(OUTPUTS, imageFilename);
  const metadataPath = path.join(OUTPUTS, metadataFilename);

  fs.writeFileSync(imagePath, imageBuffer);
  const savedMetadata = {
    ...metadata,
    createdAt,
    image: imageFilename,
    metadata: metadataFilename,
  };
  fs.writeFileSync(metadataPath, JSON.stringify(savedMetadata, null, 2), "utf8");
  ensureOutputThumbnail(imageFilename, imagePath, thumbnailDataUrl);
  console.log(`  [api] Saved generated output: ${imageFilename}`);
  return savedMetadata;
}

/** Store the browser-made thumbnail, or ask ffmpeg for one in the background. */
function ensureOutputThumbnail(imageFilename, imagePath, dataUrl = "") {
  if (dataUrl) {
    try {
      const { buffer } = thumbnailLib.parseThumbnailDataUrl(dataUrl);
      thumbnailLib.writeThumbnail(THUMBS, imageFilename, buffer);
      return;
    } catch (err) {
      console.error(`  [thumb] Browser thumbnail rejected for ${imageFilename}: ${err.message}`);
    }
  }
  outputThumbnailer.ensure(imageFilename, imagePath).catch((err) => {
    console.error(`  [thumb] Could not make a thumbnail for ${imageFilename}: ${err.message}`);
  });
}

function listGeneratedOutputs() {
  try {
    return fs.readdirSync(OUTPUTS)
      .filter(file => file.toLowerCase().endsWith(".json"))
      .map(file => {
        try {
          const metadata = JSON.parse(fs.readFileSync(path.join(OUTPUTS, file), "utf8"));
          const image = String(metadata.image || "");
          return {
            ...metadata,
            filename: image,
            url: `/api/output-file?filename=${encodeURIComponent(image)}`,
            thumbUrl: image ? `/api/output-thumb?filename=${encodeURIComponent(image)}` : "",
          };
        } catch (_) {
          return null;
        }
      })
      .filter(Boolean)
      .sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")));
  } catch (_) {
    return [];
  }
}

function deleteGeneratedOutputs(outputs = []) {
  const deleted = [];
  for (const output of outputs) {
    const imageFilename = path.basename(output?.image || output?.filename || "");
    const metadataFilename = path.basename(output?.metadata || "");
    if (!imageFilename && !metadataFilename) continue;

    const targets = new Set();
    if (imageFilename) targets.add(imageFilename);
    if (metadataFilename) targets.add(metadataFilename);

    if (!metadataFilename && imageFilename) {
      const stem = imageFilename.replace(/\.[^.]+$/, "");
      targets.add(`${stem}.json`);
    }

    for (const filename of targets) {
      const filePath = path.join(OUTPUTS, filename);
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
        deleted.push(filename);
      }
    }
    if (imageFilename) thumbnailLib.deleteThumbnail(THUMBS, imageFilename);
  }
  return deleted;
}

// A file from the user's computer is written once, hashed while it arrives,
// checked against the free space and against the other files, then renamed.
async function importTextModelUpload(req, filename, targetDir) {
  const safeFilename = path.basename(String(filename || ""));
  if (!safeFilename || !safeFilename.toLowerCase().endsWith(".gguf")) {
    const err = new Error("The file must end with .gguf");
    err.statusCode = 400;
    throw err;
  }
  const expectedBytes = Number(req.headers["content-length"]);
  if (!Number.isFinite(expectedBytes) || expectedBytes <= 0) {
    const err = new Error("The browser did not send the file size. Try the import again.");
    err.statusCode = 411;
    throw err;
  }
  const destPath = path.join(targetDir, safeFilename);
  const freeBytes = systemDiskSpace(targetDir, { fresh: true })?.free;
  const plan = planDownloadSpace({ fileBytes: expectedBytes, freeBytes, headroomBytes: 0 });
  if (!plan.enough) {
    req.resume();
    const err = new Error(
      `Not enough space for ${safeFilename}: ${formatBytes(expectedBytes)} needed, but only ` +
      `${formatBytes(plan.freeBytes)} is free. Delete an unused model in Model Manager or free space ` +
      `on the USB key, then try again. No file was kept.`
    );
    err.code = "INSUFFICIENT_DISK_SPACE";
    err.statusCode = 507;
    err.details = { filename: safeFilename, neededBytes: expectedBytes, freeBytes: plan.freeBytes };
    throw err;
  }

  return await new Promise((resolve, reject) => {
    const tempPath = `${destPath}.part-${process.pid}-${Date.now()}`;
    const out = fs.createWriteStream(tempPath, { flags: "wx" });
    const hash = crypto.createHash("sha256");
    let receivedBytes = 0;
    let finished = false;

    const cleanup = () => {
      if (finished) return;
      finished = true;
      out.destroy();
      try { fs.unlinkSync(tempPath); } catch (_) {}
    };
    const fail = (err) => {
      cleanup();
      reject(err);
    };

    req.on("data", (chunk) => {
      receivedBytes += chunk.length;
      hash.update(chunk);
    });
    req.on("error", fail);
    req.on("aborted", () => fail(Object.assign(new Error("Import cancelled by user"), { code: "IMPORT_ABORTED" })));
    req.pipe(out);
    out.on("error", fail);
    out.on("finish", async () => {
      if (finished) return;
      if (receivedBytes !== expectedBytes) {
        fail(Object.assign(new Error(
          `The upload stopped at ${formatBytes(receivedBytes)} of ${formatBytes(expectedBytes)}. No file was kept.`
        ), { statusCode: 400, code: "INCOMPLETE_UPLOAD" }));
        return;
      }
      try {
        const sha256 = hash.digest("hex");

        // Same bytes under another name: do not keep a second copy.
        let duplicate = "";
        for (const name of fs.readdirSync(targetDir)) {
          if (!name.toLowerCase().endsWith(".gguf") || path.join(targetDir, name) === tempPath) continue;
          const otherPath = path.join(targetDir, name);
          let stat;
          try { stat = fs.statSync(otherPath); } catch (_) { continue; }
          if (!stat.isFile() || stat.size !== receivedBytes) continue;
          const known = readExpectedChecksum(otherPath)?.sha256;
          const otherHash = known || await sha256File(otherPath);
          if (otherHash === sha256) { duplicate = name; break; }
        }
        if (duplicate) {
          fs.unlinkSync(tempPath);
          finished = true;
          const err = new Error(`This file is already in your library as "${duplicate}". Nothing was copied.`);
          err.code = "DUPLICATE_MODEL";
          err.statusCode = 409;
          err.details = { filename: duplicate, sha256, sizeBytes: receivedBytes };
          reject(err);
          return;
        }
        if (fs.existsSync(destPath)) {
          fs.unlinkSync(tempPath);
          finished = true;
          const err = new Error(`A different model named "${safeFilename}" already exists. Delete it first, or rename the new file.`);
          err.statusCode = 409;
          reject(err);
          return;
        }
        finished = true;
        fs.renameSync(tempPath, destPath);
        writeExpectedChecksum(destPath, { sha256, sizeBytes: receivedBytes, source: "import" });
        console.log(`  [api] Imported model file: ${safeFilename} (SHA-256 ${sha256.slice(0, 12)}…)`);
        resolve({
          filename: safeFilename,
          name: safeFilename,
          sizeBytes: receivedBytes,
          size: formatBytes(receivedBytes),
          sha256,
          addedAt: new Date().toISOString(),
          format: "GGUF",
        });
      } catch (err) {
        try { fs.unlinkSync(tempPath); } catch (_) {}
        reject(err);
      }
    });
  });
}

function streamModelUpload(req, filename, targetDir = MODELS, mode = "image") {
  if (mode === "text") return importTextModelUpload(req, filename, targetDir);
  return new Promise((resolve, reject) => {
    const safeFilename = path.basename(filename || "");
    const lowerName = safeFilename.toLowerCase();
    const valid = mode === "text"
      ? lowerName.endsWith(".gguf")
      : mode === "speech"
        ? lowerName.endsWith(".bin")
        : mode === "tts"
          ? lowerName.endsWith(".json")
        : isModelFile(lowerName);
    if (!safeFilename || !valid) {
      reject(new Error(mode === "text"
        ? "Filename must end with .gguf"
        : mode === "speech"
          ? "Filename must end with .bin"
          : mode === "tts"
            ? "Filename must end with .json"
            : "Filename must end with .gguf, .safetensors, or .ckpt"));
      return;
    }

    const destPath = path.join(targetDir, safeFilename);
    const tempPath = `${destPath}.part`;
    const out = fs.createWriteStream(tempPath);
    let finished = false;

    const cleanupPartial = () => {
      if (finished) return;
      out.destroy();
      try { fs.unlinkSync(tempPath); } catch (_) {}
    };

    req.pipe(out);
    req.on("error", err => {
      cleanupPartial();
      reject(err);
    });
    req.on("aborted", () => {
      cleanupPartial();
      reject(new Error("Import cancelled by user"));
    });
    req.on("close", () => {
      if (!finished && req.aborted) {
        cleanupPartial();
      }
    });
    out.on("error", err => {
      cleanupPartial();
      reject(err);
    });
    out.on("finish", () => {
      try {
        finished = true;
        fs.renameSync(tempPath, destPath);
        console.log(`  [api] Imported model file: ${safeFilename}`);
        if (mode === "text" || mode === "speech") {
          const stats = fs.statSync(destPath);
          resolve({ filename: safeFilename, name: safeFilename, sizeBytes: stats.size, size: formatBytes(stats.size), format: mode === "speech" ? "Whisper GGML" : "GGUF" });
        } else {
          resolve(getModelInfo(safeFilename));
        }
      } catch (err) {
        try { fs.unlinkSync(tempPath); } catch (_) {}
        reject(err);
      }
    });
  });
}

const staticGzipCache = new Map();

function json(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, { "Content-Type": "application/json", "Cache-Control": "no-store" });
  res.end(body);
}

function sendThumbnail(res, filePath) {
  const stat = fs.statSync(filePath);
  res.writeHead(200, {
    "Content-Type": "image/jpeg",
    "Content-Length": stat.size,
    "Cache-Control": "public, max-age=31536000, immutable",
  });
  const stream = fs.createReadStream(filePath);
  stream.on("error", () => { try { res.destroy(); } catch (_) {} });
  stream.pipe(res);
}

// ── HTTP Server ───────────────────────────────────────────────────────────────
// ─────────────────────────────────────────────────────────────────────────────
// Setup status / plugins / video generation / model history helpers
// ─────────────────────────────────────────────────────────────────────────────

function readJsonFileSafe(filePath, fallback) {
  try {
    if (fs.existsSync(filePath)) {
      return JSON.parse(fs.readFileSync(filePath, "utf8"));
    }
  } catch (_) {}
  return fallback;
}

function writeJsonFileSafe(filePath, data) {
  try {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    const tmp = filePath + ".tmp";
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2), { encoding: "utf8", mode: 0o600 });
    fs.renameSync(tmp, filePath);
    try { fs.chmodSync(filePath, 0o600); } catch (_) {}
    return true;
  } catch (_) {
    return false;
  }
}

function dirExists(p) { try { return fs.existsSync(p); } catch (_) { return false; } }

function freeDiskBytes(target = ROOT) {
  let probe = target;
  // A USB folder can be missing right now. Use the nearest existing parent so
  // the preflight still reports the real disk instead of an unknown value.
  for (let depth = 0; depth < 8 && probe; depth += 1) {
    try {
      if (fs.existsSync(probe)) break;
      const parent = path.dirname(probe);
      if (parent === probe) break;
      probe = parent;
    } catch (_) {
      break;
    }
  }
  // diskSpaceFor falls back to df/PowerShell when the packaged Node 18.5 has
  // no fs.statfs (pkg does not ship 18.15).
  const space = diskSpaceFor(probe || ROOT);
  if (space.freeBytes === null) return null;
  return { free: space.freeBytes, total: space.totalBytes };
}

function checkDownloadSpace(targetDir, destPath, fileBytes) {
  const total = Number(fileBytes) || 0;
  if (total <= 0) return null;
  const disk = freeDiskBytes(targetDir);
  if (!disk || disk.free <= 0) return null;
  const plan = planDownloadSpace({
    fileBytes: total,
    existingBytes: fileSize(`${destPath}.part`),
    freeBytes: disk.free,
  });
  if (!plan.enough) throw diskSpaceError(path.basename(destPath), plan);
  return plan;
}

function getSetupStatus() {
  const checks = [
    { id: "frontend", label: "Frontend Build (app/dist)", installed: dirExists(path.join(DIST, "index.html")) },
    { id: "node",     label: "Portable Node.js Runtime", installed: dirExists(path.join(TOOLS, osPlatform === "win32" ? "node-win" : osPlatform === "darwin" ? "node-mac" : "node-linux")) },
    { id: "backend",  label: "Image Backend (stable-diffusion.cpp)", installed: Object.values(BACKEND_PATHS).some(dirExists) },
    { id: "llm",      label: "Text Backend (llama.cpp)", installed: Object.values(LLM_BACKEND_PATHS).some(dirExists) },
    { id: "speech",   label: "Speech Backend (whisper.cpp)", installed: Object.values(SPEECH_BACKEND_PATHS).some(dirExists) },
    { id: "tts",      label: "TTS Runtime (Kokoro)", installed: dirExists(path.join(ROOT, "app", "tts-runtime")) },
  ];
  const counts = {};
  try { counts.image = fs.readdirSync(MODELS).filter(f => /\\.(safetensors|ckpt|gguf)$/i.test(f)).length; } catch (_) {}
  try { counts.text = fs.readdirSync(LLM_MODELS).filter(f => /\.gguf$/i.test(f)).length; } catch (_) {}
  try { counts.speech = fs.readdirSync(SPEECH_MODELS).filter(f => /\.bin$/i.test(f)).length; } catch (_) {}
  try { counts.tts = fs.readdirSync(path.join(ROOT, "app", "tts-models")).filter(f => /\.json$/i.test(f)).length; } catch (_) {}
  const disk = freeDiskBytes();
  const installedCount = checks.filter(c => c.installed).length;
  return {
    platform: osPlatform,
    components: checks,
    installedCount,
    totalCount: checks.length,
    ready: installedCount === checks.length,
    modelCounts: counts,
    freeSpaceBytes: disk ? disk.free : null,
    totalSpaceBytes: disk ? disk.total : null,
  };
}

// ── Plugins registry (app/config/plugins.json) ───────────────────────────────
// ── Plugin library (33 built-in plugins) ────────────────────────────────────
// Each plugin: { enabled, label, description, category }. Categories are used by
// the Plugins tab to group the library. `gate` marks plugins that hide a real
// UI feature when disabled; the frontend applies the gates.
const DEFAULT_PLUGINS = {
  // ── Generation ──
  uncensoredLibrary: { enabled: true, label: "Uncensored Model Library", description: "One-click uncensored text & image models in the Model Manager.", category: "Generation" },
  imageGeneration:   { enabled: true, label: "Image Generation",         description: "Text-to-image & image-to-image with local Stable Diffusion.", category: "Generation" },
  img2img:           { enabled: true, label: "Image-to-Image / Inpainting", description: "Transform or inpaint existing images with a reference image.", category: "Generation" },
  videoGeneration:   { enabled: true, label: "Video Generation",         description: "Videos via external APIs (MiniMax H3) or local animated frames.", category: "Generation" },
  gifFrames:         { enabled: true, label: "Local Animated Frames",    description: "Offline GIF animation from your image model — no API key.", category: "Generation" },
  ttsSpeech:         { enabled: true, label: "Text-to-Speech",           description: "50+ neural voices in 9 languages (Kokoro) + system browser voices.", category: "Generation" },
  musicGeneration:   { enabled: true, label: "Music Studio",              description: "Offline procedural music (lo-fi, synthwave, ambient, chiptune) with WAV export and audio tools.", category: "Generation" },
  coaching:          { enabled: true, label: "Coach Studio",              description: "A real coaching agent: periodized plans, check-ins, habits, memory, skills and MCP tools.", category: "Conversation & Agents" },
  jarvisMode:        { enabled: true, label: "Jarvis Mode",               description: "A floating command panel: ask for a status, load or unload models, render a video or start a USB migration by voice or text.", category: "Conversation & Agents" },

  // ── Conversation & Agents ──
  textChat:          { enabled: true, label: "Text Chat",                 description: "Multi-language chat with any loaded model, markdown & code.", category: "Conversation & Agents" },
  deepThink:         { enabled: true, label: "DeepThink Reasoning",       description: "Chain-of-thought reasoning mode for complex questions.", category: "Conversation & Agents" },
  webSearch:         { enabled: true, label: "Web Search in Chat",        description: "Live internet search with cited sources inside conversations.", category: "Conversation & Agents" },
  voiceChat:         { enabled: true, label: "Voice Chat",                description: "Talk to your models by voice — microphone in, speech out, multi-language.", category: "Conversation & Agents" },
  agents:            { enabled: true, label: "AI Agents (CLI)",          description: "Install & run coding agents (Qwen Code, Aider, OpenCode, Claude Code, Codex) from the web UI.", category: "Conversation & Agents" },
  agentTasks:        { enabled: true, label: "Agent Task Console",        description: "Run agent tasks with live output streaming in the Agents tab.", category: "Conversation & Agents" },
  agentOneClick:     { enabled: true, label: "One-Click Agent Install",   description: "Install coding agents (Qwen Code, Aider, OpenCode, Codex) directly from the UI — no terminal needed.", category: "Conversation & Agents" },
  serverConnect:     { enabled: true, label: "Connect Local Server to Agents", description: "Point coding agents at your running local llama.cpp server with one click.", category: "Conversation & Agents" },

  // ── Internet & Models ──
  externalApis:      { enabled: true, label: "External APIs & Internet",  description: "Web search in chat plus external API access.", category: "Internet & Models" },
  hfImport:          { enabled: true, label: "Hugging Face URL Import",   description: "Paste any Hugging Face download URL to fetch a model directly.", category: "Internet & Models" },
  hfSearch:          { enabled: true, label: "Hugging Face Search",       description: "Browse and download public models straight from Hugging Face.", category: "Internet & Models" },
  modelDownloader:   { enabled: true, label: "Model Downloader",          description: "Direct download of quantized GGUF & image models with progress.", category: "Internet & Models" },
  modelOrchestrator: { enabled: true, label: "Auto Model Pilot",          description: "Ranks every downloaded model against your RAM/VRAM and loads the best one for the task.", category: "Internet & Models" },
  studioControl:     { enabled: true, label: "Control Center & Setup",     description: "First-run wizard, suggested models, agent permissions and USB-to-USB migration.", category: "System" },
  batchDownloader:   { enabled: true, label: "Batch Model Downloads",     description: "Select several models in the library and download them one after another automatically.", category: "Internet & Models" },

  // ── Hardware & Backends ──
  openvino:          { enabled: true, label: "OpenVINO NPU Acceleration", description: "Run models on Intel NPU / GPU for faster local generation.", category: "Hardware & Backends" },
  coreml:            { enabled: true, label: "CoreML (Apple Silicon)",    description: "Native CoreML models on Mac — fast image generation.", category: "Hardware & Backends" },
  lanAccess:         { enabled: true, label: "LAN / Mobile Access",       description: "Reach the studio from other devices after enabling Phone & Network Access in Settings.", category: "Hardware & Backends" },
  systemVoices:      { enabled: true, label: "System Browser Voices",      description: "Extra TTS languages using the browser's built-in voices.", category: "Hardware & Backends" },
  speechRecognition: { enabled: true, label: "Speech-to-Text",             description: "Transcribe audio & voice notes locally into text.", category: "Hardware & Backends" },

  // ── Interface & UX ──
  appearance:        { enabled: true, label: "Appearance & Themes",       description: "Change the look of the studio: light, dark, high-contrast, AMOLED.", category: "Interface & UX" },
  multiLanguage:     { enabled: true, label: "Multi-Language Interface",   description: "UI and models tuned for French, English, Spanish & more.", category: "Interface & UX" },
  desktopLauncher:   { enabled: true, label: "Desktop Launcher",          description: "One-click creation of a launcher shortcut on your desktop.", category: "Interface & UX" },
  backup:            { enabled: true, label: "Backup & Restore",          description: "Save your config, history and settings as a portable archive.", category: "Interface & UX" },
  modelHistory:      { enabled: true, label: "Model Load History",        description: "Track every model you load in the Model Manager history.", category: "Interface & UX" },
  chatHistory:       { enabled: true, label: "Chat History",              description: "Save and reload past conversations from the sidebar.", category: "Interface & UX" },
  speechHistory:     { enabled: true, label: "Transcription History",     description: "Keep past speech transcriptions in the sidebar.", category: "Interface & UX" },
  ttsHistory:        { enabled: true, label: "TTS Output History",        description: "Replay your saved text-to-speech audio in the sidebar.", category: "Interface & UX" },
  videoHistory:      { enabled: true, label: "Video History",             description: "Replay and delete generated videos in the Video tab.", category: "Interface & UX" },
};

// ── External plugins (real, from the plugins/ folder) ───────────────────────
// Built-in features are core/system: always installed and always on. True third-
// party plugins live in the `plugins/` folder (one subfolder per plugin with a
// plugin.json manifest) and can be toggled on/off from the UI like real plugins.
const EXTERNAL_PLUGINS_DIR = path.join(ROOT, "plugins");

function loadExternalPluginSet() {
  return pluginStore.loadExternalPlugins(EXTERNAL_PLUGINS_DIR);
}

function loadExternalPlugins() {
  return loadExternalPluginSet().plugins;
}

function pluginErrors() {
  return loadExternalPluginSet().errors;
}

function getPlugins() {
  const saved = readJsonFileSafe(PLUGINS_CONFIG_PATH, null);
  const merged = {};
  // Built-in features are core system capabilities — always present and enabled.
  for (const [key, def] of Object.entries(DEFAULT_PLUGINS)) {
    merged[key] = { ...def, core: true, enabled: true };
  }
  // External plugins are optional and toggleable (respect the saved preference).
  for (const [key, plugin] of Object.entries(loadExternalPlugins())) {
    const enabled = saved && typeof saved[key]?.enabled === "boolean" ? saved[key].enabled : plugin.enabledByDefault !== false;
    merged[key] = { ...plugin, enabled };
  }
  return merged;
}

function savePlugins(plugins) {
  const external = loadExternalPlugins();
  const normalized = {};
  for (const [key, value] of Object.entries(plugins || {})) {
    if (DEFAULT_PLUGINS[key]) continue; // core: never disabled, nothing to persist
    if (external[key]) normalized[key] = { enabled: Boolean(value?.enabled) }; // external: persist toggle
  }
  return writeJsonFileSafe(PLUGINS_CONFIG_PATH, normalized);
}

// Runs an external plugin's run.cjs script (if it has one) with a JSON payload,
// capturing its stdout as JSON. Makes third-party plugins actually executable.
function runExternalPlugin(key, payload) {
  const plugin = loadExternalPlugins()[key];
  if (!plugin) return Promise.reject(new Error(`Unknown external plugin: ${key}`));
  const script = path.join(EXTERNAL_PLUGINS_DIR, plugin.folder, "run.cjs");
  if (!plugin.hasScript) return Promise.reject(new Error(`External plugin "${key}" has no run.cjs script.`));
  const { execFile } = require("child_process");
  return new Promise((resolve, reject) => {
    execFile(process.execPath, [script, JSON.stringify(payload || {})], {
      cwd: EXTERNAL_PLUGINS_DIR,
      timeout: 300000,
      maxBuffer: 32 * 1024 * 1024,
    }, (err, stdout, stderr) => {
      if (err) {
        const msg = stderr || stdout || err.message;
        reject(new Error(`Plugin "${plugin.label}" failed: ${String(msg).trim().slice(0, 800)}`));
        return;
      }
      try {
        resolve({ ok: true, result: JSON.parse(stdout || "null") });
      } catch (_) {
        resolve({ ok: true, output: String(stdout || "").trim() });
      }
    });
  });
}

// ── Model load history (app/config/model-history.json) ──────────────────────
const MAX_MODEL_HISTORY = 100;

function recordModelHistory(kind, name) {
  try {
    const list = readJsonFileSafe(MODEL_HISTORY_PATH, []);
    if (!Array.isArray(list)) return;
    list.unshift({
      kind,
      name: String(name || ""),
      at: new Date().toISOString(),
    });
    writeJsonFileSafe(MODEL_HISTORY_PATH, list.slice(0, MAX_MODEL_HISTORY));
  } catch (_) {}
}

function getModelHistory() {
  const list = readJsonFileSafe(MODEL_HISTORY_PATH, []);
  return Array.isArray(list) ? list : [];
}

// ── Video generation (MiniMax H3 + generic custom endpoint) ────────────────
const VIDEO_TASKS = new Map(); // taskId -> state
let VIDEO_TASK_SEQ = 0;

function loadVideoConfig() {
  const cfg = readJsonFileSafe(VIDEO_CONFIG_PATH, {});
  return {
    provider: cfg.provider || "minimax",
    apiKey: cfg.apiKey || "",
    baseUrl: cfg.baseUrl || "https://api.minimax.io",
    model: cfg.model || "MiniMax-H3",
    resolution: cfg.resolution || "768P",
    duration: Number(cfg.duration) || 5,
    ratio: cfg.ratio || "16:9",
    localMode: LOOP_MODES.includes(cfg.localMode) ? cfg.localMode : "forward",
    localSmooth: Math.max(0, Math.min(3, Number(cfg.localSmooth) || 0)),
    localFade: Math.max(1, Math.min(12, Number(cfg.localFade) || 4)),
  };
}


// ── Music studio (offline procedural audio) ─────────────────────────────────
function musicTrackFromMeta(meta) {
  return { ...meta, url: `/music/${encodeURIComponent(meta.audioFile)}` };
}

// Tracks rendered before v1.17 have no peaks/analysis. Backfill them once, from
// the WAV that is already on disk, so old libraries get the waveform too.
function backfillMusicMeta(meta, audioPath) {
  if (meta.peaks && meta.analysis) return meta;
  try {
    const decoded = audioEngine.decodeWav(fs.readFileSync(audioPath));
    const patched = {
      ...meta,
      channels: decoded.channels,
      sampleRate: decoded.sampleRate,
      durationSeconds: Number(decoded.durationSeconds.toFixed(2)),
      analysis: audioEngine.analyze(decoded.left, decoded.right),
      peaks: audioEngine.waveformPeaks(decoded.left, decoded.right, 160),
    };
    writeJsonFileSafe(path.join(MUSIC_DIR, `${patched.id}.json`), patched);
    return patched;
  } catch (_) {
    return meta;
  }
}

function listMusicTracks() {
  try {
    return fs.readdirSync(MUSIC_DIR)
      .filter((file) => file.toLowerCase().endsWith(".json"))
      .map((file) => {
        try {
          const meta = JSON.parse(fs.readFileSync(path.join(MUSIC_DIR, file), "utf8"));
          const audioPath = path.join(MUSIC_DIR, path.basename(String(meta.audioFile || "")));
          if (!meta.audioFile || !pathInside(audioPath, MUSIC_DIR) || !fs.existsSync(audioPath)) return null;
          return musicTrackFromMeta(backfillMusicMeta(meta, audioPath));
        } catch (_) {
          return null;
        }
      })
      .filter(Boolean)
      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  } catch (_) {
    return [];
  }
}

function readMusicTrack(id) {
  const safe = path.basename(String(id || "").replace(/\.json$/i, ""));
  if (!safe) throw new Error("Missing track id.");
  const metaPath = path.join(MUSIC_DIR, `${safe}.json`);
  if (!pathInside(metaPath, MUSIC_DIR) || !fs.existsSync(metaPath)) throw new Error("Track not found.");
  const meta = JSON.parse(fs.readFileSync(metaPath, "utf8"));
  const audioPath = path.join(MUSIC_DIR, path.basename(String(meta.audioFile || "")));
  if (!pathInside(audioPath, MUSIC_DIR) || !fs.existsSync(audioPath)) throw new Error("Track audio is missing.");
  return { meta, audioPath };
}

// Raw HTTP helper: send an already-encoded body. Kept separate from
// requestJson(url, payload) above because a second function with that name used
// to shadow it, turning every JSON POST (text chat, image, TTS) into a GET.
function requestHttpJson(url, options, timeoutMs = 60000) {
  return new Promise((resolve, reject) => {
    const mod = url.startsWith("https:") ? https : http;
    const req = mod.request(url, { ...options, timeout: timeoutMs }, (res) => {
      let body = "";
      res.setEncoding("utf8");
      res.on("data", (chunk) => { body += chunk; });
      res.on("end", () => {
        let data = null;
        try { data = body ? JSON.parse(body) : null; } catch (_) { data = body; }
        if (res.statusCode >= 200 && res.statusCode < 300) resolve(data);
        else reject(new Error(`HTTP ${res.statusCode}: ${typeof data === "string" ? data.slice(0, 400) : JSON.stringify(data).slice(0, 400)}`));
      });
    });
    req.on("timeout", () => { req.destroy(new Error("Request timed out")); });
    req.on("error", reject);
    if (options.body) req.write(options.body);
    req.end();
  });
}

function downloadFile(url, destPath, timeoutMs = 600000) {
  return new Promise((resolve, reject) => {
    const mod = url.startsWith("https:") ? https : http;
    const out = fs.createWriteStream(destPath);
    const req = mod.get(url, { timeout: timeoutMs }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        out.close();
        try { fs.unlinkSync(destPath); } catch (_) {}
        return downloadFile(res.headers.location, destPath, timeoutMs).then(resolve, reject);
      }
      if (res.statusCode !== 200) {
        out.close();
        fs.unlinkSync(destPath);
        return reject(new Error(`Download failed with HTTP ${res.statusCode}`));
      }
      res.pipe(out);
      out.on("finish", () => { out.close(); resolve(destPath); });
      out.on("error", reject);
    });
    req.on("timeout", () => { req.destroy(new Error("Download timed out")); });
    req.on("error", (err) => { out.close(); try { fs.unlinkSync(destPath); } catch (_) {} reject(err); });
  });
}

function extractVideoUrl(payload) {
  // Tolerant extraction across provider response shapes.
  const candidates = [
    payload?.task?.content?.url,
    payload?.task?.video_url,
    payload?.task?.file_url,
    payload?.video_url,
    payload?.url,
    payload?.data?.video_url,
    payload?.data?.url,
    payload?.data?.[0]?.url,
    payload?.output?.url,
    payload?.content?.url,
  ];
  return candidates.find((c) => typeof c === "string" && c.startsWith("http")) || "";
}

// ── Local video generation (offline) ────────────────────────────────────────
// Generates a sequence of frames with the local stable-diffusion.cpp backend
// (seed-walking the same prompt) and encodes them into an animated GIF.
// No internet, no API key — "video" = motion through seed/animated prompts.

function decodePngToRgba(buf) {
  // Minimal PNG decoder for the frames the SD backend returns (8-bit RGB/RGBA).
  const zlib = require("zlib");
  if (buf.length < 8 || buf.toString("ascii", 0, 8) !== "\x89PNG\r\n\x1a\n") throw new Error("Not a PNG");
  let pos = 8;
  let width = 0, height = 0, bitDepth = 0, colorType = 0;
  let palette = null;
  const idat = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.toString("ascii", pos + 4, pos + 8);
    const data = buf.slice(pos + 8, pos + 8 + len);
    if (type === "IHDR") {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
    } else if (type === "PLTE") {
      palette = data;
    } else if (type === "IDAT") {
      idat.push(data);
    }
    pos += 12 + len;
  }
  if (!width || !height || bitDepth !== 8) throw new Error("Unsupported PNG (need 8-bit)");
  const channels = colorType === 6 ? 4 : colorType === 2 ? 3 : colorType === 0 ? 1 : colorType === 3 ? 1 : 0;
  if (!channels) throw new Error("Unsupported PNG color type " + colorType);
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = width * channels;
  const rgba = Buffer.alloc(width * height * 4);
  let prev = Buffer.alloc(stride);
  let p = 0;
  for (let y = 0; y < height; y++) {
    const filter = raw[p++];
    const line = Buffer.alloc(stride);
    for (let x = 0; x < stride; x++) {
      const a = x >= channels ? line[x - channels] : 0;
      const b = prev[x];
      const c = x >= channels ? prev[x - channels] : 0;
      let v = raw[p++];
      if (filter === 1) v = (v + a) & 0xff;
      else if (filter === 2) v = (v + b) & 0xff;
      else if (filter === 3) v = (v + ((a + b) >> 1)) & 0xff;
      else if (filter === 4) {
        const pa = Math.abs(b - c), pb = Math.abs(a - c), pc = Math.abs(a + b - 2 * c);
        v = (v + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c)) & 0xff;
      }
      line[x] = v;
    }
    if (colorType === 3) {
      // Indexed color: map palette indices (8-bit) to RGB. PLTE is 3 bytes/entry.
      if (!palette) throw new Error("Indexed PNG missing PLTE palette");
      for (let x = 0; x < width; x++) {
        const pIdx = line[x] * 3;
        if (pIdx + 2 >= palette.length) throw new Error("Indexed PNG palette index out of range");
        const o = (y * width + x) * 4;
        rgba[o] = palette[pIdx];
        rgba[o + 1] = palette[pIdx + 1];
        rgba[o + 2] = palette[pIdx + 2];
        rgba[o + 3] = 255;
      }
      prev = line;
      continue;
    }
    for (let x = 0; x < width; x++) {
      const off = x * channels;
      rgba[(y * width + x) * 4] = line[off];
      rgba[(y * width + x) * 4 + 1] = channels >= 2 ? line[off + 1] : line[off];
      rgba[(y * width + x) * 4 + 2] = channels >= 3 ? line[off + 2] : line[off];
      rgba[(y * width + x) * 4 + 3] = channels >= 4 ? line[off + 3] : 255;
    }
    prev = line;
  }
  return { width, height, rgba };
}

async function generateLocalFrames({ prompt, negativePrompt, frames, seed, width, height, steps, cfg }) {
  // Generate `frames` images via the local SD backend, walking the seed so the
  // content evolves frame-to-frame. Returns an array of { width, height, rgba }.
  if (!backendProc && !openvinoProc) throw new Error("No local image backend is running. Load an image model in the Image Generation tab first.");
  const out = [];
  for (let i = 0; i < frames; i++) {
    const body = {
      prompt: prompt || "",
      negative_prompt: negativePrompt || "",
      width: width || 512,
      height: height || 512,
      steps: steps || 20,
      cfg_scale: cfg || 7.0,
      seed: (Number(seed) || 42) + i,
      sampler_name: "euler_a",
      batch_size: 1,
    };
    const data = await requestJson(`http://127.0.0.1:${PORT_BACKEND}/sdapi/v1/txt2img`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }, 300000);
    const b64 = data?.data?.[0]?.b64_json ?? data?.images?.[0];
    if (!b64) throw new Error(`Frame ${i + 1}: backend returned no image: ${JSON.stringify(data).slice(0, 200)}`);
    const normalized = String(b64).replace(/^data:[^;]+;base64,/, "");
    out.push(decodePngToRgba(Buffer.from(normalized, "base64")));
  }
  return out;
}

async function startVideoTask({ prompt, config, ratio }) {
  const taskId = `video_${Date.now()}_${++VIDEO_TASK_SEQ}`;
  const state = {
    id: taskId,
    status: "starting",
    provider: config.provider,
    model: config.model,
    prompt: prompt || "",
    error: null,
    video: null,
    startedAt: new Date().toISOString(),
  };
  VIDEO_TASKS.set(taskId, state);

  (async () => {
    try {
      if (config.provider === "local") {
        state.status = "running";
        const frames = Math.max(2, Math.min(48, Number(config.frames) || 8));
        const fps = Math.max(1, Math.min(12, Number(config.fps) || 4));
        state.phase = `Generating ${frames} local frames…`;
        const framesData = await generateLocalFrames({
          prompt: prompt || "",
          negativePrompt: config.negativePrompt || "",
          frames,
          seed: Number(config.seed) || 42,
          width: Number(config.width) || 512,
          height: Number(config.height) || 512,
          steps: Number(config.steps) || 20,
          cfg: Number(config.cfg) || 7.0,
        });
        const plan = buildFramePlan(framesData.length, {
          mode: config.localMode,
          smooth: config.localSmooth,
          fadeFrames: config.localFade,
        });
        state.phase = `Encoding ${plan.length} frames…`;
        const gif = encodeGif(renderFrames(framesData, plan), Math.round(100 / fps));
        const ext = ".gif";
        const dest = path.join(VIDEOS_DIR, `${taskId}${ext}`);
        fs.writeFileSync(dest, gif);
        const meta = {
          id: taskId,
          provider: "local",
          model: "Stable Diffusion (local)",
          prompt: prompt || "",
          createdAt: new Date().toISOString(),
          video: `${taskId}${ext}`,
          url: `/videos/${taskId}${ext}`,
          local: true,
          frames,
          fps,
          localMode: config.localMode || "forward",
          localSmooth: Number(config.localSmooth) || 0,
          localFade: Number(config.localFade) || 4,
          outputFrames: plan.length,
          durationSeconds: Number((plan.length / fps).toFixed(2)),
        };
        writeJsonFileSafe(path.join(VIDEOS_DIR, `${taskId}.json`), meta);
        state.status = "succeeded";
        state.video = meta;
      } else if (!config.apiKey) throw new Error("No API key configured. Add one in the Video tab settings.");
      if (config.provider === "custom") {
        state.status = "running";
        const url = config.baseUrl && /^https?:\/\//.test(config.baseUrl) ? config.baseUrl : "";
        if (!url) throw new Error("Custom provider base URL is missing.");
        const payload = {
          model: config.model,
          prompt: prompt || "",
          content: [{ type: "text", text: prompt || "" }],
          resolution: config.resolution,
          duration: config.duration,
          ratio: ratio || config.ratio,
        };
        const body = await requestHttpJson(url, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${config.apiKey}` },
          body: JSON.stringify(payload),
        }, 120000);
        const videoUrl = extractVideoUrl(body);
        if (!videoUrl) throw new Error(`Custom provider returned no video URL: ${JSON.stringify(body).slice(0, 300)}`);
        const ext = ".mp4";
        const dest = path.join(VIDEOS_DIR, `${taskId}${ext}`);
        await downloadFile(videoUrl, dest);
        const meta = {
          id: taskId,
          provider: config.provider,
          model: config.model,
          prompt: prompt || "",
          createdAt: new Date().toISOString(),
          video: `${taskId}${ext}`,
          url: `/videos/${taskId}${ext}`,
        };
        writeJsonFileSafe(path.join(VIDEOS_DIR, `${taskId}.json`), meta);
        state.status = "succeeded";
        state.video = meta;
      } else {
        // MiniMax H3 flow: create task, poll, download.
        state.status = "running";
        const base = config.baseUrl && /^https?:\/\//.test(config.baseUrl) ? config.baseUrl.replace(/\/$/, "") : "https://api.minimax.io";
        const createUrl = `${base}/v2/video_generation`;
        const headers = { "Content-Type": "application/json", Authorization: `Bearer ${config.apiKey}` };
        const payload = {
          model: config.model || "MiniMax-H3",
          content: [{ type: "text", text: prompt || "" }],
          resolution: config.resolution || "768P",
          duration: Number(config.duration) || 5,
          ratio: ratio || config.ratio || "16:9",
        };
        const created = await requestHttpJson(createUrl, { method: "POST", headers, body: JSON.stringify(payload) }, 120000);
        const taskKey = created?.task_id || created?.task?.id || created?.task?.task_id;
        if (!taskKey) throw new Error(`MiniMax did not return a task id: ${JSON.stringify(created).slice(0, 300)}`);

        const pollUrl = `${base}/v2/query/video_generation/${taskKey}`;
        let done = false;
        for (let i = 0; i < 240 && !done; i++) {
          await new Promise((r) => setTimeout(r, 5000));
          let statusPayload;
          try {
            statusPayload = await requestHttpJson(pollUrl, { method: "GET", headers }, 60000);
          } catch (err) {
            state.error = err.message;
            continue;
          }
          const status = statusPayload?.task?.status || statusPayload?.status || statusPayload?.task_status;
          if (status === "succeeded" || status === "success" || status === "completed") {
            const videoUrl = extractVideoUrl(statusPayload);
            if (!videoUrl) throw new Error(`MiniMax succeeded but returned no video URL: ${JSON.stringify(statusPayload).slice(0, 300)}`);
            const ext = ".mp4";
            const dest = path.join(VIDEOS_DIR, `${taskId}${ext}`);
            await downloadFile(videoUrl, dest);
            const meta = {
              id: taskId,
              provider: "minimax",
              model: config.model || "MiniMax-H3",
              prompt: prompt || "",
              createdAt: new Date().toISOString(),
              video: `${taskId}${ext}`,
              url: `/videos/${taskId}${ext}`,
            };
            writeJsonFileSafe(path.join(VIDEOS_DIR, `${taskId}.json`), meta);
            state.status = "succeeded";
            state.video = meta;
            done = true;
          } else if (status === "failed" || status === "error" || status === "cancelled") {
            throw new Error(`Generation failed with status: ${status}`);
          } else {
            state.status = "running";
          }
        }
        if (!done && state.status !== "succeeded") {
          state.status = "timeout";
          state.error = "Generation timed out after ~20 minutes. The provider may still be processing — check the provider dashboard.";
        }
      }
      // The clip exists: give it the soundtrack the user asked for.
      if (state.status === "succeeded" && config.soundtrack) {
        await attachSoundtrackToMeta(state, config);
      }
    } catch (err) {
      state.status = "failed";
      state.error = err.message || String(err);
    } finally {
      // Prune terminal tasks after a grace period so the map doesn't grow forever.
      setTimeout(() => {
        const cur = VIDEO_TASKS.get(taskId);
        if (cur && (cur.status === "succeeded" || cur.status === "failed" || cur.status === "timeout")) {
          VIDEO_TASKS.delete(taskId);
        }
      }, 10 * 60 * 1000);
    }
  })();

  return state;
}

function listVideoHistory() {
  try {
    return fs.readdirSync(VIDEOS_DIR)
      .filter(f => f.toLowerCase().endsWith(".json"))
      .map(f => {
        try {
          const meta = JSON.parse(fs.readFileSync(path.join(VIDEOS_DIR, f), "utf8"));
          return { ...meta, url: `/videos/${meta.video}` };
        } catch (_) { return null; }
      })
      .filter(Boolean)
      .sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")));
  } catch (_) {
    return [];
  }
}

function deleteVideo(id) {
  const safeId = path.basename(String(id || ""));
  if (!safeId) return false;
  const targets = [
    path.join(VIDEOS_DIR, `${safeId}.json`),
    path.join(VIDEOS_DIR, `${safeId}.mp4`),
    path.join(VIDEOS_DIR, `${safeId}.gif`),
  ];
  for (const t of targets) {
    if (pathInside(t, VIDEOS_DIR) && fs.existsSync(t)) {
      try { fs.unlinkSync(t); } catch (_) {}
    }
  }
  VIDEO_TASKS.delete(safeId);
  return true;
}

// ── Real local video models ──────────────────────────────────────────────────
// Wan 2.1/2.2, LTX-Video, CogVideoX, HunyuanVideo, Mochi, SVD and AnimateDiff are
// loaded by scripts/video/diffusers_worker.py; this side downloads the weights,
// starts the worker, reports progress and muxes a generated soundtrack with
// ffmpeg. Everything degrades with a clear message instead of a fake success.
const VIDEO_MODELS_DIR = path.join(ROOT, "app", "video-models");
if (!fs.existsSync(VIDEO_MODELS_DIR)) fs.mkdirSync(VIDEO_MODELS_DIR, { recursive: true });
const VIDEO_MODEL_DOWNLOADS = new Map(); // modelId -> { status, progress, ... }
const VIDEO_MODEL_ABORTERS = new Map(); // modelId -> { aborted, request }
const VIDEO_BACKEND_INSTALL = { state: null, child: null };
const VIDEO_BACKEND_CACHE = { at: 0, value: null };
let FFMPEG_CACHE = null;

function videoHardware() {
  let gpu = {};
  try { gpu = getGpuInfo() || {}; } catch (_) { gpu = {}; }
  return {
    ramGb: Math.round(os.totalmem() / (1024 ** 3)),
    vramGb: Number(gpu.vram_gb) || 0,
    gpu: gpu.name || gpu.model || gpu.gpu || "",
  };
}

function findFfmpeg({ refresh = false } = {}) {
  if (FFMPEG_CACHE && !refresh) return FFMPEG_CACHE;
  for (const candidate of videoRender.ffmpegCandidates({ root: ROOT })) {
    try {
      const probe = spawnSync(candidate, ["-version"], { encoding: "utf8", timeout: 8000, windowsHide: true });
      if (probe.status === 0) {
        FFMPEG_CACHE = {
          available: true,
          path: candidate,
          version: videoRender.parseFfmpegVersion(probe.stdout),
          hint: "",
        };
        return FFMPEG_CACHE;
      }
    } catch (_) {}
  }
  FFMPEG_CACHE = { available: false, path: "", version: "", hint: videoRender.installHint() };
  return FFMPEG_CACHE;
}

// Two ffmpeg jobs at a time: enough to fill the cache, light on the CPU.
const outputThumbnailer = thumbnailLib.createThumbnailer({
  dir: THUMBS,
  findFfmpeg: () => findFfmpeg(),
});

// The one-click backend installer builds this venv; probing it first means an
// installed torch wins over a system Python that has none.
function videoRuntimePython() {
  return process.platform === "win32"
    ? path.join(ROOT, "app", "video-runtime", "Scripts", "python.exe")
    : path.join(ROOT, "app", "video-runtime", "bin", "python");
}

function pythonCandidates() {
  const list = [];
  if (process.env.STUDIO_PYTHON) list.push(process.env.STUDIO_PYTHON);
  if (process.platform === "win32") {
    list.push(videoRuntimePython());
    list.push(path.join(ROOT, "runtime", "python", "python.exe"));
    list.push(path.join(ROOT, "app", "runtime", "python", "python.exe"));
    list.push("python");
    list.push("py");
      } else {
      list.push(videoRuntimePython());
      list.push(path.join(ROOT, "runtime", "bin", "python3"));
      list.push(path.join(ROOT, ".venv", "bin", "python"));
      list.push("python3");
      list.push("python");
    }
  return list;
}

function resolvePython() {
  for (const candidate of pythonCandidates()) {
    try {
      const probe = spawnSync(candidate, ["-c", "import sys;print(sys.version.split()[0])"], { encoding: "utf8", timeout: 8000, windowsHide: true });
      if (probe.status === 0) return { path: candidate, version: String(probe.stdout || "").trim() };
    } catch (_) {}
  }
  return { path: "", version: "" };
}

/** Ask the Python worker what this machine can actually do (cached for a minute). */
async function probeVideoBackend({ refresh = false } = {}) {
  if (!refresh && VIDEO_BACKEND_CACHE.value && Date.now() - VIDEO_BACKEND_CACHE.at < 60000) {
    return VIDEO_BACKEND_CACHE.value;
  }
  const python = resolvePython();
  const base = {
    python: python.version,
    pythonPath: python.path,
    ok: false,
    torch: null,
    diffusers: null,
    device: "cpu",
    gpu: "",
    vramGb: 0,
    pipelines: {},
    missing: [],
    hint: "",
  };
  if (!python.path) {
    const value = {
      ...base,
      missing: ["python"],
      hint: "Python 3.10+ is required for local video models. Install Python, then click “Install the video backend” in the Video tab (or run pip install torch diffusers transformers accelerate imageio[ffmpeg] pillow).",
    };
    VIDEO_BACKEND_CACHE.at = Date.now();
    VIDEO_BACKEND_CACHE.value = value;
    return value;
  }
  try {
    const result = await runChildProcess(python.path, [shippedPath("scripts", "video", "diffusers_worker.py"), JSON.stringify({ mode: "check" })], { timeoutMs: 30000 });
    const line = String(result.stdout || "").trim().split(/\r?\n/).filter((entry) => entry.startsWith("{")).pop();
    const parsed = line ? JSON.parse(line) : null;
    const value = parsed
      ? { ...base, ...parsed, pythonPath: python.path, hint: parsed.ok ? "" : `Missing ${(parsed.missing || []).join(", ") || "packages"} — click “Install the video backend” in the Video tab, or run pip install torch diffusers transformers accelerate imageio[ffmpeg] pillow.` }
      : { ...base, missing: ["worker"], hint: `The video worker did not answer: ${(result.stderr || result.stdout || "unknown error").slice(0, 300)}` };
    VIDEO_BACKEND_CACHE.at = Date.now();
    VIDEO_BACKEND_CACHE.value = value;
    return value;
  } catch (err) {
    const value = { ...base, missing: ["worker"], hint: err.message || String(err) };
    VIDEO_BACKEND_CACHE.at = Date.now();
    VIDEO_BACKEND_CACHE.value = value;
    return value;
  }
}

// ── One-click backend installer ──────────────────────────────────────────────
// "pip install torch diffusers …" as text was the whole backend setup: this
// builds a private venv under app/video-runtime, streams pip's output into the
// UI and probes the worker when it finishes. Cancellable, and resumable by
// simply starting it again.

function videoBackendInstallState() {
  const state = VIDEO_BACKEND_INSTALL.state;
  return state ? { ...state, log: [...state.log], packages: [...state.packages] } : null;
}

function pushInstallLog(state, line) {
  const text = String(line || "").trim();
  if (!text) return;
  state.log.push(text.slice(0, 240));
  if (state.log.length > 60) state.log.splice(0, state.log.length - 60);
  if (!/^(Collecting|Downloading|Using cached|Requirement already satisfied)/i.test(text)) {
    state.phase = text.slice(0, 200);
  }
}

async function startVideoBackendInstall() {
  const running = VIDEO_BACKEND_INSTALL.state;
  if (running && running.status === "running") return videoBackendInstallState();
  const python = resolvePython();
  if (!python.path) throw new Error("Python 3.10+ is required first — install Python, then try again.");
  // Without a CUDA GPU, plain PyPI pulls ~4 GB of CUDA libraries that can never
  // run; the CPU wheel index gives a ~200 MB torch that actually works here.
  const cpuOnly = !videoHardware().vramGb;
  const state = {
    status: "running",
    phase: "Creating the Python environment…",
    progress: 4,
    cpuOnly,
    packages: [],
    log: [],
    error: "",
    python: videoRuntimePython(),
    startedAt: new Date().toISOString(),
    finishedAt: "",
  };
  VIDEO_BACKEND_INSTALL.state = state;

  (async () => {
    try {
      if (!fs.existsSync(videoRuntimePython())) {
        const venv = await runChildProcess(python.path, ["-m", "venv", path.join(ROOT, "app", "video-runtime")], { timeoutMs: 240000 });
        if (!venv.ok) throw new Error(`Could not create the Python environment: ${(venv.stderr || venv.stdout || "").slice(-400)}`);
      }
      const runPip = (packages, extra = []) => runChildProcess(
        videoRuntimePython(),
        ["-m", "pip", "install", "--no-cache-dir", "--disable-pip-version-check", ...extra, ...packages],
        {
          timeoutMs: 60 * 60 * 1000,
          onChild: (child) => { VIDEO_BACKEND_INSTALL.child = child; },
          onStdoutLine: (line) => {
            pushInstallLog(state, line);
            const collecting = /^Collecting\s+([A-Za-z0-9_.+-]+)/i.exec(line);
            if (collecting) {
              if (!state.packages.includes(collecting[1])) state.packages.push(collecting[1]);
              const base = state.torchDone ? 55 : 10;
              state.progress = Math.min(94, base + state.packages.length * 3);
              state.phase = `Installing ${collecting[1]}…`;
            }
          },
          onStderrLine: (line) => pushInstallLog(state, line),
        },
      );
      state.progress = 10;
      state.phase = cpuOnly ? "Installing torch (CPU build, ~200 MB)…" : "Installing torch — the big download (~1 GB)…";
      const torch = await runPip(["torch"], cpuOnly ? ["--index-url", "https://download.pytorch.org/whl/cpu"] : []);
      if (state.status === "cancelled") return;
      if (!torch.ok) throw new Error(`pip failed on torch: ${(torch.stderr || torch.stdout || "").slice(-600)}`);
      state.torchDone = true;
      state.progress = 55;
      state.phase = "Installing diffusers, transformers and accelerate…";
      const result = await runPip(["diffusers", "transformers", "accelerate", "imageio[ffmpeg]", "pillow"]);
      if (state.status === "cancelled") return;
      if (!result.ok) throw new Error(`pip failed: ${(result.stderr || result.stdout || "").slice(-600)}`);
      state.progress = 96;
      state.phase = "Checking the backend…";
      process.env.STUDIO_PYTHON = videoRuntimePython();
      VIDEO_BACKEND_CACHE.value = null;
      const backend = await probeVideoBackend({ refresh: true });
      state.backend = backend;
      if (!backend.ok) throw new Error(backend.hint || backend.torchError || "torch and diffusers installed, but the worker still fails.");
      state.progress = 100;
      state.phase = "Local video backend ready.";
      state.status = "done";
    } catch (err) {
      if (state.status !== "cancelled") {
        state.status = "failed";
        state.error = err.message || String(err);
      }
    } finally {
      state.finishedAt = new Date().toISOString();
      VIDEO_BACKEND_INSTALL.child = null;
    }
  })();

  return videoBackendInstallState();
}

function cancelVideoBackendInstall() {
  const state = VIDEO_BACKEND_INSTALL.state;
  if (!state || state.status !== "running") return videoBackendInstallState();
  state.status = "cancelled";
  state.phase = "Stopped";
  state.finishedAt = new Date().toISOString();
  try { VIDEO_BACKEND_INSTALL.child?.kill("SIGTERM"); } catch (_) {}
  return videoBackendInstallState();
}

function runChildProcess(command, args, { timeoutMs = 60000, cwd = ROOT, env = {}, onStdoutLine = null, onStderrLine = null, onChild = null } = {}) {
  return new Promise((resolve) => {
    let child;
    try {
      child = spawn(command, args, {
        cwd,
        env: { ...process.env, ...env, PYTHONUNBUFFERED: "1" },
        windowsHide: true,
        stdio: ["ignore", "pipe", "pipe"],
      });
    } catch (err) {
      return resolve({ ok: false, exitCode: null, stdout: "", stderr: err.message || String(err) });
    }
    // Callers that need to stop a long install keep the handle and kill it.
    try { onChild?.(child); } catch (_) {}
    let stdout = "";
    let stderr = "";
    let buffer = "";
    let errBuffer = "";
    const timer = setTimeout(() => {
      try { child.kill("SIGTERM"); } catch (_) {}
    }, Math.max(5000, timeoutMs));
    child.stdout?.on("data", (data) => {
      const text = data.toString();
      stdout += text;
      if (!onStdoutLine) return;
      buffer += text;
      let index;
      while ((index = buffer.indexOf("\n")) >= 0) {
        const line = buffer.slice(0, index).trim();
        buffer = buffer.slice(index + 1);
        if (line) {
          try { onStdoutLine(line); } catch (_) {}
        }
      }
    });
    child.stderr?.on("data", (data) => {
      const text = data.toString();
      stderr += text;
      if (!onStderrLine) return;
      errBuffer += text;
      let index;
      while ((index = errBuffer.indexOf("\n")) >= 0) {
        const line = errBuffer.slice(0, index).trim();
        errBuffer = errBuffer.slice(index + 1);
        if (line) {
          try { onStderrLine(line); } catch (_) {}
        }
      }
    });
    child.on?.("error", (err) => {
      clearTimeout(timer);
      resolve({ ok: false, exitCode: null, stdout, stderr: stderr + (err.message || String(err)) });
    });
    child.on?.("close", (code) => {
      clearTimeout(timer);
      resolve({ ok: code === 0, exitCode: code, stdout, stderr });
    });
  });
}

function runFfmpeg(args, { timeoutMs = 300000 } = {}) {
  const ffmpeg = findFfmpeg();
  if (!ffmpeg.available) {
    return Promise.reject(new Error(`ffmpeg is not installed. ${ffmpeg.hint}`));
  }
  return runChildProcess(ffmpeg.path, args, { timeoutMs }).then((result) => {
    if (!result.ok) {
      throw new Error(`ffmpeg failed: ${(result.stderr || result.stdout || "unknown error").slice(-600)}`);
    }
    return result;
  });
}

function videoModelDir(model) {
  return path.join(VIDEO_MODELS_DIR, model.id);
}

function videoModelStatus(model) {
  const dir = videoModelDir(model);
  const installed = fs.existsSync(path.join(dir, "model_index.json")) || fs.existsSync(path.join(dir, "config.json"));
  let bytes = 0;
  try {
    const walk = (folder) => {
      for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
        const full = path.join(folder, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (entry.isFile()) bytes += fs.statSync(full).size;
      }
    };
    if (fs.existsSync(dir)) walk(dir);
  } catch (_) {}
  const download = VIDEO_MODEL_DOWNLOADS.get(model.id);
  return {
    id: model.id,
    installed,
    dir,
    downloadedGb: Math.round((bytes / (1024 ** 3)) * 10) / 10,
    download: download ? { ...download } : null,
  };
}

function downloadToFile(url, destPath, onProgress, aborter = null) {
  // The helper reports cumulative bytes, including the part already on disk.
  // Start the delta counter there, or the resumed bytes would be counted twice.
  let reported = (() => {
    try { return fs.statSync(`${destPath}.part`).size; } catch (_) { return 0; }
  })();
  const controller = downloadWithResume({
    url,
    destPath,
    headers: { "User-Agent": "Uncensored-AI-Studio" },
    abortHandle: aborter,
    shouldAbort: () => Boolean(aborter?.aborted),
    onProgress: ({ downloadedBytes }) => {
      if (aborter?.aborted) return;
      const delta = Math.max(0, downloadedBytes - reported);
      reported = downloadedBytes;
      if (delta) onProgress?.(delta);
    },
  });
  return controller.promise;
}

/** Stop a running download; the next attempt starts from a clean slate. */
function cancelVideoModelDownload(modelId) {
  const model = videoCatalog.findVideoModel(modelId);
  const state = model ? VIDEO_MODEL_DOWNLOADS.get(model.id) : null;
  if (!model || !state || state.status !== "running") return state ? { ...state } : null;
  const aborter = VIDEO_MODEL_ABORTERS.get(model.id);
  if (aborter) {
    aborter.aborted = true;
    try { aborter.request?.destroy(new Error("cancelled")); } catch (_) {}
  }
  // A request between files never hits the aborter, so flip the state here too;
  // the worker loop sees it before the next file.
  state.status = "cancelled";
  state.phase = "Stopped";
  state.progress = 0;
  state.bytesDone = 0;
  state.finishedAt = new Date().toISOString();
  // A half-downloaded diffusers folder is not loadable, and the UI promises a
  // clean restart, so stop means stop: remove the files this run wrote.
  try { fs.rmSync(videoModelDir(model), { recursive: true, force: true }); } catch (_) {}
  VIDEO_MODEL_ABORTERS.delete(model.id);
  return { ...state };
}

async function startVideoModelDownload(modelId) {
  const model = videoCatalog.findVideoModel(modelId);
  if (!model || !model.local) throw new Error("This model is not a downloadable local video model.");
  const existing = VIDEO_MODEL_DOWNLOADS.get(model.id);
  if (existing && existing.status === "running") return { ...existing };

  const state = {
    id: model.id,
    label: model.label,
    status: "running",
    progress: 0,
    filesDone: 0,
    filesTotal: 0,
    bytesDone: 0,
    bytesTotal: 0,
    error: "",
    startedAt: new Date().toISOString(),
    finishedAt: "",
  };
  VIDEO_MODEL_DOWNLOADS.set(model.id, state);
  const aborter = { aborted: false, request: null };
  VIDEO_MODEL_ABORTERS.set(model.id, aborter);

  (async () => {
    try {
      const tree = await requestHttpsJson(`https://huggingface.co/api/models/${model.repo}/tree/main?recursive=true`);
      if (!Array.isArray(tree)) throw new Error(`Hugging Face returned no file list for ${model.repo}.`);
      const wanted = tree.filter((entry) => {
        if (!entry || entry.type !== "file" || !entry.path) return false;
        // The worker loads .safetensors, configs and tokenizers; ONNX and the
        // redundant fp16/bf16 full-precision twins waste tens of gigabytes.
        if (/\.(onnx|msgpack|h5|ckpt|md|gitattributes)$/i.test(entry.path)) return false;
        if (/(^|\/)(onnx|examples?|assets?)\./i.test(entry.path)) return false;
        return /\.(safetensors|json|txt|model|pth|bin)$/i.test(entry.path);
      });
      if (wanted.length === 0) throw new Error("No downloadable weights were listed for this model.");
      state.filesTotal = wanted.length;
      state.bytesTotal = wanted.reduce((total, entry) => total + (Number(entry.size) || 0), 0);
      const dir = videoModelDir(model);
      fs.mkdirSync(dir, { recursive: true });

      const queue = [...wanted];
      const worker = async () => {
        while (queue.length) {
          if (aborter.aborted) throw new Error("cancelled");
          const entry = queue.shift();
          const dest = path.join(dir, entry.path);
          if (fs.existsSync(dest) && Number(entry.size) > 0 && fs.statSync(dest).size === Number(entry.size)) {
            state.filesDone += 1;
            state.bytesDone += Number(entry.size) || 0;
            continue;
          }
          const url = `https://huggingface.co/${model.repo}/resolve/main/${entry.path}`;
          await downloadToFile(url, dest, (chunk) => {
            // A cancelled download must not keep rewriting the state it just set.
            if (aborter.aborted) return;
            state.bytesDone += chunk;
            state.progress = state.bytesTotal ? Math.min(99, Math.round((state.bytesDone / state.bytesTotal) * 100)) : 0;
            state.phase = entry.path;
          }, aborter);
          if (aborter.aborted) throw new Error("cancelled");
          state.filesDone += 1;
        }
      };
      await Promise.all([worker(), worker(), worker()]);
      if (aborter.aborted) throw new Error("cancelled");
      state.progress = 100;
      state.status = "done";
      state.phase = "Downloaded";
      state.finishedAt = new Date().toISOString();
      console.log(`  [video] model downloaded: ${model.label} -> ${dir}`);
    } catch (err) {
      const message = err.message || String(err);
      if (aborter.aborted || message === "cancelled") {
        state.status = "cancelled";
        state.phase = "Stopped";
        state.progress = 0;
        state.error = "";
        // Do not wipe files if a new run already replaced this state object.
        if (VIDEO_MODEL_DOWNLOADS.get(model.id) === state) {
          try { fs.rmSync(videoModelDir(model), { recursive: true, force: true }); } catch (_) {}
        }
      } else {
        state.status = "failed";
        state.error = message;
        if (/401|403|gated|authoriz/i.test(state.error)) {
          state.error += " — this repository is gated: accept its license on huggingface.co, then set HF_TOKEN in the environment.";
        }
      }
      state.finishedAt = new Date().toISOString();
    } finally {
      VIDEO_MODEL_ABORTERS.delete(model.id);
    }
  })();

  return { ...state };
}

function videoCatalogPayload() {
  const hardware = videoHardware();
  const models = videoCatalog.allVideoModels().map((model) => ({
    ...model,
    fit: videoCatalog.fitVideoModel(model, hardware),
    download: model.local ? videoModelStatus(model) : null,
  }));
  const recommendation = videoCatalog.recommendVideoModel(hardware);
  return {
    hardware,
    models,
    recommendation: recommendation ? recommendation.id : "",
    ffmpeg: findFfmpeg(),
    soundtrackStyles: videoRender.listSoundtrackStyles(),
    soundEffects: soundDesign.listSfx(),
    motionScenes: motionRender.listScenes(),
  };
}

/** Resolve the audio bed a video generation asked for, writing a WAV when needed. */
async function prepareVideoAudio(audio = {}, seconds = 5, taskId = "video") {
  const mode = String(audio.mode || "none");
  if (mode === "none") return null;
  if (mode === "music") {
    const wanted = audio.musicId || audio.id || "";
    let track;
    if (wanted) {
      track = readMusicTrack(wanted);
    } else {
      const newest = listMusicTracks()[0];
      if (!newest) throw new Error("The Music studio has no track yet — generate one first, or use the built-in soundtrack.");
      track = readMusicTrack(newest.id);
    }
    return { path: track.audioPath, label: track.meta.title || track.meta.id || "Music track", mode };
  }
  if (mode === "soundtrack") {
    const style = videoRender.findSoundtrackStyle(audio.style) ? audio.style : "cinematic";
    const rendered = videoRender.synthesizeSoundtrack({ seconds, style, seed: audio.seed || 7 });
    const file = `${taskId}-soundtrack.wav`;
    const dest = path.join(VIDEOS_DIR, file);
    fs.writeFileSync(dest, rendered.buffer);
    return { path: dest, url: `/videos/${file}`, label: `Generated soundtrack (${rendered.style})`, mode, seconds: rendered.seconds };
  }
  if (mode === "file") {
    const name = path.basename(String(audio.file || ""));
    const dest = path.join(VIDEOS_DIR, name);
    if (!name || !pathInside(dest, VIDEOS_DIR) || !fs.existsSync(dest)) throw new Error("The chosen audio file is not in app/videos.");
    return { path: dest, url: `/videos/${name}`, label: name, mode };
  }
  return null;
}

/** Render a set of PNG frames (+ optional audio) into a real MP4. */
async function encodeFramesToMp4({ framesDir, fps, outPath, audioPath, seconds }) {
  const ffmpeg = findFfmpeg();
  if (!ffmpeg.available) throw new Error(`ffmpeg is required to build an MP4. ${ffmpeg.hint}`);
  const args = videoRender.buildFramesToVideoArgs({
    framesDir,
    fps,
    out: outPath,
    audio: audioPath || undefined,
    seconds: seconds || undefined,
  });
  await runFfmpeg(args, { timeoutMs: 600000 });
  return outPath;
}

async function muxAudioIntoVideo({ videoPath, audioPath, outPath }) {
  const args = videoRender.buildMuxArgs({ video: videoPath, audio: audioPath, out: outPath });
  await runFfmpeg(args, { timeoutMs: 600000 });
  return outPath;
}

/** Frame size for a ratio, kept small enough that a CPU-only machine can render it. */
function motionDimensions(ratio, width, height) {
  if (width && height) return { width: Number(width), height: Number(height) };
  const table = {
    "16:9": [640, 360],
    "9:16": [360, 640],
    "4:3": [480, 360],
    "3:4": [360, 480],
    "1:1": [480, 480],
    "21:9": [840, 360],
  };
  const [w, h] = table[String(ratio || "16:9")] || table["16:9"];
  return { width: w, height: h };
}

/**
 * Render a video with no model and no GPU: every frame is drawn here, then
 * encoded to H.264 with ffmpeg (or an animated GIF when ffmpeg is missing).
 * The scene comes from the prompt, so different prompts really do look
 * different — it is motion graphics, not a latent video model, and the history
 * entry says so.
 */
async function startMotionVideoTask({ prompt, seconds = 4, fps = 24, ratio = "16:9", width, height, seed, speed, soundtrack = null }) {
  const dims = motionDimensions(ratio, width, height);
  const plan = motionRender.planMotion({ prompt, seconds, fps, width: dims.width, height: dims.height, seed, speed });
  const taskId = `video_${Date.now()}_${++VIDEO_TASK_SEQ}`;
  const workDir = path.join(VIDEOS_DIR, `${taskId}.work`);
  fs.mkdirSync(workDir, { recursive: true });
  const state = {
    id: taskId,
    status: "starting",
    provider: "motion",
    model: "Motion renderer (offline)",
    prompt: prompt || "",
    error: null,
    video: null,
    phase: "Preparing frames…",
    progress: 0,
    startedAt: new Date().toISOString(),
  };
  VIDEO_TASKS.set(taskId, state);

  (async () => {
    try {
      state.status = "running";
      const ffmpeg = findFfmpeg();
      // Without ffmpeg the fallback is a GIF, which needs every frame in memory.
      const gifFrames = ffmpeg.available ? null : [];
      motionRender.renderMotion(plan, {
        onFrame: (index, rgba) => {
          const name = `frame_${String(index + 1).padStart(6, "0")}.png`;
          fs.writeFileSync(path.join(workDir, name), motionRender.encodePng({ width: plan.width, height: plan.height, rgba }));
          if (gifFrames) gifFrames.push(rgba);
        },
        onProgress: (percent) => {
          state.progress = Math.round(percent * 0.75);
          state.phase = `Drawing frame ${Math.round((percent / 100) * plan.frames)}/${plan.frames} (${plan.sceneLabel})…`;
        },
      });

      state.phase = "Preparing the soundtrack…";
      const audio = soundtrack && soundtrack.mode && soundtrack.mode !== "none"
        ? await prepareVideoAudio(soundtrack, plan.seconds, taskId)
        : null;

      let file = "";
      let outputKind = "mp4";
      if (ffmpeg.available) {
        state.phase = "Encoding the MP4…";
        state.progress = 82;
        file = `${taskId}.mp4`;
        await encodeFramesToMp4({
          framesDir: workDir,
          fps: plan.fps,
          outPath: path.join(VIDEOS_DIR, file),
          audioPath: audio?.path,
          seconds: plan.seconds,
        });
        fs.rmSync(workDir, { recursive: true, force: true });
      } else {
        state.phase = "Encoding an animated GIF (ffmpeg is not installed)…";
        state.progress = 82;
        file = `${taskId}.gif`;
        outputKind = "gif";
        fs.writeFileSync(path.join(VIDEOS_DIR, file), encodeGif(gifFrames, Math.round(100 / plan.fps)));
        fs.rmSync(workDir, { recursive: true, force: true });
      }

      const meta = {
        id: taskId,
        provider: "motion",
        model: "Motion renderer (offline)",
        renderer: "procedural",
        scene: plan.sceneId,
        sceneLabel: plan.sceneLabel,
        modifiers: plan.modifiers,
        prompt: prompt || "",
        createdAt: new Date().toISOString(),
        video: file,
        url: `/videos/${file}`,
        outputKind,
        width: plan.width,
        height: plan.height,
        fps: plan.fps,
        frames: plan.frames,
        seed: plan.seed,
        durationSeconds: plan.seconds,
        audio: audio ? { url: audio.url || null, label: audio.label, mode: audio.mode } : null,
      };
      writeJsonFileSafe(path.join(VIDEOS_DIR, `${taskId}.json`), meta);
      state.status = "succeeded";
      state.progress = 100;
      state.phase = "Done";
      state.video = meta;
      pushServerLog(`Offline motion video: ${plan.sceneLabel}, ${plan.seconds}s, ${plan.width}x${plan.height} → ${file}`, "video");
    } catch (err) {
      state.status = "failed";
      state.error = err.message || String(err);
      state.finishedAt = new Date().toISOString();
      try { fs.rmSync(workDir, { recursive: true, force: true }); } catch (_) {}
    }
  })();

  return { ...state };
}

async function startLocalModelVideoTask({ prompt, modelId, seconds = 5, ratio = "16:9", fps, soundtrack, negativePrompt, seed, lowVram, image }) {
  const model = videoCatalog.findVideoModel(modelId);
  if (!model) throw new Error(`Unknown video model "${modelId}".`);
  if (!model.local) throw new Error(`${model.label} runs through the API provider settings, not the local worker.`);
  if (!videoModelStatus(model).installed) {
    throw new Error(`${model.label} is not downloaded yet. Use “Download” in the Video tab (${model.sizeGb} GB), or load it once with diffusers and it will be cached.`);
  }
  const backend = await probeVideoBackend();
  if (!backend.ok) throw new Error(`Local video needs torch + diffusers. ${backend.hint}`.trim());

  const plan = videoCatalog.renderPlan(model, { seconds, ratio, fps });
  const taskId = `video_${Date.now()}_${++VIDEO_TASK_SEQ}`;
  const workDir = path.join(VIDEOS_DIR, `${taskId}.work`);
  fs.mkdirSync(workDir, { recursive: true });
  const state = {
    id: taskId,
    status: "starting",
    provider: "local-model",
    model: model.label,
    modelId: model.id,
    prompt: prompt || "",
    error: null,
    video: null,
    phase: "Preparing…",
    progress: 0,
    startedAt: new Date().toISOString(),
  };
  VIDEO_TASKS.set(taskId, state);

  (async () => {
    try {
      state.status = "running";
      state.phase = `Loading ${model.label} (first run downloads weights if the cache is empty)…`;
      const payload = {
        mode: "generate",
        repo: model.repo,
        pipeline: model.pipeline,
        baseModel: model.baseModel || "",
        motionAdapter: model.motionAdapter || "",
        prompt: prompt || "",
        negativePrompt: negativePrompt || "",
        width: plan.width,
        height: plan.height,
        frames: plan.frames,
        fps: plan.fps,
        steps: plan.steps,
        guidance: plan.guidance,
        seed: Number(seed) || 42,
        lowVram: Boolean(lowVram),
        image: image || "",
        outDir: workDir,
      };
      const python = resolvePython();
      const result = await runChildProcess(
        python.path,
        [shippedPath("scripts", "video", "diffusers_worker.py"), JSON.stringify(payload)],
        {
          cwd: ROOT,
          timeoutMs: 60 * 60 * 1000,
          onStdoutLine: (line) => {
            let event;
            try { event = JSON.parse(line); } catch (_) { return; }
            if (event.stage === "error") {
              state.error = event.error || "Worker failed";
              return;
            }
            if (event.message) state.phase = event.message;
            if (Number.isFinite(Number(event.progress))) state.progress = Number(event.progress);
            if (event.stage === "done") {
              state.workerVideo = event.video || "";
              state.frameCount = event.frameCount || plan.frames;
              state.device = event.device || "";
            }
          },
        },
      );
      if (!result.ok) throw new Error(state.error || `The video worker exited with code ${result.exitCode}. ${(result.stderr || "").slice(-600)}`);

      const framesDir = path.join(workDir, "frames");
      if (!fs.existsSync(framesDir)) throw new Error("The worker finished without writing frames.");
      state.phase = "Encoding the video…";
      state.progress = 88;

      const audio = await prepareVideoAudio(soundtrack, plan.seconds, taskId);
      let ext = ".mp4";
      let videoFile = path.join(VIDEOS_DIR, `${taskId}.mp4`);
      let outputKind = "mp4";

      try {
        await encodeFramesToMp4({ framesDir, fps: plan.fps, outPath: videoFile, audioPath: audio?.path, seconds: plan.seconds });
      } catch (ffmpegError) {
        // No ffmpeg: still deliver a real animated file instead of failing the
        // whole render. The soundtrack WAV stays next to it.
        state.phase = "ffmpeg missing — writing an animated GIF instead…";
        const frameFiles = fs.readdirSync(framesDir).filter((file) => file.endsWith(".png")).sort();
        const rgbaFrames = frameFiles.slice(0, 48).map((file) => decodePngToRgba(fs.readFileSync(path.join(framesDir, file))));
        if (rgbaFrames.length < 2) throw ffmpegError;
        videoFile = path.join(VIDEOS_DIR, `${taskId}.gif`);
        ext = ".gif";
        outputKind = "gif";
        fs.writeFileSync(videoFile, encodeGif(rgbaFrames, Math.round(100 / plan.fps)));
        state.warning = ffmpegError.message;
      }

      const meta = {
        id: taskId,
        provider: "local-model",
        model: model.label,
        modelId: model.id,
        prompt: prompt || "",
        createdAt: new Date().toISOString(),
        video: `${taskId}${ext}`,
        url: `/videos/${taskId}${ext}`,
        local: true,
        outputKind,
        frames: plan.frames,
        fps: plan.fps,
        width: plan.width,
        height: plan.height,
        durationSeconds: plan.seconds,
        audio: audio ? { url: audio.url || null, label: audio.label, mode: audio.mode } : null,
        soundtrack: audio ? audio.label : "",
        warning: state.warning || "",
        device: state.device || backend.device,
      };
      writeJsonFileSafe(path.join(VIDEOS_DIR, `${taskId}.json`), meta);
      state.status = "succeeded";
      state.progress = 100;
      state.phase = "Done";
      state.video = meta;
      try { fs.rmSync(workDir, { recursive: true, force: true }); } catch (_) {}
    } catch (err) {
      state.status = "failed";
      state.error = err.message || String(err);
      try { fs.rmSync(workDir, { recursive: true, force: true }); } catch (_) {}
    } finally {
      setTimeout(() => {
        const current = VIDEO_TASKS.get(taskId);
        if (current && ["succeeded", "failed", "timeout"].includes(current.status)) VIDEO_TASKS.delete(taskId);
      }, 15 * 60 * 1000);
    }
  })();

  return state;
}

/**
 * Attach a generated soundtrack (or a Music-studio track) to a finished clip.
 * Re-encoding a GIF or muxing an MP4 both need ffmpeg; when it is missing the
 * clip is kept as-is and the warning is written next to it in the history.
 */
async function attachSoundtrackToMeta(state, config) {
  const meta = state.video;
  if (!meta || !meta.video) return;
  const src = path.join(VIDEOS_DIR, path.basename(String(meta.video)));
  if (!fs.existsSync(src)) return;
  const seconds = Number(meta.durationSeconds) || Number(config.duration) || 5;
  try {
    const audio = await prepareVideoAudio(config.soundtrack, seconds, meta.id);
    if (!audio) return;
    const out = path.join(VIDEOS_DIR, `${meta.id}-av.mp4`);
    if (String(meta.video).toLowerCase().endsWith(".mp4")) {
      await muxAudioIntoVideo({ videoPath: src, audioPath: audio.path, outPath: out });
    } else {
      await runFfmpeg(videoRender.buildConvertToMp4Args({ input: src, out, audio: audio.path, seconds }), { timeoutMs: 600000 });
    }
    const next = {
      ...meta,
      video: `${meta.id}-av.mp4`,
      url: `/videos/${meta.id}-av.mp4`,
      outputKind: "mp4",
      audio: { url: audio.url || null, label: audio.label, mode: audio.mode },
      soundtrack: audio.label,
    };
    writeJsonFileSafe(path.join(VIDEOS_DIR, `${meta.id}.json`), next);
    state.video = next;
  } catch (err) {
    state.warning = `Soundtrack not attached: ${err.message || err}`;
    meta.warning = state.warning;
    writeJsonFileSafe(path.join(VIDEOS_DIR, `${meta.id}.json`), meta);
  }
}

// ── CLI agents installed on this computer ────────────────────────────────────
function cliSessionManager() {
  if (cliSessionManagerInstance) return cliSessionManagerInstance;
  let hasScript = false;
  try {
    hasScript = process.platform !== "win32" && spawnSync("sh", ["-c", "command -v script"], { encoding: "utf8", timeout: 4000 }).status === 0;
  } catch (_) { hasScript = false; }
  cliSessionManagerInstance = cliSessionsLib.createCliSessionManager({ hasScript });
  return cliSessionManagerInstance;
}
let cliSessionManagerInstance = null;

function cliAgentDirs() {
  const dirs = [
    AGENT_BIN_DIR,
    path.join(AGENT_BIN_DIR, "node_modules", ".bin"),
    path.join(os.homedir(), ".local", "bin"),
    path.join(os.homedir(), ".bun", "bin"),
    path.join(os.homedir(), ".cargo", "bin"),
    path.join(os.homedir(), "go", "bin"),
    path.join(os.homedir(), ".npm-global", "bin"),
  ];
  if (process.platform === "darwin") dirs.push("/opt/homebrew/bin", "/usr/local/bin");
  if (process.platform === "linux") dirs.push("/usr/local/bin", "/usr/bin");
  return dirs.filter(Boolean);
}

function listCliAgents() {
  const agents = cliAgentsLib.detectAgents({
    env: process.env,
    extraDirs: cliAgentDirs(),
    found: (candidate) => {
      try { return fs.existsSync(candidate) && fs.statSync(candidate).isFile(); } catch (_) { return false; }
    },
  });
  return {
    agents,
    summary: cliAgentsLib.summarizeAgents(agents),
    sessions: cliSessionManager().list(),
    localServer: agentLocalServer,
    binDir: AGENT_BIN_DIR,
    platform: process.platform,
  };
}

async function installCliAgentTask(agentId) {
  const agent = cliAgentsLib.findAgent(agentId);
  if (!agent) throw new Error("Unknown agent.");
  const command = cliAgentsLib.buildInstallCommand(agent, { binDir: AGENT_BIN_DIR });
  const taskId = "agent_install_" + Date.now() + "_" + (++AGENT_TASK_SEQ);
  const state = {
    id: taskId,
    agentId: agent.id,
    agentName: agent.name,
    prompt: "install",
    cwd: ROOT,
    status: "running",
    output: "$ " + command + "\n",
    startedAt: new Date().toISOString(),
    install: true,
  };
  AGENT_TASKS.set(taskId, state);
  (async () => {
    try {
      const proc = spawn(command, { cwd: ROOT, shell: true, windowsHide: true, env: { ...process.env, npm_config_prefix: AGENT_BIN_DIR } });
      state.pid = proc.pid;
      proc.stdout.on("data", (data) => { state.output += data.toString(); });
      proc.stderr.on("data", (data) => { state.output += data.toString(); });
      proc.on("error", (err) => {
        state.status = "failed";
        state.output += "\n[error] " + (err.message || err);
      });
      proc.on("exit", (code) => {
        state.exitCode = code;
        state.status = code === 0 ? "done" : "failed";
        state.output += code === 0 ? `\n✅ ${agent.name} installed.` : `\n[install] exited with code ${code}.`;
        setTimeout(() => AGENT_TASKS.delete(taskId), 30 * 60 * 1000);
      });
    } catch (err) {
      state.status = "failed";
      state.output += "\n[error] " + (err.message || String(err));
    }
  })();
  return state;
}

// ── System actions on the real computer ─────────────────────────────────────
function openSystemTarget({ target, value } = {}) {
  const platform = process.platform;
  const kind = String(target || "folder");
  const arg = String(value || ROOT);
  const isUrl = /^https?:\/\//i.test(arg);
  let command = "";
  let args = [];
  if (kind === "url") {
    if (!isUrl) throw new Error("Only http(s) URLs can be opened.");
    if (platform === "win32") { command = "cmd"; args = ["/c", "start", "", arg]; }
    else if (platform === "darwin") { command = "open"; args = [arg]; }
    else { command = "xdg-open"; args = [arg]; }
  } else if (kind === "terminal") {
    if (platform === "win32") { command = "cmd"; args = ["/c", "start", "cmd", "/K", `cd /d "${arg}"`]; }
    else if (platform === "darwin") { command = "open"; args = ["-a", "Terminal", arg]; }
    else { command = "x-terminal-emulator"; args = []; }
  } else {
    if (!fs.existsSync(arg)) throw new Error(`Folder does not exist: ${arg}`);
    if (platform === "win32") { command = "explorer"; args = [arg]; }
    else if (platform === "darwin") { command = "open"; args = [arg]; }
    else { command = "xdg-open"; args = [arg]; }
  }
  try {
    const child = spawn(command, args, { cwd: ROOT, detached: true, stdio: "ignore", windowsHide: false });
    child.unref();
  } catch (err) {
    throw new Error(`Could not open ${kind}: ${err.message || err}`);
  }
  return { target: kind, value: arg, command };
}

function systemInfoPayload() {
  return {
    platform: process.platform,
    arch: process.arch,
    home: os.homedir(),
    cwd: process.cwd(),
    root: ROOT,
    hostname: os.hostname(),
    shell: process.env.SHELL || process.env.COMSPEC || "",
    ffmpeg: findFfmpeg(),
    python: resolvePython(),
    terminal: { available: true, transport: process.platform === "win32" ? "pipes" : "pty", root: ROOT },
    videoModelsDir: VIDEO_MODELS_DIR,
    disk: (() => {
      try {
        const stat = fs.statfsSync ? fs.statfsSync(ROOT) : null;
        return stat ? { freeGb: Math.round((stat.bavail * stat.bsize) / (1024 ** 3)), totalGb: Math.round((stat.blocks * stat.bsize) / (1024 ** 3)) } : null;
      } catch (_) { return null; }
    })(),
  };
}

// ── TTS model pre-warm ───────────────────────────────────────────────────────
// Kokoro's first generation downloads the ONNX model (~80 MB) from Hugging Face,
// which made the first "Speak" click look frozen. We pre-warm it in the
// background right after the server starts so the first real request is instant.
let ttsPreWarmDone = false;
async function prewarmTts() {
  try {
    const runtime = getTtsRuntimeStatus();
    if (!runtime.installed) return;
    const model = resolveTtsModel(ttsSettings.model);
    ttsGenerationState = {
      active: true,
      phase: "Pre-warming TTS model (first run only)...",
      progress: -1,
      model: model.filename,
      voice: ttsSettings.voice || "af_heart",
      output: "",
    };
    const payload = {
      text: "Pre-warm.",
      modelId: model.modelId || "onnx-community/Kokoro-82M-v1.0-ONNX",
      dtype: model.dtype || "q8",
      voice: ttsSettings.voice || "af_heart",
      speed: 1,
      output: path.join(TTS_OUTPUTS, ".tts-prewarm.wav"),
      cacheDir: TTS_CACHE,
    };
    const result = await new Promise((resolve, reject) => {
      const proc = spawn(process.execPath, [TTS_WORKER], {
        cwd: ROOT,
        stdio: "pipe",
        windowsHide: true,
        env: { ...process.env, NODE_PATH: path.join(TTS_RUNTIME, "node_modules"), TTS_RUNTIME },
      });
      let out = "";
      proc.stdout.on("data", (d) => { out += d.toString(); });
      proc.stderr.on("data", (d) => process.stderr.write("  [tts-prewarm] " + d.toString()));
      proc.on("error", reject);
      proc.on("exit", (code) => {
        if (code !== 0) reject(new Error((out || "prewarm failed").slice(-300)));
        else resolve(out);
      });
      proc.stdin.write(JSON.stringify(payload));
      proc.stdin.end();
    });
    try { fs.unlinkSync(payload.output); } catch (_) {}
    ttsPreWarmDone = true;
    console.log("  [tts] Model pre-warmed. First generation will be fast.");
  } catch (err) {
    console.log("  [tts] Pre-warm skipped (" + (err.message || err) + ") — will warm on first use.");
  } finally {
    ttsGenerationState = { active: false, phase: "", progress: 0, model: "", voice: "", output: "" };
  }
}

// ── Local AI agents (Qwen Code, Aider, OpenCode, Claude Code, Codex) ───────
const AGENTS_DIR = path.join(ROOT, "app", "agents");
const AGENT_BIN_DIR = path.join(AGENTS_DIR, "bin");
if (!fs.existsSync(AGENTS_DIR)) fs.mkdirSync(AGENTS_DIR, { recursive: true });
if (!fs.existsSync(AGENT_BIN_DIR)) fs.mkdirSync(AGENT_BIN_DIR, { recursive: true });

const AGENT_CATALOG = [
  {
    id: "qwen-code",
    name: "Qwen Code",
    tagline: "Alibaba's open coding agent — installs locally via npm, runs in terminal or web.",
    install: "npm install -g @qwen-code/qwen-code --prefix \"" + AGENT_BIN_DIR + "\"",
    // The @qwen-code/qwen-code package installs a `qwen` CLI (not `qwen-code`),
    // so detect/run by its real binary name (qwen.cmd on Windows).
    run: ["qwen"],
    args: (prompt) => ["-p", prompt],
    modelHint: "Works great with Qwen2.5-Coder GGUF models you already have.",
    size: "~60 MB",
  },
  {
    id: "aider",
    name: "Aider",
    tagline: "AI pair programming in your terminal — can use any local OpenAI-compatible model.",
    install: "pip install aider-chat",
    run: ["aider"],
    args: (prompt) => ["--message", prompt, "--yes-always", "--no-auto-commits"],
    modelHint: "Point it at your local llama-server (http://127.0.0.1:10086/v1) with --openai-api-base.",
    size: "Python package",
  },
  {
    id: "opencode",
    name: "OpenCode",
    tagline: "Open-source terminal coding agent with a TUI — great for local models.",
    install: "npm install -g opencode-ai --prefix \"" + AGENT_BIN_DIR + "\"",
    run: ["opencode"],
    args: (prompt) => ["run", prompt],
    modelHint: "Use provider 'ollama' or point at your local llama-server.",
    size: "~70 MB",
  },
  {
    id: "claude-code",
    name: "Claude Code",
    tagline: "Anthropic's official agent — needs an Anthropic API key.",
    install: "npm install -g @anthropic-ai/claude-code --prefix \"" + AGENT_BIN_DIR + "\"",
    run: ["claude"],
    args: (prompt) => ["-p", prompt],
    modelHint: "Requires an Anthropic API key (cloud).",
    size: "~80 MB",
  },
  {
    id: "codex",
    name: "OpenAI Codex",
    tagline: "OpenAI's CLI coding agent — needs an OpenAI API key.",
    install: "npm install -g @openai/codex --prefix \"" + AGENT_BIN_DIR + "\"",
    run: ["codex"],
    args: (prompt) => ["exec", prompt],
    modelHint: "Requires an OpenAI API key (cloud).",
    size: "~50 MB",
  },
];

const AGENT_TASKS = new Map(); // taskId -> { status, output, exitCode, pid }
let AGENT_TASK_SEQ = 0;

// Connection to the local llama.cpp server, set via POST /api/agents/connect.
// Coding agents that speak the OpenAI protocol (aider, opencode, qwen-code, codex)
// can be pointed at this endpoint so they run fully local with a loaded GGUF model.
let agentLocalServer = null; // { baseUrl, model, connectedAt, agent }

function agentInstallCommand(agentId) {
  const agent = AGENT_CATALOG.find((a) => a.id === agentId);
  if (!agent) return null;
  // npm agents install into the app-local agents/bin prefix; aider uses pip.
  return agent.install;
}

// Install an agent in the background and stream its output into the agent console
// as a normal task, so the web UI shows live progress without a terminal.
function installAgentTask(agentId) {
  const agent = AGENT_CATALOG.find((a) => a.id === agentId);
  const taskId = "agent_install_" + Date.now() + "_" + (++AGENT_TASK_SEQ);
  const state = {
    id: taskId,
    agentId,
    agentName: agent ? agent.name : agentId,
    prompt: "one-click install",
    cwd: ROOT,
    status: "running",
    output: "$ " + (agent ? agent.install : "") + "\n",
    startedAt: new Date().toISOString(),
    install: true,
  };
  AGENT_TASKS.set(taskId, state);

  if (!agent) {
    state.status = "failed";
    state.output += "Unknown agent.";
    setTimeout(() => AGENT_TASKS.delete(taskId), 60 * 1000);
    return state;
  }

  (async () => {
    const { spawn } = require("child_process");
    try {
      const proc = spawn(agent.install, {
        cwd: ROOT,
        shell: true,
        windowsHide: true,
        env: {
          ...process.env,
          // Keep npm's global prefix inside the app so nothing is installed system-wide.
          npm_config_prefix: AGENT_BIN_DIR,
          PATH: process.env.PATH,
        },
      });
      state.pid = proc.pid;
      proc.stdout.on("data", (d) => { state.output += d.toString(); });
      proc.stderr.on("data", (d) => { state.output += d.toString(); });
      proc.on("error", (err) => {
        state.status = "failed";
        state.output += "\n[error] " + (err.message || err);
        setTimeout(() => AGENT_TASKS.delete(taskId), 10 * 60 * 1000);
      });
      proc.on("exit", (code) => {
        state.exitCode = code;
        if (code === 0) {
          state.status = "done";
          state.output += "\n✅ " + agent.name + " installed successfully. Click Refresh to use it.";
        } else {
          state.status = "failed";
          state.output += "\n[install] exited with code " + code + ". Check the output above for the exact error.";
        }
        setTimeout(() => AGENT_TASKS.delete(taskId), 30 * 60 * 1000);
      });
    } catch (err) {
      state.status = "failed";
      state.output += "\n[error] " + (err.message || String(err));
      setTimeout(() => AGENT_TASKS.delete(taskId), 60 * 1000);
    }
  })();

  return state;
}

// Build extra CLI args / env so an agent talks to the loaded local llama.cpp server.
function localServerRuntime(agentId, connection) {
  if (!connection || !connection.baseUrl) return null;
  const baseUrl = connection.baseUrl;
  const model = connection.model || "local-model";
  const extraEnv = {
    OPENAI_BASE_URL: baseUrl,
    OPENAI_API_BASE: baseUrl,
    OPENAI_API_KEY: "sk-local-llama",
    QWEN_CODE_BASE_URL: baseUrl,
    QWEN_CODE_API_KEY: "sk-local-llama",
  };
  switch (agentId) {
    case "aider":
      return {
        env: { ...extraEnv, OPENAI_API_BASE: baseUrl, OPENAI_API_KEY: "sk-local-llama" },
        // Aider requires a model name; prefix with openai/ so it routes through the
        // OpenAI-compatible protocol to the local llama-server.
        args: ["--openai-api-base", baseUrl, "--openai-api-key", "sk-local-llama", "--model", "openai/" + model.replace(/\.gguf$/i, "")],
      };
    case "qwen-code":
      return { env: extraEnv, args: ["--openai-base-url", baseUrl, "--openai-api-key", "sk-local-llama"] };
    case "opencode":
      return { env: extraEnv, args: [] };
    case "codex":
      return { env: extraEnv, args: [] };
    default:
      return { env: extraEnv, args: [] };
  }
}

function agentBinDir() {
  return process.platform === "win32" ? AGENT_BIN_DIR.replace(/\\/g, "/") : AGENT_BIN_DIR;
}

function isAgentInstalled(agentId) {
  try {
    const agent = AGENT_CATALOG.find((a) => a.id === agentId);
    if (!agent) return false;
    if (agentId === "aider") {
      const { spawnSync } = require("child_process");
      const r = spawnSync("aider", ["--version"], { stdio: "pipe", timeout: 8000, encoding: "utf8", windowsHide: true });
      return r.status === 0;
    }
    const bin = path.join(AGENT_BIN_DIR, process.platform === "win32" ? agent.run[0] + ".cmd" : "bin", agent.run[0]);
    const npmGlobal = path.join(AGENT_BIN_DIR, "node_modules", ".bin", process.platform === "win32" ? agent.run[0] + ".cmd" : agent.run[0]);
    return fs.existsSync(bin) || fs.existsSync(npmGlobal);
  } catch (_) {
    return false;
  }
}

function listAgents() {
  return AGENT_CATALOG.map((agent) => ({
    ...agent,
    installed: isAgentInstalled(agent.id),
    taskCount: [...AGENT_TASKS.values()].filter((t) => t.agentId === agent.id).length,
    connected: agentLocalServer ? agentLocalServer.agent === agent.id : false,
  }));
}

function getAgentTasks() {
  return [...AGENT_TASKS.values()].sort((a, b) => String(b.startedAt || "").localeCompare(String(a.startedAt || "")));
}

// Run an agent with a prompt; captures output into AGENT_TASKS for the web console.
// When useLocalServer is true and a connection is active, the agent is pointed at the
// local llama.cpp server (base URL + model name injected per agent).
function runAgentTask(agentId, prompt, cwd, useLocalServer = false) {
  const agent = AGENT_CATALOG.find((a) => a.id === agentId);
  const taskId = "agent_" + Date.now() + "_" + (++AGENT_TASK_SEQ);
  const localRuntime = useLocalServer && agentLocalServer ? localServerRuntime(agentId, agentLocalServer) : null;
  const state = {
    id: taskId,
    agentId,
    agentName: agent ? agent.name : agentId,
    prompt,
    cwd: cwd || ROOT,
    status: "running",
    output: "",
    startedAt: new Date().toISOString(),
  };
  AGENT_TASKS.set(taskId, state);

  if (!agent || !isAgentInstalled(agentId)) {
    state.status = "failed";
    state.output = "Agent not installed. Install it from the Agents tab first.";
    setTimeout(() => AGENT_TASKS.delete(taskId), 60 * 1000);
    return state;
  }

  (async () => {
    const { spawn } = require("child_process");
    const npmBin = path.join(AGENT_BIN_DIR, "node_modules", ".bin", process.platform === "win32" ? agent.run[0] + ".cmd" : agent.run[0]);
    const bare = agent.run[0];
    const cmd = fs.existsSync(npmBin) ? npmBin : bare;
    let args = typeof agent.args === "function" ? agent.args(prompt) : ["-p", prompt];
    const env = {
      ...process.env,
      PATH: process.env.PATH + (process.platform === "win32" ? ";" : ":") + path.join(AGENT_BIN_DIR, "node_modules", ".bin") + (process.platform === "win32" ? ";" : ":") + agentBinDir(),
      HOME: process.env.HOME || process.env.USERPROFILE,
    };
    if (localRuntime) {
      Object.assign(env, localRuntime.env);
      if (localRuntime.args && localRuntime.args.length > 0) {
        // Per-agent extra args (e.g. --openai-api-base) come right after the run command.
        const agentArgs = typeof agent.args === "function" ? agent.args(prompt) : ["-p", prompt];
        args = [...localRuntime.args, ...agentArgs];
      }
    }
    try {
      const proc = spawn(cmd, args, {
        cwd: state.cwd,
        shell: process.platform === "win32",
        windowsHide: true,
        env,
      });
      state.pid = proc.pid;
      proc.stdout.on("data", (d) => { state.output += d.toString(); });
      proc.stderr.on("data", (d) => { state.output += d.toString(); });
      proc.on("error", (err) => {
        state.status = "failed";
        state.output += "\n[error] " + (err.message || err);
        setTimeout(() => AGENT_TASKS.delete(taskId), 60 * 1000);
      });
      proc.on("exit", (code) => {
        state.exitCode = code;
        state.status = code === 0 ? "done" : "failed";
        setTimeout(() => AGENT_TASKS.delete(taskId), 10 * 60 * 1000);
      });
    } catch (err) {
      state.status = "failed";
      state.output = (err.message || String(err));
      setTimeout(() => AGENT_TASKS.delete(taskId), 60 * 1000);
    }
  })();

  return state;
}

// ── Hugging Face URL import ──────────────────────────────────────────────────
// Accepts any huggingface.co .../resolve/main/<file> URL. Classifies by extension
// (gguf → text, safetensors/bin → image or speech, json → tts) and downloads it
// into the right folder, then registers it with the relevant manager.
const HF_IMPORT_TASKS = new Map();
let HF_IMPORT_SEQ = 0;

function classifyHfUrl(fileUrl) {
  const lower = String(fileUrl || "").toLowerCase();
  if (lower.includes("huggingface.co")) {
    const m = lower.match(/\.(gguf|safetensors|bin|onnx|json)(\?|$)/);
    const ext = m ? m[1] : "";
    if (ext === "gguf") return "text";
    if (ext === "safetensors") return "image";
    if (ext === "bin") return "speech";
    if (ext === "onnx" || ext === "json") return "tts";
  }
  return "text";
}

function downloadUrlToFile(fileUrl, destDir, filename) {
  return new Promise((resolve, reject) => {
    const { get } = require("https");
    const parsed = new URL(fileUrl);
    const destPath = path.join(destDir, filename);
    const req = get(parsed, { headers: { "User-Agent": "Uncensored-AI-Studio/2.0" } }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume();
        downloadUrlToFile(res.headers.location, destDir, filename).then(resolve).catch(reject);
        return;
      }
      if (res.statusCode !== 200) {
        res.resume();
        reject(new Error("HTTP " + res.statusCode + " from " + fileUrl));
        return;
      }
      const out = fs.createWriteStream(destPath);
      res.pipe(out);
      out.on("finish", () => { out.close(() => resolve(destPath)); });
      out.on("error", reject);
    });
    req.on("error", reject);
    req.setTimeout(30000, () => { req.destroy(new Error("Download timed out")); });
  });
}

function hfFilenameFromUrl(fileUrl) {
  const clean = String(fileUrl || "").split("?")[0].split("#")[0].replace(/\/$/, "");
  const base = clean.split("/").pop();
  return base ? decodeURIComponent(base) : "hf-model.bin";
}

function startHfImport(fileUrl, kindOverride) {
  const taskId = "hfimport_" + Date.now() + "_" + (++HF_IMPORT_SEQ);
  const kind = kindOverride || classifyHfUrl(fileUrl);
  const state = {
    id: taskId,
    url: fileUrl,
    kind,
    filename: hfFilenameFromUrl(fileUrl),
    status: "running",
    progress: 0,
    startedAt: new Date().toISOString(),
    error: null,
  };
  HF_IMPORT_TASKS.set(taskId, state);

  (async () => {
    try {
      if (!/^https?:\/\//i.test(fileUrl)) throw new Error("Not an http(s) URL.");
      let host = "";
      try { host = new URL(fileUrl).hostname.toLowerCase(); } catch (_) {}
      if (!host || !/(^|\.)huggingface\.co$/i.test(host)) {
        throw new Error("Only huggingface.co URLs are supported for auto-import. For other hosts, use the plain Download box.");
      }
      const destDir =
        kind === "text" ? LLM_MODELS :
        kind === "image" ? MODELS :
        kind === "speech" ? SPEECH_MODELS :
        kind === "tts" ? TTS_MODELS : LLM_MODELS;
      if (!destDir || !fs.existsSync(destDir)) throw new Error("Destination folder missing: " + destDir);
      state.progress = 5;
      const dest = await downloadUrlToFile(fileUrl, destDir, state.filename);
      state.progress = 100;
      state.status = "done";
      state.dest = dest;
      state.destDir = destDir;
      try { recordModelHistory(kind, state.filename); } catch (_) {}
      console.log("  [hf-import] " + kind + " model saved: " + state.filename);
      if (cachedBackendOptions) cachedBackendOptions = null;
    } catch (err) {
      state.status = "failed";
      state.error = err.message || String(err);
    } finally {
      setTimeout(() => HF_IMPORT_TASKS.delete(taskId), 30 * 60 * 1000);
    }
  })();

  return state;
}

// ── Desktop launcher creator ─────────────────────────────────────────────────
function createDesktopLauncher() {
  try {
    const desktop = path.join(os.homedir(), "Desktop");
    const startScript = path.join(ROOT, process.platform === "win32" ? "windows.bat" : "linux.sh");
    if (process.platform === "win32") {
      const bat = [
        "@echo off",
        "title Uncensored AI Studio",
        "echo Starting Uncensored AI Studio...",
        "cd /d \"" + ROOT + "\"",
        "call \"" + startScript + "\"",
        "pause",
      ].join("\r\n");
      const launcher = path.join(desktop, "Uncensored AI Studio.bat");
      fs.writeFileSync(launcher, bat, "utf8");
      return { ok: true, path: launcher };
    }
    const launcher = path.join(desktop, "Uncensored-AI-Studio.desktop");
    const content =
      "[Desktop Entry]\n" +
      "Type=Application\n" +
      "Name=Uncensored AI Studio\n" +
      "Exec=\"" + startScript + "\"\n" +
      "Terminal=true\n";
    fs.writeFileSync(launcher, content, "utf8");
    try { fs.chmodSync(launcher, 0o755); } catch (_) {}
    return { ok: true, path: launcher };
  } catch (err) {
    return { ok: false, error: err.message || String(err) };
  }
}

// ── Shared chat helpers ─────────────────────────────────────────────────────
// They serve the streaming proxy and the detached chat jobs, so they live at
// module scope, not inside one request.

function getMessageText(content) {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content.map((item) => {
      if (typeof item === "string") return item;
      if (typeof item?.text === "string") return item.text;
      if (typeof item?.content === "string") return item.content;
      return "";
    }).join("\n");
  }
  if (content && typeof content === "object") {
    if (typeof content.text === "string") return content.text;
    if (typeof content.content === "string") return content.content;
  }
  return "";
}

function getLastUserQuery(messages) {
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    if (messages[i]?.role === "user") {
      return getMessageText(messages[i].content).trim();
    }
  }
  return "";
}

async function augmentMessagesWithWebSearch(messages, body) {
  if (body.useWeb !== true && body.use_web !== true) {
    return { messages, webSources: [], webContext: "" };
  }
  const query = String(body.webQuery || body.query || getLastUserQuery(messages) || "").trim();
  if (!query) return { messages, webSources: [], webContext: "" };

  const result = await comprehensiveWebSearch(query, {
    timeFilter: body.timeFilter || body.time_filter || "any",
    resultLimit: body.webResultLimit || 5,
    fetchLimit: body.webFetchLimit || 3,
    cacheDir: WEB_SEARCH_CACHE,
  });
  if (!result.context || !result.sources.length) {
    return { messages, webSources: [], webContext: "" };
  }
  let insertAt = 0;
  while (insertAt < messages.length && messages[insertAt]?.role === "system") {
    insertAt += 1;
  }
  const augmentedMessages = [
    ...messages.slice(0, insertAt),
    { role: "user", content: result.context },
    ...messages.slice(insertAt),
  ];
  return {
    messages: augmentedMessages,
    webSources: result.sources,
    webContext: result.context,
  };
}

// One chat job runs to the end even when the browser tab closes. The server
// speaks to llama.cpp on its own connection, keeps the partial text, and saves
// the finished answer into app/chat-history.
async function generateChatJobAnswer(payload = {}, callbacks = {}) {
  const runStartedAt = Date.now();
  const llmPort = Number(payload.__port) || PORT_LLM;
  const requestModel = String(payload.__model || llmSettings.model || "local-model");
  const options = payload.options && typeof payload.options === "object" ? payload.options : {};
  const webAugmentation = await augmentMessagesWithWebSearch(payload.messages || [], {
    useWeb: options.useWeb === true,
    timeFilter: options.timeFilter,
  });
  if (webAugmentation.webSources.length) callbacks.onWebSources?.(webAugmentation.webSources);

  const requestData = JSON.stringify({
    model: requestModel,
    messages: webAugmentation.messages,
    temperature: Number.isFinite(Number(options.temperature)) ? Number(options.temperature) : 0.7,
    max_tokens: Math.max(1, Math.min(8192, Number(options.maxTokens) || 1024)),
    stream: true,
    top_p: Number.isFinite(Number(options.topP)) ? Number(options.topP) : 0.95,
    top_k: Number.isFinite(Number(options.topK)) ? Number(options.topK) : 40,
    min_p: Number.isFinite(Number(options.minP)) ? Number(options.minP) : 0.05,
    repeat_penalty: Number.isFinite(Number(options.repeatPenalty)) ? Number(options.repeatPenalty) : 1.1,
    seed: Number.isInteger(Number(options.seed)) ? Number(options.seed) : undefined,
  });

  return await new Promise((resolve, reject) => {
    let finished = false;
    let content = "";
    let reasoning = "";
    let usage = null;
    let timings = null;
    let finishReason = null;
    let firstTokenAt = null;
    let buffer = "";
    let cancelTimer = null;

    const complete = (result) => {
      if (finished) return;
      finished = true;
      clearInterval(cancelTimer);
      resolve(result);
    };
    const fail = (err) => {
      if (finished) return;
      finished = true;
      clearInterval(cancelTimer);
      reject(err);
    };
    const backendStoppedError = (cause) => {
      const error = new Error("The local model server stopped while it was answering.");
      error.code = "LLM_BACKEND_STOPPED";
      error.cause = cause;
      return error;
    };

    const request = http.request({
      hostname: "127.0.0.1",
      port: llmPort,
      path: "/v1/chat/completions",
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Content-Length": Buffer.byteLength(requestData),
      },
      agent: llmHttpAgent,
    }, (clientRes) => {
      if (clientRes.statusCode < 200 || clientRes.statusCode >= 300) {
        let errorBody = "";
        clientRes.setEncoding("utf8");
        clientRes.on("data", (chunk) => { errorBody += chunk; });
        clientRes.on("end", () => {
          let message = `Text backend returned HTTP ${clientRes.statusCode}`;
          try { message = JSON.parse(errorBody || "{}").error?.message || message; } catch (_) {}
          fail(new Error(message));
        });
        return;
      }

      clientRes.setEncoding("utf8");
      clientRes.on("data", (chunk) => {
        buffer += chunk;
        let match = buffer.match(/\r?\n\r?\n/);
        while (match) {
          const block = buffer.slice(0, match.index);
          buffer = buffer.slice(match.index + match[0].length);
          const dataLine = block.split(/\r?\n/).filter((line) => line.startsWith("data:")).map((line) => line.slice(5).trimStart()).join("\n").trim();
          match = buffer.match(/\r?\n\r?\n/);
          if (!dataLine || dataLine === "[DONE]") continue;
          let event;
          try { event = JSON.parse(dataLine); } catch (_) { continue; }
          const choice = event.choices?.[0];
          const token = typeof choice?.delta?.content === "string" ? choice.delta.content : "";
          const thinking = typeof choice?.delta?.reasoning_content === "string" ? choice.delta.reasoning_content : "";
          if (token) {
            if (firstTokenAt === null) firstTokenAt = Date.now();
            content += token;
            callbacks.onDelta?.(token, content);
          }
          if (thinking) {
            if (firstTokenAt === null) firstTokenAt = Date.now();
            reasoning += thinking;
            callbacks.onReasoning?.(reasoning);
          }
          if (choice?.finish_reason) finishReason = choice.finish_reason;
          if (event.usage) usage = event.usage;
          if (event.timings) timings = event.timings;
        }
      });
      clientRes.on("end", () => complete({
        content, reasoning, usage, timings, finishReason,
        runStartedAt, firstTokenAt, runFinishedAt: Date.now(),
        webSources: webAugmentation.webSources,
      }));
      clientRes.on("aborted", () => fail(backendStoppedError(new Error("response aborted"))));
      clientRes.on("error", (err) => fail(backendStoppedError(err)));
      clientRes.on("close", () => {
        if (!finished && !clientRes.complete) fail(backendStoppedError(new Error("connection closed")));
      });
    });

    request.on("error", (err) => fail(backendStoppedError(err)));
    request.write(requestData);
    request.end();

    // Cancelling the job in the UI must stop the model, not only the display.
    // The manager calls this handler the instant Stop arrives; the timer is a
    // fallback for a job that was already flagged before it registered.
    const stopUpstream = () => {
      if (finished) return;
      try { request.destroy(new Error("Generation cancelled")); } catch (_) {}
      fail(new Error("Generation cancelled"));
    };
    callbacks.onCancel?.(stopUpstream);
    cancelTimer = setInterval(() => {
      if (callbacks.isCancelled?.()) stopUpstream();
    }, 100);
    cancelTimer.unref?.();
  });
}

async function compareLlmModels({ modelA, modelB, question, maxTokens = 512, temperature = 0.7 } = {}) {
  const models = [modelA, modelB].map((item) => path.basename(String(item || "")));
  const prompt = String(question || "").trim();
  if (!prompt) throw Object.assign(new Error("A question is required."), { statusCode: 400 });
  if (models.some((item) => !item || !item.toLowerCase().endsWith(".gguf"))) {
    throw Object.assign(new Error("Choose two GGUF models to compare."), { statusCode: 400 });
  }
  for (const filename of models) {
    const full = path.join(LLM_MODELS, filename);
    if (!pathInside(full, LLM_MODELS) || !fs.existsSync(full)) throw Object.assign(new Error(`Model not found: ${filename}`), { statusCode: 404 });
  }

  const previous = { ready: llmReady, model: llmSettings.model, settings: { ...llmSettings } };
  const results = [];
  try {
    for (const model of models) {
      try {
        await startLlm({ ...previous.settings, model });
        const startedAt = Date.now();
        const run = await generateChatJobAnswer({
          messages: [{ role: "user", content: prompt }],
          options: {
            maxTokens: Math.max(16, Math.min(2048, Number(maxTokens) || 512)),
            temperature: Number.isFinite(Number(temperature)) ? Number(temperature) : 0.7,
            seed: 42,
          },
        });
        results.push(llmCompare.measureRun({
          model,
          content: run.content,
          startedAt,
          firstTokenAt: run.firstTokenAt,
          finishedAt: run.runFinishedAt,
          timings: run.timings,
          usage: run.usage,
        }));
      } catch (err) {
        console.warn(`  [compare] ${model} failed: ${err.message || err}`);
        results.push(llmCompare.failedRun(model, err));
      }
    }
  } finally {
    try {
      if (previous.ready && previous.model) {
        await startLlm({ ...previous.settings, model: previous.model });
      } else {
        await killLlm();
        llmReady = false;
      }
    } catch (err) {
      console.warn("  [compare] Could not restore the previous model:", err.message || err);
    }
  }
  return {
    question: prompt,
    sequential: true,
    oneAtATime: true,
    note: "One model is loaded at a time, so the two answers were generated one after the other.",
    results,
    restoredModel: previous.ready ? previous.model : "",
  };
}

// ── Parallel model comparison ────────────────────────────────────────────────
// Two short-lived llama-server processes run side by side, each on its own
// port. Both answers stream at the same time and the browser polls one job.
const compareJobs = new Map();
const activeCompareServers = new Set();
let compareJobSeq = 0;
let activeCompareJobId = null;

function publicCompareJob(job) {
  return {
    id: job.id,
    status: job.status,
    question: job.question,
    maxTokens: job.maxTokens,
    startedAt: new Date(job.startedAt).toISOString(),
    updatedAt: new Date(job.updatedAt).toISOString(),
    restoredModel: job.restoredModel || "",
    restoreError: job.restoreError || "",
    error: job.error || "",
    results: [job.sides.A, job.sides.B].map((side) => ({
      model: side.model,
      status: side.status,
      content: side.content || "",
      reasoning: side.reasoning || "",
      tokens: Number(side.tokens) || 0,
      tokensPerSecond: Number(side.tokensPerSecond) || 0,
      ttftMs: side.ttftMs ?? null,
      totalMs: Number(side.totalMs) || 0,
      error: side.error || "",
    })),
  };
}

function touchCompareJob(job) {
  job.updatedAt = Date.now();
}

async function findTwoAvailableLlmPorts() {
  const ports = [];
  const tryPort = async (port) => {
    if (ports.includes(port)) return;
    const status = await checkPort(port);
    if (status.available) ports.push(port);
  };
  await tryPort(PREFERRED_LLM_PORT);
  for (let port = 28121; port <= 28160 && ports.length < 2; port += 1) await tryPort(port);
  if (ports.length < 2) throw new Error("No two free ports are available for the comparison.");
  return ports;
}

function compareContextForModel(modelPath, requested) {
  let contextSize = Math.max(512, Math.min(32768, Number(requested) || 4096));
  const info = getModelContextInfo(modelPath);
  if (info.maxContext) contextSize = Math.min(contextSize, info.maxContext);
  return Math.max(512, contextSize);
}

async function waitForCompareServerReady(port, proc, expectedModel, state) {
  for (let attempt = 0; attempt < 360; attempt += 1) {
    if (!proc || proc.exitCode !== null || proc.signalCode !== null) {
      throw new Error(state.error || "llama.cpp exited during startup.");
    }
    if (await pingLlmReady(expectedModel, port)) return;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error("llama.cpp did not become ready within 3 minutes.");
}

async function stopCompareServer(serverInfo) {
  if (!serverInfo) return;
  activeCompareServers.delete(serverInfo);
  const proc = serverInfo.proc;
  if (proc && proc.exitCode === null && proc.signalCode === null) {
    try { proc.kill("SIGTERM"); } catch (_) {}
    const exited = await waitForChildExit(proc, 2500);
    if (!exited) {
      try { proc.kill("SIGKILL"); } catch (_) {}
      await waitForChildExit(proc, 2500);
    }
  }
  if (serverInfo.port) await waitForPortAvailable(serverInfo.port, 4000);
}

async function launchCompareServer({ model, port, contextSize, threads, settings }) {
  const filename = path.basename(String(model || ""));
  const modelPath = path.join(LLM_MODELS, filename);
  const candidates = getLlmBackendCandidates();
  if (candidates.length === 0) throw missingTextBackendError();
  let lastError = null;
  for (const backend of candidates) {
    let proc = null;
    const state = { error: "" };
    const serverInfo = { port, proc: null, backend };
    try {
      await waitForPortAvailable(port, 3000);
      const isSycl = backend.mode.includes("SYCL") || path.basename(path.dirname(backend.path)).toLowerCase() === "sycl";
      const safeCache = applySafeKvCache({
        cacheTypeK: settings.cacheTypeK || "q8_0",
        cacheTypeV: settings.cacheTypeV || "q8_0",
      });
      const gpuLayers = Number.isFinite(Number(settings.gpuLayers)) ? Number(settings.gpuLayers) : -1;
      const args = [
        "--model", llmSpawnPath(modelPath),
        "--host", "127.0.0.1",
        "--port", String(port),
        "-lv", "1",
        "--ctx-size", String(contextSize),
        "--threads", String(threads),
        "--n-gpu-layers", String(gpuLayers),
        "--parallel", "1",
        "--cache-type-k", String(safeCache.cacheTypeK),
        "--cache-type-v", String(safeCache.cacheTypeV),
        "--cache-prompt",
        "--ctx-checkpoints", "8",
        "--poll", "30",
        "--metrics",
        "--batch-size", "256",
        "--ubatch-size", "256",
      ];
      if (!isSycl && settings.flashAttn !== false) args.push("--flash-attn", "on");
      if (isSycl) args.push("--no-warmup");
      if (settings.mmap !== false) args.push("--mmap");
      const isGpu = /GPU|CUDA|HIP|ROCm|Vulkan|Metal|SYCL/.test(backend.mode);
      if (!isGpu && settings.mlock) args.push("--mlock");
      if (settings.enableThinking !== true) args.push("--reasoning", "off");
      const spawnEnv = { ...process.env };
      const backendDir = path.dirname(backend.path);
      if (osPlatform === "linux") {
        spawnEnv.LD_LIBRARY_PATH = backendDir + (spawnEnv.LD_LIBRARY_PATH ? `:${spawnEnv.LD_LIBRARY_PATH}` : "");
      } else if (osPlatform === "darwin") {
        spawnEnv.DYLD_LIBRARY_PATH = backendDir + (spawnEnv.DYLD_LIBRARY_PATH ? `:${spawnEnv.DYLD_LIBRARY_PATH}` : "");
      }
      if (backend.mode.includes("CUDA") && osPlatform === "linux") {
        spawnEnv.GGML_CUDA_ENABLE_UNIFIED_MEMORY = spawnEnv.GGML_CUDA_ENABLE_UNIFIED_MEMORY || "1";
      }
      if (backend.mode.includes("SYCL")) spawnEnv.ZES_ENABLE_SYSMAN = "1";
      console.log(`  [compare] Starting ${filename} on port ${port}:`, backend.path, args.join(" "));
      proc = spawn(backend.path, args, { stdio: "pipe", env: spawnEnv, cwd: LLM_MODELS, windowsHide: true });
      serverInfo.proc = proc;
      activeCompareServers.add(serverInfo);
      proc.stdout.on("data", (data) => { process.stdout.write(`  [compare] ${filename}: ` + data.toString()); });
      proc.stderr.on("data", (data) => {
        const output = data.toString();
        process.stderr.write(`  [compare-err] ${filename}: ` + output);
        if (/error|failed/i.test(output) && !/no error/i.test(output)) state.error = output.trim().slice(-1200);
      });
      proc.on("exit", (code) => {
        if (code !== 0 && code !== null && !state.error) state.error = `llama.cpp exited with code ${code}`;
      });
      await waitForCompareServerReady(port, proc, filename, state);
      return serverInfo;
    } catch (err) {
      lastError = err;
      await stopCompareServer(serverInfo);
      console.warn(`  [compare] ${filename} failed on ${backend.mode}: ${err.message || err}`);
    }
  }
  throw lastError || new Error(`Could not start a comparison server for ${filename}.`);
}

async function runCompareJob(job) {
  const startedServers = [];
  let restored = false;
  let mainKilled = false;
  const restorePrevious = async () => {
    if (restored) return;
    restored = true;
    if (!mainKilled || !job.previous.ready || !job.previous.model) return;
    try {
      await startLlm({ ...job.previous.settings, model: job.previous.model });
      job.restoredModel = job.previous.model;
    } catch (err) {
      job.restoreError = err.message || String(err);
      console.warn("  [compare] Could not restore the previous model:", job.restoreError);
    }
  };
  try {
    if (job.cancelled) return;
    if ((backendReady || backendProc || openvinoReady || openvinoProc) && currentSettings.model) {
      throw new Error(`"${path.basename(currentSettings.model)}" is loaded as an Image model. Unload it before comparing two text models.`);
    }
    await killLlm();
    mainKilled = true;
    if (job.cancelled) return;
    job.status = "loading";
    touchCompareJob(job);
    const [portA, portB] = await findTwoAvailableLlmPorts();
    job.ports = [portA, portB];
    const perThreads = Math.max(1, Math.floor((Number(job.previous.settings.threads) || os.cpus().length || 4) / 2));
    const baseContext = Number(job.previous.settings.contextSize) || 4096;
    const launch = (sideKey, model, port) => {
      const side = job.sides[sideKey];
      const modelPath = path.join(LLM_MODELS, model);
      const contextSize = compareContextForModel(modelPath, baseContext);
      return launchCompareServer({ model, port, contextSize, threads: perThreads, settings: job.previous.settings })
        .then((serverInfo) => {
          startedServers.push(serverInfo);
          return { sideKey, serverInfo };
        })
        .catch((err) => {
          side.status = "error";
          side.error = err.message || String(err);
          touchCompareJob(job);
          return null;
        });
    };
    const launched = (await Promise.all([
      launch("A", job.sides.A.model, portA),
      launch("B", job.sides.B.model, portB),
    ])).filter(Boolean);
    if (job.cancelled) return;
    if (launched.length === 0) {
      job.status = "error";
      job.error = "Neither model could be started for the comparison.";
      touchCompareJob(job);
      return;
    }
    job.status = "generating";
    touchCompareJob(job);
    const streams = launched.map(({ sideKey, serverInfo }) => {
      const side = job.sides[sideKey];
      side.status = "generating";
      side.startedAt = Date.now();
      side.firstTokenAt = null;
      side.ttftMs = null;
      side.tokens = 0;
      side.content = "";
      side.reasoning = "";
      side.tokensPerSecond = 0;
      side.totalMs = 0;
      touchCompareJob(job);
      return generateChatJobAnswer({
        messages: [{ role: "user", content: job.question }],
        options: {
          maxTokens: job.maxTokens,
          temperature: job.temperature,
          seed: 42,
          enableThinking: false,
        },
        __port: serverInfo.port,
        __model: side.model,
      }, {
        onDelta: (token, fullText) => {
          if (job.cancelled) return;
          if (!side.firstTokenAt) {
            side.firstTokenAt = Date.now();
            side.ttftMs = side.firstTokenAt - side.startedAt;
          }
          side.content = String(fullText || "");
          side.tokens += 1;
          const decodeSeconds = Math.max(0.05, (Date.now() - side.firstTokenAt) / 1000);
          side.tokensPerSecond = Math.round((side.tokens / decodeSeconds) * 100) / 100;
          side.totalMs = Date.now() - side.startedAt;
          touchCompareJob(job);
        },
        onReasoning: (reasoning) => {
          if (job.cancelled) return;
          if (!side.firstTokenAt) {
            side.firstTokenAt = Date.now();
            side.ttftMs = side.firstTokenAt - side.startedAt;
          }
          side.reasoning = String(reasoning || "");
          side.totalMs = Date.now() - side.startedAt;
          touchCompareJob(job);
        },
        onCancel: (stop) => {
          side.stop = stop;
          if (job.cancelled) {
            try { stop(); } catch (_) {}
          }
        },
      }).then((result) => {
        if (job.cancelled) {
          side.status = "cancelled";
          touchCompareJob(job);
          return;
        }
        const measured = llmCompare.measureRun({
          model: side.model,
          content: result.content,
          startedAt: side.startedAt,
          firstTokenAt: result.firstTokenAt,
          finishedAt: result.runFinishedAt,
          timings: result.timings,
          usage: result.usage,
        });
        side.content = measured.content;
        side.tokens = measured.tokens || side.tokens;
        side.ttftMs = measured.ttftMs ?? side.ttftMs;
        side.totalMs = measured.totalMs || (Date.now() - side.startedAt);
        // Some servers send no timings block: keep the live stream rate.
        side.tokensPerSecond = measured.tokensPerSecond || side.tokensPerSecond;
        side.status = "done";
        touchCompareJob(job);
      }).catch((err) => {
        if (job.cancelled || err?.message === "Generation cancelled") {
          side.status = "cancelled";
        } else {
          side.status = "error";
          side.error = err?.message || String(err);
          side.totalMs = Date.now() - side.startedAt;
        }
        touchCompareJob(job);
      });
    });
    await Promise.all(streams);
    await Promise.all(startedServers.map((serverInfo) => stopCompareServer(serverInfo)));
    if (job.cancelled) {
      job.status = "cancelled";
      touchCompareJob(job);
      return;
    }
    job.status = "restoring";
    touchCompareJob(job);
    await restorePrevious();
    job.status = job.cancelled ? "cancelled" : "done";
    touchCompareJob(job);
  } catch (err) {
    if (job.cancelled) {
      job.status = "cancelled";
    } else {
      job.status = "error";
      job.error = err.message || String(err);
    }
    touchCompareJob(job);
    await restorePrevious();
  } finally {
    await Promise.all(startedServers.map((serverInfo) => stopCompareServer(serverInfo)));
    try { await restorePrevious(); } catch (_) {}
    if (activeCompareJobId === job.id) activeCompareJobId = null;
    for (const side of Object.values(job.sides)) { delete side.stop; }
    for (const [id, stored] of compareJobs) {
      if (stored.status === "done" || stored.status === "error" || stored.status === "cancelled") {
        if (Date.now() - stored.updatedAt > 30 * 60 * 1000) compareJobs.delete(id);
      }
    }
  }
}

function startCompareJob({ modelA, modelB, question, maxTokens = 512, temperature = 0.7 } = {}, scope = "") {
  const models = [modelA, modelB].map((item) => path.basename(String(item || "")));
  const prompt = String(question || "").trim();
  if (!prompt) throw Object.assign(new Error("A question is required."), { statusCode: 400 });
  if (models.some((item) => !item || !item.toLowerCase().endsWith(".gguf"))) {
    throw Object.assign(new Error("Choose two GGUF models to compare."), { statusCode: 400 });
  }
  for (const filename of models) {
    const full = path.join(LLM_MODELS, filename);
    if (!pathInside(full, LLM_MODELS) || !fs.existsSync(full)) {
      throw Object.assign(new Error(`Model not found: ${filename}`), { statusCode: 404 });
    }
  }
  if (activeCompareJobId) {
    const existing = compareJobs.get(activeCompareJobId);
    if (existing && ["queued", "loading", "generating", "restoring"].includes(existing.status)) {
      throw Object.assign(new Error("A model comparison is already running. Wait for it to finish."), { statusCode: 409, code: "COMPARE_ACTIVE" });
    }
    activeCompareJobId = null;
  }
  const id = `cmp_${Date.now()}_${++compareJobSeq}`;
  const side = (model) => ({ model, status: "queued", content: "", reasoning: "", tokens: 0, tokensPerSecond: 0, ttftMs: null, totalMs: 0, error: "" });
  const job = {
    id,
    scope: String(scope || ""),
    status: "queued",
    question: prompt,
    maxTokens: Math.max(16, Math.min(2048, Number(maxTokens) || 512)),
    temperature: Number.isFinite(Number(temperature)) ? Number(temperature) : 0.7,
    startedAt: Date.now(),
    updatedAt: Date.now(),
    sides: { A: side(models[0]), B: side(models[1]) },
    previous: { ready: llmReady, model: llmSettings.model, settings: { ...llmSettings } },
    cancelled: false,
    restoredModel: "",
    restoreError: "",
    error: "",
  };
  activeCompareJobId = id;
  compareJobs.set(id, job);
  setTimeout(() => {
    runExclusiveLlmOperation(() => runCompareJob(job)).catch((err) => {
      job.status = job.cancelled ? "cancelled" : "error";
      job.error = job.error || err?.message || String(err);
      touchCompareJob(job);
      if (activeCompareJobId === id) activeCompareJobId = null;
    });
  }, 0);
  return publicCompareJob(job);
}

function getCompareJob(id, scope = "") {
  const job = compareJobs.get(String(id || ""));
  if (!job || job.scope !== String(scope || "")) return null;
  return job;
}

function cancelCompareJob(id, scope = "") {
  const job = getCompareJob(id, scope);
  if (!job) return null;
  if (["queued", "loading", "generating", "restoring"].includes(job.status)) {
    job.cancelled = true;
    job.status = "cancelled";
    touchCompareJob(job);
    for (const side of Object.values(job.sides)) {
      try { side.stop?.(); } catch (_) {}
    }
    for (const serverInfo of [...activeCompareServers]) {
      if (job.ports && (serverInfo.port === job.ports[0] || serverInfo.port === job.ports[1])) {
        stopCompareServer(serverInfo).catch(() => {});
      }
    }
  }
  return publicCompareJob(job);
}

function cancelAllCompareJobs() {
  for (const job of compareJobs.values()) {
    if (["queued", "loading", "generating", "restoring"].includes(job.status)) {
      job.cancelled = true;
      job.status = "cancelled";
      for (const side of Object.values(job.sides)) { try { side.stop?.(); } catch (_) {} }
    }
  }
  for (const serverInfo of [...activeCompareServers]) stopCompareServer(serverInfo).catch(() => {});
  activeCompareJobId = null;
}

const chatJobs = createChatJobManager({
  generate: generateChatJobAnswer,
  saveConversation: (conversation, context) => saveChatConversation(conversation, context?.chatHistory || CHAT_HISTORY),
  // A crash must leave the text written so far on disk, not only in memory.
  savePartial: (conversation, context) => saveChatConversation(conversation, context?.chatHistory || CHAT_HISTORY),
  onComplete: (summary) => recordChatModelMeasurement(summary),
  partialIntervalMs: 400,
});

/** Stop everything that writes into the old profile before its paths move. */
async function stopStudioForProfileChange() {
  try { chatJobs.cancelAll(); } catch (_) {}
  try { cancelAllCompareJobs(); } catch (_) {}
  try { await killLlm(); } catch (err) { console.warn("  [profile] Could not stop the text model:", err.message || err); }
  try { await killBackend(); } catch (err) { console.warn("  [profile] Could not stop the image backend:", err.message || err); }
}

async function handleRequest(req, res) {
  for (const [name, value] of Object.entries(networkSecurity.securityHeaders())) {
    res.setHeader(name, value);
  }

  const requestPath = String(req.url || "/").split("?")[0];
  const remote = !isLoopbackRequest(req);

  // A page from another site must not drive the studio, even from localhost.
  if (networkSecurity.isCrossSiteRequest(req.headers) || !networkSecurity.isAllowedOrigin(req.headers.origin, req.headers.host, ALLOWED_ORIGINS, req.headers)) {
    return json(res, 403, { ok: false, error: "This request comes from another site. Open the studio directly." });
  }

  // Same-origin requests never need CORS, and no other origin is allowed.
  if (req.method === "OPTIONS") {
    res.writeHead(204);
    res.end();
    return;
  }

  // Local-only mode: the listener is on 127.0.0.1, and every request needs the
  // token from the console. A reverse proxy or a port forward alone cannot open it.
  if (localOnlyMode) {
    let parsedUrl = null;
    try { parsedUrl = new URL(req.url, "http://127.0.0.1"); } catch (_) {}
    const supplied = parsedUrl?.searchParams.get("token") || "";
    if (supplied) {
      if (!localAccess.tokenAuthorized({ "x-studio-token": supplied }, localOnlyToken)) {
        if (String(req.headers.accept || "").includes("text/html")) return serveLocalOnlyGate(res, 401);
        return json(res, 401, { ok: false, error: "Invalid local access token." });
      }
      parsedUrl.searchParams.delete("token");
      res.writeHead(303, {
        Location: `${parsedUrl.pathname}${parsedUrl.search}`,
        "Set-Cookie": localAccess.tokenCookie(localOnlyToken),
        "Cache-Control": "no-store",
      });
      return res.end();
    }
    if (!localAccess.tokenAuthorized(req.headers, localOnlyToken)) {
      if (req.method === "GET" && !requestPath.startsWith("/api/") && String(req.headers.accept || "").includes("text/html")) {
        return serveLocalOnlyGate(res, 401);
      }
      return json(res, 401, { ok: false, error: "This studio is in local-only mode. Use the token link printed in the console." });
    }
  }

  // The lock screen and the code exchange are the only remote entry points.
  if (requestPath === "/lan" && req.method === "GET") {
    if (!remote) {
      res.writeHead(302, { Location: "/", "Cache-Control": "no-store" });
      return res.end();
    }
    return serveLanLogin(res);
  }
  if (requestPath === "/api/network/login" && req.method === "POST") {
    return handleLanLogin(req, res, remote);
  }

  if (remote) {
    const access = readNetworkAccess();
    if (!access.enabled) {
      if (String(req.headers.accept || "").includes("text/html")) {
        return serveLanLogin(res, { status: 403, blocked: "Phone access is off. Turn it on in Settings → Phone & Network Access on the host." });
      }
      return json(res, 403, { ok: false, error: "Phone access is off. Turn it on in Settings on the host." });
    }
    if (!remoteSessionValid(req, access)) {
      if (req.method === "GET" && !requestPath.startsWith("/api/") && String(req.headers.accept || "").includes("text/html")) {
        res.writeHead(302, { Location: "/lan", "Cache-Control": "no-store" });
        return res.end();
      }
      return json(res, 401, { ok: false, error: "This studio is locked. Open /lan and enter the access code shown on the host." });
    }
    if (networkSecurity.isRemoteBlockedPath(requestPath)) {
      return json(res, 403, { ok: false, error: "This action is available only on the computer that runs the studio." });
    }
  }

  // Each browser keeps its own profile cookie. Requests without it are
  // assigned the current profile once; raw clients (tests, curl) ignore the
  // cookie and keep the old server-wide profile behaviour.
  const profileCookie = profiles.parseProfileCookie(req.headers.cookie);
  if (!profileCookie.present) {
    res.setHeader("Set-Cookie", profiles.profileCookieHeader(activeProfile));
  }
  const requestProfile = profiles.profileForSession(ROOT, {
    cookieHeader: req.headers.cookie,
    fallbackProfile: activeProfile,
  });
  const sessionScope = profileScope(requestProfile);

  if ((req.url.startsWith("/v1/") || req.url.startsWith("/sdapi/")) && ["GET", "POST"].includes(req.method)) {
    return proxyImageBackendRequest(req, res);
  }
  // ── Management API ────────────────────────────────────────────────────────
  // GET /api/install-check — clear report for a copied USB folder.
  if (req.url === "/api/install-check" && req.method === "GET") {
    return json(res, 200, await buildInstallationReport());
  }

  // POST /api/install-check/report — run the check and write a dated .txt file.
  if (req.url === "/api/install-check/report" && req.method === "POST") {
    try {
      const report = await buildInstallationReport();
      const written = writeInstallReport(report, { root: ROOT, version: STUDIO_VERSION });
      return json(res, 200, {
        ...report,
        ok: report.ok && written.ok,
        reportName: written.name,
        reportPath: written.path,
        reportText: written.text,
        reportCreatedAt: written.createdAt,
      });
    } catch (err) {
      return json(res, 500, { ok: false, error: err.message || String(err) });
    }
  }

  // GET /api/health
  if (req.url === "/api/health" && req.method === "GET") {
    return json(res, 200, await getHealth());
  }

  // ── Phone & network access (host only) ─────────────────────────────────────
  if (requestPath === "/api/network" && req.method === "GET") {
    // Status is useful on the phone; the access code is only returned to the
    // loopback request, so a remote device never learns it.
    return json(res, 200, getNetworkStatus(req));
  }

  if (requestPath === "/api/network" && req.method === "POST") {
    if (!isLoopbackRequest(req)) {
      return json(res, 403, { ok: false, error: "Network settings are available only on the host." });
    }
    if (localOnlyMode) {
      return json(res, 409, { ok: false, error: "Turn off local-only mode before you change phone access." });
    }
    const body = await readJsonBody(req, res);
    if (!body) return;
    if (typeof body.enabled !== "boolean") {
      return json(res, 400, { ok: false, error: "Send { enabled: true } or { enabled: false }." });
    }
    const access = ensureNetworkAccess();
    access.enabled = body.enabled;
    writeNetworkAccess(access);
    console.log(`  [api] Phone access ${access.enabled ? "ON" : "OFF"}`);
    if (access.enabled) {
      console.log(`  [api] Access code: ${access.code} (shown in Settings → Phone & Network Access)`);
    }
    // Answer first, then move the listener: closing the server would cut this
    // response and the browser would show a network error.
    setTimeout(() => rebindServer(access.enabled), 700);
    return json(res, 200, getNetworkStatus(req));
  }

  if (requestPath === "/api/network/local-only" && req.method === "POST") {
    if (!isLoopbackRequest(req)) {
      return json(res, 403, { ok: false, error: "Local-only mode is available only on the host." });
    }
    const body = await readJsonBody(req, res);
    if (!body) return;
    if (typeof body.enabled !== "boolean") {
      return json(res, 400, { ok: false, error: "Send { enabled: true } or { enabled: false }." });
    }
    const access = ensureNetworkAccess();
    if (body.enabled) {
      const token = access.localToken || localAccess.createLocalToken();
      writeNetworkAccess({ ...access, localOnly: true, enabled: false, localToken: token });
      localOnlyMode = true;
      localOnlyToken = token;
      console.log("  [api] Local-only mode ON. The listener stays on 127.0.0.1.");
      console.log("  [api] Access token: " + token);
      console.log("  [api] Local link: " + localAccess.localOnlyUrl(PORT_FRONTEND, token));
      res.setHeader("Set-Cookie", localAccess.tokenCookie(token));
      setTimeout(() => rebindServer(false, true), 700);
    } else {
      writeNetworkAccess({ ...access, localOnly: false });
      localOnlyMode = false;
      console.log("  [api] Local-only mode OFF.");
      setTimeout(() => rebindServer(false, false), 700);
    }
    return json(res, 200, getNetworkStatus(req));
  }

  if (requestPath === "/api/network/code" && req.method === "POST") {
    if (!isLoopbackRequest(req)) {
      return json(res, 403, { ok: false, error: "Network settings are available only on the host." });
    }
    const access = ensureNetworkAccess();
    writeNetworkAccess({
      ...access,
      code: networkSecurity.createAccessCode(),
      secret: crypto.randomBytes(32).toString("hex"),
      createdAt: Date.now(),
    });
    console.log("  [api] LAN access code rotated; all remote sessions were signed out.");
    return json(res, 200, getNetworkStatus(req));
  }

  // Forget every remembered device without changing the code. A new session
  // secret invalidates every HttpOnly cookie at once.
  if (requestPath === "/api/network/forget-devices" && req.method === "POST") {
    if (!isLoopbackRequest(req)) {
      return json(res, 403, { ok: false, error: "Network settings are available only on the host." });
    }
    const access = ensureNetworkAccess();
    writeNetworkAccess({
      ...access,
      secret: crypto.randomBytes(32).toString("hex"),
    });
    console.log("  [api] All remote sessions forgotten; the access code is unchanged.");
    return json(res, 200, getNetworkStatus(req));
  }

  // GET /api/version — build information for the updater panel and the CLI
  if (req.url === "/api/version" && req.method === "GET") {
    return json(res, 200, {
      ok: true,
      version: STUDIO_VERSION,
      build: SERVER_BUILD,
      packaged: IS_PACKAGED,
      platform: process.platform,
      arch: process.arch,
      root: ROOT,
      profile: { id: activeProfile.id, label: activeProfile.label, isolated: activeProfile.isolated },
      updatesDir: updater.updateRoot(ROOT),
    });
  }

  // GET /api/storage — space left on the USB key and the health of the saved
  // conversations. Settings shows both; the download preflight uses the same
  // numbers before it writes a byte.
  if (req.url === "/api/storage" && req.method === "GET") {
    const disk = diskSpaceFor(ROOT);
    const report = buildStorageReport({ freeBytes: disk.freeBytes, totalBytes: disk.totalBytes });
    const folder = (dir) => {
      let files = 0;
      try { files = fs.readdirSync(dir).filter((name) => !name.startsWith(".")).length; } catch (_) {}
      const bytes = getPathSize(dir);
      return { files, bytes, size: formatDiskSpaceBytes(bytes) };
    };
    return json(res, 200, {
      ok: true,
      version: STUDIO_VERSION,
      profile: activeProfile.id,
      disk: report,
      folders: {
        chatHistory: { label: path.relative(ROOT, CHAT_HISTORY).split(path.sep).join("/"), ...folder(CHAT_HISTORY) },
        textModels: { label: LLM_MODELS_DISPLAY, ...folder(LLM_MODELS) },
        imageModels: { label: path.relative(ROOT, MODELS).split(path.sep).join("/"), ...folder(MODELS) },
        outputs: { label: path.relative(ROOT, OUTPUTS).split(path.sep).join("/"), ...folder(OUTPUTS) },
      },
      chatHealth,
    });
  }

  // GET /api/profile — which isolated user this browser works as.
  if (req.url === "/api/profile" && req.method === "GET") {
    return json(res, 200, {
      ok: true,
      profile: {
        id: requestProfile.id,
        label: requestProfile.label,
        isolated: requestProfile.isolated,
        modelsFolder: requestProfile.llmModelsDisplay,
        historyFolder: path.relative(ROOT, requestProfile.chatHistory).split(path.sep).join("/"),
      },
      perBrowser: true,
      shared: profiles.describeProfile(ROOT, null),
      profiles: profiles.listProfiles(ROOT),
    });
  }

  // GET /api/profiles — the users found on this stick.
  if (req.url === "/api/profiles" && req.method === "GET") {
    return json(res, 200, {
      ok: true,
      active: requestProfile.id,
      shared: profiles.describeProfile(ROOT, null),
      profiles: profiles.listProfiles(ROOT),
    });
  }

  // POST /api/profiles/create {name} — a new empty profile on this stick.
  if (req.url === "/api/profiles/create" && req.method === "POST") {
    const body = await readJsonBody(req, res);
    if (!body) return undefined;
    try {
      const profile = profiles.createProfile(ROOT, body.name);
      console.log(`  [profile] Created "${profile.id}".`);
      return json(res, 200, {
        ok: true,
        created: profile,
        active: requestProfile.id,
        shared: profiles.describeProfile(ROOT, null),
        profiles: profiles.listProfiles(ROOT),
      });
    } catch (err) {
      return json(res, /already exists/i.test(err.message) ? 409 : 400, { ok: false, error: err.message });
    }
  }

  // POST /api/profiles/rename {from,to} — keeps every conversation and setting.
  if (req.url === "/api/profiles/rename" && req.method === "POST") {
    const body = await readJsonBody(req, res);
    if (!body) return undefined;
    const fromId = profiles.normalizeProfileId(body.from);
    const wasGlobalActive = activeProfile.id === fromId;
    const wasSessionActive = requestProfile.id === fromId;
    try {
      if (!fromId) throw new Error("Choose a profile to rename.");
      if (wasGlobalActive) await stopStudioForProfileChange();
      const renamed = profiles.renameProfile(ROOT, fromId, body.to);
      if (wasGlobalActive) applyProfilePaths(profiles.resolveProfile(ROOT, { profile: renamed.id }));
      if (profileCookie.present && wasSessionActive) {
        res.setHeader("Set-Cookie", profiles.profileCookieHeader(profiles.resolveProfile(ROOT, { profile: renamed.id })));
      }
      console.log(`  [profile] Renamed "${fromId}" to "${renamed.id}".`);
      const active = profileCookie.present && wasSessionActive ? renamed.id : activeProfile.id;
      return json(res, 200, {
        ok: true,
        renamed,
        active,
        shared: profiles.describeProfile(ROOT, null),
        profiles: profiles.listProfiles(ROOT),
      });
    } catch (err) {
      return json(res, /already exists/i.test(err.message) ? 409 : 400, { ok: false, error: err.message });
    }
  }

  // POST /api/profiles/delete {id} — a profile in use cannot delete itself.
  if (req.url === "/api/profiles/delete" && req.method === "POST") {
    const body = await readJsonBody(req, res);
    if (!body) return undefined;
    const id = profiles.normalizeProfileId(body.id);
    if (!id) return json(res, 400, { ok: false, error: "The default profile cannot be deleted." });
    if (id === activeProfile.id || (profileCookie.present && id === requestProfile.id)) {
      return json(res, 409, { ok: false, error: "Switch to another profile before deleting this one." });
    }
    try {
      const deleted = profiles.deleteProfile(ROOT, id);
      console.log(`  [profile] Deleted "${id}".`);
      return json(res, 200, {
        ok: true,
        deleted,
        active: requestProfile.id,
        shared: profiles.describeProfile(ROOT, null),
        profiles: profiles.listProfiles(ROOT),
      });
    } catch (err) {
      return json(res, 404, { ok: false, error: err.message });
    }
  }

  // POST /api/profile/switch {profile} — a browser changes its own profile;
  // other browsers on the same server keep theirs. Requests without the
  // profile cookie keep the old server-wide switch (tests, command-line).
  if (req.url === "/api/profile/switch" && req.method === "POST") {
    const body = await readJsonBody(req, res);
    if (!body) return undefined;
    const requested = body.profile === null || body.profile === undefined ? "" : String(body.profile);
    let target;
    try {
      target = profiles.resolveProfile(ROOT, { profile: requested });
    } catch (err) {
      return json(res, 400, { ok: false, error: err.message });
    }
    if (target.isolated && !fs.existsSync(target.root)) {
      return json(res, 404, { ok: false, error: `Profile "${target.id}" does not exist.` });
    }

    if (profileCookie.present) {
      if (profileScope(target) === profileScope(requestProfile)) {
        res.setHeader("Set-Cookie", profiles.profileCookieHeader(target));
        return json(res, 200, {
          ok: true,
          switched: false,
          perBrowser: true,
          profile: profiles.describeProfile(ROOT, target.id),
        });
      }
      profiles.ensureProfileDirs(target);
      const previous = requestProfile.id;
      res.setHeader("Set-Cookie", profiles.profileCookieHeader(target));
      console.log(`  [profile] Browser switched from "${previous || "default"}" to "${target.id || "default"}" (other browsers unchanged).`);
      return json(res, 200, {
        ok: true,
        switched: true,
        perBrowser: true,
        previous,
        profile: profiles.describeProfile(ROOT, target.id),
        shared: profiles.describeProfile(ROOT, null),
        profiles: profiles.listProfiles(ROOT),
      });
    }

    if (target.id === activeProfile.id) {
      res.setHeader("Set-Cookie", profiles.profileCookieHeader(activeProfile));
      return json(res, 200, { ok: true, switched: false, profile: profiles.describeProfile(ROOT, target.id) });
    }
    const previous = activeProfile.id;
    await stopStudioForProfileChange();
    applyProfilePaths(target);
    refreshChatHealth();
    // Managers cache the folder they were built with and API keys come from
    // the config folder: rebuild them for the new profile.
    agentManager = null;
    coachManager = null;
    studioOrchestrator = null;
    applyApiKeysToEnv();
    res.setHeader("Set-Cookie", profiles.profileCookieHeader(activeProfile));
    console.log(`  [profile] Switched from "${previous || "default"}" to "${target.id || "default"}"; model stopped, paths moved.`);
    return json(res, 200, {
      ok: true,
      switched: true,
      previous,
      profile: profiles.describeProfile(ROOT, target.id),
      shared: profiles.describeProfile(ROOT, null),
      profiles: profiles.listProfiles(ROOT),
    });
  }

  // GET /api/update/status — a staged update waiting for a restart
  if (req.url === "/api/update/status" && req.method === "GET") {
    return json(res, 200, {
      ok: true,
      version: STUDIO_VERSION,
      packaged: IS_PACKAGED,
      pending: updater.readPendingUpdate(ROOT),
    });
  }

  // POST /api/update/install — apply the staged update now instead of waiting
  // for the next start, then relaunch the studio into the new version.
  if (req.url === "/api/update/install" && req.method === "POST") {
    const pending = updater.readPendingUpdate(ROOT);
    if (!pending) {
      return json(res, 409, { ok: false, error: "No staged update — check for updates and download it first." });
    }
    try {
      if (pending.kind === "binary") {
        const result = updater.applyBinaryUpdate(ROOT, pending);
        json(res, 200, { ok: true, action: "binary", version: pending.version, restarting: Boolean(result && result.restarting) });
        setTimeout(() => process.exit(0), 500);
        return;
      }
      const applied = updater.applyBundleUpdate(ROOT, pending);
      json(res, 200, { ok: true, action: "bundle", version: pending.version, copied: applied.copied, restarting: true });
      setTimeout(() => {
        const args = process.pkg ? process.argv.slice(1) : [process.argv[1], ...process.argv.slice(2)];
        const child = spawn(process.execPath, args, { detached: true, stdio: "ignore", env: process.env });
        child.unref();
        process.exit(0);
      }, 500);
      return;
    } catch (err) {
      return json(res, 500, { ok: false, error: err.message || "The staged update could not be installed." });
    }
  }

  // GET /api/update/check[?force=1] — ask GitHub for the latest release
  if (req.url.startsWith("/api/update/check") && req.method === "GET") {
    const parsed = new URL(req.url, `http://${req.headers.host || "localhost"}`);
    try {
      const result = await updater.checkForUpdate({ force: parsed.searchParams.get("force") === "1" });
      return json(res, 200, result);
    } catch (err) {
      return json(res, 502, { ok: false, current: STUDIO_VERSION, error: err.message || "Could not reach GitHub." });
    }
  }

  // POST /api/update/apply — download and stage the latest release
  if (req.url === "/api/update/apply" && req.method === "POST") {
    try {
      const release = await updater.checkForUpdate({ force: true });
      if (!release.updateAvailable) {
        return json(res, 200, { ok: false, upToDate: true, current: release.current, error: `This studio is already up to date (${release.current}).` });
      }
      if (release.asset?.kind === "unsupported") {
        return json(res, 200, { ok: false, unsupported: true, error: release.asset.reason, releaseUrl: release.releaseUrl });
      }
      const staged = await updater.stageUpdate({ root: ROOT, release });
      return json(res, 200, staged);
    } catch (err) {
      console.error("  [api] Update failed:", err.message);
      return json(res, 500, { ok: false, error: err.message || "The update could not be installed." });
    }
  }

  // GET /api/diagnostics
  if (req.url === "/api/diagnostics" && req.method === "GET") {
    return json(res, 200, {
      generatedAt: new Date().toISOString(),
      health: await getHealth(),
      cleanupCandidates: getCleanupCandidates(),
      download: downloadState,
      generation: generationState,
      llm: {
        ready: llmReady,
        running: llmProc !== null,
        error: llmError,
        settings: llmSettings,
        port: PORT_LLM,
      },
      speech: {
        ready: speechReady,
        error: speechError,
        settings: speechSettings,
        backend: getSpeechBackend(),
        transcription: speechTranscriptionState,
      },
      hardware: getHardwareSpecs(),
      telemetry: getTelemetry(),
    });
  }

  // GET /api/cleanup-candidates
  if (req.url === "/api/cleanup-candidates" && req.method === "GET") {
    return json(res, 200, { candidates: getCleanupCandidates() });
  }

  // POST /api/cleanup
  if (req.url === "/api/cleanup" && req.method === "POST") {
    try {
      const body = await readJsonBody(req, res);
      if (!body) return;
      const deleted = cleanupSelected(Array.isArray(body.ids) ? body.ids : []);
      return json(res, 200, { ok: true, deleted });
    } catch (err) {
      console.error("  [api] Cleanup failed:", err);
      return json(res, 500, { ok: false, error: err.message });
    }
  }

  // GET /api/backend-status
  if (req.url === "/api/backend-status" && req.method === "GET") {
    return json(res, 200, {
      ready: backendReady || openvinoReady,
      running: backendProc !== null || openvinoProc !== null,
      port: PORT_BACKEND,
      preferredPort: PREFERRED_BACKEND_PORT,
      error: backendError,
      loading: backendLoadState,
      unloading: backendUnloadState,
      settings: currentSettings,
      build: SERVER_BUILD,
    });
  }

  // GET /api/backends — are llama.cpp, whisper.cpp and kokoro-js installed here?
  if (req.url === "/api/backends" && req.method === "GET") {
    refreshImageBackend();
    return json(res, 200, { ok: true, backends: backendInstaller.list(), install: backendInstaller.snapshot() });
  }
  if (req.url === "/api/backends/install" && req.method === "GET") {
    return json(res, 200, { ok: true, install: backendInstaller.snapshot() });
  }
  if (req.url === "/api/backends/install" && req.method === "POST") {
    const body = await readJsonBody(req, res);
    if (!body) return;
    try {
      return json(res, 200, { ok: true, install: backendInstaller.start(String(body.kind || "text")) });
    } catch (err) {
      return json(res, 400, { ok: false, error: err.message || String(err) });
    }
  }
  if (req.url === "/api/backends/install/cancel" && req.method === "POST") {
    return json(res, 200, { ok: true, install: backendInstaller.cancel() });
  }

  if (req.url === "/api/llm/measurements" && req.method === "GET") {
    const benchmarks = getPersistedLlmBenchmarks();
    return json(res, 200, {
      ok: true,
      measurements: measurementHistory.buildMeasurementHistory(benchmarks.results, { limit: 12 }),
    });
  }

  if (req.url === "/api/llm/status" && req.method === "GET") {
    const backend = getLlmBackend();
    const probe = getLlmBackendProbe();
    const modelsFolder = modelsFolderState(LLM_MODELS, LLM_MODELS_DISPLAY);
    // A stale "folder missing" error must disappear once the USB key is back.
    if (modelsFolder.available && llmError && /folder is not available/i.test(llmError)) {
      llmError = null;
    }
    const liveJob = chatJobs.list().find((job) => job.status === "running" || job.status === "starting");
    return json(res, 200, {
      ready: llmReady,
      running: llmProc !== null,
      engine: buildEngineState({
        ready: llmReady,
        running: llmProc !== null,
        error: llmError || "",
        generating: Boolean(liveJob),
        model: llmSettings.model || "",
      }),
      port: PORT_LLM,
      preferredPort: PREFERRED_LLM_PORT,
      error: llmError,
      crashed: llmCrashed,
      canAutoReload: Boolean(llmCrashed && llmSettings.model),
      settings: llmSettings,
      modelsAvailable: modelsFolder.available,
      modelsFolder: LLM_MODELS_DISPLAY,
      modelsError: modelsFolder.error,
      backendInstalled: Boolean(backend),
      backendMode: backend?.mode || "",
      backendPath: backend?.path || "",
      selectedBackend: probe.selected,
      availableBackends: probe.available,
      hardware: getLlmHardwareProfile(probe),
    });
  }

  if (req.url.startsWith("/api/llm/backends") && req.method === "GET") {
    const parsed = new URL(req.url, `http://${req.headers.host || "localhost"}`);
    return json(res, 200, { ok: true, ...getLlmBackendProbe(parsed.searchParams.get("refresh") === "1") });
  }

  if (req.url === "/api/llm/stats" && req.method === "GET") {
    return json(res, 200, { ...getLlmRuntimeStats(), hardware: getLlmHardwareProfile() });
  }

  if (req.url === "/api/llm/model-settings" && req.method === "GET") {
    return json(res, 200, { ok: true, ...getPersistedLlmModelSettings() });
  }

  if (req.url === "/api/llm/model-settings" && req.method === "POST") {
    const body = await readJsonBody(req, res);
    if (!body) return;
    const filename = path.basename(String(body.model || ""));
    if (!filename) return json(res, 400, { ok: false, error: "model is required" });
    const updated = updateLlmModelSettings(filename, {
      preferredBackend: body.preferredBackend ? String(body.preferredBackend).toLowerCase() : undefined,
    });
    return json(res, 200, { ok: true, model: filename, settings: updated });
  }

  if (req.url === "/api/llm/conversations" && req.method === "GET") {
    return json(res, 200, { ok: true, conversations: listChatConversations(requestProfile.chatHistory) });
  }

  if (req.url.startsWith("/api/llm/conversations/search") && req.method === "GET") {
    const url = new URL(req.url, "http://localhost");
    const query = String(url.searchParams.get("q") || "").slice(0, 200);
    const results = conversationSearch.searchConversations(listChatConversations(requestProfile.chatHistory), query);
    return json(res, 200, { ok: true, query, count: results.length, results });
  }

  if (req.url === "/api/llm/export-all-markdown" && req.method === "POST") {
    const body = await readJsonBody(req, res);
    if (!body) return;
    try {
      const conversations = listChatConversations(requestProfile.chatHistory);
      const exportDir = profileExportsDir(requestProfile);
      const exported = chatExport.saveAllConversationsMarkdownExport(exportDir, conversations, { permanentInstruction: body.permanentInstruction });
      const root = profileDisplayRoot(requestProfile);
      return json(res, 200, {
        ok: true,
        export: {
          ...exported,
          path: path.relative(root, exported.path).split(path.sep).join("/"),
        },
      });
    } catch (err) {
      console.error("  [api] Failed to export all conversations as Markdown:", err);
      return json(res, err.statusCode || 500, { ok: false, error: err.message || String(err) });
    }
  }

  if (req.url === "/api/llm/export-all" && req.method === "POST") {
    const body = await readJsonBody(req, res);
    if (!body) return;
    try {
      const conversations = listChatConversations(requestProfile.chatHistory);
      const exportDir = profileExportsDir(requestProfile);
      const exported = chatExport.saveAllConversationsExport(exportDir, conversations, { permanentInstruction: body.permanentInstruction });
      const root = profileDisplayRoot(requestProfile);
      return json(res, 200, {
        ok: true,
        export: {
          count: exported.count,
          files: exported.files,
          bytes: exported.bytes,
          filename: exported.zipName,
          path: path.relative(root, exported.zipPath).split(path.sep).join("/"),
          folder: path.relative(root, exported.folder).split(path.sep).join("/"),
          downloadUrl: `/api/llm/export-all/download?name=${encodeURIComponent(exported.zipName)}`,
        },
      });
    } catch (err) {
      console.error("  [api] Failed to export all conversations:", err);
      return json(res, err.statusCode || 500, { ok: false, error: err.message || String(err) });
    }
  }

  if (req.url.startsWith("/api/llm/export-all/download") && req.method === "GET") {
    try {
      const parsed = new URL(req.url, `http://${req.headers.host || "localhost"}`);
      const name = path.basename(String(parsed.searchParams.get("name") || ""));
      const exportDir = profileExportsDir(requestProfile);
      const file = path.join(exportDir, name);
      if (!name.toLowerCase().endsWith(".zip") || !pathInside(file, exportDir) || !fs.existsSync(file)) {
        return json(res, 404, { ok: false, error: "This export is no longer in the exports folder." });
      }
      res.writeHead(200, {
        "Content-Type": "application/zip",
        "Content-Disposition": `attachment; filename="${name.replace(/"/g, "")}"`,
        "Content-Length": fs.statSync(file).size,
        "X-Content-Type-Options": "nosniff",
      });
      fs.createReadStream(file).pipe(res);
      return;
    } catch (err) {
      return json(res, 500, { ok: false, error: err.message || String(err) });
    }
  }

  if (req.url === "/api/llm/export-conversation" && req.method === "POST") {
    const body = await readJsonBody(req, res);
    if (!body) return;
    try {
      let conversation = body.conversation;
      if (!conversation && body.id) {
        const read = atomicStore.readJsonRecovering(getChatConversationPath(body.id, requestProfile.chatHistory));
        if (!read.ok) return json(res, 404, { ok: false, error: "This conversation is not saved on the key." });
        conversation = read.data;
      }
      if (!conversation || typeof conversation !== "object") {
        return json(res, 400, { ok: false, error: "A conversation or an id is required." });
      }
      const saved = sanitizeChatConversationForStorage(conversation);
      const exported = chatExport.saveConversationExport(profileExportsDir(requestProfile), saved, body.format, { permanentInstruction: body.permanentInstruction });
      const root = profileDisplayRoot(requestProfile);
      return json(res, 200, {
        ok: true,
        export: {
          ...exported,
          path: path.relative(root, exported.path).split(path.sep).join("/"),
        },
      });
    } catch (err) {
      console.error("  [api] Failed to export the conversation:", err);
      return json(res, err.statusCode || 500, { ok: false, error: err.message || String(err) });
    }
  }

  if (req.url === "/api/llm/save-conversation" && req.method === "POST") {
    const body = await readJsonBody(req, res);
    if (!body) return;
    try {
      const conversation = saveChatConversation(body.conversation || body, requestProfile.chatHistory);
      return json(res, 200, { ok: true, conversation });
    } catch (err) {
      console.error("  [api] Failed to save chat conversation:", err);
      return json(res, err.statusCode || 500, { ok: false, code: err.code || "", error: err.message || String(err) });
    }
  }

  if (req.url === "/api/llm/delete-conversation" && req.method === "POST") {
    const body = await readJsonBody(req, res);
    if (!body) return;
    try {
      const deleted = deleteChatConversation(body.id, requestProfile.chatHistory);
      return json(res, 200, { ok: true, deleted });
    } catch (err) {
      console.error("  [api] Failed to delete chat conversation:", err);
      return json(res, 500, { ok: false, error: err.message || String(err) });
    }
  }

  if (req.url.startsWith("/api/chat/cleanup/candidates") && req.method === "GET") {
    const parsed = new URL(req.url, `http://${req.headers.host || "localhost"}`);
    const requested = Number(parsed.searchParams.get("days"));
    const maxAgeDays = Number.isFinite(requested) && requested >= 1
      ? Math.min(3650, Math.round(requested))
      : conversationCleanup.MAX_AGE_DAYS;
    const includeEmpty = parsed.searchParams.get("oldOnly") !== "1";
    const candidates = conversationCleanup.findConversationCandidates(requestProfile.chatHistory, { maxAgeDays, includeEmpty });
    const summary = conversationCleanup.summarizeConversationCandidates(candidates, { maxAgeDays });
    return json(res, 200, { ok: true, count: candidates.length, candidates, summary, maxAgeDays, oldOnly: !includeEmpty });
  }

  if (req.url === "/api/chat/cleanup/delete" && req.method === "POST") {
    const body = await readJsonBody(req, res);
    if (!body) return;
    try {
      const cleanupTrash = path.join(path.dirname(requestProfile.chatHistory), "cleanup-trash");
      const requested = Number(body.days);
      const maxAgeDays = Number.isFinite(requested) && requested >= 1
        ? Math.min(3650, Math.round(requested))
        : conversationCleanup.MAX_AGE_DAYS;
      const result = conversationCleanup.deleteConversationsWithUndo(
        requestProfile.chatHistory,
        cleanupTrash,
        Array.isArray(body.ids) ? body.ids : [],
        { maxAgeDays, includeEmpty: body.oldOnly !== true }
      );
      return json(res, 200, result);
    } catch (err) {
      return json(res, 500, { ok: false, error: err.message || String(err) });
    }
  }

  if (req.url === "/api/chat/cleanup/undo" && req.method === "POST") {
    const body = await readJsonBody(req, res);
    if (!body) return;
    try {
      const cleanupTrash = path.join(path.dirname(requestProfile.chatHistory), "cleanup-trash");
      const result = conversationCleanup.undoConversationCleanup(requestProfile.chatHistory, cleanupTrash, body.token);
      return json(res, 200, result);
    } catch (err) {
      return json(res, 400, { ok: false, error: err.message || String(err) });
    }
  }

  if (req.url === "/api/llm/clear-conversations" && req.method === "POST") {
    try {
      const removed = clearChatConversations(requestProfile.chatHistory);
      return json(res, 200, { ok: true, removed });
    } catch (err) {
      console.error("  [api] Failed to clear chat conversations:", err);
      return json(res, 500, { ok: false, error: err.message || String(err) });
    }
  }

  if (req.url === "/api/llm/guided-models" && req.method === "GET") {
    const models = getLlmModels();
    const guided = guidedModelsLib.buildGuidedModels({ modelsFolder: LLM_MODELS, installedModels: models });
    return json(res, 200, {
      ok: true,
      models: guided,
      hardware: {
        totalBytes: os.totalmem(),
        availableBytes: memoryPreflight.readAvailableMemoryBytes(),
        totalLabel: guidedModelsLib.formatBytes(os.totalmem()),
      },
    });
  }

  if (req.url === "/api/llm/memory-check" && req.method === "POST") {
    const body = await readJsonBody(req, res);
    if (!body) return;
    const filename = path.basename(String(body.model || llmSettings.model || ""));
    const modelPath = path.join(LLM_MODELS, filename);
    if (!filename || !pathInside(modelPath, LLM_MODELS) || !fs.existsSync(modelPath)) {
      return json(res, 404, { ok: false, error: "Choose a downloaded model before checking memory." });
    }
    const stats = fs.statSync(modelPath);
    const contextInfo = getModelContextInfo(modelPath);
    const result = memoryPreflight.checkGenerationMemory({
      modelBytes: stats.size,
      availableBytes: memoryPreflight.readAvailableMemoryBytes(),
      contextSize: Number(body.contextSize) || Number(llmSettings.contextSize) || 4096,
    });
    return json(res, 200, { ...result, ok: true, fits: !result.warning, model: filename, maxContext: contextInfo.maxContext });
  }

  if (req.url === "/api/llm/models" && req.method === "GET") {
    const modelsFolder = modelsFolderState(LLM_MODELS, LLM_MODELS_DISPLAY);
    if (!modelsFolder.available) {
      return json(res, 503, {
        ok: false,
        code: modelsFolder.code,
        error: modelsFolder.error,
        models: [],
        modelsAvailable: false,
        modelsFolder: LLM_MODELS_DISPLAY,
      });
    }
    const availableBytes = memoryPreflight.readAvailableMemoryBytes();
    return json(res, 200, {
      ok: true,
      models: getLlmModels(),
      modelsAvailable: true,
      modelsFolder: LLM_MODELS_DISPLAY,
      contextChoices: LLM_CONTEXT_CHOICES,
      availableMemoryBytes: availableBytes,
      availableMemoryLabel: memoryPreflight.formatMemory(availableBytes),
    });
  }

  if (req.url.startsWith("/api/huggingface/models") && req.method === "GET") {
    const parsed = new URL(req.url, `http://${req.headers.host || "localhost"}`);
    const query = String(parsed.searchParams.get("query") || "").slice(0, 120);
    const filters = String(parsed.searchParams.get("filters") || "")
      .split(",")
      .map((value) => value.trim().toLowerCase())
      .filter((value) => ["vision", "uncensored"].includes(value));
    const page = Math.max(1, Math.min(20, Number(parsed.searchParams.get("page")) || 1));
    const pageSize = 9;
    try {
      const rankedModels = await searchHuggingFaceModels(query, [...new Set(filters)]);
      const start = (page - 1) * pageSize;
      const pageModels = rankedModels.slice(start, start + pageSize);
      const models = await Promise.all(pageModels.map(addHuggingFaceFileSize));
      return json(res, 200, {
        ok: true,
        source: "huggingface",
        models,
        page,
        hasMore: start + models.length < rankedModels.length,
      });
    } catch (err) {
      return json(res, 502, { ok: false, error: err.message || "Hugging Face search failed." });
    }
  }

  if (req.url === "/api/llm/start" && req.method === "POST") {
    const body = await readJsonBody(req, res);
    if (!body) return;
    try {
      await runExclusiveLlmOperation(() => startLlm(body));
      recordModelHistory("text", body.model || body.modelPath || body.filename || "");
      return json(res, 200, { ok: true, ready: llmReady, port: PORT_LLM, settings: llmSettings });
    } catch (err) {
      llmError = err.message || String(err);
      // A wrong model choice happens before anything is unloaded. Keep the
      // working model instead of turning that mistake into an outage.
      if (!["MODEL_ALREADY_ACTIVE", "MODEL_CORRUPTED", "MODELS_FOLDER_MISSING", "MODEL_NOT_FOUND", "TEXT_BACKEND_MISSING", "CONTEXT_NOT_SUPPORTED"].includes(err.code)) {
        await runExclusiveLlmOperation(() => killLlm());
      }
      return json(res, jsonErrorStatus(err), { ok: false, error: llmError, code: err.code || "", activeRuntime: err.activeRuntime || null, details: err.details || null });
    }
  }

  if (req.url === "/api/llm/stop" && req.method === "POST") {
    await runExclusiveLlmOperation(() => killLlm());
    return json(res, 200, { ok: true });
  }

  if (req.url === "/api/llm/benchmark" && req.method === "POST") {
    const body = await readJsonBody(req, res);
    if (!body) return;
    try {
      const result = await runExclusiveLlmOperation(() => benchmarkLlmModel(body));
      return json(res, 200, result);
    } catch (err) {
      return json(res, 500, { ok: false, error: err.message || String(err) });
    }
  }

  if (req.url === "/api/llm/benchmark-all" && req.method === "POST") {
    const body = await readJsonBody(req, res);
    if (!body) return;
    const models = getLlmModels().filter((model) => !model.isProjector).map((model) => model.filename);
    if (models.length === 0) {
      return json(res, 400, { ok: false, error: "No text model is present. Import or download a GGUF first." });
    }
    const prompt = String(body.prompt || "Reply with one short sentence about local AI performance.").slice(0, 2000);
    const raw = [];
    const previous = { ready: llmReady, model: llmSettings.model, settings: { ...llmSettings } };
    try {
      await runExclusiveLlmOperation(async () => {
        for (const model of models) {
          try {
            const result = await benchmarkLlmModel({ ...body, model, prompt, contextSize: 2048, restorePrevious: false });
            raw.push({ model, winner: result.winner, error: "" });
          } catch (err) {
            raw.push({ model, winner: null, error: err.message || String(err) });
          }
        }
        if (previous.ready && previous.model) {
          try {
            await startLlm({ ...previous.settings, model: previous.model });
          } catch (err) {
            console.warn("  [llm] Failed to restore the model after the full benchmark:", err.message || err);
          }
        }
      });
      const rows = benchmarkAll.buildBenchmarkTable(raw);
      return json(res, 200, { ok: true, count: rows.length, prompt, rows });
    } catch (err) {
      return json(res, 500, { ok: false, error: err.message || String(err) });
    }
  }

  if (req.url === "/api/speech/status" && req.method === "GET") {
    const backend = getSpeechBackend();
    return json(res, 200, {
      ok: true,
      ready: speechReady,
      running: speechReady,
      port: PORT_SPEECH,
      preferredPort: PREFERRED_SPEECH_PORT,
      backendInstalled: Boolean(backend.cli),
      backendPath: backend.cli || "",
      serverPath: backend.server || "",
      backendMode: backend.mode,
      backendPreference: backend.preference,
      backends: backend.candidates,
      error: speechError,
      settings: speechSettings,
      transcription: speechTranscriptionState,
    });
  }

  if (req.url === "/api/speech/models" && req.method === "GET") {
    return json(res, 200, { ok: true, models: getSpeechModels() });
  }

  if (req.url === "/api/speech/start" && req.method === "POST") {
    const body = await readJsonBody(req, res);
    if (!body) return;
    try {
      await runExclusiveSpeechOperation(() => startSpeech(body));
      recordModelHistory("speech", body.model || body.filename || "");
      return json(res, 200, { ok: true, ready: speechReady, settings: speechSettings, port: PORT_SPEECH });
    } catch (err) {
      speechError = err.message || String(err);
      return json(res, jsonErrorStatus(err), { ok: false, error: speechError, code: err.code || "", activeRuntime: err.activeRuntime || null });
    }
  }

  if (req.url === "/api/speech/stop" && req.method === "POST") {
    await stopSpeech();
    return json(res, 200, { ok: true });
  }

  if (req.url.startsWith("/api/speech/transcribe") && req.method === "POST") {
    const parsed = new URL(req.url, `http://${req.headers.host || "localhost"}`);
    try {
      const audio = await readBinaryBody(req);
      const result = await runExclusiveSpeechOperation(() => transcribeWavBuffer(audio, {
        model: parsed.searchParams.get("model") || speechSettings.model,
        language: parsed.searchParams.get("language") || "auto",
        filename: parsed.searchParams.get("filename") || req.headers["x-filename"] || "recording.wav",
        threads: parsed.searchParams.get("threads") || speechSettings.threads,
        backendPreference: parsed.searchParams.get("backendPreference") || speechSettings.backendPreference,
        translate: parsed.searchParams.get("translate") === "true",
      }));
      return json(res, 200, { ok: true, transcription: result });
    } catch (err) {
      speechError = err.message || String(err);
      return json(res, err.message?.includes("too large") ? 413 : 500, { ok: false, error: speechError });
    }
  }

  if (req.url === "/api/speech/download-model" && req.method === "POST") {
    const body = await readJsonBody(req, res);
    if (!body) return;
    if (downloadState.active) return json(res, 409, { ok: false, error: "Another model download is already active." });
    const modelId = String(body.modelId || body.model_id || body.model || "");
    const catalogModel = SPEECH_MODEL_CATALOG.find((model) => model.id === modelId || model.filename === modelId);
    const url = body.url ? String(body.url) : (catalogModel ? `https://huggingface.co/ggerganov/whisper.cpp/resolve/main/${catalogModel.filename}` : "");
    const filename = path.basename(String(body.filename || catalogModel?.filename || ""));
    if (!url || !filename || !filename.toLowerCase().endsWith(".bin")) {
      return json(res, 400, { ok: false, error: "A speech model .bin URL or catalog model id is required." });
    }
    startModelDownload(url, filename, SPEECH_MODELS, "speech");
    return json(res, 200, { ok: true, message: "Speech model download started", filename });
  }

  if (req.url.startsWith("/api/speech/import-model") && req.method === "POST") {
    try {
      const parsed = new URL(req.url, `http://${req.headers.host || "localhost"}`);
      const result = await streamModelUpload(req, parsed.searchParams.get("filename"), SPEECH_MODELS, "speech");
      return json(res, 200, { ok: true, message: `Imported ${result.filename}`, model: result });
    } catch (err) {
      console.error("  [api] Failed to import speech model:", err);
      return json(res, 500, { ok: false, error: err.message });
    }
  }

  if (req.url === "/api/speech/delete-model" && req.method === "POST") {
    const body = await readJsonBody(req, res);
    if (!body) return;
    const filename = path.basename(String(body.filename || ""));
    const modelPath = path.join(SPEECH_MODELS, filename);
    if (!filename || !pathInside(modelPath, SPEECH_MODELS)) {
      return json(res, 400, { ok: false, error: "Invalid filename" });
    }
    if (speechSettings.model === filename) await stopSpeech();
    try {
      const sizeBytes = fs.statSync(modelPath).size;
      const diskBefore = diskSpaceFor(SPEECH_MODELS);
      fs.unlinkSync(modelPath);
      const diskAfter = diskSpaceFor(SPEECH_MODELS);
      return json(res, 200, { ok: true, sizeBytes, reclaimedBytes: modelInventory.deletionRecovery({ sizeBytes }, sizeBytes), diskBefore, diskAfter });
    } catch (err) {
      return json(res, err.code === "ENOENT" ? 404 : 500, { ok: false, error: err.code === "ENOENT" ? "Speech model not found" : err.message });
    }
  }

  if (req.url === "/api/speech/transcriptions" && req.method === "GET") {
    return json(res, 200, { ok: true, transcriptions: listTranscriptions() });
  }

  if (req.url === "/api/speech/delete-transcription" && req.method === "POST") {
    const body = await readJsonBody(req, res);
    if (!body) return;
    const filename = path.basename(String(body.filename || ""));
    if (!filename || !filename.endsWith(".json")) {
      return json(res, 400, { ok: false, error: "Invalid filename" });
    }
    const jsonPath = path.join(TRANSCRIPTIONS, filename);
    if (!pathInside(jsonPath, TRANSCRIPTIONS)) {
      return json(res, 400, { ok: false, error: "Invalid path" });
    }
    try {
      if (!fs.existsSync(jsonPath)) {
        return json(res, 404, { ok: false, error: "Transcription metadata not found" });
      }
      
      const metadata = JSON.parse(fs.readFileSync(jsonPath, "utf8"));
      const textFile = metadata.textFile ? path.basename(String(metadata.textFile)) : "";
      
      fs.unlinkSync(jsonPath);
      
      if (textFile) {
        const textPath = path.join(TRANSCRIPTIONS, textFile);
        if (pathInside(textPath, TRANSCRIPTIONS) && fs.existsSync(textPath)) {
          fs.unlinkSync(textPath);
        }
      }
      
      return json(res, 200, { ok: true });
    } catch (err) {
      console.error("  [api] Failed to delete transcription:", err);
      return json(res, 500, { ok: false, error: err.message });
    }
  }

  if (req.url === "/api/tts/status" && req.method === "GET") {
    const runtime = getTtsRuntimeStatus();
    return json(res, 200, {
      ok: true,
      ready: ttsReady,
      running: ttsReady,
      port: PORT_TTS,
      preferredPort: PREFERRED_TTS_PORT,
      runtimeInstalled: runtime.installed,
      runtimePath: runtime.runtime,
      workerPath: runtime.worker,
      cachePath: runtime.cache,
      backendMode: runtime.backendMode,
      error: ttsError,
      settings: ttsSettings,
      generation: ttsGenerationState,
      voices: TTS_VOICES,
    });
  }

  if (req.url === "/api/tts/models" && req.method === "GET") {
    return json(res, 200, { ok: true, models: getTtsModels(), voices: TTS_VOICES });
  }

  if (req.url === "/api/tts/start" && req.method === "POST") {
    const body = await readJsonBody(req, res);
    if (!body) return;
    try {
      await runExclusiveTtsOperation(() => startTts(body));
      recordModelHistory("tts", body.model || body.filename || "");
      return json(res, 200, { ok: true, ready: ttsReady, settings: ttsSettings, port: PORT_TTS });
    } catch (err) {
      ttsError = err.message || String(err);
      return json(res, jsonErrorStatus(err), { ok: false, error: ttsError, code: err.code || "", activeRuntime: err.activeRuntime || null });
    }
  }

  if (req.url === "/api/tts/stop" && req.method === "POST") {
    await stopTts();
    return json(res, 200, { ok: true });
  }

  if (req.url === "/api/tts/speak" && req.method === "POST") {
    const body = await readJsonBody(req, res, 512 * 1024);
    if (!body) return;
    try {
      if (!ttsReady || (body.model && ttsSettings.model !== body.model)) {
        await runExclusiveTtsOperation(() => startTts(body));
      }
      const output = await runExclusiveTtsOperation(() => synthesizeTts(body.text, body));
      return json(res, 200, { ok: true, output });
    } catch (err) {
      ttsError = err.message || String(err);
      return json(res, jsonErrorStatus(err), { ok: false, error: ttsError, code: err.code || "", activeRuntime: err.activeRuntime || null });
    }
  }

  if (req.url === "/api/tts/download-model" && req.method === "POST") {
    const body = await readJsonBody(req, res);
    if (!body) return;
    try {
      const model = installTtsCatalogModel(body.modelId || body.model_id || body.model || body.filename);
      return json(res, 200, { ok: true, message: "TTS model manifest installed", filename: model.filename, model });
    } catch (err) {
      return json(res, 500, { ok: false, error: err.message || String(err) });
    }
  }

  if (req.url.startsWith("/api/tts/import-model") && req.method === "POST") {
    try {
      const parsed = new URL(req.url, `http://${req.headers.host || "localhost"}`);
      const result = await streamModelUpload(req, parsed.searchParams.get("filename"), TTS_MODELS, "tts");
      return json(res, 200, { ok: true, message: `Imported ${result.filename}`, model: result });
    } catch (err) {
      console.error("  [api] Failed to import TTS model:", err);
      return json(res, 500, { ok: false, error: err.message });
    }
  }

  if (req.url === "/api/tts/delete-model" && req.method === "POST") {
    const body = await readJsonBody(req, res);
    if (!body) return;
    const filename = path.basename(String(body.filename || ""));
    const modelPath = path.join(TTS_MODELS, filename);
    if (!filename || !filename.endsWith(".json") || !pathInside(modelPath, TTS_MODELS)) {
      return json(res, 400, { ok: false, error: "Invalid filename" });
    }
    if (ttsSettings.model === filename) await stopTts();
    try {
      const sizeBytes = fs.statSync(modelPath).size;
      const diskBefore = diskSpaceFor(TTS_MODELS);
      fs.unlinkSync(modelPath);
      const diskAfter = diskSpaceFor(TTS_MODELS);
      return json(res, 200, { ok: true, sizeBytes, reclaimedBytes: modelInventory.deletionRecovery({ sizeBytes }, sizeBytes), diskBefore, diskAfter });
    } catch (err) {
      return json(res, err.code === "ENOENT" ? 404 : 500, { ok: false, error: err.code === "ENOENT" ? "TTS model not found" : err.message });
    }
  }

  if (req.url === "/api/tts/outputs" && req.method === "GET") {
    return json(res, 200, { ok: true, outputs: listTtsOutputs() });
  }

  if (req.url === "/api/tts/delete-output" && req.method === "POST") {
    const body = await readJsonBody(req, res);
    if (!body) return;
    const filename = path.basename(String(body.filename || ""));
    if (!filename || !filename.endsWith(".json")) {
      return json(res, 400, { ok: false, error: "Invalid filename" });
    }
    const jsonPath = path.join(TTS_OUTPUTS, filename);
    if (!pathInside(jsonPath, TTS_OUTPUTS)) {
      return json(res, 400, { ok: false, error: "Invalid path" });
    }
    try {
      if (!fs.existsSync(jsonPath)) {
        return json(res, 404, { ok: false, error: "TTS output metadata not found" });
      }
      const metadata = JSON.parse(fs.readFileSync(jsonPath, "utf8"));
      const audioFile = metadata.audioFile ? path.basename(String(metadata.audioFile)) : "";
      fs.unlinkSync(jsonPath);
      if (audioFile) {
        const audioPath = path.join(TTS_OUTPUTS, audioFile);
        if (pathInside(audioPath, TTS_OUTPUTS) && fs.existsSync(audioPath)) {
          fs.unlinkSync(audioPath);
        }
      }
      return json(res, 200, { ok: true });
    } catch (err) {
      console.error("  [api] Failed to delete TTS output:", err);
      return json(res, 500, { ok: false, error: err.message });
    }
  }

function isOomError(msg) {
  if (!msg) return false;
  const lower = String(msg).toLowerCase();
  return lower.includes("out of memory") ||
         lower.includes("failed to allocate") ||
         lower.includes("failed to initialize the context") ||
         lower.includes("oom") ||
         lower.includes("not enough memory") ||
         lower.includes("allocation failed") ||
         lower.includes("failed to create context");
}

async function retryLowerContext() {
  const currentCtx = llmSettings.contextSize || 4096;
  const contextLadder = [32768, 24576, 16384, 12288, 8192, 4096, 2048, 1024, 512];
  const nextLimit = contextLadder.find(limit => limit < currentCtx);
  if (!nextLimit) {
    throw new Error("Cannot lower context size any further.");
  }
  console.log(`  [llm] Retrying with lower context limit: ${nextLimit} (was ${currentCtx})`);
  
  const originalModel = llmSettings.model;
  const newSettings = {
    model: originalModel,
    threads: llmSettings.threads,
    contextSize: nextLimit,
    gpuLayers: llmSettings.gpuLayers,
    enableThinking: llmSettings.enableThinking,
  };
  
  await runExclusiveLlmOperation(() => startLlm(newSettings));
}

async function doLlmChat(req, res, body, retryCount = 0) {
  try {
    const isStream = body.stream === true;
    const rawMessages = Array.isArray(body.messages) ? body.messages : [];
    const contextSize = contextWindow.normalizeContextSize(llmSettings.contextSize);
    const estimatedPrompt = contextWindow.estimateConversationTokens({ messages: rawMessages });
    if (estimatedPrompt > contextSize - 96) {
      return json(res, 413, contextGuardError(estimatedPrompt, contextSize));
    }
    const webAugmentation = await augmentMessagesWithWebSearch(rawMessages, body);
    const requestData = JSON.stringify({
      model: llmSettings.model || "local-model",
      messages: webAugmentation.messages,
      temperature: Number.isFinite(Number(body.temperature)) ? Number(body.temperature) : 0.7,
      max_tokens: Math.max(1, Math.min(4096, Number(body.max_tokens) || Number(body.maxTokens) || 1024)),
      stream: isStream,
      // New sampling parameters
      top_p: Number.isFinite(Number(body.top_p)) ? Number(body.top_p) : 0.95,
      top_k: Number.isFinite(Number(body.top_k)) ? Number(body.top_k) : 40,
      min_p: Number.isFinite(Number(body.min_p)) ? Number(body.min_p) : 0.05,
      repeat_penalty: Number.isFinite(Number(body.repeat_penalty)) ? Number(body.repeat_penalty) : 1.1,
      frequency_penalty: Number.isFinite(Number(body.frequency_penalty)) ? Number(body.frequency_penalty) : 0.0,
      presence_penalty: Number.isFinite(Number(body.presence_penalty)) ? Number(body.presence_penalty) : 0.0,
      seed: Number.isInteger(Number(body.seed)) ? Number(body.seed) : undefined,
      stop: Array.isArray(body.stop) ? body.stop : (body.stop ? [body.stop] : undefined),
    });

    if (isStream) {
      const clientReq = http.request({
        hostname: "127.0.0.1",
        port: PORT_LLM,
        path: "/v1/chat/completions",
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Content-Length": Buffer.byteLength(requestData),
        },
        agent: llmHttpAgent,  // ✅ HTTP keep-alive: eliminates TCP handshake per turn
      }, (clientRes) => {
        if (clientRes.statusCode < 200 || clientRes.statusCode >= 300) {
          let errorBody = "";
          clientRes.setEncoding("utf8");
          clientRes.on("data", (chunk) => { errorBody += chunk; });
          clientRes.on("end", async () => {
            let message = `Text backend returned HTTP ${clientRes.statusCode}`;
            try {
              message = JSON.parse(errorBody || "{}").error?.message || message;
            } catch (_) {}
            
            if (isOomError(message) && retryCount === 0) {
              try {
                await retryLowerContext();
                return doLlmChat(req, res, body, retryCount + 1);
              } catch (retryErr) {
                console.error("Failed OOM recovery retry:", retryErr);
              }
            }
            json(res, clientRes.statusCode || 500, { ok: false, error: message });
          });
          return;
        }
        res.writeHead(200, {
          "Content-Type": "text/event-stream; charset=utf-8",
          "Cache-Control": "no-cache, no-transform",
          "Connection": "keep-alive",
          "X-Accel-Buffering": "no",
          "X-Content-Type-Options": "nosniff",
        });
        const socket = res.socket || res.connection;
        socket?.setNoDelay?.(true);
        res.flushHeaders?.();
        if (webAugmentation.webSources.length) {
          res.write(`event: web_sources\ndata: ${JSON.stringify({ sources: webAugmentation.webSources })}\n\n`);
        }
        clientRes.on("data", (chunk) => res.write(chunk));
        clientRes.on("end", () => res.end());
        clientRes.on("error", (err) => res.destroy(err));
      });

      clientReq.on("error", async (err) => {
        console.error("LLM stream request error:", err);
        if (isOomError(err.message) && retryCount === 0) {
          try {
            await retryLowerContext();
            return doLlmChat(req, res, body, retryCount + 1);
          } catch (retryErr) {
            console.error("Failed OOM recovery retry:", retryErr);
          }
        }
        if (!res.headersSent) {
          res.writeHead(500, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ ok: false, error: err.message }));
        } else {
          res.end();
        }
      });

      clientReq.write(requestData);
      clientReq.end();
      res.on("close", () => {
        if (!res.writableEnded && !clientReq.destroyed) clientReq.destroy();
      });
      return;
    } else {
      try {
        const result = await requestJson(`http://127.0.0.1:${PORT_LLM}/v1/chat/completions`, JSON.parse(requestData), 300000);
        if (webAugmentation.webSources.length) {
          result.web_sources = webAugmentation.webSources;
        }
        return json(res, 200, result);
      } catch (err) {
        if (isOomError(err.message) && retryCount === 0) {
          try {
            await retryLowerContext();
            return doLlmChat(req, res, body, retryCount + 1);
          } catch (retryErr) {
            console.error("Failed OOM recovery retry:", retryErr);
          }
        }
        throw err;
      }
    }
  } catch (err) {
    return json(res, 500, { ok: false, error: err.message || String(err) });
  }
}

function getLlmRuntimeStats() {
  const benchmarks = getPersistedLlmBenchmarks();
  return {
    ok: true,
    ready: llmReady,
    running: llmProc !== null,
    selectedBackend: getLlmBackendProbe().selected,
    settings: llmSettings,
    modelSettings: getPersistedLlmModelSettings(),
    benchmarks: (benchmarks.results || []).slice(0, 20),
  };
}

async function benchmarkLlmBackend(model, backend, baseSettings = {}) {
  const prompt = String(baseSettings.prompt || "Reply with one short sentence about local AI performance.");
  const startedAt = Date.now();
  await startLlmWithBackend({
    ...baseSettings,
    model,
    contextSize: Math.min(2048, Number(baseSettings.contextSize) || 2048),
    gpuLayers: Number.isFinite(Number(baseSettings.gpuLayers)) ? Number(baseSettings.gpuLayers) : -1,
    enableThinking: false,
  }, backend);

  const result = await requestJson(`http://127.0.0.1:${PORT_LLM}/v1/chat/completions`, {
    model: llmSettings.model || "local-model",
    messages: [
      { role: "system", content: "You are a concise local benchmark assistant." },
      { role: "user", content: prompt },
    ],
    temperature: 0.2,
    max_tokens: 64,
    stream: false,
  }, 180000);
  const finishedAt = Date.now();
  const timings = result.timings || {};
  return {
    backendKey: backend.key,
    backendMode: llmSettings.backendMode || backend.mode,
    backendBinary: llmSettings.backendBinary || path.basename(backend.path),
    model,
    ok: true,
    total_ms: finishedAt - startedAt,
    prompt_ms: Number(timings.prompt_ms) || null,
    firstTokenMs: Number(timings.prompt_ms) || null,
    predicted_ms: Number(timings.predicted_ms) || null,
    predicted_n: Number(timings.predicted_n) || null,
    predicted_per_second: Number(timings.predicted_per_second) || null,
    prompt_per_second: Number(timings.prompt_per_second) || null,
    memoryBytes: readProcessRssBytes(llmProc?.pid),
    hardwareHash: modelHardwareHash(),
    hardware: studioHardware(),
  };
}

async function benchmarkLlmModel(settings = {}) {
  const filename = path.basename(String(settings.model || llmSettings.model || ""));
  const modelPath = path.join(LLM_MODELS, filename);
  if (!filename || !pathInside(modelPath, LLM_MODELS) || !fs.existsSync(modelPath)) {
    throw new Error("Select a downloaded GGUF text model before benchmarking.");
  }

  const previous = {
    ready: llmReady,
    model: llmSettings.model,
    settings: { ...llmSettings },
  };
  const requestedBackends = Array.isArray(settings.backends)
    ? settings.backends.map((item) => String(item).toLowerCase())
    : [];
  const candidates = getLlmBackendCandidates()
    .filter((backend) => backend.key !== "cpu" || settings.includeCpu !== false)
    .filter((backend) => requestedBackends.length === 0 || requestedBackends.includes(backend.key));

  if (candidates.length === 0) {
    throw new Error("No available text backends were detected for benchmarking.");
  }

  // A different model must be unloaded before the benchmark can load this one.
  // The previous model is restored after the measurement below.
  if (previous.ready && previous.model && previous.model !== filename) {
    await killLlm();
  }

  const results = [];
  for (const backend of candidates) {
    try {
      const result = await benchmarkLlmBackend(filename, backend, settings);
      results.push(recordLlmBenchmark(result));
    } catch (err) {
      results.push(recordLlmBenchmark({
        backendKey: backend.key,
        backendMode: backend.mode,
        backendBinary: path.basename(backend.path),
        model: filename,
        ok: false,
        error: (err.message || String(err)).slice(-800),
      }));
      await killLlm();
    }
  }

  const successful = results
    .filter((item) => item.ok && Number(item.predicted_per_second) > 0)
    .sort((a, b) => Number(b.predicted_per_second) - Number(a.predicted_per_second));
  const winner = successful[0] || null;
  if (winner) {
    updateLlmModelSettings(filename, {
      preferredBackend: winner.backendKey,
      benchmarkWinner: {
        backendMode: winner.backendMode,
        predicted_per_second: winner.predicted_per_second,
        createdAt: winner.createdAt,
      },
    });
  }

  // Benchmarking another model must not leave the user without the model they
  // had loaded. Restore it after the measurement, even when every backend failed.
  if (settings.restorePrevious !== false && previous.ready && previous.model) {
    try {
      const restore = { ...previous.settings, model: previous.model };
      if (winner && previous.model === filename) restore.preferredBackend = winner.backendKey;
      await startLlm(restore);
    } catch (err) {
      console.warn("  [llm] Failed to restore text model after benchmark:", err.message || err);
    }
  }

  return { ok: true, model: filename, winner, results };
}

// ── llmfit Integration ──────────────────────────────────────────────────────────
let cachedLlmfitResults = new Map();

function getHardwareHash() {
  const cpus = os.cpus();
  const gpu = getGpuInfo();
  const ram = os.totalmem();
  return `${cpus.length}-${cpus[0]?.model || 'unknown'}-${gpu.name}-${ram}`;
}


async function getLlmfitRecommendations(useCase = "chat", limit = 10) {
  const hardwareHash = getHardwareHash();
  const cacheKey = `${hardwareHash}:${useCase}:${limit}`;
  
  const cached = cachedLlmfitResults.get(cacheKey);
  if (cached && (Date.now() - cached.timestamp) < 3600000) { // 1 hour cache
    return cached.data;
  }
  
  // Try to find llmfit binary
  const llmfitPaths = [
    path.join(ROOT, "app", "tools", "llmfit", osPlatform === "win32" ? "llmfit.exe" : "llmfit"),
    "llmfit", // PATH
  ];
  
  let llmfitPath = null;
  for (const p of llmfitPaths) {
    try {
      if (fs.existsSync(p)) {
        llmfitPath = p;
        break;
      }
      if (osPlatform !== "win32") {
        const whichResult = spawnSync("which", [p], { stdio: "ignore" });
        if (whichResult.status === 0) {
          llmfitPath = p;
          break;
        }
      }
    } catch (_) {}
  }
  
  if (!llmfitPath) return null; // Fallback to tier table
  
  try {
    const result = spawnSync(llmfitPath, [
      "recommend", "--json", "--limit", String(limit),
      "--use-case", useCase, "--force-runtime", "llamacpp"
    ], {
      encoding: "utf8",
      timeout: 8000,
      maxBuffer: 1024 * 1024,
      windowsHide: true,
    });
    
    if (result.status !== 0) return null;
    
    const data = JSON.parse(result.stdout);
    cachedLlmfitResults.set(cacheKey, { timestamp: Date.now(), data });
    return data;
  } catch (_) {
    return null;
  }
}

  if (req.url === "/api/web-search/config" && req.method === "GET") {
    return json(res, 200, {
      ok: true,
      provider: "duckduckgo",
      providers: [{ key: "duckduckgo", name: "DuckDuckGo", requiresApiKey: false, active: true }],
      cachePath: WEB_SEARCH_CACHE,
      defaults: { resultLimit: 5, fetchLimit: 3, timeFilter: "any" },
    });
  }

  if (req.url === "/api/web-search" && req.method === "POST") {
    const body = await readJsonBody(req, res);
    if (!body) return;
    try {
      const result = await comprehensiveWebSearch(body.query || body.q || "", {
        timeFilter: body.timeFilter || body.time_filter || "any",
        resultLimit: body.resultLimit || 5,
        fetchLimit: body.fetchLimit || 3,
        cacheDir: WEB_SEARCH_CACHE,
      });
      return json(res, 200, { ok: true, ...result });
    } catch (err) {
      return json(res, 500, { ok: false, error: err.message || String(err) });
    }
  }

  if (req.url === "/api/llm/chat" && req.method === "POST") {
    const body = await readJsonBody(req, res);
    if (!body) return;
    if (!llmReady) {
      const recovery = await recoverTextModelAfterCrash();
      if (!llmReady) {
        return json(res, 409, {
          ok: false,
          code: llmCrashed ? "MODEL_CRASHED" : "MODEL_NOT_READY",
          error: recovery.message || "Load a text model before sending a message.",
        });
      }
    }
    await doLlmChat(req, res, body);
    return;
  }

  // POST /api/llm/summarize-context — summarize the old part with the loaded
  // local model and return a visible summary plus the newest messages.
  if (req.url === "/api/llm/summarize-context" && req.method === "POST") {
    const body = await readJsonBody(req, res);
    if (!body) return;
    if (!llmReady) return json(res, 409, { ok: false, code: "MODEL_NOT_READY", error: "Load a text model before summarizing the conversation." });
    const messages = Array.isArray(body.messages) ? body.messages : [];
    const systemPrompt = String(body.systemPrompt || "");
    const contextSize = contextWindow.normalizeContextSize(body.contextSize || llmSettings.contextSize);
    if (messages.length < 2) return json(res, 400, { ok: false, code: "NOTHING_TO_SUMMARIZE", error: "There are no older messages to summarize yet." });
    if (messages.length > 400) return json(res, 413, { ok: false, code: "CONTEXT_OVERFLOW", error: "Too many messages to summarize at once." });
    const plan = contextWindow.buildContextPlan({ messages, systemPrompt, contextSize, threshold: 0.5, reserve: 192 });
    if (!plan.needsSummary || plan.oldCount === 0) {
      return json(res, 400, { ok: false, code: "NOTHING_TO_SUMMARIZE", error: "The conversation is still small enough to keep whole." });
    }
    try {
      const summarySystem = "You compress earlier conversation for a local assistant. Keep facts, decisions, constraints, names, numbers, open tasks and useful code. Do not invent. Write in the language of the conversation.";
      // The summary request itself must fit the loaded context. A long history
      // is read in pieces; a rolling summary carries the earlier pieces.
      const chunkBudget = Math.max(96, contextSize - plan.summaryMaxTokens * 2 - 160);
      const chunks = contextWindow.splitMessagesForSummary(plan.oldMessages, chunkBudget);
      if (chunks.length === 0) throw new Error("There is no text to summarize. The conversation was not changed.");
      let summary = "";
      for (let index = 0; index < chunks.length; index += 1) {
        const transcript = contextWindow.summaryPrompt(chunks[index]);
        const userContent = summary
          ? `Summary of the even earlier messages:\n${summary}\n\nNew messages to add to the summary:\n${transcript}`
          : transcript;
        const promptTokens = contextWindow.estimateTextTokens(summarySystem) + contextWindow.estimateTextTokens(userContent);
        const maxTokens = Math.max(32, Math.min(plan.summaryMaxTokens, contextSize - promptTokens - 64));
        const completion = await requestJson(`http://127.0.0.1:${PORT_LLM}/v1/chat/completions`, {
          model: llmSettings.model || "local-model",
          messages: [
            { role: "system", content: summarySystem },
            { role: "user", content: userContent },
          ],
          temperature: 0.2,
          max_tokens: maxTokens,
          stream: false,
        }, 180000);
        summary = String(completion?.choices?.[0]?.message?.content || "").trim();
        if (!summary) throw new Error("The model returned an empty summary. The conversation was not changed.");
        if (chunks.length > 1) console.log(`  [context] Summary part ${index + 1}/${chunks.length} done.`);
      }
      if (!summary) throw new Error("The model returned an empty summary. The conversation was not changed.");
      const applied = contextWindow.applyContextSummary({ summary, recentMessages: plan.recentMessages, oldCount: plan.oldCount });
      const estimatedAfter = contextWindow.estimateConversationTokens({ messages: applied.messages, systemPrompt });
      if (estimatedAfter > contextSize) {
        return json(res, 422, {
          ok: false,
          code: "SUMMARY_STILL_TOO_LARGE",
          error: `The summary is still too large for this model (${Math.round(estimatedAfter)} / ${contextSize} tokens). The conversation was not changed.`,
          details: { estimatedTokens: Math.round(estimatedAfter), contextSize },
        });
      }
      return json(res, 200, {
        ok: true,
        summary,
        messages: applied.messages,
        notice: applied.notice,
        summarizedCount: plan.oldCount,
        recentCount: plan.recentCount,
        estimatedBefore: plan.estimatedTokens,
        estimatedAfter: Math.round(estimatedAfter),
        contextSize,
      });
    } catch (err) {
      console.error("  [api] Context summary failed:", err.message || err);
      return json(res, 500, { ok: false, code: "SUMMARY_FAILED", error: err.message || "The conversation could not be summarized." });
    }
  }

  // POST /api/chat/jobs — start an answer that survives a closed tab.
  if (req.url === "/api/chat/jobs" && req.method === "POST") {
    const body = await readJsonBody(req, res);
    if (!body) return;
    let crashNotice = "";
    if (!llmReady) {
      const recovery = await recoverTextModelAfterCrash();
      if (!llmReady) {
        return json(res, 409, {
          ok: false,
          code: llmCrashed ? "MODEL_CRASHED" : "MODEL_NOT_READY",
          error: recovery.message || "Load a text model before sending a message.",
        });
      }
      crashNotice = recovery.message || "";
    }
    const messages = Array.isArray(body.messages) ? body.messages : [];
    if (messages.length === 0) return json(res, 400, { ok: false, error: "A chat message is required." });
    const jobContextSize = contextWindow.normalizeContextSize(llmSettings.contextSize);
    const jobEstimated = contextWindow.estimateConversationTokens({ messages });
    if (jobEstimated > jobContextSize - 96) {
      return json(res, 413, contextGuardError(jobEstimated, jobContextSize));
    }
    const conversation = body.conversation && typeof body.conversation === "object" ? body.conversation : {};
    const conversationId = String(body.conversationId || conversation.id || "");
    if (!conversationId) return json(res, 400, { ok: false, error: "A conversation id is required." });
    const job = chatJobs.start({
      conversationId,
      conversation,
      continuation: body.continuation === true,
      messages,
      options: body.options || {},
      scope: sessionScope,
      chatHistory: requestProfile.chatHistory,
    });
    chatJobs.prune();
    console.log(`  [api] Chat job started: ${job.id} (${conversationId})`);
    return json(res, 202, { ok: true, job, notice: crashNotice });
  }

  // GET /api/chat/jobs?conversationId=… — the job to reattach to after a reload.
  if (req.url.startsWith("/api/chat/jobs?") && req.method === "GET") {
    const parsed = new URL(req.url, `http://${req.headers.host || "localhost"}`);
    const conversationId = parsed.searchParams.get("conversationId") || "";
    const job = chatJobs.findByConversation(conversationId, sessionScope);
    return json(res, 200, { ok: true, job });
  }

  if (req.url === "/api/chat/jobs" && req.method === "GET") {
    return json(res, 200, { ok: true, jobs: chatJobs.list(sessionScope) });
  }

  const chatJobCancel = req.url.match(/^\/api\/chat\/jobs\/([A-Za-z0-9_]+)\/cancel$/);
  if (chatJobCancel && req.method === "POST") {
    const job = chatJobs.cancel(chatJobCancel[1], sessionScope);
    if (!job) return json(res, 404, { ok: false, error: "This answer is no longer on the server." });
    return json(res, 200, { ok: true, job });
  }

  const chatJobMatch = req.url.match(/^\/api\/chat\/jobs\/([A-Za-z0-9_]+)$/);
  if (chatJobMatch && req.method === "GET") {
    const job = chatJobs.get(chatJobMatch[1], sessionScope);
    if (!job) return json(res, 404, { ok: false, error: "This answer is no longer on the server." });
    return json(res, 200, { ok: true, job });
  }

  // POST /api/llm/extract-pdf — read a PDF's text layer on this machine.
  // The PDF is processed in memory and is never written or sent elsewhere.
  if (req.url === "/api/llm/extract-pdf" && req.method === "POST") {
    const declared = Number(req.headers["content-length"]) || 0;
    if (declared > MAX_PDF_ATTACHMENT_BYTES) {
      return json(res, 413, {
        ok: false,
        error: `PDF is too large. Limit is ${Math.round(MAX_PDF_ATTACHMENT_BYTES / (1024 * 1024))} MB per file.`,
      });
    }
    try {
      const buffer = await readBinaryBody(req, MAX_PDF_ATTACHMENT_BYTES, "PDF");
      const result = extractPdfText(buffer);
      return json(res, 200, {
        ok: true,
        filename: (() => {
          try { return decodeURIComponent(String(req.headers["x-filename"] || "document.pdf")).slice(0, 240); }
          catch (_) { return "document.pdf"; }
        })(),
        ...result,
      });
    } catch (err) {
      return json(res, 400, { ok: false, error: err.message || String(err) });
    }
  }

  // POST /api/llm/compare/start — run the same question on two models at the
  // same time. The response returns a job id; the browser polls the job while
  // both answers stream side by side.
  if (requestPath === "/api/llm/compare/start" && req.method === "POST") {
    const body = await readJsonBody(req, res);
    if (!body) return;
    try {
      const job = startCompareJob(body, sessionScope);
      return json(res, 202, { ok: true, job });
    } catch (err) {
      return json(res, err.statusCode || 500, { ok: false, code: err.code || "", error: err.message || String(err) });
    }
  }

  const compareCancelMatch = requestPath.match(/^\/api\/llm\/compare\/jobs\/([A-Za-z0-9_]+)\/cancel$/);
  if (compareCancelMatch && req.method === "POST") {
    const job = cancelCompareJob(compareCancelMatch[1], sessionScope);
    if (!job) return json(res, 404, { ok: false, error: "This comparison is no longer on the server." });
    return json(res, 200, { ok: true, job });
  }

  const compareJobMatch = requestPath.match(/^\/api\/llm\/compare\/jobs\/([A-Za-z0-9_]+)$/);
  if (compareJobMatch && req.method === "GET") {
    const job = getCompareJob(compareJobMatch[1], sessionScope);
    if (!job) return json(res, 404, { ok: false, error: "This comparison is no longer on the server." });
    return json(res, 200, { ok: true, job: publicCompareJob(job) });
  }

  // POST /api/llm/compare — the same question on two models, one after the other.
  if (req.url === "/api/llm/compare" && req.method === "POST") {
    const body = await readJsonBody(req, res);
    if (!body) return;
    try {
      const result = await runExclusiveLlmOperation(() => compareLlmModels(body));
      return json(res, 200, { ok: true, ...result });
    } catch (err) {
      return json(res, err.statusCode || 500, { ok: false, error: err.message || String(err) });
    }
  }

  // POST /api/llm/test-local — one real, short generation on the loaded model.
  // The reply and llama.cpp timings are returned so the UI can show actual
  // latency and tokens per second (not an estimate).
  if (req.url === "/api/llm/test-local" && req.method === "POST") {
    if (!llmReady) {
      return json(res, 409, { ok: false, error: "Load a local text model first, then test it." });
    }
    const startedAt = Date.now();
    try {
      const result = await requestJson(`http://127.0.0.1:${PORT_LLM}/v1/chat/completions`, {
        model: llmSettings.model || "local-model",
        messages: [
          { role: "system", content: "You are a concise local AI assistant. Answer directly." },
          { role: "user", content: "In one short sentence, what is 2 + 2?" },
        ],
        temperature: 0,
        max_tokens: 40,
        stream: false,
      }, 120000);
      const finishedAt = Date.now();
      const timings = result.timings || {};
      const reply = String(result.choices?.[0]?.message?.content || "").trim();
      if (!reply) throw new Error("The local model returned an empty answer.");
      const tokens = Number(timings.predicted_n) || 0;
      const tokensPerSecond = Number(timings.predicted_per_second) || 0;
      return json(res, 200, {
        ok: true,
        model: llmSettings.model || "local-model",
        reply,
        durationMs: finishedAt - startedAt,
        tokens,
        tokensPerSecond,
        promptTokens: Number(timings.prompt_n) || 0,
      });
    } catch (err) {
      return json(res, 500, { ok: false, error: err.message || String(err) });
    }
  }

  // OpenAI-compatible cloud chat. The key travels with the request and is
  // never written to disk or to the log by this endpoint.
  if (req.url === "/api/cloud/test" && req.method === "POST") {
    const body = await readJsonBody(req, res);
    if (!body) return;
    try {
      const result = await cloudChat.testConnection(body);
      return json(res, 200, { ok: true, ...result });
    } catch (err) {
      return json(res, err.httpStatus || 400, { ok: false, error: err.message || String(err), kind: err.kind || "request" });
    }
  }

  if (req.url === "/api/cloud/chat" && req.method === "POST") {
    const body = await readJsonBody(req, res);
    if (!body) return;

    // Callers that cannot read a stream can still ask for one JSON answer.
    if (body.stream === false) {
      try {
        const result = await cloudChat.chat(body, body.messages || [], {
          maxTokens: body.maxTokens,
          temperature: body.temperature,
        });
        return json(res, 200, { ok: true, ...result });
      } catch (err) {
        return json(res, err.httpStatus || 400, { ok: false, error: err.message || String(err), kind: err.kind || "request" });
      }
    }

    let config;
    try {
      config = cloudChat.resolveConfig(body);
    } catch (err) {
      return json(res, err.httpStatus || 400, { ok: false, error: err.message || String(err), kind: err.kind || "request" });
    }

    let clientGone = false;
    const controller = new AbortController();
    const writeEvent = (event) => {
      if (res.writableEnded || res.destroyed) return;
      res.write(`data: ${JSON.stringify(event)}\n\n`);
    };

    res.writeHead(200, {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-store, no-cache, must-revalidate",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    });
    res.flushHeaders?.();
    writeEvent({ type: "start" });

    // Stop the provider request when the browser closes the stream.
    res.on("close", () => {
      if (!res.writableEnded) {
        clientGone = true;
        controller.abort();
      }
    });
    req.on("aborted", () => {
      clientGone = true;
      controller.abort();
    });
    const heartbeat = setInterval(() => {
      if (!res.writableEnded && !res.destroyed) res.write(": ping\n\n");
    }, 20000);
    heartbeat.unref?.();

    try {
      await cloudChat.streamChat(config, body.messages || [], {
        signal: controller.signal,
        maxTokens: body.maxTokens,
        temperature: body.temperature,
        onEvent: writeEvent,
      });
    } catch (err) {
      if (!clientGone && err.name !== "AbortError") {
        writeEvent({ type: "error", message: err.message || String(err), kind: err.kind || "stream" });
      }
    } finally {
      clearInterval(heartbeat);
      if (!res.writableEnded) res.end();
    }
    return;
  }

  // GET /api/llm/recommend — llmfit recommendations
  if (req.url.startsWith("/api/llm/recommend") && req.method === "GET") {
    const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
    const useCase = url.searchParams.get("useCase") || "chat";
    const limit = Math.min(20, Math.max(1, Number(url.searchParams.get("limit")) || 10));
    const recommendations = await getLlmfitRecommendations(useCase, limit);
    return json(res, 200, { ok: true, recommendations, source: recommendations ? "llmfit" : "fallback" });
  }

  // GET /api/hardware-specs
  if (req.url === "/api/hardware-specs" && req.method === "GET") {
    return json(res, 200, getHardwareSpecs());
  }

  // GET /api/backend-options
  if (req.url === "/api/backend-options" && req.method === "GET") {
    return json(res, 200, getBackendOptions());
  }

  // GET /api/telemetry
  if (req.url === "/api/telemetry" && req.method === "GET") {
    return json(res, 200, getTelemetry());
  }

  // GET /api/server/status — combined status + recent logs for the Server tab
  if (req.url === "/api/server/status" && req.method === "GET") {
    const llmBackend = getLlmBackend();
    const sdLoading = backendLoadState || {};
    return json(res, 200, {
      ok: true,
      version: STUDIO_VERSION,
      packaged: IS_PACKAGED,
      ports: { frontend: PORT_FRONTEND, image: PORT_BACKEND, llm: PORT_LLM },
      uptimeMs: Date.now() - SERVER_STARTED_AT,
      startedAt: SERVER_STARTED_AT,
      health: await getHealth(),
      llm: {
        ready: llmReady,
        running: llmProc !== null,
        error: llmError || "",
        backendInstalled: Boolean(llmBackend),
        backendMode: llmBackend?.mode || "",
        model: llmSettings.model || "",
        settings: llmSettings,
      },
      sd: {
        ready: backendReady || openvinoReady,
        error: backendError || sdLoading.error || "",
        model: currentSettings?.model || sdLoading.model || "",
        backendMode: currentSettings?.backendMode || sdLoading.backendMode || "",
      },
      speech: { ready: speechReady, error: speechError || "", model: speechSettings?.model || "" },
      tts: { ready: ttsReady, error: ttsError || "", model: ttsSettings?.model || "" },
      logs: [...serverLogTail],
    });
  }

  // POST /api/terminal — run a shell command in the persistent Terminal session
  if (req.url === "/api/terminal" && req.method === "POST") {
    const body = await readJsonBody(req, res);
    if (!body) return;
    const timeoutMs = Math.max(1000, Math.min(Number(body.timeoutMs) || 30000, 600000));
    if (body.reset) { killTerminalShell(); return json(res, 200, { ok: true, shell: term.name || "none", reset: true }); }
    if (body.shell) {
      // Switch the terminal to a different shell (powershell | cmd | bash | auto).
      killTerminalShell();
      term.requestedShell = String(body.shell);
      startTerminalShell();
      return json(res, 200, { ok: true, shell: term.name || "none", changed: true });
    }
    if (body.start) {
      // Start the persistent shell if it isn't running yet (no-op otherwise).
      if (!term.proc) startTerminalShell();
      return json(res, 200, { ok: true, shell: term.name || "none", alive: !!term.proc });
    }
    if (body.stop) {
      // Interrupt whatever is running by killing the shell (restarts on next command).
      killTerminalShell();
      pushServerLog("Terminal stopped by user", "term");
      return json(res, 200, { ok: true, stopped: true });
    }
    // Control payloads above never carry a command; only real commands are
    // validated here, so session start/stop works on an untouched terminal.
    const command = String(body.command || "").trim();
    if (!command) return json(res, 400, { ok: false, error: "Empty command." });
    if (command.length > 32000) return json(res, 400, { ok: false, error: "Command too long." });
    pushServerLog("$ " + command, "term");

    // Serialize commands: only one runs at a time inside the persistent shell.
    while (term.busy) { await new Promise((r) => setTimeout(r, 30)); }
    const result = await runInTerminalShell(command, timeoutMs);
    pushServerLog(`exit=${result.exitCode}${result.timedout ? " (timeout)" : ""} ${command}`, "term");
    return json(res, 200, {
      ok: true,
      command,
      exitCode: result.exitCode,
      timedout: !!result.timedout,
      stdout: result.stdout || "",
      stderr: result.stderr || "",
      error: result.error || "",
      shell: term.name || "",
    });
  }

  // POST /api/terminal/stream — same as /api/terminal but streams output live
  // as it arrives (chunked text/plain), ending with a __CB_EXIT__<code> trailer.
  if (req.url === "/api/terminal/stream" && req.method === "POST") {
    const body = await readJsonBody(req, res);
    if (!body) return;
    const command = String(body.command || "").trim();
    if (!command) return json(res, 400, { ok: false, error: "Empty command." });
    if (command.length > 32000) return json(res, 400, { ok: false, error: "Command too long." });
    const timeoutMs = Math.max(1000, Math.min(Number(body.timeoutMs) || 60000, 600000));
    pushServerLog("$ " + command, "term");
    res.writeHead(200, {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-cache",
      "Connection": "keep-alive",
      "X-Accel-Buffering": "no",
    });
    try { res.flushHeaders && res.flushHeaders(); } catch (_) {}
    // Serialize commands: only one runs at a time inside the persistent shell.
    while (term.busy) { await new Promise((r) => setTimeout(r, 30)); }
    const result = await runInTerminalShell(command, timeoutMs, (chunk) => {
      try { res.write(chunk); } catch (_) {}
    });
    try {
      res.write("\n__CB_EXIT__" + String(result.exitCode == null ? 0 : result.exitCode) + (result.timedout ? "__CB_TIMEOUT__" : "") + "\n");
      res.end();
    } catch (_) {}
    pushServerLog(`exit=${result.exitCode}${result.timedout ? " (timeout)" : ""} ${command}`, "term");
    return;
  }

  // GET /api/terminal/status — info about the running Terminal shell
  if (req.url === "/api/terminal/status" && req.method === "GET") {
    return json(res, 200, { ok: true, shell: term.name || "none", alive: !!term.proc, requestedShell: term.requestedShell || "auto", root: ROOT });
  }

  // GET /api/models — list available model files
  if (req.url === "/api/models" && req.method === "GET") {
    try {
      let files = fs.readdirSync(MODELS).filter(isModelFile).map(getModelInfo);
      if (downloadState.active && downloadState.filename) {
        files = files.filter(model => model.filename !== downloadState.filename);
      }
      return json(res, 200, { models: files });
    } catch (_) { return json(res, 200, { models: [] }); }
  }

  if (req.url === "/api/openvino-models" && req.method === "GET") {
    const npuInfo = getOpenVinoNpuInfo();
    return json(res, 200, {
      supported: npuInfo.supported,
      reason: npuInfo.reason || "",
      npu: npuInfo.npu || null,
      python: npuInfo.python || "",
      models: npuInfo.supported ? getOpenVinoModelInfo() : [],
    });
  }

  // POST /api/restart-backend — restart with new settings
  if (req.url === "/api/restart-backend" && req.method === "POST") {
    const body = await readJsonBody(req, res);
    if (!body) return;
    console.log("  [api] Restart backend request:", body);
    const newSettings = {};
    if (body.model)    newSettings.model    = body.backend_type === "openvino-npu" ? String(body.model) : path.join(MODELS, body.model);
    if (body.steps)    newSettings.steps    = parseInt(body.steps);
    if (body.cfgScale) newSettings.cfgScale = parseFloat(body.cfgScale);
    if (body.sampler)  newSettings.sampler  = body.sampler;
    if (body.threads)  newSettings.threads  = parseInt(body.threads);
    if (body.width)    newSettings.width    = parseInt(body.width);
    if (body.height)   newSettings.height   = parseInt(body.height);
    if (typeof body.use_gpu === "boolean") newSettings.useGpu = body.use_gpu;
    if (body.backend_type) {
      newSettings.backendType = String(body.backend_type);
      newSettings.useGpu = body.backend_type !== "cpu";
    }
    if (typeof body.vae_tiling === "boolean") newSettings.vaeTiling = body.vae_tiling;
    if (typeof body.vae_on_cpu === "boolean") newSettings.vaeOnCpu = body.vae_on_cpu;
    if (typeof body.flash_attn === "boolean") newSettings.flashAttn = body.flash_attn;
    try {
      const targetModel = newSettings.model || currentSettings.model || getDefaultModel();
      assertNoOtherActiveRuntime("image", targetModel);
      recordModelHistory("image", path.basename(String(targetModel)));
      const requestedSettings = { ...currentSettings, ...newSettings, model: targetModel };
      const imageBackendReady = (backendReady && backendProc) || (openvinoReady && openvinoProc);
      if (imageBackendReady && backendSettingsMatch(currentSettings, requestedSettings)) {
        return json(res, 200, { ok: true, message: "Backend already running with requested settings.", settings: currentSettings, port: PORT_BACKEND });
      }
      if (generationState.active) {
        return json(res, 409, {
          ok: false,
          error: "Image generation is in progress. Wait for it to finish or cancel it before changing backend settings.",
        });
      }
      if (backendReady && backendProc && appleNpuRuntimeMatches(currentSettings, requestedSettings)) {
        currentSettings = requestedSettings;
        return json(res, 200, { ok: true, message: "Apple NPU backend already running; updated generation defaults.", settings: currentSettings, port: PORT_BACKEND });
      }
      await killBackend();
      await new Promise(r => setTimeout(r, 500));
      if (newSettings.backendType === "openvino-npu") {
        startBackend(newSettings).catch((err) => {
          backendError = err.message || String(err);
          backendLoadState = {
            ...backendLoadState,
            active: false,
            phase: "OpenVINO NPU model load failed",
          };
          console.error("  [openvino-npu] Startup failed:", backendError);
        });
        return json(res, 200, { ok: true, message: "OpenVINO NPU backend starting...", settings: currentSettings, port: PORT_BACKEND });
      }
      if (newSettings.backendType === "apple-npu") {
        const backendPort = await findAvailableBackendPort();
        PORT_BACKEND = backendPort;
        newSettings.backendPort = backendPort;
        currentSettings = { ...currentSettings, ...newSettings };
        backendLoadState = {
          active: true,
          phase: "Starting Apple NPU backend...",
          progress: 1,
          current: 0,
          total: 0,
          speed: "",
          model: path.basename(newSettings.model || targetModel),
          backendMode: "Apple NPU",
          backendBinary: path.basename(getCoreMLPythonPath()),
          device: "",
        };
        startBackend(newSettings).catch((err) => {
          backendError = err.message || String(err);
          backendLoadState = {
            ...backendLoadState,
            active: false,
            phase: "Apple NPU model load failed",
          };
          console.error("  [coreml-npu] Startup failed:", backendError);
        });
        return json(res, 200, { ok: true, message: "Apple NPU backend starting...", settings: { ...currentSettings, ...newSettings }, port: backendPort });
      }
      await startBackend(newSettings);
      return json(res, 200, { ok: true, message: "Backend restarting...", settings: currentSettings, port: PORT_BACKEND });
    } catch (err) {
      backendError = err.message || String(err);
      return json(res, jsonErrorStatus(err), { ok: false, error: backendError, code: err.code || "", activeRuntime: err.activeRuntime || null, port: PORT_BACKEND });
    }
  }

  // POST /api/stop-backend
  if (req.url === "/api/stop-backend" && req.method === "POST") {
    await killBackend();
    await killOpenVinoWorker();
    return json(res, 200, { ok: true });
  }

  // POST /api/download-backend
  if (req.url === "/api/download-backend" && req.method === "POST") {
    const body = await readJsonBody(req, res);
    if (!body) return;
    if (downloadState.active) return json(res, 409, { ok: false, error: "Another download is already active." });
    try {
      const backendId = String(body.backend_id || body.backendId || body.id || "");
      startImageBackendDownload(backendId);
      return json(res, 200, { ok: true, message: "Backend download started", backendId });
    } catch (err) {
      return json(res, 400, { ok: false, error: err.message || String(err) });
    }
  }

  // POST /api/download-model
  if (req.url === "/api/download-model" && req.method === "POST") {
    const body = await readJsonBody(req, res);
    if (!body) return;
    const url = String(body.url || "").trim();
    if (!url) return json(res, 400, { error: "URL is required" });
    if (!/^https?:\/\//i.test(url)) {
      return json(res, 400, { ok: false, error: "URL must start with http:// or https://" });
    }

    try {
      startModelDownload(url);
    } catch (err) {
      return json(res, jsonErrorStatus(err), {
        ok: false,
        code: err.code || "",
        error: err.message || String(err),
        details: err.details || null,
      });
    }
    if (downloadState.error && !downloadState.active) {
      return json(res, 400, { ok: false, code: downloadState.code || "", error: downloadState.error });
    }
    if (!downloadState.active) {
      return json(res, 409, { ok: false, error: "Another model download is already active." });
    }
    return json(res, 200, { ok: true, message: "Download started", filename: downloadState.filename });
  }

  if (req.url === "/api/llm/download-model" && req.method === "POST") {
    const body = await readJsonBody(req, res);
    if (!body) return;
    const url = String(body.url || "");
    if (!url) return json(res, 400, { ok: false, error: "URL is required" });
    const unavailable = modelsFolderError(LLM_MODELS, LLM_MODELS_DISPLAY);
    if (unavailable) {
      return json(res, 503, {
        ok: false,
        code: unavailable.code,
        error: unavailable.message,
        details: unavailable.details || null,
      });
    }
    if (downloadState.active) return json(res, 409, { ok: false, error: "Another model download is already active." });
    try {
      const directUrl = url.includes("huggingface.co") ? url.replace("/blob/", "/resolve/") : url;
      const overrideFilename = body.filename ? path.basename(String(body.filename)) : null;
      const filename = overrideFilename || path.basename(new URL(directUrl).pathname);
      if (!filename.toLowerCase().endsWith(".gguf")) {
        return json(res, 400, { ok: false, error: "Text model URL must point to a .gguf file." });
      }
      const projector = body.projectorUrl && body.projectorFilename
        ? { url: String(body.projectorUrl), filename: path.basename(String(body.projectorFilename)) }
        : await resolveHuggingFaceProjector(directUrl, filename);
      let sha256 = String(body.sha256 || "").trim().toLowerCase();
      if (sha256 && !/^[a-f0-9]{64}$/.test(sha256)) {
        return json(res, 400, { ok: false, error: "sha256 must be a 64-character hexadecimal SHA-256 value." });
      }
      let sizeBytes = Number(body.sizeBytes) || 0;
      if (sizeBytes < 0) {
        return json(res, 400, { ok: false, error: "sizeBytes must be a positive byte count." });
      }
      // Hugging Face gives the LFS SHA-256 and size in HEAD headers. Use them
      // when the caller did not send a checksum, before a single byte is written.
      if (huggingfaceMetadata.isHuggingFaceUrl(directUrl) && (!sha256 || sizeBytes <= 0)) {
        const known = await huggingfaceMetadata.resolveHuggingFaceMetadata(directUrl);
        if (!sha256 && known.sha256) sha256 = known.sha256;
        if (sizeBytes <= 0 && known.sizeBytes > 0) sizeBytes = known.sizeBytes;
      }
      startModelDownload(directUrl, filename, LLM_MODELS, "text", { sha256, sizeBytes });
      return json(res, 200, {
        ok: true,
        message: "Text model download started",
        filename,
        sha256Known: Boolean(sha256),
        expectedBytes: sizeBytes,
        projectorUrl: projector?.url || "",
        projectorFilename: projector?.filename || "",
      });
    } catch (err) {
      return json(res, jsonErrorStatus(err), {
        ok: false,
        code: err.code || "",
        error: err.message || String(err),
        details: err.details || null,
      });
    }
  }

  if (req.url === "/api/download-openvino-model" && req.method === "POST") {
    const body = await readJsonBody(req, res);
    if (!body) return;
    const modelId = String(body.model_id || body.modelId || "");
    if (!modelId) return json(res, 400, { ok: false, error: "model_id is required" });
    try {
      startOpenVinoModelDownload(modelId);
      return json(res, 200, { ok: true, message: "OpenVINO model download started" });
    } catch (err) {
      return json(res, 500, { ok: false, error: err.message || String(err) });
    }
  }

  // GET /api/download-progress
  if (req.url === "/api/download-progress" && req.method === "GET") {
    if (!downloadState.active && downloadState.kind === "backend" && downloadState.backendId) {
      const backend = IMAGE_BACKEND_DOWNLOADS[downloadState.backendId];
      const installed = backend &&
        fs.existsSync(path.join(backend.destDir, backend.exeName)) &&
        fs.existsSync(path.join(backend.destDir, backend.requiredDll));
      if (installed && !downloadState.error) {
        cachedBackendOptions = null;
        downloadState = {
          active: false,
          filename: "",
          progress: 0,
          speed: "0 MB/s",
          eta: 0,
          totalBytes: 0,
          downloadedBytes: 0,
          error: null,
        };
      }
    }
    return json(res, 200, downloadState);
  }

  // POST /api/pause-download — stop the stream, keep the .part file
  if (req.url === "/api/pause-download" && req.method === "POST") {
    const paused = pauseModelDownload();
    return json(res, paused ? 200 : 409, { ok: paused, paused, state: downloadState });
  }

  // POST /api/resume-download — continue from the bytes already on disk
  if (req.url === "/api/resume-download" && req.method === "POST") {
    const resumed = resumeModelDownload();
    return json(res, resumed ? 200 : 409, { ok: resumed, resumed, state: downloadState });
  }

  // POST /api/cancel-download
  if (req.url === "/api/cancel-download" && req.method === "POST") {
    const cancelled = cancelModelDownload();
    return json(res, 200, { ok: true, cancelled });
  }

  // POST /api/models/batch — start parallel multi-model download
  if (req.url === "/api/models/batch" && req.method === "POST") {
    const body = await readJsonBody(req, res);
    if (!body) return;
    const items = Array.isArray(body.items) ? body.items : [];
    if (items.length === 0) return json(res, 400, { ok: false, error: "No files to download." });
    const cleanItems = items.map((item) => ({
      filename: path.basename(String(item.filename || "")),
      url: String(item.url || ""),
      kind: String(item.kind || body.kind || "image"),
    })).filter((item) => item.filename && /^https?:\/\//i.test(item.url));
    if (cleanItems.length === 0) return json(res, 400, { ok: false, error: "Each download needs a filename and a valid URL." });
    if (cleanItems.some((item) => item.kind === "text")) {
      const unavailable = modelsFolderError(LLM_MODELS, LLM_MODELS_DISPLAY);
      if (unavailable) {
        return json(res, 503, {
          ok: false,
          code: unavailable.code,
          error: unavailable.message,
          details: unavailable.details || null,
        });
      }
    }
    const result = startParallelBatch(cleanItems, String(body.kind || "image"));
    return json(res, result.ok ? 200 : 409, result);
  }

  // GET /api/models/batch/progress — status of the parallel batch
  if (req.url === "/api/models/batch/progress" && req.method === "GET") {
    return json(res, 200, { ok: true, ...getParallelBatchProgress() });
  }

  // POST /api/models/batch/cancel — cancel all parallel downloads
  if (req.url === "/api/models/batch/cancel" && req.method === "POST") {
    cancelParallelBatch();
    return json(res, 200, { ok: true });
  }

  // POST /api/hf/resolve — turn a pasted Hugging Face link into model file(s)
  if (req.url === "/api/hf/resolve" && req.method === "POST") {
    const body = await readJsonBody(req, res);
    if (!body) return;
    try {
      const resolved = await resolveHuggingFaceLink(String(body.url || ""));
      return json(res, 200, { ok: true, ...resolved });
    } catch (err) {
      return json(res, 400, { ok: false, error: err.message || String(err) });
    }
  }

  // GET /api/generation-progress
  if (req.url === "/api/generation-progress" && req.method === "GET") {
    return json(res, 200, {
      ...generationState,
      backendMode: generationState.backendMode || currentSettings.backendMode || "",
      backendDevice: generationState.backendDevice || currentSettings.backendDevice || "",
    });
  }

  if (req.url === "/api/openvino-generate" && req.method === "POST") {
    const body = await readJsonBody(req, res);
    if (!body) return;
    try {
      return json(res, 200, await generateWithOpenVino(body));
    } catch (err) {
      return json(res, 500, { ok: false, error: err.message || String(err) });
    }
  }

  // GET /api/outputs
  if (req.url === "/api/outputs" && req.method === "GET") {
    return json(res, 200, { outputs: listGeneratedOutputs() });
  }

  // GET /api/output-thumb?filename=... — a small JPEG for the gallery grid.
  // The browser sends one with the save; ffmpeg fills the cache for older
  // images. When neither is available the client gets `fallback: true` and
  // uses the full image once, then uploads a thumbnail.
  if (req.url.startsWith("/api/output-thumb") && req.method === "GET") {
    const parsed = new URL(req.url, `http://${req.headers.host || "localhost"}`);
    const filename = path.basename(parsed.searchParams.get("filename") || "");
    const imagePath = path.join(OUTPUTS, filename);
    if (!filename || !pathInside(imagePath, OUTPUTS) || !fs.existsSync(imagePath)) {
      return json(res, 404, { ok: false, error: "Output file not found" });
    }
    const cached = thumbnailLib.thumbnailPath(THUMBS, filename);
    if (cached && fs.existsSync(cached)) return sendThumbnail(res, cached);
    try {
      const made = await outputThumbnailer.ensure(filename, imagePath);
      if (made && fs.existsSync(made)) return sendThumbnail(res, made);
    } catch (err) {
      console.error(`  [thumb] ffmpeg failed for ${filename}: ${err.message}`);
    }
    // Do not let the browser cache the miss: the client uploads a thumbnail
    // right after it loads the full image.
    res.setHeader("Cache-Control", "no-store");
    return json(res, 404, { ok: false, fallback: true, error: "No thumbnail yet" });
  }

  // POST /api/output-thumb — the browser's canvas fallback for an old image.
  if (req.url === "/api/output-thumb" && req.method === "POST") {
    try {
      const body = await readJsonBody(req, res);
      if (!body) return;
      const filename = path.basename(String(body.filename || ""));
      const imagePath = path.join(OUTPUTS, filename);
      if (!filename || !pathInside(imagePath, OUTPUTS) || !fs.existsSync(imagePath)) {
        return json(res, 404, { ok: false, error: "Output file not found" });
      }
      const { buffer } = thumbnailLib.parseThumbnailDataUrl(body.image);
      thumbnailLib.writeThumbnail(THUMBS, filename, buffer);
      return json(res, 200, {
        ok: true,
        thumbUrl: `/api/output-thumb?filename=${encodeURIComponent(filename)}`,
      });
    } catch (err) {
      return json(res, 400, { ok: false, error: err.message });
    }
  }

  // GET /api/output-file?filename=...
  if (req.url.startsWith("/api/output-file") && req.method === "GET") {
    const parsed = new URL(req.url, `http://${req.headers.host || "localhost"}`);
    const filename = path.basename(parsed.searchParams.get("filename") || "");
    const filePath = path.join(OUTPUTS, filename);
    if (!filename || !fs.existsSync(filePath)) {
      return json(res, 404, { error: "Output file not found" });
    }
    const ext = path.extname(filePath).toLowerCase();
    fs.readFile(filePath, (err, data) => {
      if (err) return json(res, 500, { error: err.message });
      res.writeHead(200, { "Content-Type": MIME[ext] || "application/octet-stream" });
      res.end(data);
    });
    return;
  }

  if (req.url.startsWith("/tts-outputs/") && req.method === "GET") {
    const filename = path.basename(decodeURIComponent(req.url.replace(/^\/tts-outputs\//, "").split("?")[0] || ""));
    const filePath = path.join(TTS_OUTPUTS, filename);
    if (!filename || !pathInside(filePath, TTS_OUTPUTS) || !fs.existsSync(filePath)) {
      return json(res, 404, { ok: false, error: "TTS output not found" });
    }
    const ext = path.extname(filePath).toLowerCase();
    if (ext === ".wav") ensureBrowserCompatibleTtsWav(filePath);
    const stat = fs.statSync(filePath);
    const contentType = MIME[ext] || "application/octet-stream";
    const range = req.headers.range;

    if (range) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(range);
      if (!match) {
        res.writeHead(416, {
          "Content-Range": `bytes */${stat.size}`,
          "Accept-Ranges": "bytes",
        });
        res.end();
        return;
      }

      let start = match[1] ? Number(match[1]) : 0;
      let end = match[2] ? Number(match[2]) : stat.size - 1;
      if (!match[1] && match[2]) {
        const suffixLength = Math.min(Number(match[2]) || 0, stat.size);
        start = stat.size - suffixLength;
        end = stat.size - 1;
      }

      if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end >= stat.size || start > end) {
        res.writeHead(416, {
          "Content-Range": `bytes */${stat.size}`,
          "Accept-Ranges": "bytes",
        });
        res.end();
        return;
      }

      res.writeHead(206, {
        "Content-Type": contentType,
        "Content-Length": end - start + 1,
        "Content-Range": `bytes ${start}-${end}/${stat.size}`,
        "Accept-Ranges": "bytes",
      });
      fs.createReadStream(filePath, { start, end }).pipe(res);
      return;
    }

    res.writeHead(200, {
      "Content-Type": contentType,
      "Content-Length": stat.size,
      "Accept-Ranges": "bytes",
    });
    fs.createReadStream(filePath).pipe(res);
    return;
  }

  // POST /api/save-output
  if (req.url === "/api/save-output" && req.method === "POST") {
    try {
      const body = await readJsonBody(req, res);
      if (!body) return;
      const saved = saveGeneratedOutput(body.image, body.metadata || {}, body.thumbnail || "");
      return json(res, 200, {
        ok: true,
        output: {
          ...saved,
          filename: saved.image,
          url: `/api/output-file?filename=${encodeURIComponent(saved.image)}`,
          thumbUrl: `/api/output-thumb?filename=${encodeURIComponent(saved.image)}`,
        },
      });
    } catch (err) {
      console.error("  [api] Failed to save output:", err);
      return json(res, 500, { ok: false, error: err.message });
    }
  }

  // POST /api/delete-outputs
  if (req.url === "/api/delete-outputs" && req.method === "POST") {
    try {
      const body = await readJsonBody(req, res);
      if (!body) return;
      const deleted = deleteGeneratedOutputs(body.outputs || []);
      return json(res, 200, { ok: true, deleted });
    } catch (err) {
      console.error("  [api] Failed to delete outputs:", err);
      return json(res, 500, { ok: false, error: err.message });
    }
  }

  // POST /api/import-model?filename=...
  if (req.url.startsWith("/api/import-model") && req.method === "POST") {
    try {
      const parsed = new URL(req.url, `http://${req.headers.host || "localhost"}`);
      const result = await streamModelUpload(req, parsed.searchParams.get("filename"));
      return json(res, 200, { ok: true, message: `Imported ${result.filename}`, model: result, filename: result.filename });
    } catch (err) {
      console.error("  [api] Failed to import model:", err);
      return json(res, 500, { ok: false, error: err.message });
    }
  }

  if (req.url.startsWith("/api/llm/import-model") && req.method === "POST") {
    try {
      const parsed = new URL(req.url, `http://${req.headers.host || "localhost"}`);
      const result = await streamModelUpload(req, parsed.searchParams.get("filename"), LLM_MODELS, "text");
      return json(res, 200, { ok: true, message: `Imported ${result.filename}`, model: result });
    } catch (err) {
      console.error("  [api] Failed to import text model:", err);
      return json(res, err.statusCode || 500, { ok: false, error: err.message, code: err.code || "IMPORT_FAILED", ...(err.details || {}) });
    }
  }

  if (req.url === "/api/llm/import-path/browse" && req.method === "POST") {
    const body = await readJsonBody(req, res);
    if (!body) return;
    try {
      const listing = modelPathBrowser.browseModelFolders(body.path, { studioRoot: ROOT });
      return json(res, 200, listing);
    } catch (err) {
      return json(res, 400, { ok: false, code: err.code || "IMPORT_PATH_BROWSE", error: err.message || String(err) });
    }
  }

  if (req.url === "/api/llm/import-path/inspect" && req.method === "POST") {
    const body = await readJsonBody(req, res);
    if (!body) return;
    try {
      const info = modelPathImport.inspectGguf(body.path);
      const freeBytes = freshDiskFor(LLM_MODELS).freeBytes;
      const neededCopy = info.sizeBytes + modelPathImport.LINK_HEADROOM_BYTES;
      const neededLink = modelPathImport.LINK_HEADROOM_BYTES;
      return json(res, 200, {
        ok: true,
        file: {
          ...info,
          destination: path.join(LLM_MODELS, info.filename),
          destinationExists: fs.existsSync(path.join(LLM_MODELS, info.filename)),
          freeBytes,
          free: modelPathImport.formatBytes(freeBytes),
          neededCopy,
          neededLink,
          copyAllowed: freeBytes >= neededCopy,
          linkAllowed: freeBytes >= neededLink,
        },
      });
    } catch (err) {
      return json(res, 400, { ok: false, code: err.code || "IMPORT_PATH_INVALID", error: err.message || String(err) });
    }
  }

  if (req.url === "/api/llm/import-path" && req.method === "POST") {
    const body = await readJsonBody(req, res);
    if (!body) return;
    const mode = body.mode === "link" ? "link" : "copy";
    try {
      const freeBytes = freshDiskFor(LLM_MODELS).freeBytes;
      const model = await modelPathImport.importGgufFromPath({
        sourcePath: body.path,
        modelsFolder: LLM_MODELS,
        mode,
        freeBytes,
      });
      console.log(`  [api] Imported ${model.filename} from disk (${mode}).`);
      return json(res, 200, { ok: true, model, message: `${model.filename} was ${mode === "link" ? "linked" : "copied"} into the models folder.` });
    } catch (err) {
      return json(res, err.code === "IMPORT_PATH_EXISTS" || err.code === "IMPORT_PATH_SPACE" ? 409 : 400, {
        ok: false,
        code: err.code || "IMPORT_PATH_FAILED",
        error: err.message || String(err),
      });
    }
  }

  // POST /api/llm/verify-model — re-hash a downloaded model and compare it with
  // the recorded checksum. The first check on an imported file records the baseline.
  if (req.url === "/api/llm/verify-model" && req.method === "POST") {
    const body = await readJsonBody(req, res);
    if (!body) return;
    const filename = path.basename(String(body.filename || ""));
    const modelPath = path.join(LLM_MODELS, filename);
    if (!filename || !filename.toLowerCase().endsWith(".gguf") || !pathInside(modelPath, LLM_MODELS)) {
      return json(res, 400, { ok: false, error: "Invalid filename" });
    }
    if (!fs.existsSync(modelPath)) {
      return json(res, 404, { ok: false, error: "Text model not found" });
    }
    try {
      const verified = await verifyModelAtLoad(modelPath);
      const verifiedAt = new Date().toISOString();
      writeExpectedChecksum(modelPath, {
        sha256: verified.sha256,
        sizeBytes: verified.bytes,
        source: verified.expectedSource || "verify",
      });
      return json(res, 200, {
        ok: true,
        verification: {
          filename,
          sha256: verified.sha256,
          bytes: verified.bytes,
          size: formatBytes(verified.bytes),
          baselineCreated: verified.baselineCreated === true,
          expectedSource: verified.expectedSource || "verify",
          verifiedAt,
        },
      });
    } catch (err) {
      if (err.code === "MODEL_CORRUPTED") {
        return json(res, 409, {
          ok: false,
          code: "MODEL_CORRUPTED",
          error: err.message,
          filename,
          expectedSha256: err.expectedSha256 || "",
          actualSha256: err.actualSha256 || "",
        });
      }
      return json(res, 500, { ok: false, error: err.message || String(err) });
    }
  }

  if (req.url === "/api/llm/delete-model" && req.method === "POST") {
    const body = await readJsonBody(req, res);
    if (!body) return;
    const filename = path.basename(String(body.filename || ""));
    const modelPath = path.join(LLM_MODELS, filename);
    if (!filename || !pathInside(modelPath, LLM_MODELS)) {
      return json(res, 400, { ok: false, error: "Invalid filename" });
    }
    const usedBy = modelUsageFor(filename);
    if (usedBy.length > 0 && body.force !== true) {
      return json(res, 409, {
        ok: false,
        code: "MODEL_IN_USE",
        error: `"${filename}" is used by ${usedBy.length} conversation${usedBy.length === 1 ? "" : "s"}: ${usedBy.slice(0, 3).map((item) => item.title).join(", ")}${usedBy.length > 3 ? "…" : ""}. Delete it anyway? Those conversations will keep their text but cannot use this model again.`,
        usedBy,
      });
    }
    if (llmSettings.model === filename && llmProc) await killLlm();
    try {
      const sizeBytes = fs.statSync(modelPath).size;
      const diskBefore = freshDiskFor(LLM_MODELS);
      fs.unlinkSync(modelPath);
      try { fs.unlinkSync(`${modelPath}.sha256.json`); } catch (_) {}
      const diskAfter = freshDiskFor(LLM_MODELS);
      return json(res, 200, { ok: true, sizeBytes, reclaimedBytes: modelInventory.deletionRecovery({ sizeBytes }, sizeBytes), diskBefore, diskAfter, usedBy });
    } catch (err) {
      return json(res, err.code === "ENOENT" ? 404 : 500, {
        ok: false,
        error: err.code === "ENOENT" ? "Text model not found" : err.message,
      });
    }
  }

  // POST /api/delete-model
  if (req.url === "/api/delete-model" && req.method === "POST") {
    const body = await readJsonBody(req, res);
    if (!body) return;
    const { filename } = body;
    if (!filename) return json(res, 400, { error: "Filename is required" });
    
    const openvinoModel = findOpenVinoModel(filename);
    const safeFilename = path.basename(filename);
    const modelPath = path.join(MODELS, safeFilename);
    
    try {
      const diskBefore = diskSpaceFor(MODELS);
      if (openvinoModel?.installed && openvinoModel.path && pathInside(openvinoModel.path, OPENVINO_MODELS)) {
        fs.rmSync(openvinoModel.path, { recursive: true, force: true });
        cachedBackendOptions = null;
        console.log(`  [api] Deleted OpenVINO model: ${openvinoModel.id}`);
        return json(res, 200, { ok: true, message: `Deleted ${openvinoModel.name}`, diskBefore, diskAfter: diskSpaceFor(MODELS) });
      } else if (fs.existsSync(modelPath)) {
        const sizeBytes = fs.statSync(modelPath).size;
        fs.unlinkSync(modelPath);
        console.log(`  [api] Deleted model file: ${safeFilename}`);
        return json(res, 200, { ok: true, message: `Deleted ${safeFilename}`, sizeBytes, reclaimedBytes: modelInventory.deletionRecovery({ sizeBytes }, sizeBytes), diskBefore, diskAfter: diskSpaceFor(MODELS) });
      } else {
        return json(res, 404, { error: "Model file not found" });
      }
    } catch (err) {
      console.error(`  [api] Failed to delete model ${safeFilename}:`, err);
      return json(res, 500, { error: err.message });
    }
  }

  // GET /api/setup/status — component install status
  if (req.url === "/api/setup/status" && req.method === "GET") {
    return json(res, 200, getSetupStatus());
  }

  // ── Central settings: the two data folders ──────────────────────────────
  // GET /api/settings/folders — effective paths and their portable defaults.
  if (req.url === "/api/settings/folders" && req.method === "GET") {
    const settings = uiSettingsStore.readUiSettingsAt(LLM_CONFIG_DIR);
    return json(res, 200, {
      ok: true,
      settings: {
        language: settings.language || "fr",
        theme: settings.theme || "dark",
      },
      folders: studioFolders.folderSettings({
        root: ROOT,
        modelsFolder: settings.modelsFolder,
        exportFolder: settings.exportFolder,
        defaults: {
          modelsFolder: activeProfile.llmModels,
          exportFolder: path.join(path.dirname(CHAT_HISTORY), "exports"),
        },
      }),
    });
  }

  // POST /api/settings/folders — validate, create and use both folders now.
  if (req.url === "/api/settings/folders" && req.method === "POST") {
    const body = await readJsonBody(req, res);
    if (!body) return;
    try {
      const nextFolders = studioFolders.folderSettings({
        root: ROOT,
        modelsFolder: body.modelsFolder,
        exportFolder: body.exportFolder,
        defaults: {
          modelsFolder: activeProfile.llmModels,
          exportFolder: path.join(path.dirname(CHAT_HISTORY), "exports"),
        },
      });
      for (const [label, folder] of [["models", nextFolders.modelsFolderResolved], ["exports", nextFolders.exportFolderResolved]]) {
        if (fs.existsSync(folder) && !fs.statSync(folder).isDirectory()) {
          return json(res, 400, { ok: false, error: `The ${label} path points to a file, not a folder: ${folder}` });
        }
        fs.mkdirSync(folder, { recursive: true });
      }

      const modelsChanged = path.resolve(LLM_MODELS) !== path.resolve(nextFolders.modelsFolderResolved);
      const hadModel = llmReady;
      if (modelsChanged && (llmProc || llmReady)) await killLlm();
      if (modelsChanged) {
        LLM_MODELS = nextFolders.modelsFolderResolved;
        LLM_MODELS_DISPLAY = nextFolders.modelsFolder;
      }
      EXPORT_DIR = nextFolders.exportFolderResolved;
      const settings = uiSettingsStore.writeUiSettingsAt(LLM_CONFIG_DIR, {
        modelsFolder: studioFolders.cleanFolder(body.modelsFolder),
        exportFolder: studioFolders.cleanFolder(body.exportFolder),
      });
      return json(res, 200, {
        ok: true,
        modelsChanged,
        modelsUnloaded: Boolean(modelsChanged && hadModel),
        folders: studioFolders.folderSettings({
          root: ROOT,
          modelsFolder: settings.modelsFolder,
          exportFolder: settings.exportFolder,
          defaults: {
            modelsFolder: activeProfile.llmModels,
            exportFolder: path.join(path.dirname(CHAT_HISTORY), "exports"),
          },
        }),
      });
    } catch (err) {
      console.error("  [api] Failed to save data folders:", err);
      return json(res, 400, { ok: false, error: `Could not use these folders. ${err.message || err}` });
    }
  }

  // ── Backup & Restore ─────────────────────────────────────────────────────
  // GET/POST /api/settings/ui — settings that must survive a closed browser,
  // another browser or a copied studio folder.
  if (req.url === "/api/settings/ui" && req.method === "GET") {
    return json(res, 200, { ok: true, settings: uiSettingsStore.readUiSettingsAt(requestProfile.configDir) });
  }
  if (req.url === "/api/settings/ui" && req.method === "POST") {
    const body = await readJsonBody(req, res);
    if (!body) return;
    try {
      const settings = uiSettingsStore.writeUiSettingsAt(requestProfile.configDir, body.settings || body);
      return json(res, 200, { ok: true, settings });
    } catch (err) {
      console.error("  [api] Failed to save UI settings:", err);
      return json(res, 500, { ok: false, error: `Could not save your settings. ${err.message || err}` });
    }
  }
  if (req.url === "/api/settings/reset" && req.method === "POST") {
    try {
      const settings = uiSettingsStore.resetUiSettingsAt(requestProfile.configDir);
      return json(res, 200, { ok: true, settings });
    } catch (err) {
      console.error("  [api] Failed to reset UI settings:", err);
      return json(res, 500, { ok: false, error: `Could not reset your settings. ${err.message || err}` });
    }
  }

  // GET /api/backup/info — what a backup would contain, per scope
  if (req.url === "/api/backup/info" && req.method === "GET") {
    try {
      return json(res, 200, {
        ok: true,
        backup: getBackupOverview(ROOT, {
          areas: backupAreasForProfile(requestProfile),
          modelDirs: backupModelDirsForProfile(requestProfile),
        }),
        automatic: autoBackup.getAutoBackupStatus(ROOT),
      });
    } catch (err) {
      console.error("  [api] Backup overview failed:", err);
      return json(res, 500, { ok: false, error: err.message });
    }
  }

  // POST /api/backup/auto/restore {filename} — put one of the three daily
  // backups back. The UI asks for confirmation before calling this.
  if (req.url === "/api/backup/auto/restore" && req.method === "POST") {
    const body = await readJsonBody(req, res);
    if (!body) return undefined;
    try {
      chatJobs.cancelAll();
      const result = autoBackup.restoreAutoBackup(ROOT, body.filename, { areas: BACKUP_AREAS });
      console.log(`  [api] Automatic backup restored: ${body.filename} (${result.restoredCount} file(s)).`);
      return json(res, 200, { ok: true, ...result });
    } catch (err) {
      console.error("  [api] Automatic backup restore failed:", err);
      return json(res, 400, { ok: false, error: err.message });
    }
  }

  // POST /api/backup/export — same archive, plus the live browser settings.
  if (req.url.startsWith("/api/backup/export") && req.method === "POST") {
    const body = await readJsonBody(req, res);
    if (!body) return;
    try {
      const scope = ["config", "workspace", "everything"].includes(body.scope) ? body.scope : "config";
      const uiSettings = body.uiSettings && typeof body.uiSettings === "object" ? body.uiSettings : null;
      const archive = createBackup(ROOT, { scope, uiSettings, areas: BACKUP_AREAS, modelDirs: BACKUP_MODEL_DIRS });
      console.log(`  [api] Backup exported (${scope}): ${archive.fileCount} file(s), ${formatBytes(archive.archiveBytes)}`);
      res.writeHead(200, {
        "Content-Type": "application/gzip",
        "Content-Length": archive.buffer.length,
        "Content-Disposition": `attachment; filename="${archive.filename}"`,
        "X-Backup-Files": String(archive.fileCount),
        "Cache-Control": "no-store",
      });
      return res.end(archive.buffer);
    } catch (err) {
      console.error("  [api] Backup export failed:", err);
      return json(res, 500, { ok: false, error: err.message });
    }
  }

  // GET /api/backup/export?scope=config|workspace|everything — download a .tar.gz backup
  if (req.url.startsWith("/api/backup/export") && req.method === "GET") {
    try {
      const parsed = new URL(req.url, `http://${req.headers.host || "localhost"}`);
      const requestedScope = parsed.searchParams.get("scope");
      const scope = ["config", "workspace", "everything"].includes(requestedScope) ? requestedScope : "config";
      const archive = createBackup(ROOT, { scope, areas: BACKUP_AREAS, modelDirs: BACKUP_MODEL_DIRS });
      console.log(`  [api] Backup exported (${scope}): ${archive.fileCount} file(s), ${formatBytes(archive.archiveBytes)}`);
      res.writeHead(200, {
        "Content-Type": "application/gzip",
        "Content-Length": archive.buffer.length,
        "Content-Disposition": `attachment; filename="${archive.filename}"`,
        "Cache-Control": "no-store",
      });
      return res.end(archive.buffer);
    } catch (err) {
      console.error("  [api] Backup export failed:", err);
      return json(res, 500, { ok: false, error: err.message });
    }
  }

  // POST /api/backup/import?dryRun=1 — restore a .tar.gz backup into the workspace
  if (req.url.startsWith("/api/backup/import") && req.method === "POST") {
    let tempPath = null;
    try {
      const parsed = new URL(req.url, `http://${req.headers.host || "localhost"}`);
      const dryRun = parsed.searchParams.get("dryRun") === "1";
      tempPath = path.join(os.tmpdir(), `ai-studio-restore-${Date.now()}-${Math.random().toString(36).slice(2)}.tar.gz`);
      await new Promise((resolve, reject) => {
        const out = fs.createWriteStream(tempPath);
        let bytes = 0;
        req.on("data", (chunk) => {
          bytes += chunk.length;
          if (bytes > MAX_BACKUP_BYTES) {
            req.destroy();
            out.destroy();
            reject(new Error(`Backup file is too large. Limit is ${Math.round(MAX_BACKUP_BYTES / (1024 * 1024))} MB.`));
          }
        });
        req.on("error", reject);
        req.on("aborted", () => reject(new Error("Restore cancelled")));
        out.on("error", reject);
        out.on("finish", resolve);
        req.pipe(out);
      });
      const result = restoreBackup(ROOT, fs.readFileSync(tempPath), { dryRun, areas: BACKUP_AREAS });
      console.log(`  [api] Backup ${dryRun ? "inspected" : "restored"}: ${result.restoredCount} file(s)${dryRun ? "" : " written"}`);
      return json(res, 200, result);
    } catch (err) {
      console.error("  [api] Backup restore failed:", err);
      return json(res, /too large/i.test(err.message) ? 413 : 400, { ok: false, error: err.message });
    } finally {
      if (tempPath) { try { fs.unlinkSync(tempPath); } catch (_) {} }
    }
  }

  // GET/POST /api/plugins — plugin registry
  if (req.url === "/api/plugins" && req.method === "GET") {
    return json(res, 200, { ok: true, plugins: getPlugins(), errors: pluginErrors() });
  }
  // POST /api/plugins/scaffold — create plugins/<key>/ from the UI
  if (req.url === "/api/plugins/scaffold" && req.method === "POST") {
    const body = await readJsonBody(req, res);
    if (!body) return;
    try {
      const created = pluginStore.scaffoldPlugin(EXTERNAL_PLUGINS_DIR, {
        key: body.key || body.label,
        label: body.label,
        description: body.description,
      });
      pushServerLog(`Plugin scaffolded: plugins/${created.folder}`, "plugin");
      return json(res, 200, { ok: true, created, plugins: getPlugins(), errors: pluginErrors() });
    } catch (err) {
      return json(res, 400, { ok: false, error: err.message });
    }
  }
  if (req.url === "/api/plugins" && req.method === "POST") {
    const body = await readJsonBody(req, res);
    if (!body) return;
    const payload = body.plugins || body;
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
      return json(res, 400, { ok: false, error: "plugins must be an object keyed by plugin name." });
    }
    const ok = savePlugins(payload);
    return json(res, ok ? 200 : 500, { ok, plugins: getPlugins() });
  }

  // POST /api/plugins/:key/run — run an external plugin's script
  const pluginRunMatch = req.url.match(/^\/api\/plugins\/([A-Za-z0-9-]+)\/run$/);
  if (pluginRunMatch && req.method === "POST") {
    const body = await readJsonBody(req, res);
    if (!body) return;
    try {
      const result = await runExternalPlugin(pluginRunMatch[1], body);
      return json(res, 200, result);
    } catch (err) {
      return json(res, 400, { ok: false, error: err.message || String(err) });
    }
  }

  // GET/POST /api/video/config — video provider settings
  if (req.url === "/api/video/config" && req.method === "GET") {
    const cfg = loadVideoConfig();
    // Never echo the full API key over the network (the studio is LAN-accessible).
    const masked = { ...cfg, apiKey: "", apiKeySet: Boolean(cfg.apiKey), apiKeyHint: cfg.apiKey ? `••••${String(cfg.apiKey).slice(-4)}` : "" };
    return json(res, 200, { ok: true, config: masked });
  }
  if (req.url === "/api/video/config" && req.method === "POST") {
    const body = await readJsonBody(req, res);
    if (!body) return;
    const current = loadVideoConfig();
    const next = {
      provider: body.provider || current.provider,
      // Only replace the key when a non-empty one is submitted (blank = keep existing).
      apiKey: typeof body.apiKey === "string" && body.apiKey ? body.apiKey : current.apiKey,
      baseUrl: typeof body.baseUrl === "string" && body.baseUrl ? body.baseUrl : current.baseUrl,
      model: typeof body.model === "string" && body.model ? body.model : current.model,
      resolution: typeof body.resolution === "string" && body.resolution ? body.resolution : current.resolution,
      duration: body.duration ? Number(body.duration) : current.duration,
      ratio: typeof body.ratio === "string" && body.ratio ? body.ratio : current.ratio,
      localMode: LOOP_MODES.includes(body.localMode) ? body.localMode : current.localMode,
      localSmooth: body.localSmooth !== undefined ? Math.max(0, Math.min(3, Number(body.localSmooth) || 0)) : current.localSmooth,
      localFade: body.localFade !== undefined ? Math.max(1, Math.min(12, Number(body.localFade) || 4)) : current.localFade,
    };
    writeJsonFileSafe(VIDEO_CONFIG_PATH, next);
    return json(res, 200, { ok: true, config: next });
  }

  // POST /api/video/generate — start a video generation task
  if (req.url === "/api/video/generate" && req.method === "POST") {
    const body = await readJsonBody(req, res);
    if (!body) return;
    try {
      const config = loadVideoConfig();
      // Per-request overrides so the UI's current form values win over saved config.
      const effective = {
        ...config,
        provider: body.provider || config.provider,
        model: body.model || config.model,
        resolution: body.resolution || config.resolution,
        duration: body.duration ? Number(body.duration) : config.duration,
        ratio: body.ratio || config.ratio,
        baseUrl: body.baseUrl || config.baseUrl,
        frames: body.frames ? Number(body.frames) : config.frames,
        fps: body.fps ? Number(body.fps) : config.fps,
        width: body.width ? Number(body.width) : config.width,
        height: body.height ? Number(body.height) : config.height,
        steps: body.steps ? Number(body.steps) : config.steps,
        seed: body.seed !== undefined && body.seed !== null && body.seed !== "" ? Number(body.seed) : config.seed,
        negativePrompt: body.negativePrompt ?? config.negativePrompt,
        cfg: body.cfg ? Number(body.cfg) : config.cfg,
        localMode: LOOP_MODES.includes(body.localMode) ? body.localMode : config.localMode,
        localSmooth: body.localSmooth !== undefined ? Math.max(0, Math.min(3, Number(body.localSmooth) || 0)) : config.localSmooth,
        localFade: body.localFade !== undefined ? Math.max(1, Math.min(12, Number(body.localFade) || 4)) : config.localFade,
        soundtrack: body.soundtrack || null,
      };
      // "local-model" means a real text-to-video model (Wan, LTX, CogVideoX…).
      if (String(effective.provider) === "local-model") {
        const task = await startLocalModelVideoTask({
          prompt: body.prompt || "",
          modelId: body.modelId || body.model,
          seconds: Number(body.duration) || config.duration || 5,
          ratio: effective.ratio,
          fps: body.fps ? Number(body.fps) : undefined,
          soundtrack: body.soundtrack || null,
          negativePrompt: effective.negativePrompt,
          seed: effective.seed,
          lowVram: body.lowVram === true,
          image: body.image || "",
        });
        return json(res, 200, { ok: true, task });
      }
      const task = await startVideoTask({ prompt: body.prompt || "", config: effective });
      return json(res, 200, { ok: true, task });
    } catch (err) {
      return json(res, 500, { ok: false, error: err.message || String(err) });
    }
  }

  // ── Real local video models, sound design, CLI agents, system actions ───────

  // GET /api/video/catalog — every model with its hardware fit and backend state
  if (req.url === "/api/video/catalog" && req.method === "GET") {
    try {
      return json(res, 200, { ok: true, ...videoCatalogPayload() });
    } catch (err) {
      return json(res, 500, { ok: false, error: err.message || String(err) });
    }
  }

  // GET/POST /api/video/backend/install — one-click torch + diffusers venv.
  // Declared before the /api/video/backend prefix check below, which would
  // otherwise answer GET /api/video/backend/install with the plain probe.
  if (req.url === "/api/video/backend/install" && req.method === "GET") {
    return json(res, 200, { ok: true, install: videoBackendInstallState() });
  }
  if (req.url === "/api/video/backend/install" && req.method === "POST") {
    try {
      const install = await startVideoBackendInstall();
      return json(res, 200, { ok: true, install });
    } catch (err) {
      return json(res, 400, { ok: false, error: err.message || String(err) });
    }
  }
  if (req.url === "/api/video/backend/install/cancel" && req.method === "POST") {
    return json(res, 200, { ok: true, install: cancelVideoBackendInstall() });
  }

  // GET /api/video/backend[?refresh=1] — torch/diffusers/GPU capabilities
  if (req.url.startsWith("/api/video/backend") && req.method === "GET") {
    const refresh = /[?&]refresh=1/.test(req.url);
    const backend = await probeVideoBackend({ refresh });
    return json(res, 200, { ok: true, backend, ffmpeg: findFfmpeg({ refresh }), hardware: videoHardware() });
  }

  // POST /api/video/models/download — fetch one local video model from Hugging Face
  if (req.url === "/api/video/models/download" && req.method === "POST") {
    const body = await readJsonBody(req, res);
    if (!body) return;
    try {
      const state = await startVideoModelDownload(String(body.id || body.modelId || ""));
      return json(res, 200, { ok: true, download: state });
    } catch (err) {
      return json(res, 400, { ok: false, error: err.message || String(err) });
    }
  }

  // GET /api/video/models/downloads — progress of every model download
  if (req.url === "/api/video/models/downloads" && req.method === "GET") {
    return json(res, 200, { ok: true, downloads: [...VIDEO_MODEL_DOWNLOADS.values()] });
  }

  // POST /api/video/models/download/cancel — stop a download (partials removed)
  if ((req.url === "/api/video/models/download/cancel" || req.url === "/api/video/models/cancel") && req.method === "POST") {
    const body = await readJsonBody(req, res);
    if (!body) return;
    const download = cancelVideoModelDownload(String(body.id || body.modelId || ""));
    if (!download) return json(res, 404, { ok: false, error: "No download is known for that model." });
    return json(res, 200, { ok: true, download });
  }

  // POST /api/video/render — encode a folder of PNG frames (+ audio) into an MP4
  if (req.url === "/api/video/render" && req.method === "POST") {
    const body = await readJsonBody(req, res);
    if (!body) return;
    try {
      const framesDir = path.join(VIDEOS_DIR, path.basename(String(body.framesDir || "")));
      if (!body.framesDir || !pathInside(framesDir, VIDEOS_DIR) || !fs.existsSync(framesDir)) {
        return json(res, 400, { ok: false, error: "framesDir must be a folder inside app/videos." });
      }
      const id = `render_${Date.now()}`;
      const out = path.join(VIDEOS_DIR, `${id}.mp4`);
      let audio = null;
      if (body.audio && body.audio.mode && body.audio.mode !== "none") audio = await prepareVideoAudio(body.audio, Number(body.seconds) || 5, id);
      await encodeFramesToMp4({ framesDir, fps: Number(body.fps) || 16, outPath: out, audioPath: audio?.path, seconds: body.seconds });
      const meta = {
        id,
        provider: "frames",
        model: "PNG sequence",
        prompt: String(body.prompt || ""),
        createdAt: new Date().toISOString(),
        video: `${id}.mp4`,
        url: `/videos/${id}.mp4`,
        outputKind: "mp4",
        audio: audio ? { url: audio.url || null, label: audio.label, mode: audio.mode } : null,
      };
      writeJsonFileSafe(path.join(VIDEOS_DIR, `${id}.json`), meta);
      return json(res, 200, { ok: true, video: meta });
    } catch (err) {
      return json(res, 500, { ok: false, error: err.message || String(err) });
    }
  }

  // POST /api/video/motion — draw a video frame by frame, no model and no GPU
  if (req.url === "/api/video/motion" && req.method === "POST") {
    const body = await readJsonBody(req, res);
    if (!body) return;
    try {
      const task = await startMotionVideoTask({
        prompt: String(body.prompt || ""),
        seconds: Number(body.seconds) || 4,
        fps: Number(body.fps) || 24,
        ratio: body.ratio || "16:9",
        width: body.width ? Number(body.width) : undefined,
        height: body.height ? Number(body.height) : undefined,
        seed: body.seed,
        speed: body.speed,
        soundtrack: body.soundtrack || null,
      });
      return json(res, 200, { ok: true, task });
    } catch (err) {
      return json(res, 400, { ok: false, error: err.message || String(err) });
    }
  }

  // GET /api/video/motion/preview?prompt=…&ratio=…&seed=… — one still frame as PNG
  if (req.url.startsWith("/api/video/motion/preview") && req.method === "GET") {
    try {
      const params = new URL(req.url, "http://127.0.0.1").searchParams;
      const dims = motionDimensions(params.get("ratio") || "16:9");
      const plan = motionRender.planMotion({
        prompt: params.get("prompt") || "",
        seconds: 2,
        fps: 12,
        width: params.get("width") ? Number(params.get("width")) : dims.width,
        height: params.get("height") ? Number(params.get("height")) : dims.height,
        seed: params.get("seed") || 7,
        speed: params.get("speed") || 1,
      });
      const png = motionRender.renderStill(plan, Number(params.get("at")) || 0.45);
      res.writeHead(200, {
        "Content-Type": "image/png",
        "Content-Length": png.length,
        "Cache-Control": "no-store",
        "X-Motion-Scene": plan.sceneId,
      });
      res.end(png);
      return;
    } catch (err) {
      return json(res, 400, { ok: false, error: err.message || String(err) });
    }
  }

  // GET /api/video/motion — the scenes the offline renderer knows how to draw
  if (req.url === "/api/video/motion" && req.method === "GET") {
    return json(res, 200, { ok: true, scenes: motionRender.listScenes(), ffmpeg: findFfmpeg() });
  }

  // POST /api/video/soundtrack — render a music bed without generating a video
  if (req.url === "/api/video/soundtrack" && req.method === "POST") {
    const body = await readJsonBody(req, res);
    if (!body) return;
    try {
      const style = videoRender.findSoundtrackStyle(body.style) ? body.style : "cinematic";
      const rendered = videoRender.synthesizeSoundtrack({
        seconds: Math.max(0.5, Math.min(300, Number(body.seconds) || 5)),
        style,
        seed: Number(body.seed) || 7,
      });
      const file = `soundtrack_${style}_${Date.now()}.wav`;
      fs.writeFileSync(path.join(VIDEOS_DIR, file), rendered.buffer);
      return json(res, 200, {
        ok: true,
        audio: { file, url: `/videos/${file}`, style: rendered.style, bpm: rendered.bpm, seconds: rendered.seconds, bytes: rendered.buffer.length },
      });
    } catch (err) {
      return json(res, 500, { ok: false, error: err.message || String(err) });
    }
  }

  // GET /api/sound/effects — the sound-effect bank
  if (req.url === "/api/sound/effects" && req.method === "GET") {
    return json(res, 200, { ok: true, effects: soundDesign.listSfx() });
  }

  // POST /api/sound/design — render one effect as a WAV
  if (req.url === "/api/sound/design" && req.method === "POST") {
    const body = await readJsonBody(req, res);
    if (!body) return;
    try {
      const rendered = soundDesign.renderSfx(body.id || body.preset, {
        seconds: body.seconds,
        seed: body.seed,
        gain: body.gain,
      });
      const file = `sfx_${rendered.preset.id}_${Date.now()}.wav`;
      fs.writeFileSync(path.join(VIDEOS_DIR, file), rendered.buffer);
      return json(res, 200, {
        ok: true,
        effect: { id: rendered.preset.id, label: rendered.preset.label, file, url: `/videos/${file}`, seconds: rendered.seconds, sampleRate: rendered.sampleRate },
      });
    } catch (err) {
      return json(res, 400, { ok: false, error: err.message || String(err) });
    }
  }

  // GET /api/cli-agents — coding agents installed on this computer
  if (req.url === "/api/cli-agents" && req.method === "GET") {
    try {
      return json(res, 200, { ok: true, ...listCliAgents() });
    } catch (err) {
      return json(res, 500, { ok: false, error: err.message || String(err) });
    }
  }

  // POST /api/cli-agents/:id/install — install one, output in the Agents console
  const cliInstallMatch = req.url.match(/^\/api\/cli-agents\/([a-z0-9-]+)\/install$/);
  if (cliInstallMatch && req.method === "POST") {
    try {
      const task = await installCliAgentTask(cliInstallMatch[1]);
      return json(res, 200, { ok: true, task });
    } catch (err) {
      return json(res, 400, { ok: false, error: err.message || String(err) });
    }
  }

  // POST /api/cli-agents/:id/terminal — open a terminal session running the agent
  const cliTerminalMatch = req.url.match(/^\/api\/cli-agents\/([a-z0-9-]+)\/terminal$/);
  if (cliTerminalMatch && req.method === "POST") {
    const body = await readJsonBody(req, res);
    if (!body) return;
    try {
      const agent = listCliAgents().agents.find((entry) => entry.id === cliTerminalMatch[1]);
      if (!agent) return json(res, 404, { ok: false, error: "Unknown agent." });
      if (!agent.installed) return json(res, 400, { ok: false, error: `${agent.name} is not installed. Install it first (${agent.install}).` });
      const useLocal = body.useLocal !== false;
      const spec = cliAgentsLib.launchSpec(agent, {
        cwd: String(body.cwd || ROOT),
        localBaseUrl: useLocal && agentLocalServer ? agentLocalServer.baseUrl : "",
        model: useLocal && agentLocalServer ? agentLocalServer.model : "",
        prompt: body.prompt || "",
      });
      const session = cliSessionManager().start({ ...spec, label: agent.name, agentId: agent.id });
      pushServerLog(`Agent terminal opened: ${agent.name}`, "agent");
      return json(res, 200, { ok: true, session, launched: spec.display });
    } catch (err) {
      return json(res, 400, { ok: false, error: err.message || String(err) });
    }
  }

  // GET /api/cli-agents/sessions — every open agent terminal
  if (req.url === "/api/cli-agents/sessions" && req.method === "GET") {
    return json(res, 200, { ok: true, sessions: cliSessionManager().list() });
  }

  // GET /api/cli-agents/sessions/:id[?offset=N] — poll new output
  const cliSessionPoll = req.url.match(/^\/api\/cli-agents\/sessions\/([A-Za-z0-9_]+)(?:\?.*)?$/);
  if (cliSessionPoll && req.method === "GET") {
    try {
      const offsetParam = new URL(req.url, "http://localhost").searchParams.get("offset");
      const result = cliSessionManager().poll(cliSessionPoll[1], { offset: offsetParam === null ? undefined : Number(offsetParam) });
      return json(res, 200, { ok: true, ...result });
    } catch (err) {
      return json(res, 404, { ok: false, error: err.message || String(err) });
    }
  }

  // POST /api/cli-agents/sessions/:id/input — type into the agent terminal
  const cliSessionInput = req.url.match(/^\/api\/cli-agents\/sessions\/([A-Za-z0-9_]+)\/input$/);
  if (cliSessionInput && req.method === "POST") {
    const body = await readJsonBody(req, res);
    if (!body) return;
    try {
      return json(res, 200, { ok: true, ...cliSessionManager().write(cliSessionInput[1], String(body.data ?? "")) });
    } catch (err) {
      return json(res, 400, { ok: false, error: err.message || String(err) });
    }
  }

  // POST /api/cli-agents/sessions/:id/kill — stop an agent terminal
  const cliSessionKill = req.url.match(/^\/api\/cli-agents\/sessions\/([A-Za-z0-9_]+)\/(kill|close)$/);
  if (cliSessionKill && req.method === "POST") {
    const manager = cliSessionManager();
    const closed = cliSessionKill[2] === "close" ? manager.remove(cliSessionKill[1]) : manager.kill(cliSessionKill[1]);
    return json(res, closed ? 200 : 404, { ok: closed, closed: Boolean(closed) });
  }

  // GET /api/system/info — the real computer: home, shell, ffmpeg, python, disk
  if (req.url === "/api/system/info" && req.method === "GET") {
    return json(res, 200, { ok: true, ...systemInfoPayload() });
  }

  // POST /api/system/open — open a folder, the OS terminal or a URL
  if (req.url === "/api/system/open" && req.method === "POST") {
    const body = await readJsonBody(req, res);
    if (!body) return;
    try {
      const result = openSystemTarget({ target: body.target, value: body.value || body.path });
      return json(res, 200, { ok: true, ...result });
    } catch (err) {
      return json(res, 400, { ok: false, error: err.message || String(err) });
    }
  }

  // POST /api/plugins/install — clone / npm-install a plugin from the internet
  if (req.url === "/api/plugins/install" && req.method === "POST") {
    const body = await readJsonBody(req, res);
    if (!body) return;
    const plan = pluginRuntime.planPluginInstall(body.source || body.url || "", { pluginsDir: EXTERNAL_PLUGINS_DIR });
    if (!plan.ok) return json(res, 400, { ok: false, error: plan.error, plan });
    try {
      for (const step of plan.steps) {
        const result = await runChildProcess(step.command, step.args, { cwd: step.cwd, timeoutMs: 300000 });
        if (!result.ok) {
          return json(res, 500, { ok: false, error: `${step.command} failed: ${(result.stderr || result.stdout).slice(-600)}`, plan });
        }
      }
      const plugins = getPlugins();
      pushServerLog(`Plugin installed from ${plan.source.kind}: ${plan.source.source}`, "plugin");
      return json(res, 200, { ok: true, plan, plugins, errors: pluginErrors() });
    } catch (err) {
      return json(res, 500, { ok: false, error: err.message || String(err), plan });
    }
  }

  // POST /api/plugins/:key/actions/:action/run — run one declared plugin action
  const pluginActionMatch = req.url.match(/^\/api\/plugins\/([A-Za-z0-9-]+)\/actions\/([A-Za-z0-9-]+)\/run$/);
  if (pluginActionMatch && req.method === "POST") {
    const body = await readJsonBody(req, res);
    if (!body) return;
    try {
      const plugins = getPlugins();
      const plugin = plugins[pluginActionMatch[1]];
      if (!plugin) return json(res, 404, { ok: false, error: "Unknown plugin." });
      if (plugin.enabled === false) return json(res, 400, { ok: false, error: `${plugin.label} is disabled. Enable it in the Plugins tab first.` });
      const dir = path.join(EXTERNAL_PLUGINS_DIR, plugin.folder || pluginActionMatch[1]);
      const manifestPath = path.join(dir, "plugin.json");
      let manifest = {};
      try { manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8")); } catch (_) { manifest = {}; }
      const action = (plugin.actions || []).find((entry) => entry.id === pluginActionMatch[2]) || { id: pluginActionMatch[2] };
      const result = await pluginRuntime.runPluginAction({ dir, manifest, action, payload: body.payload || body });
      return json(res, 200, { ok: result.ok, ...result });
    } catch (err) {
      return json(res, 400, { ok: false, error: err.message || String(err) });
    }
  }

  // ── Music studio ──
  if (req.url === "/api/music" && req.method === "GET") {
    return json(res, 200, {
      ok: true,
      tracks: listMusicTracks(),
      styles: Object.fromEntries(Object.entries(audioEngine.STYLES).map(([id, style]) => [id, style.label])),
      scales: Object.keys(audioEngine.SCALES),
      keys: Object.keys(audioEngine.KEYS),
    });
  }
  if (req.url === "/api/music/generate" && req.method === "POST") {
    const body = await readJsonBody(req, res);
    if (!body) return;
    try {
      const track = musicLibrary.createMusicTrack(MUSIC_DIR, body);
      pushServerLog(`Music generated: ${track.style} ${track.key} ${track.scale} (${track.durationSeconds}s)`, "audio");
      return json(res, 200, { ok: true, track: musicTrackFromMeta(track), tracks: listMusicTracks() });
    } catch (err) {
      return json(res, 500, { ok: false, error: err.message || String(err) });
    }
  }
  if (req.url.startsWith("/api/music/midi") && req.method === "GET") {
    const id = new URL(req.url, "http://localhost").searchParams.get("id");
    try {
      const { meta } = readMusicTrack(id);
      // v1 metadata stored only {bar, degree}; rebuild the chord tones from the
      // key and scale so old tracks export a usable MIDI file too.
      const scaleName = String(meta.scale || "minor");
      const scale = audioEngine.SCALES[scaleName] || audioEngine.SCALES.minor;
      const keyOffset = audioEngine.KEYS[String(meta.key || "a").toLowerCase()] ?? 9;
      const rootMidi = 48 + keyOffset;
      const chords = (Array.isArray(meta.chords) ? meta.chords : []).map((chord) => {
        if (Array.isArray(chord.notes) && chord.notes.length) return chord;
        const degree = Number(chord.degree) || 0;
        return {
          ...chord,
          notes: [0, 2, 4].map((step) => audioEngine.midiToName(audioEngine.degreeToMidi(rootMidi, scale, degree + step))),
        };
      });
      const midi = midiEngine.chordsToMidi({
        chords,
        tempo: meta.tempo,
        bars: meta.bars,
        title: `${meta.style || "track"} ${meta.key || ""} ${meta.scale || ""}`.trim(),
      });
      res.writeHead(200, {
        "Content-Type": "audio/midi",
        "Content-Length": midi.length,
        "Content-Disposition": `attachment; filename="${meta.id}.mid"`,
        "Cache-Control": "no-cache",
      });
      res.end(midi);
      return;
    } catch (err) {
      return json(res, 404, { ok: false, error: err.message || String(err) });
    }
  }
  if (req.url === "/api/music/process" && req.method === "POST") {
    const body = await readJsonBody(req, res);
    if (!body) return;
    try {
      const track = musicLibrary.processSavedTrack(MUSIC_DIR, body);
      return json(res, 200, { ok: true, track: musicTrackFromMeta(track), tracks: listMusicTracks() });
    } catch (err) {
      return json(res, 400, { ok: false, error: err.message || String(err) });
    }
  }
  if (req.url.startsWith("/api/music/delete") && req.method === "POST") {
    const body = await readJsonBody(req, res);
    if (!body) return;
    try {
      const { meta, audioPath } = readMusicTrack(body.id);
      for (const target of [audioPath, path.join(MUSIC_DIR, `${meta.id}.json`)]) {
        if (pathInside(target, MUSIC_DIR) && fs.existsSync(target)) fs.unlinkSync(target);
      }
      return json(res, 200, { ok: true, tracks: listMusicTracks() });
    } catch (err) {
      return json(res, 404, { ok: false, error: err.message || String(err) });
    }
  }
  if (req.url.startsWith("/music/") && req.method === "GET") {
    const filename = path.basename(decodeURIComponent(req.url.replace(/^\/music\//, "").split("?")[0] || ""));
    const filePath = path.join(MUSIC_DIR, filename);
    if (!filename || !pathInside(filePath, MUSIC_DIR) || !fs.existsSync(filePath)) {
      return json(res, 404, { ok: false, error: "Track not found" });
    }
    const stat = fs.statSync(filePath);
    res.writeHead(200, {
      "Content-Type": MIME[path.extname(filePath).toLowerCase()] || "audio/wav",
      "Content-Length": stat.size,
      "Cache-Control": "no-cache",
    });
    fs.createReadStream(filePath).pipe(res);
    return;
  }

  // GET /api/video/tasks — live task states
  if (req.url === "/api/video/tasks" && req.method === "GET") {
    return json(res, 200, { ok: true, tasks: [...VIDEO_TASKS.values()] });
  }

  // GET /api/activity — every long job in one list, plus the last results.
  // The top bar polls this from any screen; a job that was running and is now
  // done, failed or gone appears once in `recent`.
  if (req.url === "/api/activity" && req.method === "GET") {
    const items = activityLib.collectActivity({
      download: downloadState,
      batch: getParallelBatchProgress(),
      backend: backendInstaller.snapshot(),
      videoBackend: videoBackendInstallState(),
      videoTasks: [...VIDEO_TASKS.values()],
      videoModels: [...VIDEO_MODEL_DOWNLOADS.values()],
      migration: migrationJob,
    });
    return json(res, 200, { ok: true, ...activityTracker.update(items) });
  }

  // GET /api/video/history — saved videos
  if (req.url === "/api/video/history" && req.method === "GET") {
    return json(res, 200, { ok: true, videos: listVideoHistory() });
  }

  // POST /api/video/delete — remove a saved video
  if (req.url === "/api/video/delete" && req.method === "POST") {
    const body = await readJsonBody(req, res);
    if (!body) return;
    const ok = deleteVideo(body.id);
    return json(res, ok ? 200 : 404, { ok, videos: listVideoHistory() });
  }

  // ---- Coach Studio ---------------------------------------------------------

  // GET /api/coach — the whole coaching state: profile, plan, check-ins,
  // habits, memory, skills, MCP servers, live stats and insights.
  // ---- Studio orchestrator: models, setup, migration, Jarvis -----------------

  if (req.url === "/api/orchestrator/state" && req.method === "GET") {
    return json(res, 200, { ok: true, ...getOrchestrator().state() });
  }

  if (req.url === "/api/orchestrator/auto" && req.method === "POST") {
    const body = await readJsonBody(req, res);
    if (!body) return;
    if (!orchestratorLib.can(getOrchestrator().permissions(), "models.auto")) {
      return json(res, 403, { ok: false, error: "The models.auto permission is not granted.", code: "PERMISSION_DENIED" });
    }
    try {
      const result = await getOrchestrator().auto(String(body.task || "agent"), { force: body.force === true });
      return json(res, 200, { ok: true, result });
    } catch (err) {
      return json(res, 400, { ok: false, error: err.message || String(err) });
    }
  }

  if (req.url === "/api/orchestrator/load" && req.method === "POST") {
    const body = await readJsonBody(req, res);
    if (!body) return;
    if (!orchestratorLib.can(getOrchestrator().permissions(), "models.load")) {
      return json(res, 403, { ok: false, error: "The models.load permission is not granted.", code: "PERMISSION_DENIED" });
    }
    try {
      const result = await getOrchestrator().load(String(body.model || ""), body.kind ? String(body.kind) : "");
      return json(res, 200, { ok: true, result });
    } catch (err) {
      return json(res, 400, { ok: false, error: err.message || String(err) });
    }
  }

  if (req.url === "/api/orchestrator/unload" && req.method === "POST") {
    const body = await readJsonBody(req, res);
    if (!body) return;
    if (!orchestratorLib.can(getOrchestrator().permissions(), "models.unload")) {
      return json(res, 403, { ok: false, error: "The models.unload permission is not granted.", code: "PERMISSION_DENIED" });
    }
    try {
      const kind = String(body.kind || "text").toLowerCase();
      if (kind === "all") {
        if (llmReady) await getOrchestrator().unload("text");
        if ((backendReady && backendProc) || (openvinoReady && openvinoProc)) await getOrchestrator().unload("image");
        return json(res, 200, { ok: true, result: { unloaded: true, kind: "all" } });
      }
      return json(res, 200, { ok: true, result: await getOrchestrator().unload(kind) });
    } catch (err) {
      return json(res, 400, { ok: false, error: err.message || String(err) });
    }
  }

  if (req.url === "/api/orchestrator/permissions" && req.method === "GET") {
    const current = getOrchestrator().permissions();
    return json(res, 200, { ok: true, permissions: current, capabilities: orchestratorLib.describePermissions(current) });
  }
  if (req.url === "/api/orchestrator/permissions" && req.method === "POST") {
    const body = await readJsonBody(req, res);
    if (!body) return;
    const mode = body.mode === "merge" ? "merge" : "replace";
    const next = getOrchestrator().setPermissions(body.permissions ?? body, mode);
    return json(res, 200, { ok: true, permissions: next.permissions, capabilities: next.capabilities });
  }

  if (req.url === "/api/setup/wizard" && req.method === "GET") {
    return json(res, 200, setupWizardPayload());
  }

  if (req.url === "/api/setup/wizard/complete" && req.method === "POST") {
    const body = await readJsonBody(req, res);
    if (!body) return;
    const state = writeSetupState({
      completed: body.completed !== false,
      completedAt: new Date().toISOString(),
      lastStep: String(body.step || "done"),
    });
    return json(res, 200, { ok: true, setup: state });
  }

  if (req.url === "/api/setup/wizard/reset" && req.method === "POST") {
    return json(res, 200, { ok: true, setup: writeSetupState({ completed: false, completedAt: null }) });
  }

  if (req.url === "/api/setup/wizard/download" && req.method === "POST") {
    const body = await readJsonBody(req, res);
    if (!body) return;
    if (downloadState.active) return json(res, 409, { ok: false, error: "Another download is already running." });
    const suggestions = orchestratorLib.suggestedModels(studioHardware(), listStudioModels().map((model) => model.filename));
    const wanted = suggestions.find((entry) => entry.id === String(body.id || ""));
    if (!wanted) return json(res, 404, { ok: false, error: "Unknown suggested model." });
    try {
      startModelDownload(wanted.url, wanted.filename, wanted.kind === "text" ? LLM_MODELS : MODELS, wanted.kind);
      if (!downloadState.active && downloadState.error) throw new Error(downloadState.error);
      return json(res, 200, { ok: true, message: `Download started: ${wanted.filename}`, model: wanted });
    } catch (err) {
      return json(res, 400, { ok: false, error: err.message || String(err) });
    }
  }

  // ── Setup: the curated model shelf, API keys, language ────────────────────
  if (req.url.startsWith("/api/setup/catalog") && req.method === "GET") {
    const parsed = new URL(req.url, `http://${req.headers.host || "localhost"}`);
    const prefs = readStudioPrefs();
    const language = parsed.searchParams.get("language") || prefs.language;
    return json(res, 200, { ok: true, ...modelSuggestions.catalogForHardware(studioHardware(), { language }) });
  }

  if (req.url === "/api/setup/download-all" && req.method === "POST") {
    const body = await readJsonBody(req, res);
    if (!body) return;
    let ids = Array.isArray(body.ids) ? body.ids : [];
    if (ids.length === 0) {
      const prefs = readStudioPrefs();
      ids = modelSuggestions.catalogForHardware(studioHardware(), { language: prefs.language }).recommended.map((entry) => entry.id);
    }
    const results = ids.map((id) => queueSetupDownload({ id }));
    return json(res, 202, {
      ok: true,
      queued: results.filter((entry) => entry.queued).length,
      results,
      message: `${results.filter((entry) => entry.queued).length} download(s) queued. The Model Manager shows progress.`,
    });
  }

  if (req.url === "/api/setup/api-keys" && req.method === "GET") {
    return json(res, 200, { ok: true, keys: publicApiKeys() });
  }

  if (req.url === "/api/setup/api-keys" && req.method === "POST") {
    const body = await readJsonBody(req, res);
    if (!body) return;
    const incoming = body.keys && typeof body.keys === "object" ? body.keys : body;
    const allowed = ["openai", "anthropic", "google", "openrouter", "groq", "mistral"];
    const current = readApiKeys();
    for (const name of allowed) {
      if (!(name in incoming)) continue;
      const value = String(incoming[name] || "").trim();
      if (value) current[name] = value;
      else delete current[name];
    }
    writeJsonFile(API_KEYS_PATH, current);
    applyApiKeysToEnv();
    return json(res, 200, { ok: true, keys: publicApiKeys() });
  }

  if (req.url === "/api/setup/language" && req.method === "POST") {
    const body = await readJsonBody(req, res);
    if (!body) return;
    const language = String(body.language || "en").toLowerCase();
    if (!modelSuggestions.LAUNCH_LANGUAGES.some((entry) => entry.id === language)) {
      return json(res, 400, { ok: false, error: "Unsupported language." });
    }
    writeStudioPrefs({ language });
    return json(res, 200, { ok: true, language, catalog: modelSuggestions.catalogForHardware(studioHardware(), { language }) });
  }

  // ── Agent studio: memory, skills, connectors, remote control ──────────────
  if (req.url.startsWith("/api/studio/")) {
    const parsed = new URL(req.url, `http://${req.headers.host || "localhost"}`);
    const pathname = parsed.pathname;

    if (pathname === "/api/studio/overview" && req.method === "GET") {
      const prefs = readStudioPrefs();
      let telegram = studioTelegramBot ? studioTelegramBot.status() : { running: false, received: 0, answered: 0, rejected: 0, lastError: "", allowedChats: prefs.telegram.allowedChatIds.length };
      if (prefs.telegram.enabled && prefs.telegram.botToken && prefs.telegram.allowedChatIds.length && !studioTelegramBot) {
        const bot = ensureTelegramBot();
        if (bot) { bot.start(); telegram = bot.status(); }
      }
      const skills = getStudioSkills();
      return json(res, 200, {
        ok: true,
        prefs: publicPrefs(),
        memory: agentMemory.stats(AGENT_MEMORY_PATH),
        skills: { count: skills.length, items: skillLib.summariseSkills(skills) },
        connectors: readConnectors().map((entry) => connectorLib.connectorSummary(entry)),
        connectorTypes: connectorLib.CONNECTOR_TYPES,
        telegram,
        apiKeys: publicApiKeys(),
        cluster: {
          nodes: readClusterNodes(),
          health: Object.fromEntries([...clusterHealth.entries()]),
          summary: gpuCluster.clusterSummary(readClusterNodes(), Object.fromEntries([...clusterHealth.entries()])),
        },
        desktop: desktopControl.detectTools(),
        devices: devicesLib.listDevices(readDevices()),
        autonomy: { defaults: { maxSteps: autonomyLib.DEFAULT_MAX_STEPS, maxMinutes: autonomyLib.DEFAULT_MAX_MINUTES } },
      });
    }

    if (pathname === "/api/studio/memory" && req.method === "GET") {
      const query = parsed.searchParams.get("query") || "";
      const limit = Number(parsed.searchParams.get("limit")) || 50;
      return json(res, 200, {
        ok: true,
        notes: query ? agentMemory.searchNotes(AGENT_MEMORY_PATH, query, { limit }) : agentMemory.listNotes(AGENT_MEMORY_PATH, { limit }),
        stats: agentMemory.stats(AGENT_MEMORY_PATH),
      });
    }

    if (pathname === "/api/studio/memory" && req.method === "POST") {
      const body = await readJsonBody(req, res);
      if (!body) return;
      try {
        const note = agentMemory.addNote(AGENT_MEMORY_PATH, body);
        return json(res, 200, { ok: true, note, stats: agentMemory.stats(AGENT_MEMORY_PATH) });
      } catch (err) {
        return json(res, 400, { ok: false, error: err.message || String(err) });
      }
    }

    if (pathname.startsWith("/api/studio/memory/") && req.method === "DELETE") {
      const id = decodeURIComponent(pathname.slice("/api/studio/memory/".length));
      return json(res, 200, { ok: agentMemory.deleteNote(AGENT_MEMORY_PATH, id), stats: agentMemory.stats(AGENT_MEMORY_PATH) });
    }

    if (pathname === "/api/studio/skills" && req.method === "GET") {
      const query = parsed.searchParams.get("query") || "";
      const skills = getStudioSkills();
      const items = query ? skillLib.matchSkills(skills, query) : skillLib.summariseSkills(skills);
      return json(res, 200, { ok: true, query, skills: items });
    }

    if (pathname.startsWith("/api/studio/skills/") && req.method === "GET") {
      const slug = decodeURIComponent(pathname.slice("/api/studio/skills/".length));
      const skill = skillLib.findSkill(getStudioSkills(), slug);
      return skill ? json(res, 200, { ok: true, skill }) : json(res, 404, { ok: false, error: "Unknown skill." });
    }

    if (pathname === "/api/studio/connectors" && req.method === "GET") {
      return json(res, 200, {
        ok: true,
        connectors: readConnectors().map((entry) => connectorLib.connectorSummary(entry)),
        types: connectorLib.CONNECTOR_TYPES,
      });
    }

    if (pathname === "/api/studio/connectors" && req.method === "POST") {
      const body = await readJsonBody(req, res);
      if (!body) return;
      const type = String(body.type || "").toLowerCase();
      const check = connectorLib.validateConnector(type, body.config || {});
      if (!check.ok) return json(res, 400, { ok: false, error: check.error });
      const list = readConnectors();
      const existing = body.id ? list.find((entry) => entry.id === body.id) : null;
      const connector = {
        id: existing ? existing.id : newConnectorId(),
        type,
        name: String(body.name || check.type.label).slice(0, 60),
        config: { ...(existing?.config || {}), ...(body.config || {}) },
        createdAt: existing?.createdAt || new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      const next = existing ? list.map((entry) => (entry.id === connector.id ? connector : entry)) : [...list, connector];
      writeConnectors(next);
      return json(res, 200, { ok: true, connector: connectorLib.connectorSummary(connector), connectors: next.map((entry) => connectorLib.connectorSummary(entry)) });
    }

    if (pathname.startsWith("/api/studio/connectors/") && req.method === "DELETE") {
      const id = decodeURIComponent(pathname.slice("/api/studio/connectors/".length));
      const next = readConnectors().filter((entry) => entry.id !== id);
      writeConnectors(next);
      return json(res, 200, { ok: true, connectors: next.map((entry) => connectorLib.connectorSummary(entry)) });
    }

    if (pathname.startsWith("/api/studio/connectors/") && pathname.endsWith("/run") && req.method === "POST") {
      const id = decodeURIComponent(pathname.slice("/api/studio/connectors/".length, -4).replace(/\/$/, ""));
      const body = await readJsonBody(req, res);
      if (!body) return;
      const connector = readConnectors().find((entry) => entry.id === id);
      if (!connector) return json(res, 404, { ok: false, error: "Unknown connector." });
      try {
        const result = await connectorLib.executeConnector(connector, body.action || "send", body.payload || body, {});
        return json(res, 200, { ok: true, result });
      } catch (err) {
        return json(res, 400, { ok: false, error: err.message || String(err) });
      }
    }

    if (pathname === "/api/studio/telegram/status" && req.method === "GET") {
      const prefs = readStudioPrefs();
      if (prefs.telegram.enabled && prefs.telegram.botToken && prefs.telegram.allowedChatIds.length && !studioTelegramBot) {
        const bot = ensureTelegramBot();
        if (bot) bot.start();
      }
      return json(res, 200, {
        ok: true,
        configured: Boolean(prefs.telegram.botToken && prefs.telegram.allowedChatIds.length),
        enabled: prefs.telegram.enabled,
        allowedChatIds: prefs.telegram.allowedChatIds,
        state: studioTelegramBot ? studioTelegramBot.status() : { running: false, received: 0, answered: 0, rejected: 0, lastError: "" },
      });
    }

    if (pathname === "/api/studio/telegram/start" && req.method === "POST") {
      const body = await readJsonBody(req, res);
      if (!body) return;
      const token = String(body.botToken || "").trim() || readStudioPrefs().telegram.botToken;
      const allowedChatIds = (Array.isArray(body.allowedChatIds) ? body.allowedChatIds : String(body.allowedChatIds || "").split(/[,\s]+/))
        .map(String).map((entry) => entry.trim()).filter(Boolean);
      if (!token) return json(res, 400, { ok: false, error: "Paste the bot token from @BotFather first." });
      if (!allowedChatIds.length) return json(res, 400, { ok: false, error: "Add at least one chat id — otherwise the bot answers nobody." });
      writeStudioPrefs({ telegram: { enabled: true, botToken: token, allowedChatIds } });
      const bot = ensureTelegramBot({ restart: true });
      if (!bot) return json(res, 400, { ok: false, error: "The bot could not start." });
      bot.start({ onError: (err) => console.log(`  [telegram] ${err.message || err}`) });
      return json(res, 200, { ok: true, state: bot.status(), hint: "Send /start to the bot from an allowed chat." });
    }

    if (pathname === "/api/studio/telegram/stop" && req.method === "POST") {
      if (studioTelegramBot) await studioTelegramBot.stop();
      writeStudioPrefs({ telegram: { enabled: false } });
      return json(res, 200, { ok: true, state: studioTelegramBot ? studioTelegramBot.status() : { running: false } });
    }

    if (pathname === "/api/studio/telegram/test" && req.method === "POST") {
      const body = await readJsonBody(req, res);
      if (!body) return;
      const bot = ensureTelegramBot();
      if (!bot) return json(res, 400, { ok: false, error: "Configure the bot token and a chat id first." });
      try {
        await bot.send(String(body.text || "Studio remote is connected."), body.chatId || readStudioPrefs().telegram.allowedChatIds[0]);
        return json(res, 200, { ok: true });
      } catch (err) {
        return json(res, 400, { ok: false, error: err.message || String(err) });
      }
    }

    if (pathname === "/api/studio/prefs" && req.method === "GET") {
      return json(res, 200, { ok: true, prefs: publicPrefs() });
    }

    if (pathname === "/api/studio/prefs" && req.method === "POST") {
      const body = await readJsonBody(req, res);
      if (!body) return;
      const patch = {};
      if (body.language) patch.language = String(body.language).toLowerCase();
      if (body.defaultPermissions != null) patch.defaultPermissions = body.defaultPermissions === true;
      if (body.autonomy) patch.autonomy = { maxSteps: Number(body.autonomy.maxSteps) || undefined, maxMinutes: Number(body.autonomy.maxMinutes) || undefined };
      if (body.telegram && body.telegram.allowedChatIds) patch.telegram = { allowedChatIds: body.telegram.allowedChatIds.map(String) };
      writeStudioPrefs(patch);
      return json(res, 200, { ok: true, prefs: publicPrefs(), saved: true });
    }

    if (pathname === "/api/studio/devices" && req.method === "GET") {
      const lanIp = getLanIp();
      return json(res, 200, {
        ok: true,
        devices: devicesLib.listDevices(readDevices()),
        urls: [`http://${lanIp || "127.0.0.1"}:${PORT_FRONTEND}`],
        lanIp,
      });
    }

    if (pathname === "/api/studio/devices/pairing" && req.method === "POST") {
      pendingPairing = devicesLib.createPairing();
      const lanIp = getLanIp();
      return json(res, 200, {
        ok: true,
        code: pendingPairing.code,
        expiresAt: new Date(pendingPairing.expiresAt).toISOString(),
        urls: [`http://${lanIp || "127.0.0.1"}:${PORT_FRONTEND}`],
        lanIp,
      });
    }

    if (pathname.startsWith("/api/studio/devices/") && req.method === "DELETE") {
      const id = decodeURIComponent(pathname.slice("/api/studio/devices/".length));
      writeDevices(readDevices().filter((device) => device.id !== id));
      return json(res, 200, { ok: true, devices: devicesLib.listDevices(readDevices()) });
    }

    if (pathname === "/api/studio/cluster" && req.method === "GET") {
      const nodes = readClusterNodes();
      const health = Object.fromEntries(nodes.map((node) => [node.id, clusterHealth.get(node.id) || { id: node.id, online: false, models: [] }]));
      return json(res, 200, { ok: true, nodes, health, summary: gpuCluster.clusterSummary(nodes, health) });
    }

    if (pathname === "/api/studio/cluster" && req.method === "POST") {
      const body = await readJsonBody(req, res);
      if (!body) return;
      const incoming = body.node || body;
      let node;
      try {
        node = gpuCluster.normalizeNode(incoming);
      } catch (err) {
        return json(res, 400, { ok: false, error: err.message || String(err) });
      }
      const list = readClusterNodesWithSecrets();
      const existing = list.find((entry) => entry.id === node.id);
      if (existing) {
        if (!node.apiKey || node.apiKey.startsWith("••••")) node.apiKey = existing.apiKey || "";
        node.addedAt = existing.addedAt || node.addedAt;
      }
      const next = existing ? list.map((entry) => (entry.id === node.id ? node : entry)) : [...list, node];
      writeClusterNodes(next);
      const probe = await gpuCluster.probeNode(node).catch((err) => ({ id: node.id, online: false, models: [], error: err.message }));
      clusterHealth.set(node.id, probe);
      return json(res, 200, { ok: true, node: gpuCluster.maskNode(node), health: probe, nodes: readClusterNodes() });
    }

    if (pathname.startsWith("/api/studio/cluster/") && req.method === "DELETE") {
      const id = decodeURIComponent(pathname.slice("/api/studio/cluster/".length));
      writeClusterNodes(readClusterNodesWithSecrets().filter((node) => node.id !== id));
      clusterHealth.delete(id);
      return json(res, 200, { ok: true, nodes: readClusterNodes() });
    }

    if (pathname === "/api/studio/cluster/probe" && req.method === "POST") {
      const { nodes, health } = await refreshCluster();
      return json(res, 200, { ok: true, nodes, health, summary: gpuCluster.clusterSummary(nodes, health) });
    }

    if (pathname === "/api/studio/cluster/chat" && req.method === "POST") {
      const body = await readJsonBody(req, res);
      if (!body) return;
      const nodes = readClusterNodesWithSecrets();
      const chosen = body.nodeId ? nodes.find((node) => node.id === body.nodeId) : gpuCluster.rankNodes(nodes, { task: body.model, load: clusterLoad })[0];
      if (!chosen) return json(res, 404, { ok: false, error: "No GPU node configured." });
      clusterLoad[chosen.id] = (clusterLoad[chosen.id] || 0) + 1;
      try {
        const result = await gpuCluster.chatOnNode(chosen, [{ role: "user", content: String(body.prompt || body.text || "") }], { maxTokens: body.maxTokens, model: body.model });
        return json(res, 200, { ok: true, result });
      } catch (err) {
        return json(res, 502, { ok: false, error: err.message || String(err) });
      } finally {
        clusterLoad[chosen.id] = Math.max(0, (clusterLoad[chosen.id] || 1) - 1);
      }
    }

    if (pathname === "/api/studio/desktop" && req.method === "GET") {
      return json(res, 200, { ok: true, ...desktopControl.detectTools(), screenshotDir: SCREENSHOT_DIR });
    }

    if (pathname === "/api/studio/desktop/action" && req.method === "POST") {
      const body = await readJsonBody(req, res);
      if (!body) return;
      if (!orchestratorLib.can(getOrchestrator().permissions(), "shell.run")) {
        return json(res, 403, { ok: false, error: "The shell.run permission is required to control the desktop.", code: "PERMISSION_DENIED" });
      }
      try {
        return json(res, 200, { ok: true, result: await runDesktopAction(String(body.action || "screenshot"), body) });
      } catch (err) {
        return json(res, 400, { ok: false, error: err.message || String(err) });
      }
    }

    return json(res, 404, { ok: false, error: "Unknown studio endpoint." });
  }

  // ── Device pairing: phone, Mac or another PC on the same network ─────────
  if (req.url === "/api/devices/join" && req.method === "POST") {
    const body = await readJsonBody(req, res);
    if (!body) return;
    try {
      const { device, devices, pairing } = devicesLib.redeemPairing({
        pairing: pendingPairing,
        devices: readDevices(),
        code: body.code,
        name: body.name,
        platform: body.platform,
      });
      pendingPairing = pairing;
      writeDevices(devices);
      const lanIp = getLanIp();
      return json(res, 200, {
        ok: true,
        token: device.token,
        device: devicesLib.publicDevice(device),
        server: {
          name: os.hostname(),
          version: STUDIO_VERSION,
          url: lanIp ? `http://${lanIp}:${PORT_FRONTEND}` : `http://127.0.0.1:${PORT_FRONTEND}`,
        },
      });
    } catch (err) {
      return json(res, 400, { ok: false, error: err.message || String(err) });
    }
  }

  // ── Subagents: parallel child agents with their own sessions ─────────────
  if (req.url === "/api/agent/subagents" && req.method === "POST") {
    const body = await readJsonBody(req, res);
    if (!body) return;
    if (!orchestratorLib.can(getOrchestrator().permissions(), "files.write")) {
      return json(res, 403, { ok: false, error: "The files.write permission is required to spawn subagents.", code: "PERMISSION_DENIED" });
    }
    try {
      const run = await runSubagents({
        tasks: body.tasks || body.task,
        goal: body.goal || "",
        workspace: body.workspace || "",
        concurrency: body.concurrency || 2,
      });
      return json(res, 200, { ok: run.ok, ...run });
    } catch (err) {
      return json(res, 400, { ok: false, error: err.message || String(err) });
    }
  }

  // ── Long-horizon planner: the UI keeps a run going with these decisions ───
  if (req.url === "/api/agent/autonomy/next" && req.method === "POST") {
    const body = await readJsonBody(req, res);
    if (!body) return;
    return json(res, 200, { ok: true, decision: autonomyLib.nextStep(body) });
  }

  // ── Migration to another USB stick ────────────────────────────────────────
  if (req.url.startsWith("/api/migrate/plan") && req.method === "GET") {
    const parsed = new URL(req.url, `http://${req.headers.host || "localhost"}`);
    const target = parsed.searchParams.get("target") || "";
    const scopes = (parsed.searchParams.get("scopes") || "data,skills").split(",").map((scope) => scope.trim()).filter(Boolean);
    try {
      return json(res, 200, { ok: true, plan: migrationLib.planMigration({ root: ROOT, target, scopes }) });
    } catch (err) {
      return json(res, 400, { ok: false, error: err.message || String(err) });
    }
  }

  if (req.url === "/api/migrate/start" && req.method === "POST") {
    const body = await readJsonBody(req, res);
    if (!body) return;
    if (!orchestratorLib.can(getOrchestrator().permissions(), "usb.migrate")) {
      return json(res, 403, { ok: false, error: "The usb.migrate permission is not granted.", code: "PERMISSION_DENIED" });
    }
    if (migrationJob.active) return json(res, 409, { ok: false, error: "A migration is already running." });
    try {
      const scopes = Array.isArray(body.scopes) && body.scopes.length ? body.scopes : ["data", "skills"];
      const mode = body.mode === "move" ? "move" : "copy";
      const plan = migrationLib.planMigration({ root: ROOT, target: body.target, scopes });
      if (body.dryRun === true) return json(res, 200, { ok: true, plan, mode });
      migrationCancelRequested = false;
      migrationJob = { active: true, phase: "Preparing", percent: 0, mode, ...plan };
      migrationLib.runMigration(plan, {
        onProgress: (progress) => { migrationJob = { ...migrationJob, ...progress }; },
        shouldCancel: () => migrationCancelRequested,
      }).then(({ summary }) => {
        let removed = [];
        if (mode === "move" && summary.complete) removed = pruneMigratedSources(plan);
        migrationJob = { ...migrationJob, active: false, summary, mode, removed, phase: summary.cancelled ? "Cancelled" : "Finished" };
        console.log(`  [migrate] ${summary.files} files copied to ${summary.target} (${summary.complete ? "complete" : "partial"})${removed.length ? ` · source removed: ${removed.join(", ")}` : ""}`);
      }).catch((err) => {
        migrationJob = { ...migrationJob, active: false, phase: "Failed", error: err.message || String(err) };
      });
      return json(res, 202, { ok: true, plan, state: migrationJob });
    } catch (err) {
      return json(res, 400, { ok: false, error: err.message || String(err) });
    }
  }

  if (req.url === "/api/migrate/status" && req.method === "GET") {
    return json(res, 200, { ok: true, state: migrationJob });
  }

  if (req.url === "/api/migrate/cancel" && req.method === "POST") {
    migrationCancelRequested = true;
    return json(res, 200, { ok: true, cancelling: migrationJob.active });
  }

  if (req.url === "/api/migrate/verify" && req.method === "POST") {
    const body = await readJsonBody(req, res);
    if (!body) return;
    try {
      return json(res, 200, { ok: true, ...migrationLib.verifyMigration(String(body.target || "")) });
    } catch (err) {
      return json(res, 400, { ok: false, error: err.message || String(err) });
    }
  }

  // ── Jarvis mode ───────────────────────────────────────────────────────────
  if (req.url === "/api/jarvis/status" && req.method === "GET") {
    const state = getOrchestrator().state();
    return json(res, 200, {
      ok: true,
      reply: jarvisLib.statusLine(state, "en"),
      data: {
        hardware: state.hardware,
        runtime: state.runtime,
        counts: state.counts,
        recommendations: state.recommendations,
      },
    });
  }

  if (req.url === "/api/jarvis/command" && req.method === "POST") {
    const body = await readJsonBody(req, res);
    if (!body) return;
    const text = String(body.text || body.command || "").trim();
    if (!text) return json(res, 400, { ok: false, error: "Say something first." });
    const result = await executeJarvis(text);
    try {
      agentMemory.addNote(AGENT_MEMORY_PATH, {
        text: `Jarvis: ${text}\n→ ${String(result.reply || "").slice(0, 600)}`,
        title: `Jarvis · ${text.slice(0, 60)}`,
        tags: ["jarvis", result.intent],
        source: "jarvis",
        importance: result.ok === false ? 2 : 3,
      });
    } catch (_) {}
    return json(res, 200, result);
  }

  if (req.url === "/api/coach" && req.method === "GET") {
    return json(res, 200, { ok: true, ...getCoachManager().snapshot() });
  }

  if (req.url === "/api/coach/profile" && req.method === "POST") {
    const body = await readJsonBody(req, res);
    if (!body) return;
    try {
      return json(res, 200, { ok: true, state: getCoachManager().updateProfile(body) });
    } catch (err) {
      return json(res, 400, { ok: false, error: err.message || String(err) });
    }
  }

  if (req.url === "/api/coach/plan" && req.method === "POST") {
    const body = await readJsonBody(req, res);
    if (!body) return;
    try {
      const { plan, state } = getCoachManager().createPlan(body);
      return json(res, 200, { ok: true, plan, state });
    } catch (err) {
      return json(res, 400, { ok: false, error: err.message || String(err) });
    }
  }

  if (req.url === "/api/coach/session" && req.method === "POST") {
    const body = await readJsonBody(req, res);
    if (!body) return;
    try {
      const { session, state } = getCoachManager().markSession(body);
      return json(res, 200, { ok: true, session, state });
    } catch (err) {
      return json(res, 400, { ok: false, error: err.message || String(err) });
    }
  }

  if (req.url === "/api/coach/checkin" && req.method === "POST") {
    const body = await readJsonBody(req, res);
    if (!body) return;
    try {
      const { checkin, state } = getCoachManager().logCheckin(body);
      return json(res, 200, { ok: true, checkin, state });
    } catch (err) {
      return json(res, 400, { ok: false, error: err.message || String(err) });
    }
  }

  if (req.url === "/api/coach/habits" && req.method === "POST") {
    const body = await readJsonBody(req, res);
    if (!body) return;
    try {
      const { habit, state } = getCoachManager().addHabit(body);
      return json(res, 200, { ok: true, habit, state });
    } catch (err) {
      return json(res, 400, { ok: false, error: err.message || String(err) });
    }
  }

  const coachHabitMatch = req.url.match(/^\/api\/coach\/habits\/([A-Za-z0-9-]+)(\/toggle)?$/);
  if (coachHabitMatch) {
    const habitId = coachHabitMatch[1];
    if (coachHabitMatch[2] === "/toggle" && req.method === "POST") {
      const body = await readJsonBody(req, res);
      if (!body) return;
      try {
        const { habit, state } = getCoachManager().toggleHabit(habitId, body.date);
        return json(res, 200, { ok: true, habit, state });
      } catch (err) {
        return json(res, 404, { ok: false, error: err.message || String(err) });
      }
    }
    if (!coachHabitMatch[2] && req.method === "DELETE") {
      const result = getCoachManager().removeHabit(habitId);
      return json(res, result.removed ? 200 : 404, { ok: result.removed, state: result.state });
    }
  }

  if (req.url === "/api/coach/memory" && req.method === "POST") {
    const body = await readJsonBody(req, res);
    if (!body) return;
    try {
      const { memory, duplicate, state } = getCoachManager().addMemory(body);
      return json(res, 200, { ok: true, memory, duplicate: Boolean(duplicate), state });
    } catch (err) {
      return json(res, 400, { ok: false, error: err.message || String(err) });
    }
  }

  const coachMemoryMatch = req.url.match(/^\/api\/coach\/memory\/([A-Za-z0-9-]+)$/);
  if (coachMemoryMatch && req.method === "DELETE") {
    const result = getCoachManager().removeMemory(coachMemoryMatch[1]);
    return json(res, result.removed ? 200 : 404, { ok: result.removed, state: result.state });
  }

  if (req.url === "/api/coach/skills" && req.method === "POST") {
    const body = await readJsonBody(req, res);
    if (!body) return;
    try {
      const state = getCoachManager().setSkill(String(body.key || ""), body.enabled !== false);
      return json(res, 200, { ok: true, state });
    } catch (err) {
      return json(res, 404, { ok: false, error: err.message || String(err) });
    }
  }

  if (req.url === "/api/coach/skills/create" && req.method === "POST") {
    const body = await readJsonBody(req, res);
    if (!body) return;
    try {
      const { created, state } = getCoachManager().createSkill(body);
      return json(res, 200, { ok: true, created, state });
    } catch (err) {
      return json(res, 400, { ok: false, error: err.message || String(err) });
    }
  }

  if (req.url === "/api/coach/skills/reload" && req.method === "POST") {
    getCoachManager().reloadSkills();
    return json(res, 200, { ok: true, state: getCoachManager().snapshot() });
  }

  const coachSkillMatch = req.url.match(/^\/api\/coach\/skills\/([a-z0-9-]+)$/);
  if (coachSkillMatch && req.method === "DELETE") {
    try {
      return json(res, 200, { ok: true, state: getCoachManager().removeSkill(coachSkillMatch[1]) });
    } catch (err) {
      return json(res, 400, { ok: false, error: err.message || String(err) });
    }
  }

  if (req.url === "/api/coach/mcp" && req.method === "POST") {
    const body = await readJsonBody(req, res);
    if (!body) return;
    try {
      const { server, state } = getCoachManager().addMcpServer(body);
      return json(res, 200, { ok: true, server, state });
    } catch (err) {
      return json(res, 400, { ok: false, error: err.message || String(err) });
    }
  }

  const coachMcpMatch = req.url.match(/^\/api\/coach\/mcp\/([A-Za-z0-9-]+)(?:\/(connect|disconnect|call|tools))?$/);
  if (coachMcpMatch) {
    const serverId = coachMcpMatch[1];
    const action = coachMcpMatch[2] || "";
    const manager = getCoachManager();
    if (!action && req.method === "GET") {
      const server = manager.snapshot().mcp.find((item) => item.id === serverId);
      return server ? json(res, 200, { ok: true, server }) : json(res, 404, { ok: false, error: "Unknown MCP server." });
    }
    if (action === "connect" && req.method === "POST") {
      const server = await manager.connectMcp(serverId);
      return json(res, 200, { ok: server.status === "connected", server, state: manager.snapshot() });
    }
    if (action === "disconnect" && req.method === "POST") {
      try {
        const server = manager.disconnectMcp(serverId);
        return json(res, 200, { ok: true, server, state: manager.snapshot() });
      } catch (err) {
        return json(res, 404, { ok: false, error: err.message || String(err) });
      }
    }
    if (action === "call" && req.method === "POST") {
      const body = await readJsonBody(req, res);
      if (!body) return;
      try {
        const result = await manager.callMcpTool(serverId, String(body.tool || body.name || ""), body.arguments && typeof body.arguments === "object" ? body.arguments : {});
        return json(res, result.isError ? 400 : 200, {
          ok: !result.isError,
          result: { text: result.text, isError: Boolean(result.isError), structured: result.structured ?? null },
        });
      } catch (err) {
        return json(res, 400, { ok: false, error: err.message || String(err) });
      }
    }
    if (!action && req.method === "DELETE") {
      const result = manager.removeMcpServer(serverId);
      return json(res, result.removed ? 200 : 404, { ok: result.removed, state: result.state });
    }
  }

  if (req.url === "/api/coach/messages" && req.method === "POST") {
    const body = await readJsonBody(req, res);
    if (!body) return;
    const message = String(body.message || "").trim();
    if (!message) return json(res, 400, { ok: false, error: "Message is empty." });
    const manager = getCoachManager();
    if (manager.snapshot().status === "thinking") {
      return json(res, 409, { ok: false, error: "The coach is still replying to the previous message." });
    }
    manager.sendMessage(message).catch((err) => console.error("  [coach] reply failed:", err.message));
    return json(res, 202, { ok: true, state: manager.snapshot() });
  }

  if (req.url === "/api/coach/reset" && req.method === "POST") {
    return json(res, 200, { ok: true, state: getCoachManager().resetChat() });
  }

  if (req.url === "/api/coach/stop" && req.method === "POST") {
    const manager = getCoachManager();
    return json(res, 200, { ok: manager.stop(), state: manager.snapshot() });
  }

  // ---- Built-in coding agent (Studio Code Agent) ---------------------------

  // GET/POST /api/agent/settings — where the agent's model comes from
  if (req.url === "/api/agent/settings" && req.method === "GET") {
    return json(res, 200, {
      ok: true,
      config: agentLlm.maskConfig(agentLlmConfig),
      env: { baseUrlSet: Boolean(process.env.STUDIO_AGENT_LLM_URL), model: process.env.STUDIO_AGENT_LLM_MODEL || "" },
      effective: agentBackendSummary(),
    });
  }
  if (req.url === "/api/agent/settings" && req.method === "POST") {
    const body = await readJsonBody(req, res);
    if (!body) return;
    try {
      agentLlmConfig = agentLlm.saveConfig(AGENT_LLM_CONFIG_PATH, body, agentLlmConfig);
      return json(res, 200, {
        ok: true,
        config: agentLlm.maskConfig(agentLlmConfig),
        effective: agentBackendSummary(),
      });
    } catch (err) {
      return json(res, 400, { ok: false, error: err.message });
    }
  }

  // GET /api/agent/tools — what the agent can do, for the UI and docs
  if (req.url === "/api/agent/tools" && req.method === "GET") {
    const agent = getAgentManager();
    const backend = agentBackendSummary();
    return json(res, 200, {
      ok: true,
      workspace: agent.workspaceRoot,
      llm: {
        ...backend,
        ready: agentReady(),
        model: agentReady() ? backend.model : "",
      },
      tools: Object.keys(STUDIO_AGENT_TOOLS),
      permissions: getOrchestrator().permissions(),
      capabilities: orchestratorLib.describePermissions(getOrchestrator().permissions()),
    });
  }

  // GET/POST /api/agent/sessions — list or create agent sessions
  if (req.url === "/api/agent/sessions" && req.method === "GET") {
    return json(res, 200, { ok: true, sessions: getAgentManager().list() });
  }
  if (req.url === "/api/agent/sessions" && req.method === "POST") {
    const body = await readJsonBody(req, res);
    if (!body) return;
    try {
      const session = getAgentManager().create({
        workspace: body.workspace ? String(body.workspace) : "",
        autoApprove: body.autoApprove === true,
        requireApproval: body.requireApproval === true,
        permissions: Array.isArray(body.permissions) ? body.permissions : undefined,
      });
      return json(res, 200, { ok: true, session });
    } catch (err) {
      return json(res, 400, { ok: false, error: err.message || String(err) });
    }
  }

  // GET /api/agent/sessions/:id/files?path=src — folder listing for the explorer
  // GET /api/agent/sessions/:id/file?path=src/app.js — text preview
  const agentFilesMatch = req.url.match(/^\/api\/agent\/sessions\/([A-Za-z0-9-]+)\/(files|file)(?:\?|$)/);
  if (agentFilesMatch && req.method === "GET") {
    const session = getAgentManager().get(agentFilesMatch[1]);
    if (!session) return json(res, 404, { ok: false, error: "Unknown agent session." });
    const parsed = new URL(req.url, `http://${req.headers.host || "localhost"}`);
    const rel = parsed.searchParams.get("path") || ".";
    try {
      if (agentFilesMatch[2] === "files") {
        return json(res, 200, { ok: true, ...browseWorkspace(session.workspace, rel) });
      }
      return json(res, 200, { ok: true, ...readPreview(session.workspace, rel) });
    } catch (err) {
      return json(res, /ENOENT/.test(err.code || "") || /no such file/i.test(err.message) ? 404 : 400, { ok: false, error: err.message });
    }
  }

  const agentSessionMatch = req.url.match(/^\/api\/agent\/sessions\/([A-Za-z0-9-]+)$/);
  if (agentSessionMatch) {
    const id = agentSessionMatch[1];
    if (req.method === "GET") {
      const session = getAgentManager().get(id);
      return session ? json(res, 200, { ok: true, session }) : json(res, 404, { ok: false, error: "Unknown agent session." });
    }
    if (req.method === "DELETE") {
      getAgentManager().stop(id);
      const removed = getAgentManager().remove(id);
      return json(res, removed ? 200 : 404, { ok: removed });
    }
  }

  const agentMessageMatch = req.url.match(/^\/api\/agent\/sessions\/([A-Za-z0-9-]+)\/(message|stop|reset|approve|permissions)$/);
  if (agentMessageMatch) {
    const id = agentMessageMatch[1];
    const action = agentMessageMatch[2];
    if (req.method !== "POST") return json(res, 405, { ok: false, error: "POST required." });
    const manager = getAgentManager();
    const session = manager.get(id);
    if (!session) return json(res, 404, { ok: false, error: "Unknown agent session." });

    if (action === "stop") {
      manager.stop(id);
      return json(res, 200, { ok: true, session: manager.get(id) });
    }
    if (action === "reset") {
      return json(res, 200, { ok: true, session: manager.reset(id) });
    }
    if (action === "approve") {
      const body = await readJsonBody(req, res);
      if (!body) return;
      if (!session.pending) return json(res, 409, { ok: false, error: "This session has no change waiting for approval." });
      const updated = manager.approve(id, body.approved === true, { allowSession: body.allowSession === true });
      return json(res, 200, { ok: true, session: updated });
    }
    if (action === "permissions") {
      const body = await readJsonBody(req, res);
      if (!body) return;
      const next = manager.setPermissions(id, body.permissions, body.mode === "merge");
      if (!next) return json(res, 404, { ok: false, error: "Unknown agent session." });
      return json(res, 200, { ok: true, session: next, capabilities: orchestratorLib.describePermissions(next.permissions) });
    }

    const body = await readJsonBody(req, res);
    if (!body) return;
    const message = String(body.message || "").trim();
    if (!message) return json(res, 400, { ok: false, error: "Message is empty." });
    if (session.status === "running" || session.status === "stopping" || session.status === "awaiting") {
      return json(res, 409, { ok: false, error: "The agent is still working on the previous message." });
    }
    if (!agentReady()) {
      return json(res, 409, { ok: false, error: "Load a text model before using the code agent (or set STUDIO_AGENT_LLM_URL to an OpenAI-compatible server)." });
    }
    // Run in the background: the UI polls the session for steps and status.
    manager.send(id, message).catch((err) => console.error("  [agent] run failed:", err.message));
    return json(res, 202, { ok: true, session: manager.get(id) });
  }

  // GET /api/history/models — model load history
  if (req.url === "/api/history/models" && req.method === "GET") {
    return json(res, 200, { ok: true, history: getModelHistory() });
  }

  // GET /api/agents — local CLI agent catalog + install status
  if (req.url === "/api/agents" && req.method === "GET") {
    return json(res, 200, {
      ok: true,
      agents: listAgents(),
      tasks: getAgentTasks(),
      llm: {
        ready: llmReady,
        model: llmReady ? (llmSettings.model || "") : "",
        baseUrl: llmReady ? "http://127.0.0.1:" + PORT_LLM + "/v1" : "",
      },
      localServer: agentLocalServer,
    });
  }

  // POST /api/agents/install — one-click agent install, streams into the console
  if (req.url === "/api/agents/install" && req.method === "POST") {
    const body = await readJsonBody(req, res);
    if (!body) return;
    const task = installAgentTask(String(body.agent || ""));
    if (!task) return json(res, 404, { ok: false, error: "Unknown agent." });
    return json(res, 200, { ok: true, task });
  }

  // POST /api/agents/connect — connect agents to the local llama.cpp server
  if (req.url === "/api/agents/connect" && req.method === "POST") {
    const body = await readJsonBody(req, res);
    if (!body) return;
    const agentId = String(body.agent || "");
    const connect = body.connect !== false;
    if (connect) {
      if (!llmReady) {
        return json(res, 409, { ok: false, error: "No local text model is running. Load a GGUF model in Model Manager (Text Models) first, then connect." });
      }
      if (agentId === "claude-code") {
        return json(res, 400, { ok: false, error: "Claude Code only works with an Anthropic API key and cannot use the local llama.cpp server." });
      }
      agentLocalServer = {
        baseUrl: "http://127.0.0.1:" + PORT_LLM + "/v1",
        model: llmSettings.model || "local-model",
        agent: agentId,
        connectedAt: new Date().toISOString(),
      };
      return json(res, 200, { ok: true, connection: agentLocalServer });
    }
    if (agentLocalServer && (!agentId || agentLocalServer.agent === agentId)) {
      agentLocalServer = null;
    }
    return json(res, 200, { ok: true, connection: null });
  }

  // POST /api/agents/run — run an agent with a prompt
  if (req.url === "/api/agents/run" && req.method === "POST") {
    const body = await readJsonBody(req, res);
    if (!body) return;
    const rawCwd = String(body.cwd || "");
    const safeCwd = rawCwd && pathInside(path.resolve(rawCwd), ROOT) ? path.resolve(rawCwd) : ROOT;
    const task = runAgentTask(String(body.agent || ""), String(body.prompt || ""), safeCwd, body.useLocalServer === true);
    return json(res, 200, { ok: true, task });
  }

  // GET /api/agents/tasks — running / finished agent tasks
  if (req.url === "/api/agents/tasks" && req.method === "GET") {
    return json(res, 200, { ok: true, tasks: getAgentTasks() });
  }

  // POST /api/hf-import — import a model from a Hugging Face URL
  if (req.url === "/api/hf-import" && req.method === "POST") {
    const body = await readJsonBody(req, res);
    if (!body) return;
    const task = startHfImport(String(body.url || ""), body.kind);
    return json(res, 200, { ok: true, task });
  }

  // GET /api/hf-import/tasks — list import tasks
  if (req.url === "/api/hf-import/tasks" && req.method === "GET") {
    return json(res, 200, { ok: true, tasks: [...HF_IMPORT_TASKS.values()] });
  }

  // POST /api/launcher — create a desktop launcher shortcut
  if (req.url === "/api/launcher" && req.method === "POST") {
    return json(res, 200, createDesktopLauncher());
  }

  // POST /api/tts/prewarm — force TTS pre-warm (idempotent)
  if (req.url === "/api/tts/prewarm" && req.method === "POST") {
    if (ttsPreWarmDone) return json(res, 200, { ok: true, already: true });
    prewarmTts();
    return json(res, 200, { ok: true, prewarming: true });
  }

  // GET /videos/* — serve saved videos with range support
  if (req.url.startsWith("/videos/") && req.method === "GET") {
    const filename = path.basename(decodeURIComponent(req.url.replace(/^\/videos\//, "").split("?")[0] || ""));
    const filePath = path.join(VIDEOS_DIR, filename);
    if (!filename || !pathInside(filePath, VIDEOS_DIR) || !fs.existsSync(filePath)) {
      return json(res, 404, { ok: false, error: "Video not found" });
    }
    const stat = fs.statSync(filePath);
    const contentType = MIME[path.extname(filePath).toLowerCase()] || "video/mp4";
    const range = req.headers.range;
    if (range) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(range);
      if (!match) {
        res.writeHead(416, { "Content-Range": `bytes */${stat.size}`, "Accept-Ranges": "bytes" });
        res.end();
        return;
      }
      let start = match[1] ? Number(match[1]) : 0;
      let end = match[2] ? Number(match[2]) : stat.size - 1;
      if (!match[1] && match[2]) {
        const suffixLength = Math.min(Number(match[2]) || 0, stat.size);
        start = stat.size - suffixLength;
        end = stat.size - 1;
      }
      if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end >= stat.size || start > end) {
        res.writeHead(416, { "Content-Range": `bytes */${stat.size}`, "Accept-Ranges": "bytes" });
        res.end();
        return;
      }
      res.writeHead(206, {
        "Content-Type": contentType,
        "Content-Length": end - start + 1,
        "Content-Range": `bytes ${start}-${end}/${stat.size}`,
        "Accept-Ranges": "bytes",
      });
      fs.createReadStream(filePath, { start, end }).pipe(res);
      return;
    }
    res.writeHead(200, {
      "Content-Type": contentType,
      "Content-Length": stat.size,
      "Accept-Ranges": "bytes",
    });
    fs.createReadStream(filePath).pipe(res);
    return;
  }

  if (req.url.startsWith("/api/")) {
    return json(res, 404, { ok: false, error: "Unknown API endpoint" });
  }

  // ── Static frontend files ─────────────────────────────────────────────────
  const resolved = networkSecurity.resolveStaticRequest(DIST, req.url);
  if (!resolved) {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    return res.end("Not found");
  }

  let filePath = resolved.filePath;
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    // Single-page routes get index.html; a missing asset stays a 404.
    if (resolved.hasExtension) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      return res.end("Not found");
    }
    filePath = path.join(DIST, "index.html");
    if (!fs.existsSync(filePath)) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      return res.end("The frontend is not built yet.");
    }
  }

  const ext = path.extname(filePath).toLowerCase();
  const mime = MIME[ext] || "application/octet-stream";
  const isHashedAsset = resolved.pathname.startsWith("/assets/");

  fs.readFile(filePath, (err, data) => {
    if (err) { res.writeHead(404); res.end("Not found"); return; }
    const headers = {
      "Content-Type": mime,
      "Cache-Control": isHashedAsset ? "public, max-age=31536000, immutable" : "no-cache",
    };
    let body = data;
    const compressible = /^(text\/|application\/(javascript|json|xml|manifest\+json)|image\/svg\+xml)/i.test(mime);
    if (compressible && data.length > 1024 && /\bgzip\b/i.test(String(req.headers["accept-encoding"] || ""))) {
      try {
        const stat = fs.statSync(filePath);
        const cached = staticGzipCache.get(filePath);
        if (cached && cached.mtimeMs === stat.mtimeMs) {
          body = cached.body;
        } else {
          body = zlib.gzipSync(data);
          staticGzipCache.set(filePath, { mtimeMs: stat.mtimeMs, body });
          if (staticGzipCache.size > 32) {
            staticGzipCache.delete(staticGzipCache.keys().next().value);
          }
        }
        headers["Content-Encoding"] = "gzip";
        headers["Vary"] = "Accept-Encoding";
      } catch (_) {}
    }
    headers["Content-Length"] = body.length;
    res.writeHead(200, headers);
    res.end(body);
  });
}

// Never let an unexpected handler error crash the process or leave a request
// hanging: async handlers that throw would otherwise reject with nobody
// listening (the browser waits forever and Node logs an unhandled rejection).
const server = http.createServer((req, res) => {
  handleRequest(req, res).catch((err) => {
    console.error("  [api] Unhandled request error:", req.method, String(req.url || "").split("?")[0], err);
    try {
      if (res.headersSent) {
        res.end();
        return;
      }
      json(res, 500, { ok: false, error: "Internal server error while handling this request." });
    } catch (_) {
      try { res.end(); } catch (_) {}
    }
  });
});

server.timeout = 0; // Disable socket timeout for large model uploads/downloads

server.on("error", (err) => {
  console.error("  [server] HTTP server error:", err.message || err);
  if (err.code === "EADDRINUSE") process.exit(1);
});

function logListening() {
  const lanIp = getLanIp();
  console.log("");
  console.log("  ============================================================");
  console.log("   UNCENSORED AI STUDIO      |  Running");
  console.log("   Server Build: " + SERVER_BUILD);
  console.log("   Frontend : http://localhost:" + PORT_FRONTEND);
  if (localOnlyMode) {
    console.log("   Local only: " + localAccess.localOnlyUrl(PORT_FRONTEND, localOnlyToken));
    console.log("   Access token: " + localOnlyToken);
    console.log("   Network  : disabled (127.0.0.1 only)");
  } else if (serverHost !== "127.0.0.1") {
    if (lanIp) console.log("   Network  : http://" + lanIp + ":" + PORT_FRONTEND + "  (access code required)");
    const access = readNetworkAccess();
    if (access.code) console.log("   Phone code: " + access.code);
  } else {
    console.log("   Network  : off (Settings → Phone & Network Access)");
  }
  console.log("   Image API: http://127.0.0.1:" + PORT_BACKEND);
  console.log("   Text API : starts on http://127.0.0.1:" + PREFERRED_LLM_PORT);
  console.log("   Speech   : managed locally, API on frontend port");
  console.log("   TTS      : Kokoro ONNX managed locally, API on frontend port");
  console.log("  ============================================================");
  console.log("");
}

function rebindServer(enabled, localOnly = false) {
  localOnlyMode = localOnly === true;
  const nextHost = localOnlyMode ? "127.0.0.1" : enabled ? "0.0.0.0" : "127.0.0.1";
  if (nextHost === serverHost) return;
  serverHost = nextHost;
  try {
    server.close((err) => {
      if (err && err.code !== "ERR_SERVER_NOT_RUNNING") {
        console.error("  [api] Could not close the network listener:", err.message);
      }
      server.listen(PORT_FRONTEND, serverHost, () => {
        logListening();
        console.log(`  [api] Network listener moved to ${serverHost}:${PORT_FRONTEND}.`);
      });
    });
    // Drop keep-alive sockets so the new bind is immediate.
    if (typeof server.closeAllConnections === "function") server.closeAllConnections();
  } catch (err) {
    console.error("  [api] Could not move the network listener:", err.message);
  }
}

// A previous process may have stopped in the middle of an answer, or the key
// was unplugged during a save. Repair or move aside the damaged files first,
// then mark the answers that were streaming when the process died.
refreshChatHealth();
try {
  const interrupted = chatInterruptions.markInterruptedConversations(CHAT_HISTORY);
  if (interrupted.count > 0) {
    console.log(`  [chat] Marked ${interrupted.count} interrupted conversation(s).`);
  }
} catch (err) {
  console.error("  [chat] Could not mark interrupted conversations:", err.message || err);
}

const startupNetwork = readNetworkAccess();
localOnlyMode = startupNetwork.localOnly === true || process.env.STUDIO_LOCAL_ONLY === "1";
localOnlyToken = startupNetwork.localToken || (localOnlyMode ? localAccess.createLocalToken() : "");
serverHost = localOnlyMode ? "127.0.0.1" : process.env.STUDIO_HOST || (startupNetwork.enabled ? "0.0.0.0" : "127.0.0.1");
if (localOnlyMode) {
  console.log("  [api] Local-only mode: 127.0.0.1 only, access token required.");
}
server.listen(PORT_FRONTEND, serverHost, () => {
  console.log(`  [startup] HTTP ready in ${Date.now() - BOOT_STARTED_AT} ms.`);
  if (activeProfile.isolated) console.log(`  [profile] ${activeProfile.id} — conversations, settings and models stay in ${activeProfile.root}`);
  try {
    const hardware = getLlmHardwareProfile();
    console.log(`  [hardware] ${hardware.mode} — ${hardware.reason}`);
  } catch (err) {
    console.log(`  [hardware] CPU — detection unavailable: ${err.message || err}`);
  }
  logListening();

  // One small backup per day, three kept. A failure never blocks the studio.
  autoBackup.startDailyBackup(ROOT, {
    areas: BACKUP_AREAS,
    modelDirs: BACKUP_MODEL_DIRS,
    initialDelayMs: 5000,
    // Read the live paths on every run: a profile switch must not keep
    // backing up the previous user's folders.
    getOptions: () => ({ areas: BACKUP_AREAS, modelDirs: BACKUP_MODEL_DIRS }),
  });

  // Do not auto-start backend; wait for selection from the Web UI
  console.log("  [backend] Ready. Waiting for model load request from the webapp...");

  // Pre-warm the TTS model in the background (first run downloads it).
  // Tests set STUDIO_NO_PREWARM=1 so they never download a voice model.
  if (process.env.STUDIO_NO_PREWARM !== "1") {
    setTimeout(() => { prewarmTts().catch(() => {}); }, 1500);
  }
});

// Graceful shutdown
process.on("SIGINT",  async () => { try { cancelAllCompareJobs(); } catch (_) {} await killBackend(); await killOpenVinoWorker(); await killLlm(); await stopSpeech(); await stopTts(); process.exit(0); });
process.on("SIGTERM", async () => { try { cancelAllCompareJobs(); } catch (_) {} await killBackend(); await killOpenVinoWorker(); await killLlm(); await stopSpeech(); await stopTts(); process.exit(0); });
