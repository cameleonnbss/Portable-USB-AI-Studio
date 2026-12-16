/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * Read a conversation back from a Markdown file exported by the studio.
 * Both export shapes are accepted: the complete server export (date, model,
 * stats, thinking, sources) and the lighter browser export. Fenced code stays
 * byte-for-byte, so a heading inside a code block is never taken for a role.
 */

const ROLE_LABELS = { user: "user", assistant: "assistant", system: "system" };
const MAX_TITLE_CHARS = 160;
const MAX_MESSAGE_CHARS = 200000;

function fenceOpen(line) {
  const match = String(line || "").match(/^ {0,3}(`{3,}|~{3,})/);
  return match ? { char: match[1][0], length: match[1].length } : null;
}

function fenceCloses(line, fence) {
  if (!fence) return false;
  const trimmed = String(line || "").trim();
  if (!trimmed || trimmed[0] !== fence.char) return false;
  const run = trimmed.match(new RegExp(`^\\${fence.char}{${fence.length},}\\s*$`));
  return Boolean(run);
}

function firstRoleHeading(lines) {
  let fence = null;
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    const fenceLine = fenceOpen(line);
    if (!fence && fenceLine) { fence = fenceLine; continue; }
    if (fence) { if (fenceCloses(line, fence)) fence = null; continue; }
    const match = line.match(/^(#{2,6})\s+(User|Assistant|System)\s*$/);
    if (match) return { index, level: match[1].length };
  }
  return null;
}

function splitBlocks(lines, startIndex, level) {
  const blocks = [];
  let current = null;
  let fence = null;
  const heading = new RegExp(`^#{${level}}\\s+(User|Assistant|System)\\s*$`);
  for (let index = startIndex; index < lines.length; index += 1) {
    const line = lines[index];
    const fenceLine = fenceOpen(line);
    if (!fence && fenceLine) {
      fence = fenceLine;
      if (current) current.lines.push(line);
      continue;
    }
    if (fence) {
      if (current) current.lines.push(line);
      if (fenceCloses(line, fence)) fence = null;
      continue;
    }
    const match = line.match(heading);
    if (match) {
      if (current) blocks.push(current);
      current = { role: ROLE_LABELS[match[1].toLowerCase()], lines: [] };
      continue;
    }
    if (current) current.lines.push(line);
  }
  if (current) blocks.push(current);
  return blocks;
}

function parseStats(text) {
  const stats = {
    status: "complete",
    tokens: 0,
    tokensPerSecond: 0,
    seconds: 0,
    firstTokenMs: null,
  };
  let hasStatus = false;
  for (const rawPart of String(text || "").split("·")) {
    const part = rawPart.trim();
    if (!part || /^Model\s+/i.test(part)) continue;
    if (/^Completed$/i.test(part)) { stats.status = "complete"; hasStatus = true; continue; }
    if (/^Stopped$/i.test(part)) { stats.status = "stopped"; hasStatus = true; continue; }
    if (/^Interrupted$/i.test(part)) { stats.status = "interrupted"; hasStatus = true; continue; }
    if (/^Incomplete$/i.test(part)) { stats.status = "error"; hasStatus = true; continue; }
    let match = part.match(/^([\d.]+)\s+tokens?$/i);
    if (match) { stats.tokens = Math.max(0, Math.round(Number(match[1]) || 0)); continue; }
    match = part.match(/^([\d.]+)\s+tok\/s$/i);
    if (match) { stats.tokensPerSecond = Number(match[1]) || 0; continue; }
    match = part.match(/^First token\s+([\d.]+)\s+ms$/i);
    if (match) { stats.firstTokenMs = Math.max(0, Math.round(Number(match[1]) || 0)); continue; }
    match = part.match(/^Duration\s+([\d.]+)\s+s$/i);
    if (match) { stats.seconds = Number(match[1]) || 0; continue; }
    if (/^Truncated/i.test(part)) { stats.truncated = true; stats.finishReason = "length"; }
  }
  if (!hasStatus && !stats.tokens && !stats.tokensPerSecond && !stats.seconds && stats.firstTokenMs === null) return null;
  return stats;
}

function parseSources(tailLines) {
  const sources = [];
  for (const line of tailLines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const link = trimmed.match(/^-\s+\[(.+?)\]\((https?:\/\/[^\s)]+)\)\s*$/);
    if (link) {
      sources.push({ index: sources.length + 1, title: link[1].replace(/\\([\[\]])/g, "$1"), url: link[2] });
      continue;
    }
    const plain = trimmed.match(/^-\s+(.+)$/);
    if (plain) sources.push({ index: sources.length + 1, title: plain[1].trim(), url: "" });
  }
  return sources;
}

function isInsideFence(lines, index) {
  let fence = null;
  for (let position = 0; position < index; position += 1) {
    const fenceLine = fenceOpen(lines[position]);
    if (!fence && fenceLine) fence = fenceLine;
    else if (fence && fenceCloses(lines[position], fence)) fence = null;
  }
  return Boolean(fence);
}

function parseMessage(role, blockLines, headerModel = "") {
  const lines = blockLines.slice();
  let cursor = 0;
  let date = "";
  let model = "";
  let statsText = "";
  const advanceBlanks = () => {
    while (cursor < lines.length && !lines[cursor].trim()) cursor += 1;
  };

  advanceBlanks();
  while (cursor < lines.length) {
    const match = lines[cursor].match(/^_(Date|Model|Stats):\s*(.*?)_\s*$/);
    if (!match) break;
    if (match[1] === "Date") date = match[2].trim();
    else if (match[1] === "Model") model = match[2].trim();
    else statsText = match[2].trim();
    cursor += 1;
    advanceBlanks();
  }

  let attachmentsIgnored = 0;
  if (cursor < lines.length && lines[cursor].trim() === "**Attachments:**") {
    cursor += 1;
    advanceBlanks();
    while (cursor < lines.length && /^-\s+/.test(lines[cursor].trim())) {
      attachmentsIgnored += 1;
      cursor += 1;
    }
  }

  let body = lines.slice(cursor).join("\n");
  let reasoning = "";
  body = body.replace(/<details>\s*<summary>Thinking<\/summary>\s*([\s\S]*?)<\/details>/i, (_whole, inner) => {
    reasoning = String(inner || "").trim();
    return "\n\n";
  });
  body = body.replace(/^\n+/, "").replace(/\n+$/, "");

  let webSources = [];
  const bodyLines = body.split("\n");
  for (let index = bodyLines.length - 1; index >= 0; index -= 1) {
    if (bodyLines[index].trim() !== "### Sources") continue;
    if (isInsideFence(bodyLines, index)) continue;
    const tail = bodyLines.slice(index + 1);
    if (!tail.every((line) => !line.trim() || /^-\s+/.test(line.trim()))) continue;
    webSources = parseSources(tail);
    bodyLines.splice(index);
    body = bodyLines.join("\n").replace(/^\n+/, "").replace(/\n+$/, "");
    break;
  }

  let error = "";
  const currentLines = body.split("\n");
  for (let index = currentLines.length - 1; index >= 0; index -= 1) {
    if (!currentLines[index].trim()) continue;
    const match = currentLines[index].trim().match(/^_Error:\s*(.*)_$/);
    if (match) {
      error = match[1].trim();
      currentLines.splice(index, 1);
      body = currentLines.join("\n").replace(/^\n+/, "").replace(/\n+$/, "");
    }
    break;
  }
  if (body.trim() === "_No text._") body = "";

  const content = body.slice(0, MAX_MESSAGE_CHARS);
  const message = { role, content };
  if (date && !Number.isNaN(Date.parse(date))) message.timestamp = new Date(date).toISOString();
  const resolvedModel = model || (role === "assistant" ? headerModel : "");
  if (resolvedModel) message.model = resolvedModel;
  if (reasoning) message.reasoning = reasoning;
  if (statsText) {
    const stats = parseStats(statsText);
    if (stats) message.generationStats = stats;
  }
  if (error) message.error = error;
  if (webSources.length > 0) message.webSources = webSources;
  return { message, attachmentsIgnored };
}

/**
 * @returns {{ok: true, conversation: object, warnings: string[]} | {ok: false, error: string}}
 */
export function parseConversationMarkdown(text, { fallbackTitle = "", now = Date.now() } = {}) {
  const source = String(text ?? "").replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  if (!source.trim()) return { ok: false, error: "The file is empty." };
  const lines = source.split("\n");

  let title = "";
  let fence = null;
  for (const line of lines) {
    const fenceLine = fenceOpen(line);
    if (!fence && fenceLine) { fence = fenceLine; continue; }
    if (fence) { if (fenceCloses(line, fence)) fence = null; continue; }
    const match = line.match(/^#\s+(.+)$/);
    if (match) {
      title = match[1].replace(/\s+#+\s*$/, "").trim();
      break;
    }
  }
  if (/^all conversations$/i.test(title)) {
    return { ok: false, error: "This file contains several conversations. Export one conversation and try again." };
  }

  const heading = firstRoleHeading(lines);
  if (!heading) return { ok: false, error: "No conversation was found in this Markdown file." };

  const headerLines = lines.slice(0, heading.index);
  let model = "";
  let date = "";
  for (const line of headerLines) {
    const match = line.match(/^-\s+\*\*(.+?):\*\*\s*(.*)$/);
    if (!match) continue;
    const key = match[1].trim().toLowerCase();
    const value = match[2].trim();
    if (key === "model used" && value && !/^not recorded$/i.test(value)) model = value;
    else if (key === "date" && value && !/^not recorded$/i.test(value)) date = value;
  }

  const blocks = splitBlocks(lines, heading.index, heading.level);
  if (blocks.length === 0) return { ok: false, error: "No messages were found in this Markdown file." };

  let attachmentsIgnored = 0;
  const messages = [];
  for (const block of blocks) {
    const parsed = parseMessage(block.role, block.lines, model);
    attachmentsIgnored += parsed.attachmentsIgnored;
    messages.push(parsed.message);
  }

  const cleanTitle = (title || String(fallbackTitle || "").replace(/\.(md|markdown|txt)$/i, "").trim() || "Imported conversation")
    .slice(0, MAX_TITLE_CHARS);
  const firstDate = messages.find((message) => message.timestamp)?.timestamp;
  const created = date && !Number.isNaN(Date.parse(date))
    ? new Date(date).toISOString()
    : firstDate || new Date(Number(now) || Date.now()).toISOString();
  if (!model) {
    model = messages.map((message) => String(message.model || "").trim()).find(Boolean) || "";
  }

  const warnings = [];
  if (attachmentsIgnored > 0) warnings.push("Attachments are listed in the file but their files are not imported.");
  if (messages.every((message) => !String(message.content || "").trim() && !message.error)) {
    warnings.push("The imported messages are empty.");
  }

  return {
    ok: true,
    conversation: {
      title: cleanTitle,
      model,
      createdAt: created,
      messages,
    },
    warnings,
  };
}

export const CONVERSATION_IMPORT_LIMIT_BYTES = 2 * 1024 * 1024;
