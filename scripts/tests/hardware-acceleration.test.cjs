/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");

const { describeAcceleration, sortAvailableBackends } = require("../server/hardware-acceleration.cjs");

test("no GPU backend falls back to CPU with zero layers and a clear reason", () => {
  const profile = describeAcceleration({
    availableBackends: [{ key: "cpu", mode: "CPU", installed: true, detected: true }],
    selectedBackend: { key: "cpu", mode: "CPU" },
    gpu: null,
    requestedGpuLayers: -1,
  });
  assert.equal(profile.mode, "CPU");
  assert.equal(profile.gpuLayers, 0);
  assert.equal(profile.layersLabel, "0 layers");
  assert.match(profile.reason, /No usable GPU/);
});

test("a detected GPU without its backend stays on CPU and says the GPU name", () => {
  const profile = describeAcceleration({
    availableBackends: [{ key: "cpu", mode: "CPU" }],
    gpu: { name: "Intel GPU (0x0d57)" },
  });
  assert.equal(profile.mode, "CPU");
  assert.equal(profile.gpuDetected, true);
  assert.match(profile.reason, /no usable GPU llama\.cpp backend/);
  assert.match(profile.reason, /Intel/);
});

test("a usable Vulkan backend selects GPU and reports the offloaded layers", () => {
  const profile = describeAcceleration({
    availableBackends: [
      { key: "vulkan", mode: "Auto (Vulkan/CPU)", installed: true, detected: true },
      { key: "cpu", mode: "CPU" },
    ],
    selectedBackend: { key: "vulkan", mode: "Auto (Vulkan/CPU)" },
    gpu: { name: "AMD Radeon" },
    requestedGpuLayers: -1,
  });
  assert.equal(profile.mode, "GPU");
  assert.equal(profile.backendKey, "vulkan");
  assert.equal(profile.gpuLayers, -1);
  assert.equal(profile.layersLabel, "all layers");
  assert.match(profile.reason, /AMD Radeon/);
});

test("a detected Vulkan GPU is tried before CPU on Linux", () => {
  const sorted = sortAvailableBackends([
    { key: "cpu", mode: "CPU" },
    { key: "vulkan", mode: "Auto (Vulkan/CPU)", detected: true },
  ], "linux");
  assert.deepEqual(sorted.map((item) => item.key), ["vulkan", "cpu"]);

  const cudaFirst = sortAvailableBackends([
    { key: "cpu", mode: "CPU" },
    { key: "vulkan", mode: "Auto (Vulkan/CPU)" },
    { key: "cuda", mode: "Auto (CUDA/CPU)" },
  ], "linux");
  assert.deepEqual(cudaFirst.map((item) => item.key), ["cuda", "vulkan", "cpu"]);
});

test("a requested layer count is kept on GPU and ignored on CPU", () => {
  const gpu = describeAcceleration({
    availableBackends: [{ key: "cuda", mode: "CUDA", installed: true, detected: true }],
    selectedBackend: { key: "cuda", mode: "CUDA" },
    gpu: { name: "NVIDIA" },
    requestedGpuLayers: 12,
  });
  assert.equal(gpu.gpuLayers, 12);
  assert.equal(gpu.layersLabel, "12 layers offloaded");

  const cpu = describeAcceleration({ availableBackends: [], requestedGpuLayers: 12 });
  assert.equal(cpu.gpuLayers, 0);
});
