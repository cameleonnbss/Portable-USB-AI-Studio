/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

// jarvis.cjs — the "Jarvis mode" command layer.
//
// Turns one spoken or typed sentence into a structured intent the server can
// execute, and turns the result back into one short spoken line. Parsing is pure
// and bilingual (French/English) so it can be tested without a microphone, a
// model or a browser.
//
// Deliberately absent: anything that spends money or touches an account. Jarvis
// drives the local studio (models, media, setup, migration), nothing else.

"use strict";

function stripAccents(value) {
  return String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

function normalize(text) {
  return stripAccents(text)
    .toLowerCase()
    .replace(/[’']/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

// Function words only: content words like "video" appear in English too and
// would mislabel half of the English commands as French.
const FRENCH_MARKERS = /\b(le|la|les|un|une|des|du|de|et|est|charge|decharge|genere|montre|ouvre|statut|combien|quel|quelle|pour|avec|dans|autre|cle|memoire|aide|merci|vers)\b/;

function detectLanguage(text) {
  return FRENCH_MARKERS.test(normalize(text)) ? "fr" : "en";
}

const OPEN_TABS = {
  generator: "generator", image: "generator", images: "generator", "image generator": "generator",
  chat: "chat", "text chat": "chat", conversation: "chat",
  coach: "coach", coaching: "coach",
  video: "video", videos: "video",
  music: "music", musique: "music",
  models: "models", modeles: "models", "model manager": "models",
  agent: "code", code: "code", "code agent": "code",
  agents: "agents",
  settings: "settings", parametres: "settings", reglages: "settings",
  setup: "setup", configuration: "setup",
  gallery: "gallery", galerie: "gallery",
  server: "server", serveur: "server",
  terminal: "terminal",
  plugins: "plugins",
  jarvis: "jarvis",
};

const TAB_ALIASES = Object.keys(OPEN_TABS).sort((a, b) => b.length - a.length);

function detectTask(text) {
  const value = normalize(text);
  if (/\b(code|coder|coding|agent|dev|programmation|programmer)\b/.test(value)) return "agent";
  if (/\b(vision|image input|photo input|regarde|look at)\b/.test(value)) return "vision";
  if (/\b(image|photo|picture|illustration|dessin|draw)\b/.test(value)) return "image";
  if (/\b(video|clip|animation)\b/.test(value)) return "video";
  return "chat";
}

function trimModelQuery(text) {
  let value = String(text || "").trim();
  value = value.replace(/^["'\s]+|["'\s]+$/g, "");
  value = value.replace(/^(charge|chargez|load|utilise|use|switch to|passe a|passe à|selectionne|sélectionne|select|demarre|démarre|start)\s+/i, "");
  value = value.replace(/^(le|la|les|un|une|the|a|an)\s+(modele|model|modèle)\s+/i, "");
  value = value.replace(/^(modele|model|modèle)\s+/i, "");
  value = value.replace(/^(le|la|les|un|une|the|a|an)\s+/i, "");
  value = value.replace(/\s+(model|modele|modèle|please|s il te plait|s'il te plaît)$/i, "");
  return value.trim();
}

function extractQuoted(text) {
  const quoted = String(text || "").match(/["“”']([^"“”']{3,})["“”']/);
  return quoted ? quoted[1].trim() : "";
}

function extractPath(text) {
  const value = String(text || "");
  // Windows drive path, UNC path, POSIX path, or a quoted destination.
  const windows = value.match(/[A-Za-z]:\\\\?[^\s"']+|\\\\[^\s"']+/);
  if (windows) return windows[0].trim();
  const posix = value.match(/(?:^|\s)(\/(?:media|mnt|Volumes|run|tmp)\/[^\s"']+)/i);
  if (posix) return posix[1].trim();
  return extractQuoted(value);
}

function extractVideoPrompt(text) {
  const raw = String(text || "").trim();
  let prompt = raw
    .replace(/^(hey\s+jarvis[,:]?\s*)/i, "")
    .replace(/^(genere|génère|genere une|crée|cree|fais|make|create|generate|render)\s+/i, "")
    .replace(/^(une?|a|an)\s+/i, "")
    .replace(/^(video|vidéo|clip|animation)\s*/i, "")
    .trim();
  // "une vidéo d'un chat" leaves "d'un chat": peel the leftover connectors,
  // twice, so "de la plage" and "d un chien" both come out clean.
  for (let i = 0; i < 2; i++) {
    const next = prompt.replace(/^(?:de\s+|du\s+|des\s+|d['’]\s*|d\s+|of\s+|sur\s+|about\s+|showing\s+|montrant\s+|qui\s+)/i, "").trim();
    if (next === prompt) break;
    prompt = next;
  }
  return prompt || "";
}

function extractPermissions(text) {
  const value = normalize(text);
  const grant = /\b(autorise|allow|grant|active|enable|donne)\b/.test(value);
  const revoke = /\b(revoque|révoque|revoke|deny|desactive|désactive|bloque|block)\b/.test(value);
  let capability = "";
  if (/\b(download|telecharge|télécharge|telechargement)\b/.test(value)) capability = "models.download";
  else if (/\b(unload|decharge|décharge)\b/.test(value)) capability = "models.unload";
  else if (/\b(load|charge)\b/.test(value)) capability = "models.load";
  else if (/\b(videos?|vidéos?)\b/.test(value)) capability = "media.video";
  else if (/\b(images?|photos?)\b/.test(value)) capability = "media.image";
  else if (/\b(shell|terminal|commande|command)\b/.test(value)) capability = "shell.run";
  else if (/\b(ecrire|écrire|write|fichier|file)\b/.test(value)) capability = "files.write";
  else if (/\b(web|internet|reseau|réseau|network)\b/.test(value)) capability = "network.fetch";
  else if (/\b(usb|migration|migrer|migrate)\b/.test(value)) capability = "usb.migrate";
  return { grant: grant && !revoke, revoke, capability };
}

/**
 * Parse one command.
 * @returns {{intent:string, args:object, lang:"fr"|"en", confidence:number, raw:string}}
 */
function parseCommand(text) {
  const raw = String(text == null ? "" : text).trim();
  const value = normalize(raw);
  const lang = detectLanguage(raw);
  const base = { args: {}, lang, confidence: 0.6, raw };
  if (!value) return { ...base, intent: "empty", confidence: 0 };

  const startsWith = (pattern) => pattern.test(value);

  if (startsWith(/^(aide|help|que peux tu faire|what can you do|commandes|commands)\b/)) {
    return { ...base, intent: "help", confidence: 0.95 };
  }

  if (/\b(permissions?|autorisations?)\b/.test(value) || /\b(autorise|allow|grant|revoke|revoque)\b/.test(value)) {
    const perms = extractPermissions(raw);
    if (perms.capability || /\b(liste|list|affiche|show)\b/.test(value)) {
      return { ...base, intent: perms.capability && (perms.grant || perms.revoke) ? "permissions" : "permissions_list", args: perms, confidence: 0.85 };
    }
  }

  if (startsWith(/\b(migre|migrate|migrer|deménage|demenage|deplace|move)\b/) || /\b(autre (cle|usb)|another usb|new usb|other usb)\b/.test(value)) {
    return { ...base, intent: "migrate", args: { target: extractPath(raw) }, confidence: 0.85 };
  }

  if (startsWith(/^(setup|configuration|configurer|premiere fois|first run|wizard|assistant|installe)\b/)) {
    return { ...base, intent: "setup", args: {}, confidence: 0.85 };
  }

  if (/\b(video|vidéo|clip|animation)\b/.test(value) && /\b(genere|génère|genere|cree|crée|fais|make|create|generate|render|tourne)\b/.test(value)) {
    return { ...base, intent: "generate_video", args: { prompt: extractVideoPrompt(raw) }, confidence: 0.9 };
  }

  if (/\b(décharge|decharge|unload|libere|libère|free)\b/.test(value) && /\b(modele|modèle|modeles|modèles|models?|memoire|mémoire|memory|vram|ram)\b/.test(value)) {
    const kind = /\b(image|diffusion|photo)\b/.test(value) ? "image" : "text";
    if (/\b(tout|all|everything)\b/.test(value)) return { ...base, intent: "unload", args: { kind: "all" }, confidence: 0.9 };
    return { ...base, intent: "unload", args: { kind }, confidence: 0.85 };
  }

  if (startsWith(/\b(statut|status|etat|état|diagnostic|diagnostics|compteur|counter|systeme|système)\b/) || /\b(comment va|how are you|what s loaded|quel modele est charge|quel modèle est chargé)\b/.test(value)) {
    return { ...base, intent: "status", args: {}, confidence: 0.9 };
  }

  if (/\b(combien de modeles|how many models|liste les modeles|list models|quels modeles|what models|modeles disponibles|available models)\b/.test(value)) {
    return { ...base, intent: "list_models", args: {}, confidence: 0.9 };
  }

  // Loading is checked before "recommend": "load the best model for code" is a
  // load command, not a question about which model to use.
  if (startsWith(/^(charge|chargez|load|demarre|démarre|start|utilise|use|switch|passe)\b/)) {
    const query = trimModelQuery(raw);
    if (/\b(meilleur|best|auto|automatique|automatic|tout seul)\b/.test(normalize(query))) {
      return { ...base, intent: "load_best", args: { task: detectTask(raw) }, confidence: 0.9 };
    }
    return { ...base, intent: "load", args: { query, task: detectTask(raw) }, confidence: query ? 0.85 : 0.5 };
  }

  if (/\b(quel modele|which model|recommande|recommend|meilleur modele|best model|conseille|suggest)\b/.test(value)) {
    return { ...base, intent: "recommend", args: { task: detectTask(raw) }, confidence: 0.85 };
  }

  if (startsWith(/\b(ouvre|open|va sur|go to|affiche|show)\b/)) {
    const target = TAB_ALIASES.find((alias) => new RegExp(`\\b${alias}\\b`).test(value));
    return { ...base, intent: "open", args: { tab: target ? OPEN_TABS[target] : "" }, confidence: target ? 0.9 : 0.5 };
  }

  if (/\b(merci|thank|bravo|nice|parfait)\b/.test(value)) {
    return { ...base, intent: "thanks", confidence: 0.9 };
  }

  return { ...base, intent: "unknown", confidence: 0.3, args: { task: detectTask(raw) } };
}

// ── Replies ──────────────────────────────────────────────────────────────────

function gb(value) {
  const number = Number(value) || 0;
  return number >= 10 ? `${Math.round(number)} GB` : `${Math.round(number * 10) / 10} GB`;
}

function statusLine(state = {}, lang = "en") {
  const text = state.runtime?.text || {};
  const image = state.runtime?.image || {};
  const hw = state.hardware || {};
  const counts = state.counts || {};
  if (lang === "fr") {
    const loaded = text.loaded ? `modèle texte « ${text.model} »` : "aucun modèle texte chargé";
    const img = image.loaded ? `image « ${image.model} »` : "aucune image chargée";
    const hardware = hw.ramGb ? `${gb(hw.ramGb)} de RAM${hw.vramGb ? `, ${gb(hw.vramGb)} de VRAM` : ""}` : "matériel inconnu";
    return `Je vois ${counts.text || 0} modèles texte et ${counts.image || 0} modèles image (${gb(counts.totalGb)}). En mémoire : ${loaded}, ${img}. Cette machine a ${hardware}.`;
  }
  const loaded = text.loaded ? `text model “${text.model}”` : "no text model loaded";
  const img = image.loaded ? `image model “${image.model}”` : "no image model loaded";
  const hardware = hw.ramGb ? `${gb(hw.ramGb)} RAM${hw.vramGb ? `, ${gb(hw.vramGb)} VRAM` : ""}` : "unknown hardware";
  return `I see ${counts.text || 0} text and ${counts.image || 0} image models (${gb(counts.totalGb)} on disk). In memory: ${loaded}, ${img}. This machine has ${hardware}.`;
}

function helpText(lang = "en") {
  if (lang === "fr") {
    return [
      "Commandes :",
      "• « statut » — modèles chargés, matériel, compteurs",
      "• « charge le meilleur modèle pour du code » — sélection et chargement automatiques",
      "• « charge qwen coder » — charge un modèle précis",
      "• « décharge la mémoire » — libère RAM et VRAM",
      "• « génère une vidéo d'un chat sur la lune »",
      "• « permissions » — ce que l'agent a le droit de faire",
      "• « migre vers E:\\Studio » — copie les données sur une autre clé USB",
      "• « ouvre le setup » — assistant de première configuration",
    ].join("\n");
  }
  return [
    "Commands:",
    "• “status” — loaded models, hardware, counters",
    "• “load the best model for code” — automatic pick and load",
    "• “load qwen coder” — load a specific model",
    "• “unload memory” — free RAM and VRAM",
    "• “generate a video of a cat on the moon”",
    "• “permissions” — what the agent may do",
    "• “migrate to E:\\Studio” — copy the data to another USB stick",
    "• “open setup” — first-run assistant",
  ].join("\n");
}

function replyFor(intent, payload = {}, lang = "en") {
  const fr = lang === "fr";
  switch (intent) {
    case "status":
      return statusLine(payload.state || {}, lang);
    case "list_models": {
      const models = payload.models || [];
      if (!models.length) return fr ? "Aucun modèle téléchargé pour le moment." : "No models downloaded yet.";
      const lines = models.slice(0, 8).map((model) => `• ${model.filename} — ${gb(model.sizeGb)}${model.loaded ? (fr ? " (chargé)" : " (loaded)") : ""}`);
      return `${fr ? "Modèles disponibles" : "Available models"} (${models.length}):\n${lines.join("\n")}`;
    }
    case "recommend": {
      const best = payload.best || {};
      if (!best.model) return fr ? "Aucun modèle adapté n'est téléchargé." : "No suitable model is downloaded.";
      return fr
        ? `Pour ${payload.label || best.task} : ${best.model} (${best.score}/100). ${best.reason}`
        : `For ${payload.label || best.task}: ${best.model} (${best.score}/100). ${best.reason}`;
    }
    case "load":
    case "load_best": {
      if (payload.already) return fr ? `« ${payload.model} » est déjà chargé.` : `“${payload.model}” is already loaded.`;
      return fr
        ? `« ${payload.model} » est chargé (${payload.kind}). ${payload.reason || ""}`.trim()
        : `“${payload.model}” is loaded (${payload.kind}). ${payload.reason || ""}`.trim();
    }
    case "unload":
      return fr
        ? `Mémoire libérée${payload.kind === "all" ? " (texte et image)" : payload.kind === "image" ? " (image)" : " (texte)"}.`
        : `Memory freed${payload.kind === "all" ? " (text and image)" : payload.kind === "image" ? " (image)" : " (text)"}.`;
    case "generate_video":
      return fr
        ? `Vidéo terminée : ${payload.path || payload.name || "tâche lancée"}.`
        : `Video ready: ${payload.path || payload.name || "task started"}.`;
    case "setup":
      return fr ? "J'ouvre l'assistant de configuration." : "Opening the setup assistant.";
    case "migrate":
      return fr ? "J'ouvre la migration USB." : "Opening USB migration.";
    case "permissions": {
      const granted = payload.permissions || [];
      return fr
        ? `Permissions actives (${granted.length}) : ${granted.join(", ") || "aucune"}.`
        : `Active permissions (${granted.length}): ${granted.join(", ") || "none"}.`;
    }
    case "open":
      return fr ? `J'ouvre ${payload.tab || "l'onglet"}.` : `Opening ${payload.tab || "the tab"}.`;
    case "thanks":
      return fr ? "Avec plaisir." : "Any time.";
    case "help":
      return helpText(lang);
    case "empty":
      return fr ? "Je t'écoute." : "I'm listening.";
    default:
      return fr
        ? "Je n'ai pas compris. Dis « aide » pour la liste des commandes."
        : "I didn't catch that. Say “help” for the command list.";
  }
}

module.exports = {
  normalize,
  stripAccents,
  detectLanguage,
  detectTask,
  parseCommand,
  replyFor,
  statusLine,
  helpText,
  extractVideoPrompt,
  extractPath,
  extractPermissions,
  OPEN_TABS,
};
