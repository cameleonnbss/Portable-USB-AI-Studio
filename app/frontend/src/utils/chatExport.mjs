/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * Turn a stored conversation into a Markdown file. Roles become headings and
 * the message text is copied as-is, so fenced code blocks stay code blocks.
 */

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
export function buildConversationMarkdown(messages, { title = "Conversation", process = null, exportedAt = new Date() } = {}) {
  const lines = [
    `# ${String(title || "Conversation").trim()}`,
    "",
    `_Exported from Uncensored AI Studio on ${exportedAt.toLocaleString()}_`,
    "",
  ];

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
    else if (message?.error) lines.push(`_Error: ${message.error}_`);
    if (Array.isArray(message?.webSources) && message.webSources.length > 0) {
      lines.push("", "### Sources", "");
      for (const source of message.webSources) {
        const url = source?.url || "";
        if (!url) continue;
        lines.push(`- [${source.title || url}](${url})`);
      }
    }
    lines.push("");
  }

  return `${lines.join("\n").replace(/\n{3,}/g, "\n\n").trim()}\n`;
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
