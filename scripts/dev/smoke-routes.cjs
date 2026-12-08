// Smoke-test every API route the studio exposes. GETs the read-only ones and
// reports status + error text, so a broken handler shows up as a 500 instead of
// a silent blank panel in the UI.
const BASE = process.env.BASE || "http://127.0.0.1:1422";

const routes = require("node:fs")
  .readFileSync("/tmp/routes.txt", "utf8")
  .split("\n")
  .map((line) => line.trim())
  .filter((line) => line.startsWith("/api/") && !line.endsWith("/"))
  .filter((line) => !/(save|delete|install|download|start|stop|generate|process|speak|transcribe|import|export|apply|reset|complete|cancel|scaffold|connect|join|upload|set-)/i.test(line));

const results = [];
async function run() {
  for (const route of routes) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const res = await fetch(BASE + route, { signal: controller.signal });
      const text = await res.text();
      let parsed = null;
      try { parsed = JSON.parse(text); } catch (_) {}
      const error = parsed && parsed.ok === false ? parsed.error : "";
      results.push({ route, status: res.status, error: String(error || "").slice(0, 160), bytes: text.length });
    } catch (err) {
      results.push({ route, status: 0, error: err.name === "AbortError" ? "timeout 8s" : err.message, bytes: 0 });
    } finally {
      clearTimeout(timer);
    }
  }
  const bad = results.filter((r) => r.status >= 500 || r.status === 0 || r.error);
  console.log(`checked ${results.length} GET routes`);
  for (const r of results) {
    if (r.status >= 200 && r.status < 300 && !r.error) continue;
    console.log(`${String(r.status).padStart(3)} ${r.route}  ${r.error}`);
  }
  console.log(`\nproblems: ${bad.length}`);
}
run();
