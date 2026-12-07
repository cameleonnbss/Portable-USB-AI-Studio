# External Plugins

The built-in features of the studio (image/text/voice generation, chat, model
downloads, history…) are **core system capabilities** — they are always
installed and can never be turned off.

Real, optional **third-party plugins** live here, in the `plugins/` folder. Each
plugin is its own subfolder with a `plugin.json` manifest and an optional
`run.cjs` script. Plugins show up in the **Plugins** tab under *External
Plugins*, where you can enable/disable them and run them.

## Manifest schema (`plugin.json`)

```json
{
  "key": "my-plugin",                        // unique id (default: folder name)
  "label": "My Plugin",
  "description": "What it does.",
  "version": "1.0.0",
  "category": "External Plugins",
  "script": "run.cjs"                        // optional entrypoint
}
```

## The `run.cjs` script (optional)

If `run.cjs` exists, the studio can execute it from the Plugins tab with a JSON
payload passed as `process.argv[2]`. Print JSON to stdout; the studio captures
it and shows it in the UI.

```js
const payload = JSON.parse(process.argv[2] || "{}");
console.log(JSON.stringify({ hello: "world", ...payload }));
```

## Creating a plugin without an editor

The **Plugins** tab has a *Create a plugin* box: enter a key and a name and it
writes `plugins/<key>/plugin.json`, `run.cjs` and `README.md` for you. The same
thing over HTTP:

```bash
curl -X POST http://127.0.0.1:3000/api/plugins/scaffold \
  -H 'Content-Type: application/json' \
  -d '{"key":"my-plugin","label":"My Plugin","description":"Does things"}'
```

`GET /api/plugins` also returns `errors`, one entry per folder that could not be
loaded (missing/invalid `plugin.json`, duplicate key), and the tab shows them in
a red banner instead of hiding the plugin silently.

## Included plugins

- `plugins/system-info/` — returns host OS/CPU/RAM info.
- `plugins/random-prompt/` — generates random photorealistic image prompts (EN/FR), great for inspiration.
- `plugins/gpu-status/` — reports your NVIDIA GPU (name, VRAM, driver) via `nvidia-smi`.
- `plugins/model-lister/` — scans `app/models` + `app/llm-models` and lists your downloaded text/image models with sizes (flags incomplete `.part` downloads).
- `plugins/system-actions/` — PC interaction: run any shell command in the project folder and/or report disk usage (disabled by default).
- `plugins/external-api/` — call any OpenAI-compatible external API and get the reply (disabled by default).
- `plugins/prompt-templates/` — ready-to-copy image prompt templates in FR/EN (disabled by default).
- `plugins/endpoint-tester/` — ping any HTTP endpoint, returns status + latency (disabled by default).

To install a plugin, drop its folder here and click **Refresh**/**Save Changes**
in the Plugins tab. To disable it, untick it in the Plugins tab (your choice is
persisted to `app/config/plugins.json`).

> The Plugins tab only lists these real external plugins. All built-in studio
> features (image/text/voice/video generation, chat, model downloads, history…)
> are **core** and hidden by design since they are always installed and always on.