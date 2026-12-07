/*
 * Agent Studio end-to-end check against a running studio server.
 *
 *   node scripts/dev/agent-studio-e2e.cjs [baseUrl]
 *
 * Exercises the real HTTP routes added in 1.22.0: setup catalog and language,
 * memory, skills, connectors, Telegram status, the autonomy planner and the
 * transfer plan endpoint. It creates and deletes its own test data.
 */

"use strict";

const BASE = (process.argv[2] || process.env.STUDIO_URL || "http://127.0.0.1:3000").replace(/\/$/, "");

let passed = 0;
const failures = [];

function check(label, condition, detail = "") {
  if (condition) {
    passed += 1;
    console.log(`  ✓ ${label}`);
  } else {
    failures.push(`${label}${detail ? ` — ${detail}` : ""}`);
    console.log(`  ✗ ${label}${detail ? ` — ${detail}` : ""}`);
  }
}

async function call(pathname, options = {}) {
  const response = await fetch(`${BASE}${pathname}`, {
    method: options.method || "GET",
    headers: { "Content-Type": "application/json", ...(options.headers || {}) },
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  let data = null;
  try { data = await response.json(); } catch (_) { data = null; }
  return { status: response.status, ok: response.ok, data };
}

(async () => {
  console.log(`Agent Studio e2e → ${BASE}\n`);

  const version = await call("/api/version");
  check("server answers /api/version", version.ok && typeof version.data?.version === "string", `HTTP ${version.status}`);

  const catalog = await call("/api/setup/catalog?language=fr");
  check("catalog returns groups", catalog.ok && Array.isArray(catalog.data?.groups) && catalog.data.groups.length >= 5);
  check("catalog recommendations only contain fitting models", catalog.ok && Array.isArray(catalog.data?.recommended) && catalog.data.recommended.every((entry) => entry.fits));
  check("catalog reports this machine's hardware", catalog.ok && typeof catalog.data?.hardware?.ramGb === "number");
  const flat = (catalog.data?.groups || []).flatMap((group) => group.models || []);
  check("catalog covers uncensored and MoE", flat.some((entry) => entry.category === "uncensored") && flat.some((entry) => entry.category === "moe"));
  check("every model carries a Hugging Face URL", flat.every((entry) => entry.kind === "video" || /^https:\/\/huggingface\.co\//.test(entry.url || "")));

  const language = await call("/api/setup/language", { method: "POST", body: { language: "fr" } });
  check("language can be switched", language.ok && language.data?.language === "fr");
  const badLanguage = await call("/api/setup/language", { method: "POST", body: { language: "xx" } });
  check("unknown language is rejected", badLanguage.status === 400);

  const overview = await call("/api/studio/overview");
  check("studio overview answers", overview.ok && typeof overview.data === "object");
  check("skills are discovered", (overview.data?.skills?.count || 0) > 0, `count=${overview.data?.skills?.count}`);
  check("four connector types are offered", (overview.data?.connectorTypes || []).length === 4);
  check("autonomy defaults are exposed", (overview.data?.prefs?.autonomy?.maxSteps || 0) > 0);

  const created = await call("/api/studio/memory", { method: "POST", body: { text: "e2e note about connectors and video", tags: "e2e, test", importance: 4 } });
  check("memory note is stored", created.ok && created.data?.note?.id);
  const noteId = created.data?.note?.id;
  const search = await call("/api/studio/memory?query=connectors");
  check("memory search finds the note", search.ok && (search.data?.notes || []).some((note) => note.id === noteId));
  const removed = await call(`/api/studio/memory/${encodeURIComponent(noteId)}`, { method: "DELETE" });
  check("memory note is deleted", removed.ok && removed.data?.ok === true);

  const skills = await call("/api/studio/skills?query=release");
  check("skill search answers", skills.ok && Array.isArray(skills.data?.skills));
  const allSkills = await call("/api/studio/skills");
  const first = (allSkills.data?.skills || [])[0];
  if (first) {
    const full = await call(`/api/studio/skills/${encodeURIComponent(first.slug)}`);
    check("a skill can be loaded in full", full.ok && typeof full.data?.skill?.body === "string" && full.data.skill.body.length > 0);
  } else {
    check("a skill can be loaded in full", false, "no skill found");
  }

  const invalidConnector = await call("/api/studio/connectors", { method: "POST", body: { type: "github", config: {} } });
  check("connector validation refuses a missing token", invalidConnector.status === 400);
  const connector = await call("/api/studio/connectors", { method: "POST", body: { type: "http", name: "e2e hook", config: { baseUrl: "https://example.test/hook", token: "secret-token" } } });
  check("connector can be saved", connector.ok && connector.data?.connector?.id);
  check("connector secret is masked", String(connector.data?.connector?.config?.token || "").startsWith("••••"));
  const connectorId = connector.data?.connector?.id;
  const deleted = connectorId ? await call(`/api/studio/connectors/${encodeURIComponent(connectorId)}`, { method: "DELETE" }) : { ok: false };
  check("connector can be deleted", deleted.ok === true);

  const telegram = await call("/api/studio/telegram/status");
  check("telegram status answers", telegram.ok && typeof telegram.data?.configured === "boolean");
  const telegramStart = await call("/api/studio/telegram/start", { method: "POST", body: { botToken: "", allowedChatIds: "" } });
  check("telegram refuses an empty token", telegramStart.status === 400);

  const decision = await call("/api/agent/autonomy/next", { method: "POST", body: { goal: "Ship the studio", step: 0, maxSteps: 3, lastOutput: "Added memory." } });
  check("planner continues an open goal", decision.ok && decision.data?.decision?.continue === true);
  const done = await call("/api/agent/autonomy/next", { method: "POST", body: { goal: "Ship the studio", step: 1, maxSteps: 3, lastOutput: "TASK COMPLETE — shipped." } });
  check("planner stops on completion", done.ok && done.data?.decision?.continue === false);

  const prefs = await call("/api/studio/prefs", { method: "POST", body: { autonomy: { maxSteps: 6, maxMinutes: 30 } } });
  check("autonomy budget is saved", prefs.ok && prefs.data?.prefs?.autonomy?.maxSteps === 6);

  const keys = await call("/api/setup/api-keys", { method: "POST", body: { keys: { openai: "sk-e2e-not-a-real-key" } } });
  check("api key is stored masked", keys.ok && keys.data?.keys?.openai === "••••set");
  await call("/api/setup/api-keys", { method: "POST", body: { keys: { openai: "" } } });

  const plan = await call("/api/migrate/plan?target=/tmp/studio-e2e-target&scopes=data");
  check("migration plan endpoint answers", plan.status === 400 || plan.ok === true);

  const cluster = await call("/api/studio/cluster");
  check("cluster endpoint answers", cluster.ok && Array.isArray(cluster.data?.nodes));
  const badNode = await call("/api/studio/cluster", { method: "POST", body: { node: { baseUrl: "ftp://nope" } } });
  check("cluster refuses a non-http node", badNode.status === 400);
  const node = await call("/api/studio/cluster", { method: "POST", body: { node: { name: "e2e node", baseUrl: "http://127.0.0.1:9", model: "test" } } });
  check("cluster saves a node", node.ok && node.data?.node?.id);
  check("unreachable node does not report online", node.data?.health?.online === false);
  const nodeId = node.data?.node?.id;
  const nodeDeleted = nodeId ? await call(`/api/studio/cluster/${encodeURIComponent(nodeId)}`, { method: "DELETE" }) : { ok: false };
  check("cluster node can be deleted", nodeDeleted.ok === true);
  const desktop = await call("/api/studio/desktop");
  check("desktop detection answers", desktop.ok && typeof desktop.data?.available === "boolean");
  const badDesktop = await call("/api/studio/desktop/action", { method: "POST", body: { action: "move", x: -5, y: 10 } });
  check("desktop refuses invalid coordinates or permission", badDesktop.status === 400 || badDesktop.status === 403);

  const subagents = await call("/api/agent/subagents", { method: "POST", body: { tasks: ["check one"] } });
  check("subagent route answers or enforces files.write", subagents.status === 403 || subagents.ok === true || subagents.status === 400, `HTTP ${subagents.status}`);

  const missing = await call("/api/studio/nope");
  check("unknown studio route returns 404", missing.status === 404);

  console.log(`\n${passed} checks passed, ${failures.length} failed.`);
  if (failures.length) {
    for (const failure of failures) console.log(`  - ${failure}`);
    process.exitCode = 1;
  }
})().catch((err) => {
  console.error("e2e crashed:", err);
  process.exitCode = 1;
});
