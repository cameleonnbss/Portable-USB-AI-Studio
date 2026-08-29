// Interact with the PC: run a shell command in the project folder, and/or
// report disk usage. Payload (JSON, argv[2]):
//   { command: "ls -la" }      -> runs the command (bash/Git Bash on Windows)
//   { disks: true }            -> reports free/total space per drive
// The command runs with a timeout (default 30s, max 5 min).
const { exec, execSync } = require("child_process");
const os = require("os");
const path = require("path");
const ROOT = path.join(__dirname, "..", "..");

const payload = (() => {
  try { return JSON.parse(process.argv[2] || "{}"); } catch (_) { return {}; }
})();

function awaitExec(command, timeoutMs) {
  return new Promise((resolve) => {
    exec(command, { cwd: ROOT, shell: true, timeout: timeoutMs, maxBuffer: 32 * 1024 * 1024, windowsHide: true }, (err, stdout, stderr) => {
      const timedout = Boolean(err && err.killed && err.signal === "SIGTERM");
      resolve({
        exitCode: err ? (err.code === undefined ? (timedout ? 124 : 1) : err.code) : 0,
        timedout,
        stdout: String(stdout || "").slice(0, 40000),
        stderr: String(stderr || "").slice(0, 8000),
      });
    });
  });
}

(async () => {
  const out = { ok: true, cwd: ROOT };

  // Disk/storage info
  if (payload.disks) {
    try {
      const disk = execSync(
        process.platform === "win32"
          ? "powershell -NoProfile -Command \"Get-PSDrive -PSProvider FileSystem | Select-Object Name,@{n='FreeGB';e={[math]::Round($_.Free/1GB,1)}},@{n='UsedGB';e={[math]::Round(($_.Used)/1GB,1)}} | Format-Table -AutoSize | Out-String\""
          : "df -h",
        { encoding: "utf8", timeout: 20000, windowsHide: true, stdio: ["ignore", "pipe", "ignore"] }
      );
      out.disks = String(disk || "").trim().split(/\r?\n/).filter(Boolean).slice(0, 30);
    } catch (e) {
      out.disksError = String(e && e.message || e).split("\n")[0];
    }
    out.memTotalGB = Number((os.totalmem() / 1024 ** 3).toFixed(1));
    out.memFreeGB = Number((os.freemem() / 1024 ** 3).toFixed(1));
  }

  // Run a command
  const command = String(payload.command || "").trim();
  if (command) {
    const timeoutMs = Math.min(Math.max(parseInt(payload.timeoutMs, 10) || 30000, 1000), 300000);
    out.command = command;
    const result = await awaitExec(command, timeoutMs);
    Object.assign(out, result);
  } else if (!payload.disks) {
    out.error = "Nothing to do. Pass { command: 'ls' } and/or { disks: true }.";
  }

  console.log(JSON.stringify(out, null, 2));
})();