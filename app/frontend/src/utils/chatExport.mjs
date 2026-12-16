/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * Turn a stored conversation into a Markdown file or one standalone HTML page.
 * The HTML page has inline CSS only, so it opens offline with no network and no
 * side files. Message text is escaped and keeps its line breaks.
 */

function permanentInstruction(value) {
  return String(value ?? "").replace(/\r\n?/g, "\n").trim();
}

function roleLabel(role) {
  if (role === "user") return "User";
  if (role === "assistant") return "Assistant";
  if (role === "system") return "System";
  return role ? String(role) : "Message";
}

function attachmentSummary(message) {
  const attachments = Array.isArray(message?.attachments) ? message.attachments : [];
  return attachments
    .filter((item) => item && item.name)
    .map((item) => `${item.name}${item.pages ? ` (${item.pages} pages)` : ""}${item.truncated ? " [truncated]" : ""}`);
}

function messageContent(message) {
  if (Array.isArray(message?.content)) {
    return message.content
      .map((item) => {
        if (item?.type === "text") return item.text || "";
        if (item?.type === "image_url") return "[Attached image]";
        return "";
      })
      .filter(Boolean)
      .join("\n\n");
  }
  return message?.content == null ? "" : String(message.content);
}

/**
 * @param {Array} messages  Stored chat messages.
 * @param {object} options
 * @param {string} options.title       Conversation title.
 * @param {Function} [options.process] Turns a message into {content, reasoning};
 *                                     TextChat passes its thinking-tag cleaner.
 * @param {Date} [options.exportedAt]  Timestamp in the header and the filename.
 */
function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function sourceHref(value) {
  const raw = String(value || "").trim();
  if (!raw) return "";
  try {
    const url = new URL(raw);
    return url.protocol === "http:" || url.protocol === "https:" ? url.href : "";
  } catch (_) {
    return "";
  }
}

function readableDate(value) {
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? "unknown date" : date.toLocaleString();
}

function isoDate(value) {
  if (value == null || value === "") return "";
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toISOString();
}

function markdownSource(source) {
  const title = String(source?.title || source?.url || "").replace(/[\[\]]/g, "\\$&").replace(/\s+/g, " ").trim();
  if (!title) return "";
  const href = sourceHref(source?.url);
  if (!href) return `- ${title}`;
  return `- [${title}](${href.replace(/\(/g, "%28").replace(/\)/g, "%29")})`;
}

function htmlMessage(message, process) {
  const processed = typeof process === "function"
    ? (process(message) || {})
    : { content: message?.content, reasoning: message?.reasoning };
  const content = Array.isArray(message?.content)
    ? messageContent(message)
    : String(processed.content ?? "").trim();
  const reasoning = String(processed.reasoning || message?.reasoning || "").trim();
  const attachments = attachmentSummary(message);
  const role = String(message?.role || "message");
  const sources = Array.isArray(message?.webSources) ? message.webSources : [];

  const parts = [
    `<article class="message message-${escapeHtml(role)}" data-role="${escapeHtml(role)}">`,
    `<div class="role">${escapeHtml(roleLabel(message?.role))}</div>`,
  ];
  const date = isoDate(message?.timestamp ?? message?.createdAt);
  if (date) parts.push(`<div class="date">${escapeHtml(date)}</div>`);
  if (attachments.length > 0) {
    parts.push('<div class="attachments"><strong>Attachments:</strong><ul>');
    for (const name of attachments) parts.push(`<li>${escapeHtml(name)}</li>`);
    parts.push("</ul></div>");
  }
  if (reasoning) {
    parts.push(`<details><summary>Thinking</summary><div class="reasoning">${escapeHtml(reasoning)}</div></details>`);
  }
  if (content) parts.push(`<div class="content">${escapeHtml(content)}</div>`);
  if (message?.error) parts.push(`<p class="error">Error: ${escapeHtml(message.error)}</p>`);
  if (sources.length > 0) {
    const links = [];
    for (const source of sources) {
      const label = source?.title || source?.url || "";
      const href = sourceHref(source?.url);
      if (!label) continue;
      links.push(href
        ? `<li><a href="${escapeHtml(href)}" rel="noreferrer">${escapeHtml(label)}</a></li>`
        : `<li>${escapeHtml(label)}</li>`);
    }
    if (links.length > 0) parts.push(`<div class="sources"><strong>Sources:</strong><ul>${links.join("")}</ul></div>`);
  }
  parts.push("</article>");
  return parts.join("\n");
}

/**
 * One complete HTML5 page with inline CSS. It has no script, stylesheet link,
 * font or image request: a copied file reads the same with the network off.
 * @param {Array} messages
 * @param {object} options Same fields as buildConversationMarkdown.
 */
export function buildConversationHtml(messages, { title = "Conversation", process = null, exportedAt = new Date(), fontDataUrl = "", systemPrompt = "" } = {}) {
  const cleanTitle = String(title || "Conversation").trim() || "Conversation";
  const date = readableDate(exportedAt);
  const instruction = permanentInstruction(systemPrompt);
  const instructionBlock = instruction
    ? `<section class="permanent-instruction">\n  <div class="role">Permanent instruction</div>\n  <div class="content">${escapeHtml(instruction)}</div>\n</section>`
    : "";
  const articles = (Array.isArray(messages) ? messages : []).map((message) => htmlMessage(message, process));
  // A reader may have no system font at all (minimal Linux, locked-down PC).
  // When the caller supplies the studio font as a data URL, the page still
  // shows its text with the network off and no installed font.
  const safeFont = /^data:font\/[\w.+-]+;base64,[A-Za-z0-9+/=]+$/.test(String(fontDataUrl || ""))
    ? String(fontDataUrl)
    : "";
  const fontFace = safeFont
    ? `@font-face { font-family: 'StudioExport'; src: url('${safeFont}') format('woff2'); font-weight: 300 700; font-display: swap; }`
    : "";
  const fontStack = safeFont
    ? "'StudioExport', system-ui, -apple-system, 'Segoe UI', sans-serif"
    : "system-ui, -apple-system, 'Segoe UI', sans-serif";

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<title>${escapeHtml(cleanTitle)}</title>
<style>
${fontFace}
:root {
  --bg: #f6f4f0;
  --surface: #ffffff;
  --text: #1b1b1f;
  --muted: #5f6368;
  --border: #d9d5cf;
  --user: #1a73e8;
  --assistant: #2e7d32;
  --system: #7b1fa2;
  --error: #c62828;
  --code: #f1efeb;
}
* { box-sizing: border-box; }
html { background: var(--bg); }
body {
  margin: 0;
  padding: 32px 20px 56px;
  color: var(--text);
  background: var(--bg);
  font: 16px/1.55 ${fontStack};
}
main, .page-header, .page-footer, .permanent-instruction { max-width: 860px; margin-left: auto; margin-right: auto; }
.page-header { margin-bottom: 24px; }
.permanent-instruction {
  margin-bottom: 16px;
  padding: 14px 18px;
  background: var(--surface);
  border: 1px solid var(--border);
  border-left: 4px solid var(--system);
  border-radius: 10px;
  break-inside: avoid;
}
.permanent-instruction .role { color: var(--system); }
.page-header h1 { margin: 0 0 6px; font-size: 1.7rem; line-height: 1.25; overflow-wrap: anywhere; }
.page-header p, .page-footer { color: var(--muted); font-size: 0.85rem; }
.message {
  margin: 0 0 16px;
  padding: 16px 18px;
  background: var(--surface);
  border: 1px solid var(--border);
  border-left: 4px solid var(--muted);
  border-radius: 10px;
  break-inside: avoid;
}
.message-user { border-left-color: var(--user); }
.message-assistant { border-left-color: var(--assistant); }
.message-system { border-left-color: var(--system); }
.role { margin-bottom: 4px; color: var(--muted); font-size: 0.72rem; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; }
.date { margin: 0 0 10px; color: var(--muted); font-size: 0.76rem; font-variant-numeric: tabular-nums; }
.message-user .role { color: var(--user); }
.message-assistant .role { color: var(--assistant); }
.message-system .role { color: var(--system); }
.content, .reasoning { white-space: pre-wrap; overflow-wrap: anywhere; }
.content { margin: 0; }
.reasoning { margin-top: 8px; color: var(--muted); }
details { margin: 8px 0; }
summary { color: var(--muted); cursor: pointer; }
.attachments, .sources { margin-top: 10px; font-size: 0.88rem; }
.attachments ul, .sources ul { margin: 4px 0 0; padding-left: 20px; }
.sources a { color: var(--user); overflow-wrap: anywhere; }
.error { margin: 10px 0 0; color: var(--error); font-weight: 600; }
code, pre { background: var(--code); }
.page-footer { margin-top: 28px; }
@media (prefers-color-scheme: dark) {
  :root {
    --bg: #121316;
    --surface: #1c1d21;
    --text: #e8e6e3;
    --muted: #a9a7a3;
    --border: #34363c;
    --user: #8ab4f8;
    --assistant: #81c995;
    --system: #d7aefb;
    --error: #f28b82;
    --code: #26282d;
  }
}
@media print {
  :root { --bg: #fff; --surface: #fff; --text: #000; --muted: #444; --border: #bbb; }
  body { padding: 0; font-size: 11pt; }
  .message { box-shadow: none; }
  details { display: block; }
  .sources a { color: #000; text-decoration: underline; }
}
</style>
</head>
<body>
<header class="page-header">
  <h1>${escapeHtml(cleanTitle)}</h1>
  <p>Exported from Uncensored AI Studio on ${escapeHtml(date)}</p>
</header>
${instructionBlock}
<main>
${articles.join("\n")}
</main>
<footer class="page-footer">Local conversation — one self-contained page. No network needed.</footer>
</body>
</html>
`;
}

/**
 * @param {Array} messages  Stored chat messages.
 * @param {object} options
 * @param {string} options.title       Conversation title.
 * @param {Function} [options.process] Turns a message into {content, reasoning};
 *                                     TextChat passes its thinking-tag cleaner.
 * @param {Date} [options.exportedAt]  Timestamp in the header and the filename.
 */
export function buildConversationMarkdown(messages, { title = "Conversation", process = null, exportedAt = new Date(), systemPrompt = "" } = {}) {
  const instruction = permanentInstruction(systemPrompt);
  const lines = [
    `# ${String(title || "Conversation").trim()}`,
    "",
    `_Exported from Uncensored AI Studio on ${exportedAt.toLocaleString()}_`,
    "",
  ];
  if (instruction) {
    lines.push("**Permanent instruction:**", "");
    for (const line of instruction.split("\n")) lines.push(line ? `> ${line}` : ">");
    lines.push("");
  }

  for (const message of Array.isArray(messages) ? messages : []) {
    const processed = typeof process === "function"
      ? (process(message) || {})
      : { content: message?.content, reasoning: message?.reasoning };
    // Array content (attachments) bypasses the thinking cleaner.
    const content = Array.isArray(message?.content)
      ? messageContent(message)
      : String(processed.content ?? "").trim();
    // The cleaner drops a separate reasoning field when the text has no
    // thinking tags; keep it so the export is complete.
    const reasoning = String(processed.reasoning || message?.reasoning || "").trim();

    lines.push(`## ${roleLabel(message?.role)}`, "");
    const date = isoDate(message?.timestamp ?? message?.createdAt);
    if (date) lines.push(`_Date: ${date}_`, "");
    const savedAttachments = attachmentSummary(message);
    if (savedAttachments.length > 0) {
      lines.push("**Attachments:**", "");
      for (const name of savedAttachments) lines.push(`- ${name}`);
      lines.push("");
    }
    if (reasoning) {
      lines.push("<details>", "<summary>Thinking</summary>", "", reasoning, "", "</details>", "");
    }
    if (content) lines.push(content);
    if (message?.error) {
      if (content) lines.push("");
      lines.push(`_Error: ${message.error}_`);
    }
    if (!content && !message?.error) lines.push("_No text._");
    if (Array.isArray(message?.webSources) && message.webSources.length > 0) {
      const sources = message.webSources.map(markdownSource).filter(Boolean);
      if (sources.length > 0) lines.push("", "### Sources", "", ...sources);
    }
    lines.push("");
  }

  // Never collapse blank lines here: a fenced code block may contain empty
  // lines, and the export must keep them exactly as written.
  return `${lines.join("\n").replace(/^\n+|\n+$/g, "")}\n`;
}

function clipboardStats(message) {
  const stats = message?.generationStats;
  if (!stats || typeof stats !== "object") return "";
  const parts = [];
  if (stats.status) parts.push(String(stats.status));
  if (Number(stats.tokens) > 0) parts.push(`${Math.round(Number(stats.tokens))} tokens`);
  if (Number(stats.tokensPerSecond) > 0) parts.push(`${Number(stats.tokensPerSecond).toFixed(1)} tok/s`);
  if (Number(stats.seconds) > 0) parts.push(`${Number(stats.seconds).toFixed(1)} s`);
  return parts.join(" · ");
}

/** Plain text for the clipboard: the whole conversation, its model and stats. */
export function buildConversationClipboard(conversation = {}) {
  const title = String(conversation.title || "Conversation").trim() || "Conversation";
  const messages = Array.isArray(conversation.messages) ? conversation.messages : [];
  const models = [...new Set(messages.map((message) => String(message?.model || "").trim()).filter(Boolean))];
  const model = String(conversation.model || "").trim() || models.join(", ") || "Not recorded";
  const instruction = permanentInstruction(conversation.chatSettings?.systemPrompt ?? conversation.systemPrompt);
  const lines = [title, "", `Model: ${model}`, `Messages: ${messages.length}`, ""];
  if (instruction) lines.push("Permanent instruction:", instruction, "");
  for (const message of messages) {
    lines.push(`${roleLabel(message?.role)}:`);
    const date = isoDate(message?.timestamp ?? message?.createdAt);
    if (date) lines.push(`Date: ${date}`);
    const stats = clipboardStats(message);
    if (stats) lines.push(`Stats: ${stats}`);
    const attachments = attachmentSummary(message);
    if (attachments.length > 0) lines.push(`Attachments: ${attachments.join(", ")}`);
    const reasoning = String(message?.reasoning || "").trim();
    if (reasoning) lines.push("", "Thinking:", reasoning);
    const content = messageContent(message).trim();
    if (content) lines.push("", content);
    if (message?.error) lines.push("", `Error: ${String(message.error)}`);
    if (!content && !message?.error) lines.push("", "No text.");
    const sources = Array.isArray(message?.webSources) ? message.webSources : [];
    if (sources.length > 0) {
      lines.push("", "Sources:");
      for (const source of sources) {
        const label = String(source?.title || source?.url || "").trim();
        if (label) lines.push(`- ${label}`);
      }
    }
    lines.push("");
  }
  return `${lines.join("\n").replace(/^\n+|\n+$/g, "")}\n`;
}

/** "My chat / 2026" → "My-chat-2026-2026-12-11.md" */
export function conversationFilename(title, date = new Date(), extension = "md") {
  const base = String(title || "conversation")
    .replace(/[^\w.-]+/g, "-")
    .replace(/^[.-]+|[.-]+$/g, "")
    .replace(/-{2,}/g, "-")
    .slice(0, 60) || "conversation";
  const stamp = date.toISOString().slice(0, 10);
  return `${base}-${stamp}.${String(extension || "md").replace(/^\./, "")}`;
}
