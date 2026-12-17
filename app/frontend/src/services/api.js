/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

// Tauri API helper for desktop mode, falling back to HTTP/Mock in browser
import { invoke } from "@tauri-apps/api/core";

// Helper to check if running inside Tauri desktop container
export const isTauri = () => {
  return typeof window !== "undefined" && window.__TAURI_INTERNALS__ !== undefined;
};

// Cached hardware specs
let cachedSpecs = null;
let cachedBackendPort = null;
export const EXPECTED_SERVER_BUILD = "text-image-v1";

export const isLocalServerMode = () => {
  if (typeof window === "undefined") return false;
  return window.location.protocol === "http:" || window.location.protocol === "https:";
};

async function getBackendPort() {
  if (isLocalServerMode()) {
    try {
      const status = await getBackendStatus();
      const port = Number(status?.port);
      if (Number.isInteger(port) && port > 0) {
        cachedBackendPort = port;
        return port;
      }
    } catch (_) {}
  }
  if (cachedBackendPort) return cachedBackendPort;
  return 8080;
}

async function getBackendBaseUrl() {
  if (!isTauri() && isLocalServerMode()) {
    return "";
  }
  return `http://127.0.0.1:${await getBackendPort()}`;
}

export function formatBytes(bytes) {
  const value = Number(bytes) || 0;
  if (value <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const idx = Math.min(units.length - 1, Math.floor(Math.log(value) / Math.log(1024)));
  return `${(value / (1024 ** idx)).toFixed(idx === 0 ? 0 : 1)} ${units[idx]}`;
}

export function normalizeModel(model) {
  if (typeof model === "string") {
    return { filename: model, sizeBytes: 0, size: "Unknown" };
  }
  return {
    filename: model?.filename || model?.name || "",
    name: model?.name || model?.filename || "",
    sizeBytes: Number(model?.sizeBytes || 0),
    size: model?.size || (model?.sizeBytes ? formatBytes(model.sizeBytes) : "Unknown"),
    format: model?.format || "Local Weights File",
    backendType: model?.backendType || "",
    resolution: model?.resolution || "",
    isProjector: Boolean(model?.isProjector),
    sha256: String(model?.sha256 || ""),
    maxContext: Number(model?.maxContext) || null,
    contextLength: Number(model?.contextLength) || null,
    architecture: String(model?.architecture || ""),
    memoryEstimates: Array.isArray(model?.memoryEstimates)
      ? model.memoryEstimates.map((item) => ({
        contextSize: Number(item.contextSize) || 0,
        requiredBytes: Number(item.requiredBytes) || 0,
        requiredLabel: String(item.requiredLabel || ""),
      }))
      : [],
    addedAt: model?.addedAt || null,
    usedBy: Array.isArray(model?.usedBy) ? model.usedBy : [],
    measured: model?.measured && typeof model.measured === "object"
      ? {
        tokensPerSecond: Number(model.measured.tokensPerSecond) || 0,
        latestTokensPerSecond: Number(model.measured.latestTokensPerSecond) || 0,
        firstTokenMs: model.measured.firstTokenMs !== null && model.measured.firstTokenMs !== undefined && Number(model.measured.firstTokenMs) > 0 ? Number(model.measured.firstTokenMs) : null,
        latestFirstTokenMs: model.measured.latestFirstTokenMs !== null && model.measured.latestFirstTokenMs !== undefined && Number(model.measured.latestFirstTokenMs) > 0 ? Number(model.measured.latestFirstTokenMs) : null,
        samples: Number(model.measured.samples) || 0,
        history: Array.isArray(model.measured.history) ? model.measured.history : [],
        memoryBytes: Number(model.measured.memoryBytes) || null,
        backendMode: model.measured.backendMode || "",
        createdAt: model.measured.createdAt || null,
      }
      : null,
  };
}

async function readJsonResponse(res, fallbackMessage = "The local server returned an invalid response.") {
  const text = await res.text();
  let data = {};
  try {
    data = JSON.parse(text || "{}");
  } catch (_) {
    const looksLikeHtml = text.trim().startsWith("<!doctype") || text.trim().startsWith("<html");
    const parseError = new Error(looksLikeHtml ? "The local server is serving an older frontend/API. Restart the image generator." : fallbackMessage);
    parseError.status = res.status;
    throw parseError;
  }

  if (!res.ok || data.ok === false) {
    if (data.error === "Unknown API endpoint") {
      throw new Error("Restart the image generator so the local server loads the latest API.");
    }
    const error = new Error(data.error || `Request failed (HTTP ${res.status})`);
    error.code = data.code || "";
    error.status = res.status;
    error.details = data;
    throw error;
  }
  return data;
}

export async function getInstallCheck() {
  const res = await fetch("/api/install-check");
  const text = await res.text();
  let data;
  try {
    data = JSON.parse(text || "{}");
  } catch (_) {
    throw new Error("The local server returned an invalid installation report.");
  }
  // A report with ok:false is a valid report: one check failed. It must reach
  // the first-launch screen so the missing item and its fix are visible.
  if (!res.ok) throw new Error(data.error || `Request failed (HTTP ${res.status})`);
  return data;
}

export async function createInstallReport() {
  const res = await fetch("/api/install-check/report", { method: "POST" });
  return await readJsonResponse(res, "The local server returned an invalid installation report.");
}

export async function getHealth() {
  const now = () => (typeof performance !== "undefined" && typeof performance.now === "function" ? performance.now() : Date.now());
  const startedAt = now();
  const elapsedMs = () => Math.max(0, Math.round(now() - startedAt));
  try {
    // A dead port can leave a request pending for a long time. Give the health
    // check a deadline so the offline banner appears while the user waits.
    const signal = typeof AbortSignal?.timeout === "function" ? AbortSignal.timeout(4000) : undefined;
    const res = await fetch("/api/health", { signal });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || `Health request failed (HTTP ${res.status})`);
    return {
      ...data,
      reachable: true,
      latencyMs: elapsedMs(),
      checkedAt: Date.now(),
      stale: data.build !== EXPECTED_SERVER_BUILD,
    };
  } catch (err) {
    return {
      ok: false,
      reachable: false,
      latencyMs: null,
      checkedAt: Date.now(),
      stale: true,
      build: "unknown",
      issues: [err.message || "Could not reach the local server."],
      checks: [],
      ports: {},
    };
  }
}

export async function getDiagnostics() {
  const res = await fetch("/api/diagnostics");
  return await readJsonResponse(res, "The local server returned invalid diagnostics.");
}

export async function getCleanupCandidates() {
  const res = await fetch("/api/cleanup-candidates");
  const data = await readJsonResponse(res, "The local server returned invalid cleanup data.");
  return data.candidates || [];
}

export async function cleanupCandidates(ids) {
  const res = await fetch("/api/cleanup", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ids }),
  });
  return await readJsonResponse(res, "The local server returned invalid cleanup data.");
}

export async function getConversationCleanupCandidates(days = 90, { oldOnly = false } = {}) {
  const age = Math.min(3650, Math.max(1, Math.round(Number(days) || 90)));
  const res = await fetch(`/api/chat/cleanup/candidates?days=${age}${oldOnly ? "&oldOnly=1" : ""}`);
  return await readJsonResponse(res, "The local server returned invalid conversation cleanup data.");
}

export async function deleteConversationCleanup(ids, { days, oldOnly = false } = {}) {
  const body = { ids, oldOnly };
  if (Number.isFinite(Number(days))) body.days = Number(days);
  const res = await fetch("/api/chat/cleanup/delete", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return await readJsonResponse(res, "The local server returned invalid conversation cleanup data.");
}

export async function undoConversationCleanup(token) {
  const res = await fetch("/api/chat/cleanup/undo", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token }),
  });
  return await readJsonResponse(res, "The local server returned invalid conversation cleanup data.");
}

// ── Backup & Restore ──────────────────────────────────────────────────────────

export async function getBackupInfo() {
  const res = await fetch("/api/backup/info");
  const data = await readJsonResponse(res, "The local server returned invalid backup data.");
  return { ...data.backup, automatic: data.automatic || null };
}

export async function getStorageReport() {
  const res = await fetch("/api/storage");
  return await readJsonResponse(res, "The local server returned invalid storage data.");
}

export async function getProfileInfo() {
  const res = await fetch("/api/profile");
  const data = await readJsonResponse(res, "The local server returned invalid profile data.");
  return data;
}

export async function createProfile(name) {
  const res = await fetch("/api/profiles/create", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name }),
  });
  return await readJsonResponse(res, "The local server returned invalid profile data.");
}

export async function renameProfile(from, to) {
  const res = await fetch("/api/profiles/rename", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ from, to }),
  });
  return await readJsonResponse(res, "The local server returned invalid profile data.");
}

export async function deleteProfile(id) {
  const res = await fetch("/api/profiles/delete", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id }),
  });
  return await readJsonResponse(res, "The local server returned invalid profile data.");
}

export async function switchProfile(profile) {
  const res = await fetch("/api/profile/switch", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ profile }),
  });
  return await readJsonResponse(res, "The local server returned invalid profile data.");
}

export async function restoreAutoBackup(filename) {
  const res = await fetch("/api/backup/auto/restore", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ filename }),
  });
  return await readJsonResponse(res, "The local server returned invalid restore data.");
}

// Returns the archive as a Blob plus the filename the server suggested.
// The live browser settings travel in the request body, so the file really
// contains the settings the user sees now.
export async function exportBackup(scope = "config", { uiSettings = null } = {}) {
  const res = await fetch("/api/backup/export", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ scope, uiSettings }),
  });
  if (!res.ok) {
    let message = `Backup failed (HTTP ${res.status})`;
    try {
      const data = JSON.parse(await res.text());
      if (data?.error) message = data.error;
    } catch (_) {}
    throw new Error(message);
  }
  const blob = await res.blob();
  const match = /filename="([^"]+)"/.exec(res.headers.get("Content-Disposition") || "");
  return { blob, filename: match ? match[1] : `ai-studio-backup-${scope}.tar.gz` };
}

// Sends a .tar.gz file to the server. dryRun only inspects the archive.
export async function importBackup(file, { dryRun = false } = {}) {
  const res = await fetch(`/api/backup/import${dryRun ? "?dryRun=1" : ""}`, {
    method: "POST",
    headers: { "Content-Type": "application/gzip" },
    body: file,
  });
  return await readJsonResponse(res, "The local server returned invalid restore data.");
}

// ── Durable interface settings ────────────────────────────────────────────────

export async function getUiSettings() {
  const res = await fetch("/api/settings/ui");
  const data = await readJsonResponse(res, "The local server returned invalid settings data.");
  return data.settings || {};
}

export async function saveUiSettings(settings) {
  const res = await fetch("/api/settings/ui", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ settings }),
  });
  const data = await readJsonResponse(res, "The local server returned invalid settings data.");
  return data.settings || {};
}

export async function resetUiSettings() {
  const res = await fetch("/api/settings/reset", { method: "POST" });
  const data = await readJsonResponse(res, "The local server returned invalid settings data.");
  return data.settings || {};
}

export async function getStudioFolders() {
  const res = await fetch("/api/settings/folders");
  return await readJsonResponse(res, "The local server returned invalid folder settings.");
}

export async function saveStudioFolders(folders) {
  const res = await fetch("/api/settings/folders", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(folders),
  });
  return await readJsonResponse(res, "The local server could not use these folders.");
}

// ── Chat jobs that survive a closed tab ──────────────────────────────────────

export async function startChatJob(payload) {
  const res = await fetch("/api/chat/jobs", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await readJsonResponse(res, "The local server did not start the answer.");
  return { ...data.job, notice: data.notice || "" };
}

export async function getChatJob(id) {
  const res = await fetch(`/api/chat/jobs/${encodeURIComponent(id)}`);
  const data = await readJsonResponse(res, "The local server returned an invalid answer state.");
  return data.job || null;
}

export async function getChatJobForConversation(conversationId) {
  const res = await fetch(`/api/chat/jobs?conversationId=${encodeURIComponent(conversationId)}`);
  const data = await readJsonResponse(res, "The local server returned an invalid answer state.");
  return data.job || null;
}

export async function cancelChatJob(id) {
  // keepalive lets the stop reach the server even when the tab closes at once.
  const res = await fetch(`/api/chat/jobs/${encodeURIComponent(id)}/cancel`, { method: "POST", keepalive: true });
  const data = await readJsonResponse(res, "The local server did not stop the answer.");
  return data.job || null;
}

/**
 * Poll a job until it ends. The server keeps working when this call stops
 * (closed tab), so a finished answer is still in app/chat-history.
 */
export async function waitForChatJob(id, { onUpdate = () => {}, signal = null, intervalMs = 500 } = {}) {
  while (true) {
    if (signal?.aborted) {
      const error = new Error("Generating stopped.");
      error.name = "AbortError";
      throw error;
    }
    const job = await getChatJob(id);
    if (!job) throw new Error("The server lost this answer. Send the message again.");
    onUpdate(job);
    if (job.status === "done") return job;
    if (job.status === "error") throw new Error(job.error || "The model stopped with an error. Try again.");
    if (job.status === "cancelled") {
      const error = new Error("Generating stopped.");
      error.name = "AbortError";
      throw error;
    }
    await new Promise((resolve, reject) => {
      const timer = setTimeout(resolve, intervalMs);
      if (!signal) return;
      const onAbort = () => {
        clearTimeout(timer);
        const error = new Error("Generating stopped.");
        error.name = "AbortError";
        reject(error);
      };
      signal.addEventListener("abort", onAbort, { once: true });
      setTimeout(() => signal.removeEventListener("abort", onAbort), intervalMs);
    });
  }
}

// ── Version & auto-update ─────────────────────────────────────────────────────

// Build information of the running studio (version, platform, data folder).
export async function getVersionInfo() {
  const res = await fetch("/api/version");
  return await readJsonResponse(res, "The local server returned invalid version data.");
}

// A staged update waiting for the next restart, if any.
export async function getUpdateStatus() {
  const res = await fetch("/api/update/status");
  return await readJsonResponse(res, "The local server returned invalid update status.");
}

// Asks GitHub for the latest release and whether it can be installed here.
export async function checkForUpdates({ force = false } = {}) {
  const res = await fetch(`/api/update/check${force ? "?force=1" : ""}`);
  return await readJsonResponse(res, "The update check could not reach GitHub.");
}

// Downloads and stages the latest release; it installs on the next start.
export async function applyUpdate() {
  const res = await fetch("/api/update/apply", { method: "POST" });
  return await readJsonResponse(res, "The update could not be installed.");
}

// Get CPU and GPU specifications
export async function getHardwareSpecs() {
  if (cachedSpecs) return cachedSpecs;

  if (isTauri()) {
    try {
      cachedSpecs = await invoke("get_hardware_specs");
      return cachedSpecs;
    } catch (e) {
      console.warn("Failed to get hardware specs via Tauri, using fallback:", e);
    }
  }

  if (isLocalServerMode()) {
    try {
      const res = await fetch("/api/hardware-specs");
      if (res.ok) {
        cachedSpecs = await res.json();
        return cachedSpecs;
      }
    } catch (e) {
      console.warn("Failed to get hardware specs from local server:", e);
    }
  }

  // Static preview fallback. Do not invent host hardware.
  cachedSpecs = {
    os_name: "Unavailable",
    cpu_name: "Unavailable",
    cpu_cores_physical: 4,
    cpu_cores_logical: 4,
    ram_total_gb: 0,
    gpu_name: "Unavailable",
  };
  return cachedSpecs;
}

// Get CPU/RAM/VRAM real-time utilization
export async function getTelemetry() {
  if (isTauri()) {
    try {
      const stats = await invoke("get_telemetry");
      return stats;
    } catch (e) {
      // Ignore and use fallback
    }
  }

  if (isLocalServerMode()) {
    try {
      const res = await fetch("/api/telemetry");
      if (res.ok) {
        return await res.json();
      }
    } catch (_) {}
  }

  return {
    cpu_usage: 0,
    ram_used_gb: 0,
    ram_total_gb: 0,
    gpu_name: "Unavailable",
    vram_used_gb: 0,
    vram_total_gb: 0,
  };
}

export async function getBackendOptions() {
  if (isLocalServerMode()) {
    try {
      const res = await fetch("/api/backend-options");
      if (res.ok) {
        return await res.json();
      }
    } catch (e) {
      console.warn("Failed to get backend options from local server:", e);
    }
  }

  return {
    options: [{ id: "cpu", label: "CPU", available: true }],
    cudaAvailable: false,
    vulkanAvailable: false,
    defaultBackendType: "cpu",
  };
}

export async function downloadBackend(backendId) {
  const res = await fetch("/api/download-backend", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ backend_id: backendId }),
  });
  return await readJsonResponse(res, "The local server returned an invalid backend download response.");
}

// Get list of model files on the USB
export async function listLocalModels() {
  if (isTauri()) {
    try {
      return await invoke("list_local_models");
    } catch (e) {
      console.warn("Failed to list local models via Tauri:", e);
    }
  }

  if (isLocalServerMode()) {
    return await listModelsFromDisk();
  }

  // Static preview fallback: show only models the user imported in this browser.
  let saved = localStorage.getItem("imported-models");
  if (saved === null) {
    localStorage.setItem("imported-models", JSON.stringify([]));
    saved = "[]";
  }
  const imported = JSON.parse(saved);
  return imported.map(normalizeModel);
}

// Start (or restart) backend stable-diffusion.cpp server with correct CLI flags
// In web/portable mode this calls serve.cjs management API which restarts the
// sd-vulkan.exe process with --steps, --cfg-scale, --sampling-method flags.
export async function startServer(modelPath, constraints) {
  const backendPort = await getBackendPort();
  if (isTauri()) {
    const launchParams = {
      model_path: modelPath,
      port: backendPort,
      use_gpu: constraints.useGpu !== false,
      backend_type: constraints.backendType || (constraints.useGpu === false ? "cpu" : "auto"),
      threads: constraints.threads || 8,
    };
    return await invoke("start_server", { params: launchParams });
  }

  // Web/portable mode — call serve.cjs management API
  const backendType = constraints.backendType || (constraints.useGpu === false ? "cpu" : "auto");
  const modelName = modelPath ? modelPath.split(/[\\/]/).pop() : null;
  const isOpenVinoBackend = backendType === "openvino-npu";
  const requestModel = isOpenVinoBackend && /\.(safetensors|ckpt|gguf)$/i.test(modelName || "")
    ? null
    : modelName;
  try {
    const res = await fetch("/api/restart-backend", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model:    requestModel,
        steps:    constraints.steps    || 20,
        cfgScale: constraints.cfgScale || 7.0,
        sampler:  constraints.sampler  || "euler_a",
        threads:  constraints.threads  || 8,
        use_gpu:  constraints.useGpu !== false,
        backend_type: backendType,
        width: constraints.width || 512,
        height: constraints.height || 512,
        vae_tiling: constraints.vaeTiling !== false,
        vae_on_cpu: constraints.vaeOnCpu === true,
        flash_attn: constraints.useFlashAttn !== false,
      }),
    });
    const text = await res.text();
    const data = JSON.parse(text || "{}");
    if (!res.ok || data.ok === false) {
      throw new Error(data.error || `Backend restart failed (HTTP ${res.status})`);
    }
    if (Number.isInteger(Number(data.port)) && Number(data.port) > 0) {
      cachedBackendPort = Number(data.port);
    }
    console.log("Backend restart:", data.message);
    return data.message;
  } catch (e) {
    console.warn("Could not reach management API:", e.message);
    if (isLocalServerMode()) {
      throw e;
    }
    return "Backend management unavailable";
  }
}

// Stop backend server
export async function stopServer() {
  if (isTauri()) {
    return await invoke("stop_server");
  }
  try {
    await fetch("/api/stop-backend", { method: "POST" });
  } catch (_) {}
  return "Backend stopped";
}

// Get current backend status and active settings
export async function getBackendStatus() {
  try {
    const r = await fetch("/api/backend-status");
    return await r.json();
  } catch (_) {
    return { ready: false, settings: {} };
  }
}

export async function getLlmStatus() {
  try {
    const res = await fetch("/api/llm/status");
    return await readJsonResponse(res, "The local server returned invalid text backend status.");
  } catch (err) {
    return { ready: false, running: false, backendInstalled: false, error: err.message, settings: {} };
  }
}

export async function getMeasurementHistory() {
  const res = await fetch("/api/llm/measurements");
  const data = await readJsonResponse(res, "The local server returned invalid measurement history.");
  return Array.isArray(data.measurements) ? data.measurements : [];
}

export async function getLlmBackends(refresh = false) {
  const res = await fetch(`/api/llm/backends${refresh ? "?refresh=1" : ""}`);
  return await readJsonResponse(res, "The local server returned invalid text backend data.");
}

export async function getLlmStats() {
  const res = await fetch("/api/llm/stats");
  return await readJsonResponse(res, "The local server returned invalid text runtime stats.");
}

/** Ask the loaded local model to turn the old part of a conversation into one
 * visible summary. The server returns the summary and the recent messages. */
export async function summarizeLlmContext({ messages, systemPrompt = "", contextSize = 0 }) {
  try {
    const res = await fetch("/api/llm/summarize-context", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages, systemPrompt, contextSize }),
    });
    const data = await readJsonResponse(res, "The local server returned an invalid context summary.");
    if (!res.ok) throw Object.assign(new Error(data.error || "The conversation could not be summarized."), data);
    return data;
  } catch (err) {
    return { ok: false, error: err.message || String(err), code: err.code || "SUMMARY_FAILED", details: err.details || null };
  }
}

export async function benchmarkAllLlmModels(prompt = "") {
  const res = await fetch("/api/llm/benchmark-all", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ prompt, includeCpu: true, contextSize: 2048 }),
  });
  return await readJsonResponse(res, "The local server returned invalid batch benchmark data.");
}

export async function benchmarkLlm(model, options = {}) {
  const res = await fetch("/api/llm/benchmark", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      backends: options.backends,
      includeCpu: options.includeCpu,
      prompt: options.prompt,
      contextSize: options.contextSize,
      gpuLayers: options.gpuLayers,
    }),
  });
  return await readJsonResponse(res, "The local server returned invalid benchmark data.");
}

export async function listLlmModels() {
  const res = await fetch("/api/llm/models");
  const data = await readJsonResponse(res, "The local server returned invalid text model data.");
  return (data.models || []).map(normalizeModel);
}

export async function getGuidedModels() {
  const res = await fetch("/api/llm/guided-models");
  return await readJsonResponse(res, "The local server returned invalid model guidance.");
}

export async function getGenerationMemoryCheck(model, contextSize = 0) {
  const res = await fetch("/api/llm/memory-check", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model, contextSize }),
  });
  return await readJsonResponse(res, "The local server returned invalid memory data.");
}

export async function compareLlmModels({ modelA, modelB, question, maxTokens = 512, temperature = 0.7 }) {
  const res = await fetch("/api/llm/compare", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ modelA, modelB, question, maxTokens, temperature }),
  });
  return await readJsonResponse(res, "The model comparison returned invalid data.");
}

/** Start two models at the same time and follow their live answers. */
export async function startCompareJob({ modelA, modelB, question, maxTokens = 512, temperature = 0.7 }) {
  const res = await fetch("/api/llm/compare/start", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ modelA, modelB, question, maxTokens, temperature }),
  });
  const data = await readJsonResponse(res, "The model comparison could not start.");
  return data.job;
}

export async function getCompareJob(id) {
  const res = await fetch(`/api/llm/compare/jobs/${encodeURIComponent(id)}`);
  const data = await readJsonResponse(res, "The comparison state is unavailable.");
  return data.job;
}

export async function cancelCompareJob(id) {
  const res = await fetch(`/api/llm/compare/jobs/${encodeURIComponent(id)}/cancel`, { method: "POST" });
  const data = await readJsonResponse(res, "The comparison could not be stopped.");
  return data.job;
}

export async function listLlmConversations() {
  const res = await fetch("/api/llm/conversations");
  const data = await readJsonResponse(res, "The local server returned invalid chat history.");
  return data.conversations || [];
}

export async function saveLlmConversation(conversation) {
  const res = await fetch("/api/llm/save-conversation", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ conversation }),
  });
  const data = await readJsonResponse(res, "The local server returned an invalid chat save response.");
  return data.conversation;
}

export async function searchLlmConversations(query) {
  const res = await fetch(`/api/llm/conversations/search?q=${encodeURIComponent(String(query || ""))}`);
  const data = await readJsonResponse(res, "The local server returned invalid search results.");
  return Array.isArray(data.results) ? data.results : [];
}

/** Write the export in the app folder and return its text for the download. */
export async function exportLlmConversation({ conversation, id, format = "md", instruction = "" }) {
  const res = await fetch("/api/llm/export-conversation", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ conversation, id, format, permanentInstruction: String(instruction || "") }),
  });
  const data = await readJsonResponse(res, "The local server returned an invalid export.");
  return data.export;
}

export async function exportAllLlmConversations(instruction = "") {
  const res = await fetch("/api/llm/export-all", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ permanentInstruction: String(instruction || "") }) });
  const data = await readJsonResponse(res, "The conversation folder export failed.");
  return data.export;
}

/** One Markdown file with every saved conversation, model and statistics. */
export async function exportAllLlmConversationsMarkdown(instruction = "") {
  const res = await fetch("/api/llm/export-all-markdown", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ permanentInstruction: String(instruction || "") }) });
  const data = await readJsonResponse(res, "The all-conversations Markdown export failed.");
  return data.export;
}

export async function deleteLlmConversation(id) {
  const res = await fetch("/api/llm/delete-conversation", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id }),
  });
  return await readJsonResponse(res, "The local server returned an invalid chat delete response.");
}

export async function clearLlmConversations() {
  const res = await fetch("/api/llm/clear-conversations", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{}",
  });
  return await readJsonResponse(res, "The local server returned an invalid chat clear response.");
}

export async function searchHuggingFaceModels(query = "", filters = [], page = 1) {
  const params = new URLSearchParams();
  if (query.trim()) params.set("query", query.trim());
  if (filters.length > 0) params.set("filters", filters.join(","));
  params.set("page", String(page));
  const res = await fetch(`/api/huggingface/models?${params.toString()}`);
  const data = await readJsonResponse(res, "Hugging Face model search returned invalid data.");
  return {
    models: Array.isArray(data.models) ? data.models : [],
    source: data.source || "huggingface",
    warning: data.warning || "",
    page: Number(data.page || page),
    hasMore: Boolean(data.hasMore),
  };
}

export async function getServerStatus() {
  const res = await fetch("/api/server/status");
  return await readJsonResponse(res, "The local server returned an invalid server status response.");
}

export async function runTerminalCommand(command, timeoutMs = 30000) {
  const res = await fetch("/api/terminal", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ command, timeoutMs }),
  });
  return await readJsonResponse(res, "The local server returned an invalid terminal response.");
}

export async function getTerminalStatus() {
  const res = await fetch("/api/terminal/status");
  const data = await readJsonResponse(res, "The local server returned an invalid terminal status.");
  if (data && data.shell) return { shell: data.shell, alive: !!data.alive, requestedShell: data.requestedShell || "auto" };
  return { shell: "bash", alive: false, requestedShell: "auto" };
}

export async function resetTerminalSession() {
  const res = await fetch("/api/terminal", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ reset: true }),
  });
  return await readJsonResponse(res, "The local server returned an invalid terminal response.");
}

export async function switchTerminalShell(shell) {
  const res = await fetch("/api/terminal", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ shell }),
  });
  const data = await readJsonResponse(res, "The local server returned an invalid terminal response.");
  return { changed: !!data.changed, shell: data.shell || shell, ok: !!data.ok };
}

export async function startTerminalSession() {
  const res = await fetch("/api/terminal", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ start: true }),
  });
  const data = await readJsonResponse(res, "The local server returned an invalid terminal response.");
  return { alive: !!data.alive, shell: data.shell || "" };
}

export async function stopTerminalSession() {
  const res = await fetch("/api/terminal", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ stop: true }),
  });
  const data = await readJsonResponse(res, "The local server returned an invalid terminal response.");
  return { stopped: !!data.stopped };
}

// Run a command with live-streamed output. Returns { exitCode, timedout, unavailable }.
// If the endpoint is missing (old server), returns unavailable: true so the caller can fall back.
export async function streamTerminalCommand(command, timeoutMs = 60000, onChunk = () => {}) {
  let res;
  try {
    res = await fetch("/api/terminal/stream", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ command, timeoutMs }),
    });
  } catch (err) {
    return { missing: true, error: err.message };
  }
  if (!res.ok || !res.body || !res.body.getReader) {
    return { missing: true, error: `Stream endpoint returned ${res.status}` };
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let exitCode = 0;
  let timedout = false;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const exitIdx = buffer.indexOf("__CB_EXIT__");
      if (exitIdx !== -1) {
        const rest = buffer.slice(exitIdx + "__CB_EXIT__".length);
        const m = rest.match(/^(-?\d+)/);
        exitCode = m ? parseInt(m[1], 10) : 0;
        timedout = rest.includes("__CB_TIMEOUT__");
        onChunk(buffer.slice(0, exitIdx));
        buffer = "";
        break;
      }
      onChunk(buffer);
      buffer = "";
    }
  } catch (err) {
    return { streamError: true, error: err.message };
  }
  return { exitCode, timedout, unavailable: false };
}

export async function startLlm(model, options = {}) {
  const res = await fetch("/api/llm/start", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      threads: options.threads,
      contextSize: options.contextSize,
      gpuLayers: options.gpuLayers,
      enableThinking: options.enableThinking,
      flashAttn: options.flashAttn,
      cacheTypeK: options.cacheTypeK,
      cacheTypeV: options.cacheTypeV,
      mlock: options.mlock,
      mmap: options.mmap,
      cachePrompt: options.cachePrompt,
      defragThold: options.defragThold,
      batchSize: options.batchSize,
      ubatchSize: options.ubatchSize,
      performanceProfile: options.performanceProfile,
      preferredBackend: options.preferredBackend,
    }),
  });
  return await readJsonResponse(res, "The local server returned an invalid text backend response.");
}

export async function stopLlm() {
  const res = await fetch("/api/llm/stop", { method: "POST" });
  return await readJsonResponse(res, "The local server returned an invalid text backend response.");
}

export async function chatWithLlm(messages, options = {}) {
  const res = await fetch("/api/llm/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      messages,
      temperature: options.temperature,
      max_tokens: options.maxTokens,
      // New sampling parameters
      top_p: options.topP,
      top_k: options.topK,
      min_p: options.minP,
      repeat_penalty: options.repeatPenalty,
      frequency_penalty: options.frequencyPenalty,
      presence_penalty: options.presencePenalty,
      seed: options.seed,
      stop: options.stop,
      useWeb: options.useWeb === true,
      timeFilter: options.timeFilter || "any",
    }),
  });
  const data = await readJsonResponse(res, "The local text model returned an invalid response.");
  const content = data?.choices?.[0]?.message?.content;
  if (!content) throw new Error("The text model returned an empty response.");
  return {
    content,
    usage: data?.usage || null
  };
}

export async function testCloudConnection(config) {
  const res = await fetch("/api/cloud/test", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(config),
  });
  return await readJsonResponse(res, "The local server returned an invalid connection test.");
}

export async function chatWithCloud(config, messages, options = {}) {
  const res = await fetch("/api/cloud/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      ...config,
      messages,
      maxTokens: options.maxTokens,
      temperature: options.temperature,
    }),
  });
  return await readJsonResponse(res, "The local server returned an invalid cloud chat response.");
}

export async function streamCloudChat(config, messages, options = {}, onEvent = () => {}) {
  const res = await fetch("/api/cloud/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "text/event-stream" },
    body: JSON.stringify({
      ...config,
      messages,
      stream: true,
      maxTokens: options.maxTokens,
      temperature: options.temperature,
    }),
    signal: options.signal,
  });

  if (!res.ok) {
    const data = await readJsonResponse(res, `The cloud request failed (HTTP ${res.status}).`);
    throw new Error(data.error || `The cloud request failed (HTTP ${res.status}).`);
  }

  const contentType = String(res.headers.get("content-type") || "").toLowerCase();

  // An older local server may answer with one JSON block. Accept it.
  if (contentType.includes("application/json")) {
    const data = await res.json();
    const content = String(data.content || "");
    if (!content.trim()) throw new Error(data.error || "The model returned an empty reply. Try again.");
    onEvent({ type: "delta", content });
    onEvent({ type: "done", usage: data.usage || null, finishReason: data.finishReason || null });
    return { content, usage: data.usage || null, finishReason: data.finishReason || null };
  }

  if (!res.body) throw new Error("This browser cannot read a stream. Try a current browser.");
  const reader = res.body.getReader();
  const decoder = new TextDecoder("utf-8");
  let buffer = "";
  let content = "";
  let usage = null;
  let finishReason = null;
  let done = false;

  const handleBlock = (block) => {
    const data = block
      .split(/\r?\n/)
      .filter((line) => line.startsWith("data:"))
      .map((line) => line.slice(5).trimStart())
      .join("\n")
      .trim();
    if (!data) return;
    let event;
    try {
      event = JSON.parse(data);
    } catch (_) {
      throw new Error("The local server sent an invalid stream chunk. Try again.");
    }
    if (event.type === "error") {
      throw new Error(event.message || "The model stopped with an error. Try again.");
    }
    if (event.type === "delta" && typeof event.content === "string" && event.content) {
      content += event.content;
      onEvent({ type: "delta", content: event.content });
    }
    if (event.type === "done") {
      usage = event.usage || null;
      finishReason = event.finishReason || null;
      done = true;
    }
  };

  try {
    while (!done) {
      const chunk = await reader.read();
      if (chunk.done) break;
      buffer += decoder.decode(chunk.value, { stream: true });
      let match = buffer.match(/\r?\n\r?\n/);
      while (!done && match) {
        const block = buffer.slice(0, match.index);
        buffer = buffer.slice(match.index + match[0].length);
        handleBlock(block);
        match = buffer.match(/\r?\n\r?\n/);
      }
    }
    if (!done && buffer.trim()) handleBlock(buffer);
  } finally {
    try { await reader.cancel(); } catch (_) {}
  }

  if (!content.trim()) throw new Error("The model returned an empty reply. Try again.");
  if (!done) onEvent({ type: "done", usage, finishReason });
  return { content, usage, finishReason };
}

export async function streamChatWithLlm(messages, options = {}, onToken = () => {}) {
  const fetchOpts = {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      messages,
      temperature: options.temperature,
      max_tokens: options.maxTokens,
      stream: true,
      // New sampling parameters
      top_p: options.topP,
      top_k: options.topK,
      min_p: options.minP,
      repeat_penalty: options.repeatPenalty,
      frequency_penalty: options.frequencyPenalty,
      presence_penalty: options.presencePenalty,
      seed: options.seed,
      stop: options.stop,
      useWeb: options.useWeb === true,
      timeFilter: options.timeFilter || "any",
    }),
  };
  if (options.signal) {
    fetchOpts.signal = options.signal;
  }
  const res = await fetch("/api/llm/chat", fetchOpts);

  if (!res.ok) {
    const data = await readJsonResponse(res, `Chat request failed (HTTP ${res.status}).`);
    throw new Error(data.error || `Chat request failed (HTTP ${res.status}).`);
  }
  if (!res.body) throw new Error("Streaming is not supported by this browser.");

  const reader = res.body.getReader();
  const decoder = new TextDecoder("utf-8");
  let buffer = "";
  let content = "";
  let reasoningContent = "";
  let usage = null;
  let timings = null;
  let finishReason = null;
  let webSources = [];

  const normalizeTextDelta = (value) => {
    if (typeof value === "string") return value;
    if (Array.isArray(value)) {
      return value.map((item) => {
        if (typeof item === "string") return item;
        if (typeof item?.text === "string") return item.text;
        if (typeof item?.content === "string") return item.content;
        return "";
      }).join("");
    }
    if (value && typeof value === "object") {
      if (typeof value.text === "string") return value.text;
      if (typeof value.content === "string") return value.content;
    }
    return "";
  };

  const consumeEvent = (eventText) => {
    try {
      const data = eventText
        .split(/\r?\n/)
        .filter((line) => line.startsWith("data:"))
        .map((line) => line.slice(5).trimStart())
        .join("\n")
        .trim();
      if (!data || data === "[DONE]") return data === "[DONE]";

      const eventName = eventText
        .split(/\r?\n/)
        .find((line) => line.startsWith("event:"))
        ?.slice(6)
        .trim();
      const parsed = JSON.parse(data);
      if (eventName === "web_sources") {
        webSources = parsed.sources || [];
        return false;
      }
      const choice = parsed.choices?.[0];
      const token = normalizeTextDelta(
        choice?.delta?.content ??
        choice?.message?.content ??
        choice?.text ??
        parsed.content ??
        parsed.response
      );
      const reasoningToken = normalizeTextDelta(
        choice?.delta?.reasoning_content ??
        choice?.delta?.reasoning ??
        choice?.delta?.thinking ??
        choice?.message?.reasoning_content ??
        parsed.reasoning_content
      );
      if (choice?.finish_reason) finishReason = choice.finish_reason;

      if (token || reasoningToken) {
        content += token;
        reasoningContent += reasoningToken;
        onToken(token, content, reasoningToken, reasoningContent);
      }
      if (parsed.usage) usage = parsed.usage;
      if (parsed.timings) timings = parsed.timings;
      return false;
    } catch (err) {
      console.warn("Failed to parse EventStream JSON:", eventText, err);
      return false;
    }
  };

  let finished = false;
  while (!finished) {
    const { done, value } = await reader.read();
    buffer += decoder.decode(value || new Uint8Array(), { stream: !done });

    const events = buffer.split(/\r?\n\r?\n/);
    buffer = events.pop() || "";
    for (const eventText of events) {
      if (consumeEvent(eventText)) {
        finished = true;
        break;
      }
    }
    if (done) break;
  }

  if (!finished && buffer.trim()) consumeEvent(buffer);
  if (!content && !reasoningContent) throw new Error("The text model returned an empty streamed response.");
  return { content, reasoningContent, usage, timings, finishReason, webSources };
}

export async function searchWeb(query, options = {}) {
  const res = await fetch("/api/web-search", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      query,
      timeFilter: options.timeFilter || "any",
      resultLimit: options.resultLimit,
      fetchLimit: options.fetchLimit,
    }),
  });
  return await readJsonResponse(res, "The local server returned an invalid web search response.");
}

export async function getAgents() {
  const res = await fetch("/api/agents");
  return await readJsonResponse(res, "The local server returned an invalid agents response.");
}

export async function runAgent(agent, prompt, cwd = null, useLocalServer = false) {
  const res = await fetch("/api/agents/run", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ agent, prompt, cwd, useLocalServer }),
  });
  return await readJsonResponse(res, "The local server returned an invalid agent response.");
}

export async function installAgent(agent) {
  const res = await fetch("/api/agents/install", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ agent }),
  });
  return await readJsonResponse(res, "The local server returned an invalid agent install response.");
}

export async function connectAgent(agent, connect = true) {
  const res = await fetch("/api/agents/connect", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ agent, connect }),
  });
  return await readJsonResponse(res, "The local server returned an invalid agent connection response.");
}

export async function getAgentTasks() {
  const res = await fetch("/api/agents/tasks");
  return await readJsonResponse(res, "The local server returned an invalid agent tasks response.");
}

export async function importFromHuggingFace(url, kind = null) {
  const res = await fetch("/api/hf-import", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url, kind }),
  });
  return await readJsonResponse(res, "The local server returned an invalid import response.");
}

export async function getHfImportTasks() {
  const res = await fetch("/api/hf-import/tasks");
  return await readJsonResponse(res, "The local server returned an invalid import tasks response.");
}

// Parallel multi-model download: start / poll / cancel a concurrent batch.
export async function startParallelBatchDownload(items, kind) {
  const res = await fetch("/api/models/batch", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ items, kind }),
  });
  const data = await readJsonResponse(res, "The local server returned an invalid batch download response.");
  return { ok: true, ...data };
}

export async function getParallelBatchProgress() {
  const res = await fetch("/api/models/batch/progress");
  const data = await readJsonResponse(res, "The local server returned an invalid batch progress response.");
  return data;
}

export async function cancelParallelBatchDownload() {
  const res = await fetch("/api/models/batch/cancel", { method: "POST" });
  return await readJsonResponse(res, "The local server returned an invalid batch cancel response.");
}

// Resolve a pasted Hugging Face link (page or direct file) to downloadable file(s).
export async function resolveHuggingFaceLink(url) {
  const res = await fetch("/api/hf/resolve", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url }),
  });
  const data = await readJsonResponse(res, "The local server returned an invalid Hugging Face resolution response.");
  return {
    kind: data.kind || "text",
    sourceUrl: data.sourceUrl || url,
    files: Array.isArray(data.files) ? data.files : [],
  };
}

export async function createDesktopLauncher() {
  const res = await fetch("/api/launcher", { method: "POST" });
  return await readJsonResponse(res, "The local server returned an invalid launcher response.");
}

export async function prewarmTts() {
  const res = await fetch("/api/tts/prewarm", { method: "POST" });
  return await readJsonResponse(res, "The local server returned an invalid prewarm response.");
}

export async function downloadLlmModel(url, filename = null, companion = null, verification = null) {
  const res = await fetch("/api/llm/download-model", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      url,
      filename,
      projectorUrl: companion?.url || "",
      projectorFilename: companion?.filename || "",
      sha256: verification?.sha256 || "",
      sizeBytes: verification?.sizeBytes || 0,
    }),
  });
  return await readJsonResponse(res, "The local server returned an invalid text download response.");
}

export async function testLocalLlm() {
  const res = await fetch("/api/llm/test-local", { method: "POST" });
  return await readJsonResponse(res, "The local model test returned an invalid response.");
}

export async function extractPdfText(file) {
  const res = await fetch("/api/llm/extract-pdf", {
    method: "POST",
    headers: {
      "Content-Type": "application/pdf",
      "X-Filename": encodeURIComponent(file?.name || "document.pdf"),
    },
    body: file,
  });
  return await readJsonResponse(res, "The local PDF reader returned an invalid response.");
}

export async function importLlmModel(file, onProgress, signal) {
  return await uploadModelFileToEndpoint(file, "/api/llm/import-model", onProgress, signal);
}

export async function browseLlmModelPath(folderPath = "") {
  const res = await fetch("/api/llm/import-path/browse", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ path: folderPath }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.ok === false) {
    const err = new Error(data.error || "This folder cannot be opened.");
    err.code = data.code || "IMPORT_PATH_BROWSE";
    throw err;
  }
  return data;
}

export async function inspectLlmModelPath(sourcePath) {
  const res = await fetch("/api/llm/import-path/inspect", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ path: sourcePath }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.ok === false) {
    const err = new Error(data.error || "This file cannot be imported.");
    err.code = data.code || "IMPORT_PATH_INVALID";
    throw err;
  }
  return data.file;
}

export async function importLlmModelFromPath(sourcePath, mode = "copy") {
  const res = await fetch("/api/llm/import-path", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ path: sourcePath, mode }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.ok === false) {
    const err = new Error(data.error || "The model could not be imported.");
    err.code = data.code || "IMPORT_PATH_FAILED";
    throw err;
  }
  return data;
}

export async function verifyLlmModel(filename) {
  const res = await fetch("/api/llm/verify-model", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ filename }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.ok === false) {
    const err = new Error(data.error || "Could not verify the model hash.");
    err.code = data.code || "VERIFY_FAILED";
    err.expectedSha256 = data.expectedSha256 || "";
    err.actualSha256 = data.actualSha256 || "";
    throw err;
  }
  return data.verification;
}

export async function deleteLlmModel(filename, force = false) {
  const res = await fetch("/api/llm/delete-model", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ filename, force: force === true }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.ok === false) {
    const err = new Error(data.error || "Could not delete the text model.");
    err.code = data.code || "DELETE_FAILED";
    err.usedBy = Array.isArray(data.usedBy) ? data.usedBy : [];
    throw err;
  }
  return data;
}

export async function getSpeechStatus() {
  try {
    const res = await fetch("/api/speech/status");
    return await readJsonResponse(res, "The local server returned invalid speech backend status.");
  } catch (err) {
    return { ready: false, running: false, backendInstalled: false, error: err.message, settings: {} };
  }
}

export async function listSpeechModels() {
  const res = await fetch("/api/speech/models");
  const data = await readJsonResponse(res, "The local server returned invalid speech model data.");
  return data.models || [];
}

export async function startSpeech(model, options = {}) {
  const res = await fetch("/api/speech/start", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      language: options.language || "auto",
      threads: options.threads,
      backendPreference: options.backendPreference || "auto",
    }),
  });
  return await readJsonResponse(res, "The local server returned an invalid speech start response.");
}

export async function stopSpeech() {
  const res = await fetch("/api/speech/stop", { method: "POST" });
  return await readJsonResponse(res, "The local server returned an invalid speech stop response.");
}

export async function transcribeSpeech(fileOrBlob, options = {}) {
  const params = new URLSearchParams();
  if (options.model) params.set("model", options.model);
  if (options.language) params.set("language", options.language);
  if (options.filename) params.set("filename", options.filename);
  if (options.threads) params.set("threads", String(options.threads));
  if (options.backendPreference) params.set("backendPreference", options.backendPreference);
  if (options.translate) params.set("translate", "true");

  const res = await fetch(`/api/speech/transcribe?${params.toString()}`, {
    method: "POST",
    headers: { "Content-Type": "audio/wav" },
    body: fileOrBlob,
    signal: options.signal,
  });
  const data = await readJsonResponse(res, "The local server returned an invalid transcription response.");
  return data.transcription;
}

export async function downloadSpeechModel(modelIdOrUrl, filename = null) {
  const isUrl = /^https?:\/\//i.test(String(modelIdOrUrl || ""));
  const res = await fetch("/api/speech/download-model", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: isUrl ? "" : modelIdOrUrl,
      url: isUrl ? modelIdOrUrl : "",
      filename,
    }),
  });
  return await readJsonResponse(res, "The local server returned an invalid speech download response.");
}

export async function importSpeechModel(file, onProgress, signal) {
  return await uploadModelFileToEndpoint(file, "/api/speech/import-model", onProgress, signal);
}

export async function deleteSpeechModel(filename) {
  const res = await fetch("/api/speech/delete-model", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ filename }),
  });
  return await readJsonResponse(res, "The local server returned an invalid speech model delete response.");
}

export async function listSpeechTranscriptions() {
  const res = await fetch("/api/speech/transcriptions");
  const data = await readJsonResponse(res, "The local server returned invalid transcription history.");
  return data.transcriptions || [];
}

export async function deleteSpeechTranscription(filename) {
  const res = await fetch("/api/speech/delete-transcription", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ filename }),
  });
  return await readJsonResponse(res, "The local server returned an invalid speech transcription delete response.");
}

export async function getTtsStatus() {
  try {
    const res = await fetch("/api/tts/status");
    return await readJsonResponse(res, "The local server returned invalid TTS runtime status.");
  } catch (err) {
    return { ready: false, running: false, runtimeInstalled: false, error: err.message, settings: {}, voices: [] };
  }
}

export async function listTtsModels() {
  const res = await fetch("/api/tts/models");
  const data = await readJsonResponse(res, "The local server returned invalid TTS model data.");
  return data.models || [];
}

export async function startTts(model, options = {}) {
  const res = await fetch("/api/tts/start", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      voice: options.voice,
      speed: options.speed,
    }),
  });
  return await readJsonResponse(res, "The local server returned an invalid TTS start response.");
}

export async function stopTts() {
  const res = await fetch("/api/tts/stop", { method: "POST" });
  return await readJsonResponse(res, "The local server returned an invalid TTS stop response.");
}

export async function speakTts(text, options = {}) {
  const res = await fetch("/api/tts/speak", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      text,
      model: options.model,
      voice: options.voice,
      speed: options.speed,
    }),
    signal: options.signal,
  });
  const data = await readJsonResponse(res, "The local server returned an invalid TTS response.");
  return data.output;
}

export async function downloadTtsModel(modelIdOrUrl, filename = null) {
  const res = await fetch("/api/tts/download-model", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: modelIdOrUrl,
      filename,
    }),
  });
  return await readJsonResponse(res, "The local server returned an invalid TTS download response.");
}

export async function importTtsModel(file, onProgress, signal) {
  return await uploadModelFileToEndpoint(file, "/api/tts/import-model", onProgress, signal);
}

export async function deleteTtsModel(filename) {
  const res = await fetch("/api/tts/delete-model", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ filename }),
  });
  return await readJsonResponse(res, "The local server returned an invalid TTS model delete response.");
}

export async function listTtsOutputs() {
  const res = await fetch("/api/tts/outputs");
  const data = await readJsonResponse(res, "The local server returned invalid TTS output history.");
  return data.outputs || [];
}

export async function deleteTtsOutput(filename) {
  const res = await fetch("/api/tts/delete-output", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ filename }),
  });
  return await readJsonResponse(res, "The local server returned an invalid TTS output delete response.");
}

export async function getMusic() {
  const res = await fetch("/api/music");
  return await readJsonResponse(res, "The local server returned an invalid music list.");
}

export async function generateMusic(payload) {
  const res = await fetch("/api/music/generate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return await readJsonResponse(res, "The local server returned an invalid music response.");
}

export async function processMusic(payload) {
  const res = await fetch("/api/music/process", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return await readJsonResponse(res, "The local server returned an invalid audio processing response.");
}

export async function deleteMusic(id) {
  const res = await fetch("/api/music/delete", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id }),
  });
  return await readJsonResponse(res, "The local server returned an invalid delete response.");
}

// ── Setup status / plugins / video / model history ──────────────────────────
export async function getSetupStatus() {
  const res = await fetch("/api/setup/status");
  return await readJsonResponse(res, "The local server returned an invalid setup status.");
}

export async function getPlugins() {
  const res = await fetch("/api/plugins");
  return await readJsonResponse(res, "The local server returned an invalid plugins response.");
}

export async function savePlugins(plugins) {
  const res = await fetch("/api/plugins", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ plugins }),
  });
  return await readJsonResponse(res, "The local server returned an invalid plugins save response.");
}

export async function scaffoldPlugin(payload) {
  const res = await fetch("/api/plugins/scaffold", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return await readJsonResponse(res, "The local server returned an invalid scaffold response.");
}

export async function runExternalPlugin(key, payload = {}) {
  const res = await fetch(`/api/plugins/${encodeURIComponent(key)}/run`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return await readJsonResponse(res, "The local server returned an invalid plugin run response.");
}

export async function getVideoConfig() {
  const res = await fetch("/api/video/config");
  return await readJsonResponse(res, "The local server returned an invalid video config response.");
}

export async function saveVideoConfig(config) {
  const res = await fetch("/api/video/config", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(config),
  });
  return await readJsonResponse(res, "The local server returned an invalid video config save response.");
}

export async function generateVideo(payload) {
  const res = await fetch("/api/video/generate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return await readJsonResponse(res, "The local server returned an invalid video generate response.");
}

export async function getVideoTasks() {
  const res = await fetch("/api/video/tasks");
  return await readJsonResponse(res, "The local server returned an invalid video tasks response.");
}

export async function listVideoHistory() {
  const res = await fetch("/api/video/history");
  return await readJsonResponse(res, "The local server returned an invalid video history response.");
}

export async function deleteVideo(id) {
  const res = await fetch("/api/video/delete", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id }),
  });
  return await readJsonResponse(res, "The local server returned an invalid video delete response.");
}

export async function getModelHistory() {
  const res = await fetch("/api/history/models");
  return await readJsonResponse(res, "The local server returned an invalid model history response.");
}

export async function getLlmRecommendations(useCase = "chat", limit = 10) {
  try {
    const res = await fetch(`/api/llm/recommend?useCase=${encodeURIComponent(useCase)}&limit=${limit}`);
    const data = await res.json();
    if (!res.ok || !data.ok) return null;
    return data.recommendations;
  } catch (_) {
    return null;
  }
}

export async function listGeneratedOutputs() {
  try {
    const res = await fetch("/api/outputs");
    const data = await res.json();
    return data.outputs || [];
  } catch (_) {
    return [];
  }
}

export async function saveGeneratedOutput(image, metadata, thumbnail = "") {
  const res = await fetch("/api/save-output", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ image, metadata, thumbnail }),
  });
  const data = await readJsonResponse(res, "The local server returned an invalid save response.");
  return data.output;
}

/** Cache a canvas-made thumbnail for an image that has none yet. */
export async function saveOutputThumbnail(filename, image) {
  const res = await fetch("/api/output-thumb", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ filename, image }),
  });
  return await readJsonResponse(res, "The local server returned an invalid thumbnail response.");
}

export async function deleteGeneratedOutputs(outputs) {
  const res = await fetch("/api/delete-outputs", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ outputs }),
  });
  return await readJsonResponse(res, "The local server returned an invalid delete response.");
}

// List model files from the models folder (via management API in web mode)
export async function listModelsFromDisk() {
  try {
    const [modelRes, openvino] = await Promise.all([
      fetch("/api/models"),
      listOpenVinoModels().catch(() => ({ supported: false, models: [] })),
    ]);
    const data = await modelRes.json();
    const normalModels = (data.models || []).map(normalizeModel);
    const openvinoModels = openvino.supported
      ? (openvino.models || []).filter((model) => model.installed).map((model) => normalizeModel({
          filename: model.id,
          name: model.name,
          sizeBytes: model.sizeBytes,
          size: model.size,
          format: "OpenVINO",
          backendType: "openvino-npu",
          resolution: model.resolution,
        }))
      : [];
    return [...normalModels, ...openvinoModels];
  } catch (_) {
    return [];
  }
}

export async function listOpenVinoModels() {
  const res = await fetch("/api/openvino-models");
  return await readJsonResponse(res, "The local server returned invalid OpenVINO model data.");
}

// Generate image (T2I / I2I)
// Handles API calls to sd-server. If the server is unreachable or returns an error,
// we surface that error to the UI instead of silently returning a fake placeholder.
export async function generateImage(prompt, negativePrompt, constraints, activeModelName, inputImageBase64, onProgress, signal) {
  console.log("Initiating image generation:", { prompt, negativePrompt, constraints, activeModelName });
  const startTime = Date.now();

  // Prepare payload based on standard stable-diffusion.cpp REST endpoint schemas
  const payload = {
    prompt: prompt,
    negative_prompt: negativePrompt || "",
    width: constraints.width || 512,
    height: constraints.height || 512,
    steps: constraints.steps || 20,
    cfg_scale: constraints.cfgScale || 7.0,
    seed: constraints.seed === -1 ? Math.floor(Math.random() * 1000000) : constraints.seed,
    sampler: constraints.sampler || "euler_a",
    image: inputImageBase64 || null, // Image to image source (base64)
    denoising_strength: constraints.denoisingStrength || 0.7,
  };

  if (constraints.backendType === "openvino-npu") {
    if (inputImageBase64) {
      throw new Error("OpenVINO NPU test mode currently supports text-to-image only.");
    }
    const response = await fetch("/api/openvino-generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal,
      body: JSON.stringify({
        prompt: payload.prompt,
        negative_prompt: payload.negative_prompt,
        steps: payload.steps,
        cfg_scale: payload.cfg_scale,
        seed: payload.seed,
        width: payload.width,
        height: payload.height,
      }),
    });
    const data = await readJsonResponse(response, "The local server returned an invalid OpenVINO generation response.");
    const imgB64 = data?.data?.[0]?.b64_json;
    if (!imgB64) throw new Error("OpenVINO generation did not return an image.");
    const normalizedB64 = String(imgB64).replace(/^data:[^;]+;base64,/, "");
    const header = atob(normalizedB64.slice(0, 24));
    const isPng = header.charCodeAt(0) === 0x89 && header.slice(1, 4) === "PNG";
    const isJpeg = header.charCodeAt(0) === 0xff && header.charCodeAt(1) === 0xd8 && header.charCodeAt(2) === 0xff;
    const isWebp = header.slice(0, 4) === "RIFF" && header.slice(8, 12) === "WEBP";
    if (!isPng && !isJpeg && !isWebp) {
      throw new Error("OpenVINO generation returned an invalid image payload instead of a real PNG/JPEG/WebP.");
    }
    const durationSec = Number(data.duration_sec) || parseFloat(((Date.now() - startTime) / 1000).toFixed(1));
    return {
      image: `data:image/png;base64,${normalizedB64}`,
      seed: data.data?.[0]?.seed ?? payload.seed,
      duration_sec: durationSec,
    };
  }

  const baseUrl = await getBackendBaseUrl();


  // Use the sdapi endpoints for both modes. The OpenAI-compatible endpoint
  // ignores native generation fields such as seed, steps, CFG, and sampler.
  const isImg2Img = !!payload.image;
  let endpoint = `${baseUrl}/sdapi/v1/txt2img`;

  let genBody = {
    prompt:           payload.prompt,
    negative_prompt:  payload.negative_prompt || "",
    width:            payload.width,
    height:           payload.height,
    steps:            payload.steps,
    cfg_scale:        payload.cfg_scale,
    seed:             payload.seed,
    sampler_name:     payload.sampler || "euler_a",
    batch_size:       1,
  };

  // img2img extra fields
  if (isImg2Img) {
    const initBase64 = String(payload.image).replace(/^data:[^;]+;base64,/, "");
    endpoint = `${baseUrl}/sdapi/v1/img2img`;
    genBody = {
      init_images:        [initBase64],
      prompt:             payload.prompt,
      negative_prompt:    payload.negative_prompt || "",
      denoising_strength: payload.denoising_strength || 0.7,
      steps:              payload.steps,
      cfg_scale:          payload.cfg_scale,
      seed:               payload.seed,
      width:              payload.width,
      height:             payload.height,
      sampler_name:       payload.sampler || "euler_a",
      sample_method:      payload.sampler || "euler_a",
      batch_size:         1,
      n_iter:             1,
      send_images:        true,
      save_images:        false,
    };
  }

  // Attempt real HTTP call
  try {
    const response = await fetch(endpoint, {
      method:  "POST",
      headers: { "Content-Type": "application/json" },
      signal:  signal,
      body:    JSON.stringify(genBody),
    });

    if (response.ok) {
      const data = await response.json();
      // Response: { data: [{ b64_json: "..." }] }
      const imgB64 = data?.data?.[0]?.b64_json ?? data?.images?.[0];
      if (imgB64) {
        const normalizedB64 = String(imgB64).replace(/^data:[^;]+;base64,/, "");
        const header = atob(normalizedB64.slice(0, 24));
        const isPng = header.charCodeAt(0) === 0x89 && header.slice(1, 4) === "PNG";
        const isJpeg = header.charCodeAt(0) === 0xff && header.charCodeAt(1) === 0xd8 && header.charCodeAt(2) === 0xff;
        const isWebp = header.slice(0, 4) === "RIFF" && header.slice(8, 12) === "WEBP";
        if (!isPng && !isJpeg && !isWebp) {
          throw new Error("Generation returned an invalid image payload instead of a real PNG/JPEG/WebP.");
        }
        const durationSec = parseFloat(((Date.now() - startTime) / 1000).toFixed(1));
        return {
          image:        `data:image/png;base64,${normalizedB64}`,
          seed:         data.data?.[0]?.seed ?? payload.seed,
          duration_sec: durationSec,
        };
      }
    } else {
      let errMsg = `Generation failed (HTTP ${response.status})`;
      try {
        const errJson = await response.json();
        if (errJson?.detail || errJson?.error?.message) {
          errMsg = errJson.detail || errJson.error.message;
        }
      } catch (_) {}
      throw new Error(errMsg);
    }
  } catch (err) {
    if (err.name === "AbortError" || err.message.startsWith("Generation failed")) throw err;
    console.warn("Could not reach local server.", err);
    throw new Error(
      "The image generation server is not responding or crashed. " +
      "Try restarting the backend from Model Manager, or check the terminal for a backend error."
    );
  }
}

// Perform model file import (copy to USB in Tauri, simulated in Web mode)
export async function importModelFile(sourcePath, onProgress, signal) {
  if (sourcePath instanceof File) {
    const file = sourcePath;
    const isLocalMode = isLocalServerMode();
    if (!isLocalMode) {
      throw new Error("File import requires the local image generator server.");
    }

    await uploadModelFile(file, onProgress, signal);
    return { response: "Model imported successfully" };
  }

  if (isTauri()) {
    const { listen } = await import("@tauri-apps/api/event");
    
    let unlisten = null;
    if (onProgress) {
      unlisten = await listen("import-progress", (event) => {
        onProgress(event.payload);
      });
    }

    try {
      const response = await invoke("import_model_file", { sourcePath });
      return { response, unlisten };
    } catch (e) {
      if (unlisten) unlisten();
      throw e;
    }
  }

  // Fallback simulation in browser
  const filename = sourcePath.split(/[\\/]/).pop() || "imported_model.gguf";
  console.log(`Web Mode: Simulating copying ${filename} to USB models folder`);
  
  const totalSteps = 40;
  const start = Date.now();

  for (let i = 1; i <= totalSteps; i++) {
    if (signal?.aborted) {
      throw new DOMException("The user aborted a request.", "AbortError");
    }
    await new Promise((r) => setTimeout(r, 150)); // ~6 seconds copy total
    const progress = (i / totalSteps) * 100;
    const elapsedSecs = (Date.now() - start) / 1000;
    const speed = 40 + Math.sin(i) * 5 + Math.random() * 2; // ~42 MB/s
    const eta = (totalSteps - i) * 0.15;

    if (onProgress) {
      onProgress({
        filename,
        progress,
        speed_mb_s: speed,
        eta_secs: eta,
        status: "Copying to USB..."
      });
    }
  }

  // Save to localStorage
  const saved = localStorage.getItem("imported-models");
  const imported = saved ? JSON.parse(saved) : [];
  if (!imported.includes(filename)) {
    imported.push({ filename, sizeBytes: 0, size: "Unknown" });
    localStorage.setItem("imported-models", JSON.stringify(imported));
  }

  return { response: "Model imported successfully" };
}

function uploadModelFile(file, onProgress, signal) {
  return uploadModelFileToEndpoint(file, "/api/import-model", onProgress, signal);
}

function uploadModelFileToEndpoint(file, endpoint, onProgress, signal) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const startedAt = Date.now();
    let abortedByUser = false;

    xhr.open("POST", `${endpoint}?filename=${encodeURIComponent(file.name)}`);
    xhr.setRequestHeader("Content-Type", "application/octet-stream");

    const abortUpload = () => {
      abortedByUser = true;
      xhr.abort();
    };
    if (signal) {
      if (signal.aborted) {
        abortUpload();
      } else {
        signal.addEventListener("abort", abortUpload, { once: true });
      }
    }

    xhr.upload.onprogress = (event) => {
      if (!event.lengthComputable || !onProgress) return;

      const elapsedSecs = Math.max(0.1, (Date.now() - startedAt) / 1000);
      const speedBytes = event.loaded / elapsedSecs;
      const remainingBytes = Math.max(0, event.total - event.loaded);
      onProgress({
        filename: file.name,
        progress: (event.loaded / event.total) * 100,
        speed_mb_s: speedBytes / (1024 * 1024),
        eta_secs: remainingBytes / Math.max(1, speedBytes),
        status: "Copying to models folder..."
      });
    };

    xhr.onload = () => {
      let data = {};
      try {
        data = JSON.parse(xhr.responseText || "{}");
      } catch (_) {}

      if (xhr.status >= 200 && xhr.status < 300 && data.ok !== false) {
        if (onProgress) {
          onProgress({
            filename: file.name,
            progress: 100,
            speed_mb_s: 0,
            eta_secs: 0,
            status: "Import complete"
          });
        }
        resolve(data);
      } else {
        reject(new Error(data.error || `Import failed (HTTP ${xhr.status})`));
      }
    };

    xhr.onerror = () => reject(new Error("Import failed while uploading the file."));
    xhr.onabort = () => reject(new DOMException(abortedByUser ? "Import cancelled by user." : "Import aborted.", "AbortError"));
    xhr.send(file);
  });
}

// Delete model file (Tauri disk deletion or localStorage cleanup)
export async function deleteModel(filename) {
  if (isTauri()) {
    return await invoke("delete_model_file", { filename });
  }

  if (isLocalServerMode()) {
    try {
      const res = await fetch("/api/delete-model", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ filename })
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to delete model file");
      }
      return data;
    } catch (err) {
      console.error("Failed to delete model via local API:", err);
      throw err;
    }
  }

  // Browser Mode
  const saved = localStorage.getItem("imported-models");
  let imported = saved ? JSON.parse(saved) : [];
  imported = imported.filter((model) => normalizeModel(model).filename !== filename);
  localStorage.setItem("imported-models", JSON.stringify(imported));
  return `Simulated deletion of ${filename} from browser session`;
}

// Ping the server to check if it is active and responding
export async function pingServer() {
  const baseUrl = await getBackendBaseUrl();
  try {
    const response = await fetch(`${baseUrl}/v1/models`, { method: "GET" });
    return response.ok;
  } catch (e) {
    return false;
  }
}

// Wait for the server to be ready by polling
export async function waitForServerReady(maxAttempts = 30) {
  const attempts = isTauri() || isLocalServerMode() ? maxAttempts : 3;
  for (let i = 0; i < attempts; i++) {
    let ok = false;
    if (isLocalServerMode()) {
      const status = await getBackendStatus();
      ok = Boolean(status.ready);
    } else {
      ok = await pingServer();
    }
    if (ok) return true;
    await new Promise((r) => setTimeout(r, 500)); // check every 500ms
  }
  return false;
}

// Start model file download from a URL on the server
export async function downloadModel(url) {
  try {
    const res = await fetch("/api/download-model", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url })
    });
    return await res.json();
  } catch (e) {
    console.error("Failed to start model download:", e);
    return { ok: false, error: e.message };
  }
}

export async function downloadOpenVinoModel(modelId) {
  try {
    const res = await fetch("/api/download-openvino-model", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model_id: modelId })
    });
    return await readJsonResponse(res, "The local server returned an invalid OpenVINO download response.");
  } catch (e) {
    console.error("Failed to start OpenVINO model download:", e);
    return { ok: false, error: e.message };
  }
}

export async function pauseModelDownload() {
  try {
    const res = await fetch("/api/pause-download", { method: "POST" });
    return await res.json();
  } catch (e) {
    return { ok: false, error: e.message };
  }
}

export async function resumeModelDownload() {
  try {
    const res = await fetch("/api/resume-download", { method: "POST" });
    return await res.json();
  } catch (e) {
    return { ok: false, error: e.message };
  }
}

export async function cancelModelDownload() {
  try {
    const res = await fetch("/api/cancel-download", { method: "POST" });
    return await res.json();
  } catch (e) {
    console.error("Failed to cancel model download:", e);
    return { ok: false, error: e.message };
  }
}

// Get the server-side model download progress
export async function getDownloadProgress() {
  try {
    const res = await fetch("/api/download-progress");
    return await res.json();
  } catch (e) {
    console.error("Failed to get download progress:", e);
    return { active: false, error: e.message };
  }
}

// Get the server-side image generation progress
export async function getGenerationProgress() {
  try {
    const res = await fetch("/api/generation-progress");
    return await res.json();
  } catch (e) {
    console.error("Failed to get generation progress:", e);
    return { active: false, error: e.message };
  }
}


// ---- Studio Code Agent ------------------------------------------------------

async function agentJson(path, options = {}) {
  const res = await fetch(path, {
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  let data = null;
  try { data = await res.json(); } catch (_) { data = null; }
  if (!res.ok || (data && data.ok === false)) {
    throw new Error((data && data.error) || `Agent request failed (HTTP ${res.status}).`);
  }
  return data;
}

export async function getAgentInfo() {
  try {
    return await agentJson("/api/agent/tools");
  } catch (e) {
    return { ok: false, error: e.message };
  }
}

export async function getAgentSettings() {
  return agentJson("/api/agent/settings");
}

export async function saveAgentSettings(patch) {
  return agentJson("/api/agent/settings", {
    method: "POST",
    body: JSON.stringify(patch),
  });
}

export async function listAgentSessions() {
  try {
    return await agentJson("/api/agent/sessions");
  } catch (e) {
    return { ok: false, error: e.message, sessions: [] };
  }
}

export async function createAgentSession({ workspace = "", autoApprove = false } = {}) {
  return agentJson("/api/agent/sessions", {
    method: "POST",
    body: JSON.stringify({ workspace, autoApprove }),
  });
}

export async function getAgentSession(id) {
  return agentJson(`/api/agent/sessions/${encodeURIComponent(id)}`);
}

export async function sendAgentMessage(id, message) {
  return agentJson(`/api/agent/sessions/${encodeURIComponent(id)}/message`, {
    method: "POST",
    body: JSON.stringify({ message }),
  });
}

export async function stopAgentSession(id) {
  return agentJson(`/api/agent/sessions/${encodeURIComponent(id)}/stop`, { method: "POST" });
}

export async function resetAgentSession(id) {
  return agentJson(`/api/agent/sessions/${encodeURIComponent(id)}/reset`, { method: "POST" });
}

export async function deleteAgentSession(id) {
  try {
    return await agentJson(`/api/agent/sessions/${encodeURIComponent(id)}`, { method: "DELETE" });
  } catch (e) {
    return { ok: false, error: e.message };
  }
}

export async function approveAgentSession(id, approved, allowSession = false) {
  return agentJson(`/api/agent/sessions/${encodeURIComponent(id)}/approve`, {
    method: "POST",
    body: JSON.stringify({ approved, allowSession }),
  });
}

export async function getAgentDir(id, path = ".") {
  return agentJson(`/api/agent/sessions/${encodeURIComponent(id)}/files?path=${encodeURIComponent(path)}`);
}

export async function getAgentFile(id, path) {
  return agentJson(`/api/agent/sessions/${encodeURIComponent(id)}/file?path=${encodeURIComponent(path)}`);
}

// ---- Coach Studio ----------------------------------------------------------

async function coachJson(path, options = {}) {
  const res = await fetch(path, {
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  let data = null;
  try { data = await res.json(); } catch (_) { data = null; }
  if (!res.ok || (data && data.ok === false)) {
    throw new Error((data && data.error) || `Coach request failed (HTTP ${res.status}).`);
  }
  return data;
}

export async function getCoachState() {
  try {
    return await coachJson("/api/coach");
  } catch (e) {
    return { ok: false, error: e.message };
  }
}

export async function updateCoachProfile(patch) {
  return coachJson("/api/coach/profile", { method: "POST", body: JSON.stringify(patch) });
}

export async function createCoachPlan(options) {
  return coachJson("/api/coach/plan", { method: "POST", body: JSON.stringify(options) });
}

export async function markCoachSession(payload) {
  return coachJson("/api/coach/session", { method: "POST", body: JSON.stringify(payload) });
}

export async function logCoachCheckin(payload) {
  return coachJson("/api/coach/checkin", { method: "POST", body: JSON.stringify(payload) });
}

export async function addCoachHabit(habit) {
  return coachJson("/api/coach/habits", { method: "POST", body: JSON.stringify(habit) });
}

export async function toggleCoachHabit(id, date) {
  return coachJson(`/api/coach/habits/${encodeURIComponent(id)}/toggle`, {
    method: "POST",
    body: JSON.stringify({ date }),
  });
}

export async function deleteCoachHabit(id) {
  return coachJson(`/api/coach/habits/${encodeURIComponent(id)}`, { method: "DELETE" });
}

export async function addCoachMemory(memory) {
  return coachJson("/api/coach/memory", { method: "POST", body: JSON.stringify(memory) });
}

export async function deleteCoachMemory(id) {
  return coachJson(`/api/coach/memory/${encodeURIComponent(id)}`, { method: "DELETE" });
}

export async function setCoachSkill(key, enabled) {
  return coachJson("/api/coach/skills", { method: "POST", body: JSON.stringify({ key, enabled }) });
}

export async function createCoachSkill(skill) {
  return coachJson("/api/coach/skills/create", { method: "POST", body: JSON.stringify(skill) });
}

export async function deleteCoachSkill(key) {
  return coachJson(`/api/coach/skills/${encodeURIComponent(key)}`, { method: "DELETE" });
}

export async function addCoachMcpServer(server) {
  return coachJson("/api/coach/mcp", { method: "POST", body: JSON.stringify(server) });
}

export async function connectCoachMcp(id) {
  return coachJson(`/api/coach/mcp/${encodeURIComponent(id)}/connect`, { method: "POST" });
}

export async function disconnectCoachMcp(id) {
  return coachJson(`/api/coach/mcp/${encodeURIComponent(id)}/disconnect`, { method: "POST" });
}

export async function deleteCoachMcpServer(id) {
  return coachJson(`/api/coach/mcp/${encodeURIComponent(id)}`, { method: "DELETE" });
}

export async function callCoachMcpTool(id, tool, args) {
  return coachJson(`/api/coach/mcp/${encodeURIComponent(id)}/call`, {
    method: "POST",
    body: JSON.stringify({ tool, arguments: args || {} }),
  });
}

export async function sendCoachMessage(message) {
  return coachJson("/api/coach/messages", { method: "POST", body: JSON.stringify({ message }) });
}

export async function resetCoachChat() {
  return coachJson("/api/coach/reset", { method: "POST" });
}

export async function stopCoach() {
  return coachJson("/api/coach/stop", { method: "POST" });
}

// ── Control Center: orchestrator, setup wizard, migration, Jarvis ───────────

async function studioJson(url, options = {}) {
  const res = await fetch(url, {
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  let data = null;
  try { data = await res.json(); } catch (_) { data = null; }
  if (!res.ok || (data && data.ok === false)) {
    const error = new Error((data && data.error) || `Request failed (HTTP ${res.status}).`);
    error.status = res.status;
    error.code = data && data.code;
    throw error;
  }
  return data;
}

export async function getOrchestratorState() {
  return studioJson("/api/orchestrator/state");
}

export async function autoLoadModel(task = "agent", force = false) {
  return studioJson("/api/orchestrator/auto", { method: "POST", body: JSON.stringify({ task, force }) });
}

export async function loadOrchestratedModel(model, kind = "") {
  return studioJson("/api/orchestrator/load", { method: "POST", body: JSON.stringify({ model, kind }) });
}

export async function unloadOrchestratedModel(kind = "text") {
  return studioJson("/api/orchestrator/unload", { method: "POST", body: JSON.stringify({ kind }) });
}

export async function getStudioPermissions() {
  return studioJson("/api/orchestrator/permissions");
}

export async function saveStudioPermissions(permissions, mode = "replace") {
  return studioJson("/api/orchestrator/permissions", {
    method: "POST",
    body: JSON.stringify({ permissions, mode }),
  });
}

export async function setAgentSessionPermissions(id, permissions, mode = "merge") {
  return studioJson(`/api/agent/sessions/${encodeURIComponent(id)}/permissions`, {
    method: "POST",
    body: JSON.stringify({ permissions, mode }),
  });
}

export async function getSetupWizard() {
  return studioJson("/api/setup/wizard");
}

export async function getNetworkAccess() {
  return studioJson("/api/network");
}

export async function setNetworkAccess(enabled) {
  return studioJson("/api/network", { method: "POST", body: JSON.stringify({ enabled: Boolean(enabled) }) });
}

export async function setLocalOnlyMode(enabled) {
  return studioJson("/api/network/local-only", { method: "POST", body: JSON.stringify({ enabled: Boolean(enabled) }) });
}

export async function rotateNetworkCode() {
  return studioJson("/api/network/code", { method: "POST" });
}

export async function forgetNetworkDevices() {
  return studioJson("/api/network/forget-devices", { method: "POST" });
}

export async function completeSetupWizard(step = "done") {
  return studioJson("/api/setup/wizard/complete", { method: "POST", body: JSON.stringify({ completed: true, step }) });
}

export async function resetSetupWizard() {
  return studioJson("/api/setup/wizard/reset", { method: "POST" });
}

export async function downloadSuggestedModel(id) {
  return studioJson("/api/setup/wizard/download", { method: "POST", body: JSON.stringify({ id }) });
}

export async function getMigrationPlan(target, scopes = ["data", "skills"]) {
  const params = new URLSearchParams({ target, scopes: scopes.join(",") });
  return studioJson(`/api/migrate/plan?${params.toString()}`);
}

export async function startMigration(target, scopes = ["data", "skills"], dryRun = false) {
  return studioJson("/api/migrate/start", {
    method: "POST",
    body: JSON.stringify({ target, scopes, dryRun }),
  });
}

export async function getMigrationStatus() {
  return studioJson("/api/migrate/status");
}

export async function cancelMigration() {
  return studioJson("/api/migrate/cancel", { method: "POST" });
}

export async function verifyMigration(target) {
  return studioJson("/api/migrate/verify", { method: "POST", body: JSON.stringify({ target }) });
}

export async function getJarvisStatus() {
  return studioJson("/api/jarvis/status");
}

export async function sendJarvisCommand(text) {
  return studioJson("/api/jarvis/command", { method: "POST", body: JSON.stringify({ text }) });
}

// ── Studio Agent: memory, skills, connectors, remote bot, prefs ─────────────

export async function getAgentStudioOverview() {
  return studioJson("/api/studio/overview");
}

export async function getAgentMemory(query = "", limit = 50) {
  const params = new URLSearchParams({ limit: String(limit) });
  if (query) params.set("query", query);
  return studioJson(`/api/studio/memory?${params.toString()}`);
}

export async function addAgentMemory(note) {
  return studioJson("/api/studio/memory", { method: "POST", body: JSON.stringify(note) });
}

export async function deleteAgentMemory(id) {
  return studioJson(`/api/studio/memory/${encodeURIComponent(id)}`, { method: "DELETE" });
}

export async function searchAgentSkills(query = "") {
  const params = query ? `?query=${encodeURIComponent(query)}` : "";
  return studioJson(`/api/studio/skills${params}`);
}

export async function getAgentSkill(slug) {
  return studioJson(`/api/studio/skills/${encodeURIComponent(slug)}`);
}

export async function saveAgentConnector(connector) {
  return studioJson("/api/studio/connectors", { method: "POST", body: JSON.stringify(connector) });
}

export async function deleteAgentConnector(id) {
  return studioJson(`/api/studio/connectors/${encodeURIComponent(id)}`, { method: "DELETE" });
}

export async function runAgentConnector(id, action, payload = {}) {
  return studioJson(`/api/studio/connectors/${encodeURIComponent(id)}/run`, {
    method: "POST",
    body: JSON.stringify({ action, payload }),
  });
}

export async function getTelegramRemote() {
  return studioJson("/api/studio/telegram/status");
}

export async function startTelegramRemote(botToken, allowedChatIds) {
  return studioJson("/api/studio/telegram/start", { method: "POST", body: JSON.stringify({ botToken, allowedChatIds }) });
}

export async function stopTelegramRemote() {
  return studioJson("/api/studio/telegram/stop", { method: "POST" });
}

export async function testTelegramRemote(text = "Studio remote is connected.") {
  return studioJson("/api/studio/telegram/test", { method: "POST", body: JSON.stringify({ text }) });
}

export async function getStudioPrefs() {
  return studioJson("/api/studio/prefs");
}

export async function saveStudioPrefs(patch) {
  return studioJson("/api/studio/prefs", { method: "POST", body: JSON.stringify(patch) });
}

export async function getSetupCatalog(language = "") {
  const params = language ? `?language=${encodeURIComponent(language)}` : "";
  return studioJson(`/api/setup/catalog${params}`);
}

export async function downloadAllSuggestedModels(ids = []) {
  return studioJson("/api/setup/download-all", { method: "POST", body: JSON.stringify({ ids }) });
}

export async function getSetupApiKeys() {
  return studioJson("/api/setup/api-keys");
}

export async function saveSetupApiKeys(keys) {
  return studioJson("/api/setup/api-keys", { method: "POST", body: JSON.stringify({ keys }) });
}

export async function setSetupLanguage(language) {
  return studioJson("/api/setup/language", { method: "POST", body: JSON.stringify({ language }) });
}

export async function getAutonomyDecision(state) {
  return studioJson("/api/agent/autonomy/next", { method: "POST", body: JSON.stringify(state) });
}

export async function startStudioTransfer(target, scopes = ["data", "skills"], mode = "copy") {
  return studioJson("/api/migrate/start", { method: "POST", body: JSON.stringify({ target, scopes, mode }) });
}

// ── GPU cluster & desktop control ───────────────────────────────────────────

export async function getLinkedDevices() {
  return studioJson("/api/studio/devices");
}

export async function createPairingCode() {
  return studioJson("/api/studio/devices/pairing", { method: "POST" });
}

export async function removeLinkedDevice(id) {
  return studioJson(`/api/studio/devices/${encodeURIComponent(id)}`, { method: "DELETE" });
}

export async function joinStudio(code, name, platform) {
  return studioJson("/api/devices/join", { method: "POST", body: JSON.stringify({ code, name, platform }) });
}

export async function getCluster() {
  return studioJson("/api/studio/cluster");
}

export async function saveClusterNode(node) {
  return studioJson("/api/studio/cluster", { method: "POST", body: JSON.stringify({ node }) });
}

export async function deleteClusterNode(id) {
  return studioJson(`/api/studio/cluster/${encodeURIComponent(id)}`, { method: "DELETE" });
}

export async function probeCluster() {
  return studioJson("/api/studio/cluster/probe", { method: "POST" });
}

export async function chatOnCluster(prompt, nodeId = "") {
  return studioJson("/api/studio/cluster/chat", { method: "POST", body: JSON.stringify({ prompt, nodeId }) });
}

export async function getDesktopStatus() {
  return studioJson("/api/studio/desktop");
}

export async function runDesktopAction(action, input = {}) {
  return studioJson("/api/studio/desktop/action", { method: "POST", body: JSON.stringify({ action, ...input }) });
}

// ── Real local video models, sound design, CLI agents, system actions ────────

export async function getVideoCatalog() {
  const res = await fetch("/api/video/catalog");
  return await readJsonResponse(res, "The local server returned an invalid video catalog.");
}

export async function getVideoBackend(refresh = false) {
  const res = await fetch(`/api/video/backend${refresh ? "?refresh=1" : ""}`);
  return await readJsonResponse(res, "The local server returned an invalid video backend status.");
}

export async function getBackends() {
  const res = await fetch("/api/backends");
  return await readJsonResponse(res, "The local server returned an invalid backend list.");
}

export async function installBackend(kind) {
  const res = await fetch("/api/backends/install", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ kind }),
  });
  return await readJsonResponse(res, "The local server returned an invalid backend install response.");
}

export async function getBackendInstall() {
  const res = await fetch("/api/backends/install");
  return await readJsonResponse(res, "The local server returned an invalid backend install state.");
}

export async function cancelBackendInstall() {
  const res = await fetch("/api/backends/install/cancel", { method: "POST" });
  return await readJsonResponse(res, "The local server returned an invalid install cancel response.");
}

export async function installVideoBackend() {
  const res = await fetch("/api/video/backend/install", { method: "POST" });
  return await readJsonResponse(res, "The local server returned an invalid backend install response.");
}

export async function getVideoBackendInstall() {
  const res = await fetch("/api/video/backend/install");
  return await readJsonResponse(res, "The local server returned an invalid backend install state.");
}

export async function cancelVideoBackendInstall() {
  const res = await fetch("/api/video/backend/install/cancel", { method: "POST" });
  return await readJsonResponse(res, "The local server returned an invalid install cancel response.");
}

export async function cancelVideoModelDownload(id) {
  const res = await fetch("/api/video/models/download/cancel", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id }),
  });
  return await readJsonResponse(res, "The local server returned an invalid download cancel response.");
}

export async function downloadVideoModel(id) {
  const res = await fetch("/api/video/models/download", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id }),
  });
  return await readJsonResponse(res, "The local server returned an invalid model download response.");
}

export async function getVideoModelDownloads() {
  const res = await fetch("/api/video/models/downloads");
  return await readJsonResponse(res, "The local server returned an invalid download progress response.");
}

export async function renderMotionVideo(payload) {
  const res = await fetch("/api/video/motion", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return await readJsonResponse(res, "The local server returned an invalid motion render response.");
}

export async function getMotionScenes() {
  const res = await fetch("/api/video/motion");
  return await readJsonResponse(res, "The local server returned an invalid motion scene list.");
}

export async function renderFramesToVideo(payload) {
  const res = await fetch("/api/video/render", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return await readJsonResponse(res, "The local server returned an invalid render response.");
}

export async function generateSoundtrack(payload) {
  const res = await fetch("/api/video/soundtrack", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return await readJsonResponse(res, "The local server returned an invalid soundtrack response.");
}

export async function listSoundEffects() {
  const res = await fetch("/api/sound/effects");
  return await readJsonResponse(res, "The local server returned an invalid sound effect list.");
}

export async function generateSoundEffect(payload) {
  const res = await fetch("/api/sound/design", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return await readJsonResponse(res, "The local server returned an invalid sound effect response.");
}

export async function getCliAgents() {
  const res = await fetch("/api/cli-agents");
  return await readJsonResponse(res, "The local server returned an invalid agent list.");
}

export async function installCliAgent(id) {
  const res = await fetch(`/api/cli-agents/${encodeURIComponent(id)}/install`, { method: "POST" });
  return await readJsonResponse(res, "The local server returned an invalid agent install response.");
}

export async function openAgentTerminal(id, payload = {}) {
  const res = await fetch(`/api/cli-agents/${encodeURIComponent(id)}/terminal`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return await readJsonResponse(res, "The local server could not open the agent terminal.");
}

export async function getCliSessions() {
  const res = await fetch("/api/cli-agents/sessions");
  return await readJsonResponse(res, "The local server returned an invalid terminal list.");
}

export async function pollCliSession(id, offset) {
  const query = Number.isFinite(Number(offset)) ? `?offset=${Number(offset)}` : "";
  const res = await fetch(`/api/cli-agents/sessions/${encodeURIComponent(id)}${query}`);
  return await readJsonResponse(res, "The local server returned an invalid terminal poll response.");
}

export async function sendCliSessionInput(id, data) {
  const res = await fetch(`/api/cli-agents/sessions/${encodeURIComponent(id)}/input`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ data }),
  });
  return await readJsonResponse(res, "The agent terminal refused the input.");
}

export async function killCliSession(id, close = false) {
  const res = await fetch(`/api/cli-agents/sessions/${encodeURIComponent(id)}/${close ? "close" : "kill"}`, { method: "POST" });
  return await readJsonResponse(res, "The agent terminal could not be stopped.");
}

export async function getSystemInfo() {
  const res = await fetch("/api/system/info");
  return await readJsonResponse(res, "The local server returned invalid system information.");
}

export async function openSystemTarget(target, value) {
  const res = await fetch("/api/system/open", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ target, value }),
  });
  return await readJsonResponse(res, "The system action failed.");
}

export async function installPlugin(source) {
  const res = await fetch("/api/plugins/install", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ source }),
  });
  return await readJsonResponse(res, "The plugin could not be installed.");
}

export async function runPluginAction(key, action, payload = {}) {
  const res = await fetch(`/api/plugins/${encodeURIComponent(key)}/actions/${encodeURIComponent(action)}/run`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ payload }),
  });
  return await readJsonResponse(res, "The plugin action failed.");
}

// Applies the downloaded update right away and restarts the studio into it.
export async function installStagedUpdate() {
  const res = await fetch("/api/update/install", { method: "POST" });
  return await readJsonResponse(res, "The update could not be installed.");
}
