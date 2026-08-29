// Report local GPU acceleration status via nvidia-smi when available.
const { execFileSync } = require("child_process");

const win = process.platform === "win32";
const query = ["name", "memory.total", "memory.used", "driver_version"].join(",");

let gpus = [];
let error = null;
try {
  const out = execFileSync("nvidia-smi", ["--query-gpu=" + query, "--format=csv,noheader,nounits"], {
    encoding: "utf8",
    timeout: 20000,
    windowsHide: true,
    stdio: ["ignore", "pipe", "ignore"],
  });
  gpus = out.trim().split("\n").filter(Boolean).map((row) => {
    const [name, totalMB, usedMB, driver] = row.split(",").map((s) => s.trim());
    return {
      name,
      vramGB: Number((Number(totalMB) / 1024).toFixed(1)),
      usedGB: Number((Number(usedMB) / 1024).toFixed(1)),
      freeGB: Number(((Number(totalMB) - Number(usedMB)) / 1024).toFixed(1)),
      driver,
    };
  });
} catch (err) {
  error = /(not recognize|not found|no devices|cannot find|error)/i.test(String(err && err.message || err))
    ? "No NVIDIA GPU detected via nvidia-smi."
    : String(err && err.message || err).split("\n")[0];
}

console.log(JSON.stringify({
  ok: true,
  platform: win ? "windows" : process.platform,
  hasNvidia: gpus.length > 0,
  gpus,
  error,
  tip: "The studio auto-selects your best backend (CUDA > Vulkan > CPU). Big models need enough VRAM.",
}, null, 2));