// Call any OpenAI-compatible external API and return the reply.
// Payload (JSON, argv[2]):
//   { prompt, model, baseUrl?, apiKey?, maxTokens?, temperature? }
// If baseUrl/apiKey are omitted it falls back to env vars or a local endpoint,
// so you can point this at the studio's own llama.cpp server (127.0.0.1:port/v1).
const http = require("http");
const https = require("https");

const payload = (() => {
  try { return JSON.parse(process.argv[2] || "{}"); } catch (_) { return {}; }
})();

const prompt = String(payload.prompt || "").trim();
if (!prompt || prompt.length > 6000) {
  console.log(JSON.stringify({ ok: false, error: "Provide a non-empty prompt (max 6000 chars). Example payload: { prompt: 'Hello', model: 'gpt-4o-mini' }" }, null, 2));
  process.exit(0);
}

const model = String(payload.model || process.env.EXTERNAL_API_MODEL || "").trim() || "gpt-4o-mini";
const baseUrl = String(payload.baseUrl || process.env.EXTERNAL_API_BASE_URL || "https://api.openai.com/v1").trim().replace(/\/+$/, "");
const apiKey = String(payload.apiKey || process.env.EXTERNAL_API_KEY || "").trim();
const maxTokens = Math.min(Math.max(parseInt(payload.maxTokens, 10) || 512, 16), 4000);
const temperature = payload.temperature == null ? 0.7 : Number(payload.temperature);

const url = new URL(`${baseUrl.replace(/\/chat\/completions$/, "")}/chat/completions`);
const isHttps = url.protocol === "https:";
const lib = isHttps ? https : http;

const body = JSON.stringify({
  model,
  messages: [{ role: "user", content: prompt }],
  max_tokens: maxTokens,
  temperature,
});

const headers = { "Content-Type": "application/json" };
if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

const req = lib.request(url, {
  method: "POST",
  headers,
  timeout: 120000,
}, (res) => {
  let data = "";
  res.on("data", (c) => { data += c; });
  res.on("end", () => {
    let parsed = null;
    try { parsed = JSON.parse(data); } catch (_) {}
    if (res.statusCode >= 200 && res.statusCode < 300) {
      const reply = parsed && parsed.choices && parsed.choices[0] && parsed.choices[0].message
        ? parsed.choices[0].message.content
        : (data || "no content");
      console.log(JSON.stringify({
        ok: true,
        model,
        baseUrl,
        reply: String(reply).trim(),
        usage: parsed && parsed.usage ? parsed.usage : undefined,
      }, null, 2));
    } else {
      console.log(JSON.stringify({
        ok: false,
        statusCode: res.statusCode,
        error: (parsed && (parsed.error && parsed.error.message)) ? parsed.error.message : (data || "request failed").slice(0, 800),
      }, null, 2));
    }
  });
});
req.on("error", (err) => {
  console.log(JSON.stringify({ ok: false, error: `Request error: ${err.message}. Check baseUrl/apiKey.` }, null, 2));
});
req.on("timeout", () => { req.destroy(new Error("Request timed out.")); });
req.write(body);
req.end();