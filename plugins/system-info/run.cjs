// External plugin entrypoint. Node runs this file and sends the payload as argv[2].
// Print JSON to stdout — the studio captures it and returns it to the UI.
const os = require("os");

const payload = (() => {
  try { return JSON.parse(process.argv[2] || "{}"); } catch (_) { return {}; }
})();

const result = {
  requestedBy: payload.requestedBy || "unknown",
  os: os.platform(),
  osType: os.type(),
  arch: os.arch(),
  hostname: os.hostname(),
  cpus: os.cpus().length,
  totalMemGB: Number((os.totalmem() / 1024 ** 3).toFixed(1)),
  freeMemGB: Number((os.freemem() / 1024 ** 3).toFixed(1)),
  loadAvg: os.loadavg ? os.loadavg().map((x) => x.toFixed(2)) : [],
  uptimeH: Math.round(os.uptime() / 3600),
};

console.log(JSON.stringify(result, null, 2));