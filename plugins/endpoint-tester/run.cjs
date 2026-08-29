// Test an HTTP(S) endpoint: status code, latency, and a short body snippet.
// Payload: { url }, e.g. { url: "http://127.0.0.1:10086/health" }
const http = require("http");
const https = require("https");

const payload = (() => {
  try { return JSON.parse(process.argv[2] || "{}"); } catch (_) { return {}; }
})();

let url;
try { url = new URL(String(payload.url || "").trim()); }
catch (_) {
  console.log(JSON.stringify({ ok: false, error: "Invalid or missing url. Provide { url: 'http://host:port/path' }." }, null, 2));
  process.exit(0);
}

const lib = url.protocol === "https:" ? https : http;
const start = Date.now();
const req = lib.get(url, { headers: { "User-Agent": "Portable-AI-Studio" }, timeout: 20000 }, (res) => {
  let body = "";
  res.setEncoding("utf8");
  res.on("data", (c) => { body += c; if (body.length > 1400) { body = body.slice(0, 1400); res.destroy(); } });
  res.on("end", () => {
    console.log(JSON.stringify({
      ok: true,
      url: url.href,
      statusCode: res.statusCode,
      statusMessage: res.statusMessage || "",
      latencyMs: Date.now() - start,
      contentType: res.headers["content-type"] || "",
      bodySnippet: body.slice(0, 600),
    }, null, 2));
  });
  res.on("error", (e2) => {
    console.log(JSON.stringify({ ok: false, url: url.href, error: e2.message || "response error" }, null, 2));
  });
});
req.on("timeout", () => { req.destroy(new Error("timeout")); });
req.on("error", (err) => {
  console.log(JSON.stringify({
    ok: false,
    url: url.href,
    reconnectRejected: false,
    error: `${err.message || err}. Is the target running and reachable?`,
  }, null, 2));
});