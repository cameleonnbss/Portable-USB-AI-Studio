// List downloaded text (GGUF in app/llm-models) and image (app/models) models
// with their sizes. Skips incomplete `.part`/`.tmp` downloads.
const fs = require("fs");
const path = require("path");

const payload = (() => {
  try { return JSON.parse(process.argv[2] || "{}"); } catch (_) { return {}; }
})();

const ROOT = path.join(__dirname, "..", "..");
const textDir = path.join(ROOT, "app", "llm-models");  // text models (GGUF + mmproj)
const imageDir = path.join(ROOT, "app", "models");     // image models (safetensors/ckpt)

const GGUF = /\.gguf$/i;
const IMAGE = /\.(safetensors|ckpt|bin)$/i;
const PARTIAL = /\.(part|tmp)$/i;

function human(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const u = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), u.length - 1);
  return Number((bytes / 1024 ** i).toFixed(1)) + " " + u[i];
}

function scanFlat(dir, isVision) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const name of fs.readdirSync(dir)) {
    if (PARTIAL.test(name)) continue;
    const full = path.join(dir, name);
    let st;
    try { st = fs.statSync(full); } catch (_) { continue; }
    if (!st.size) continue;
    if (isVision && /\.gguf$/i.test(name)) continue; // vision projectors are text-side
    if (GGUF.test(name)) out.push({ file: name, size: st.size, sizeHuman: human(st.size), kind: "text", incomplete: false });
    else if (IMAGE.test(name)) out.push({ file: name, size: st.size, sizeHuman: human(st.size), kind: "image", incomplete: false });
  }
  return out;
}

function scanPartial(dir) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const name of fs.readdirSync(dir)) {
    if (!PARTIAL.test(name)) continue;
    const full = path.join(dir, name);
    let st;
    try { st = fs.statSync(full); } catch (_) { continue; }
    if (!st.size) continue;
    out.push({ file: name.replace(/\.(part|tmp)$/i, ""), size: st.size, sizeHuman: human(st.size), kind: name.toLowerCase().includes(".gguf") ? "text" : "image", incomplete: true });
  }
  return out;
}

let text = [];
let image = [];
let partials = [];
try { text = scanFlat(textDir); partials = partials.concat(scanPartial(textDir)); } catch (_) {}
try { image = scanFlat(imageDir); partials = partials.concat(scanPartial(imageDir)); } catch (_) {}

const all = [...text, ...image];
const sortSize = (a, b) => b.size - a.size;

console.log(JSON.stringify({
  ok: true,
  textModels: text.sort(sortSize).slice(0, 60),
  imageModels: image.sort(sortSize).slice(0, 60),
  incompleteDownloads: partials.sort(sortSize).map((p) => ({ file: p.file, kind: p.kind, sizeHuman: p.sizeHuman, status: "incomplete — finish the download before loading" })),
  total: all.length,
  totalSizeHuman: human(all.reduce((s, f) => s + f.size, 0)),
  tip: all.length === 0
    ? "No models found yet. Download a GGUF in Model Manager → Text Models and an image model in Model Manager → Image."
    : "Load models in Model Manager. Incomplete `.part` files (see above) will fail to load — let them finish.",
}, null, 2));