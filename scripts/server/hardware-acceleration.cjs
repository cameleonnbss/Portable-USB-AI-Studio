/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * What llama.cpp will use on this machine. A GPU is selected only when a GPU
 * backend is installed and detected. Otherwise the studio stays on CPU with
 * zero offloaded layers, and says why in the Model Manager.
 */

"use strict";

function backendKeyOf(candidate) {
  return String(candidate?.key || "").toLowerCase();
}

function isGpuBackend(candidate) {
  const key = backendKeyOf(candidate);
  return Boolean(candidate) && !["cpu", "system", ""].includes(key);
}

function normalizeLayers(value, isGpu) {
  if (!isGpu) return 0;
  if (value === -1 || value === undefined || value === null || value === "") return -1;
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? Math.round(number) : -1;
}

function layersLabel(layers) {
  if (layers === -1) return "all layers";
  if (layers === 0) return "0 layers";
  return `${layers} layer${layers === 1 ? "" : "s"} offloaded`;
}

/**
 * Describe the chosen accelerator without throwing.
 *
 * @param {{availableBackends?: object[], selectedBackend?: object|null, gpu?: object|null, requestedGpuLayers?: number}} input
 */
function describeAcceleration({ availableBackends = [], selectedBackend = null, gpu = null, requestedGpuLayers = -1 } = {}) {
  const available = (Array.isArray(availableBackends) ? availableBackends : [])
    .filter((backend) => backend && backend.installed !== false && backend.detected !== false);
  const selected = selectedBackend && isGpuBackend(selectedBackend)
    ? selectedBackend
    : available.find(isGpuBackend) || null;
  const gpuBackend = selected || available.find(isGpuBackend) || null;
  const gpuName = String(gpu?.name || gpu?.gpu_name || "").trim();
  const gpuPresent = Boolean(gpuName) && !/no gpu|unknown|generic|unavailable/i.test(gpuName);

  if (gpuBackend) {
    const layers = normalizeLayers(requestedGpuLayers, true);
    return {
      mode: "GPU",
      gpuDetected: true,
      gpuName: gpuName || "GPU",
      backendKey: backendKeyOf(gpuBackend),
      backendLabel: String(gpuBackend.mode || gpuBackend.label || gpuBackend.key || "GPU"),
      gpuLayers: layers,
      layersLabel: layersLabel(layers),
      reason: `${gpuName || "GPU"} with ${gpuBackend.mode || "GPU backend"}.`,
    };
  }

  const cpu = available.find((backend) => backendKeyOf(backend) === "cpu") || null;
  return {
    mode: "CPU",
    gpuDetected: gpuPresent,
    gpuName: gpuPresent ? gpuName : "",
    backendKey: cpu ? "cpu" : "",
    backendLabel: cpu ? String(cpu.mode || "CPU") : "CPU",
    gpuLayers: 0,
    layersLabel: "0 layers",
    reason: gpuPresent
      ? `A GPU (${gpuName}) is present, but no usable GPU llama.cpp backend is installed. Using CPU with 0 layers.`
      : "No usable GPU was detected. Using CPU with 0 layers.",
  };
}

/**
 * A detected GPU must be tried before CPU. On Linux the old order put CPU
 * first, so an installed Vulkan build with a real device was never selected.
 */
function sortAvailableBackends(backends = [], platform = process.platform) {
  const priority = platform === "win32"
    ? { system: -1, cuda: 0, hip: 1, vulkan: 2, sycl: 3, metal: 4, cpu: 9 }
    : platform === "darwin"
      ? { system: -1, metal: 0, cpu: 9 }
      : { system: -1, cuda: 0, rocm: 1, sycl: 2, vulkan: 3, cpu: 9 };
  return [...(Array.isArray(backends) ? backends : [])].sort((a, b) => {
    const aKey = backendKeyOf(a);
    const bKey = backendKeyOf(b);
    if (aKey === "cpu" && bKey !== "cpu") return 1;
    if (bKey === "cpu" && aKey !== "cpu") return -1;
    return (priority[aKey] ?? 8) - (priority[bKey] ?? 8);
  });
}

module.exports = { describeAcceleration, layersLabel, normalizeLayers, sortAvailableBackends };
