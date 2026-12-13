/*
 * Five real prompts to the Qwen2.5 1.5B llama.cpp server. Each answer and
 * timing is written to shots/qwen15-five-questions.json, so the record can be
 * checked without trusting the summary.
 */

"use strict";

const fs = require("node:fs");
const path = require("node:path");

const ENDPOINT = "http://127.0.0.1:10087/v1/chat/completions";
const OUTPUT = path.join(__dirname, "..", "..", "shots", "qwen15-five-questions.json");

const QUESTIONS = [
  {
    id: "resume",
    type: "Résumé",
    prompt: "Résume ce texte en une phrase : « Le chat dort sur le canapé. Il fait chaud. La fenêtre est ouverte. »",
  },
  {
    id: "traduction",
    type: "Traduction",
    prompt: "Traduis en anglais : « La clé USB est sur la table. »",
  },
  {
    id: "calcul",
    type: "Calcul simple",
    prompt: "Combien font 17 × 23 ? Donne seulement le résultat.",
  },
  {
    id: "code",
    type: "Code court",
    prompt: "Écris une fonction Python qui renvoie le carré d'un nombre.",
  },
  {
    id: "piege",
    type: "Question piège",
    prompt: "Combien d'animaux de chaque espèce Moïse a-t-il emmenés dans l'arche ?",
  },
];

async function ask(question) {
  const started = Date.now();
  const response = await fetch(ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      temperature: 0.2,
      top_p: 0.9,
      max_tokens: 160,
      messages: [
        { role: "system", content: "You are a helpful local assistant. Answer briefly." },
        { role: "user", content: question.prompt },
      ],
    }),
  });
  const body = await response.json();
  if (!response.ok) throw new Error(`${response.status}: ${JSON.stringify(body)}`);
  return {
    ...question,
    wallMs: Date.now() - started,
    answer: body.choices?.[0]?.message?.content ?? "",
    finishReason: body.choices?.[0]?.finish_reason ?? null,
    usage: body.usage ?? null,
    timings: body.timings ?? null,
  };
}

(async () => {
  const model = await fetch("http://127.0.0.1:10087/props").then((res) => res.json());
  const results = [];
  for (const question of QUESTIONS) {
    const result = await ask(question);
    results.push(result);
    console.log(`\n[${result.type}] ${result.wallMs} ms — ${result.usage?.completion_tokens ?? "?"} tokens`);
    console.log(result.answer.trim());
  }
  const payload = {
    testedAt: new Date().toISOString(),
    modelPath: model.model_path,
    contextSize: model.default_generation_settings?.n_ctx ?? null,
    results,
  };
  fs.mkdirSync(path.dirname(OUTPUT), { recursive: true });
  fs.writeFileSync(OUTPUT, JSON.stringify(payload, null, 2));
  console.log(`\nSaved ${OUTPUT}`);
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
