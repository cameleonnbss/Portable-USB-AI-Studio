/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * Chat attachments: limits, text truncation, readable model context, and the
 * small metadata record saved with a conversation. File text never goes into
 * the saved message; only the name, type, size and truncation flag do.
 */

export const ATTACHMENT_LIMITS = Object.freeze({
  maxFiles: 5,
  maxFileBytes: 10 * 1024 * 1024,
  maxTotalBytes: 25 * 1024 * 1024,
  maxTextCharsPerFile: 40000,
  maxContextChars: 100000,
});

const TEXT_EXTENSIONS = [
  "txt", "md", "markdown", "json", "jsonl", "csv", "tsv", "log",
  "py", "js", "jsx", "mjs", "cjs", "ts", "tsx", "c", "h", "cpp", "cc", "hpp",
  "cs", "java", "kt", "kts", "go", "rs", "rb", "php", "swift", "lua", "r",
  "sh", "bash", "zsh", "bat", "ps1", "sql", "html", "htm", "css", "scss",
  "xml", "yaml", "yml", "toml", "ini", "conf", "dockerfile", "makefile",
  "gitignore", "env", "vue", "svelte",
];

export function fileExtension(name) {
  const base = String(name || "").split(/[\\/]/).pop() || "";
  if (!base.includes(".")) return base.toLowerCase();
  return base.split(".").pop().toLowerCase();
}

export function isSupportedTextFile(name, mime = "") {
  const extension = fileExtension(name);
  if (TEXT_EXTENSIONS.includes(extension)) return true;
  return /^text\//i.test(String(mime || "")) ||
    /(?:json|xml|javascript|ecmascript|x-sh|x-python)/i.test(String(mime || ""));
}

export function isPdfFile(name, mime = "") {
  return fileExtension(name) === "pdf" || String(mime || "").toLowerCase() === "application/pdf";
}

export function isSupportedAttachmentFile(name, mime = "") {
  return isPdfFile(name, mime) || isSupportedTextFile(name, mime);
}

export function formatAttachmentBytes(bytes) {
  const value = Number(bytes) || 0;
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
  return `${(value / (1024 * 1024)).toFixed(1)} MB`;
}

function safeCutIndex(text, max) {
  if (text.length <= max) return text.length;
  const newline = text.lastIndexOf("\n", max);
  if (newline >= Math.floor(max * 0.6)) return newline;
  const space = text.lastIndexOf(" ", max);
  if (space >= Math.floor(max * 0.6)) return space;
  return max;
}

export function truncateForContext(value, maxChars = ATTACHMENT_LIMITS.maxTextCharsPerFile) {
  const text = String(value ?? "")
    .replace(/\u0000/g, "")
    .replace(/\r\n?/g, "\n");
  if (text.length <= maxChars) {
    return { text, truncated: false, originalChars: text.length };
  }
  const cut = safeCutIndex(text, Math.max(1, Number(maxChars) || 1));
  return {
    text: text.slice(0, cut).trimEnd(),
    truncated: true,
    originalChars: text.length,
  };
}

export function attachmentValidationError(file, existing = []) {
  const limit = ATTACHMENT_LIMITS;
  const name = String(file?.name || "file");
  const size = Number(file?.size) || 0;
  if (!isSupportedAttachmentFile(name, file?.type)) {
    return `"${name}" is not supported. Add text/code files (.txt, .md, .json, .csv, .py, .js, .c, .sh, …) or a PDF.`;
  }
  if (size <= 0) return `"${name}" is empty.`;
  if (size > limit.maxFileBytes) {
    return `"${name}" is ${formatAttachmentBytes(size)}. The limit is ${formatAttachmentBytes(limit.maxFileBytes)} per file.`;
  }
  const currentFiles = Array.isArray(existing) ? existing : [];
  if (currentFiles.length >= limit.maxFiles) {
    return `You can attach ${limit.maxFiles} files per message. Remove one first.`;
  }
  const currentBytes = currentFiles.reduce((total, item) => total + (Number(item?.sizeBytes) || 0), 0);
  if (currentBytes + size > limit.maxTotalBytes) {
    return `This message would exceed the ${formatAttachmentBytes(limit.maxTotalBytes)} total limit. Remove a file or use a smaller one.`;
  }
  return "";
}

/**
 * Build the text sent to the model. Each file is labelled with its name, type
 * and size. The total is capped so a large set cannot fill the whole context.
 */
export function buildAttachmentContext(attachments, maxChars = ATTACHMENT_LIMITS.maxContextChars) {
  const docs = (Array.isArray(attachments) ? attachments : [])
    .filter((item) => item && item.type === "document" && typeof item.content === "string");
  const blocks = [];
  const truncatedNames = new Set();
  let used = 0;

  for (const doc of docs) {
    const remaining = Math.max(0, maxChars - used);
    if (remaining <= 0) {
      truncatedNames.add(doc.name);
      break;
    }
    const cut = truncateForContext(doc.content, Math.min(ATTACHMENT_LIMITS.maxTextCharsPerFile, remaining));
    const wasTruncated = cut.truncated || Boolean(doc.truncated);
    if (wasTruncated) truncatedNames.add(doc.name);
    const originalChars = Number(doc.originalChars) || cut.originalChars;
    const header = [
      "--- BEGIN ATTACHED FILE ---",
      `File: ${doc.name}`,
      `Type: ${doc.mime || "text/plain"}`,
      `Size: ${formatAttachmentBytes(doc.sizeBytes)}`,
      ...(doc.pages ? [`Pages: ${doc.pages}`] : []),
      wasTruncated
        ? `Truncated: yes — only ${cut.text.length.toLocaleString()} of ${originalChars.toLocaleString()} characters are included.`
        : "Truncated: no",
      "---",
    ].join("\n");
    const block = `${header}\n${cut.text}\n--- END ATTACHED FILE ---`;
    blocks.push(block);
    used += block.length;
  }

  return {
    text: blocks.join("\n\n"),
    chars: used,
    truncatedNames,
    truncated: truncatedNames.size > 0,
  };
}

/** The only attachment data saved with a conversation: no file body. */
export function buildAttachmentMetadata(attachments, truncatedNames = new Set()) {
  return (Array.isArray(attachments) ? attachments : [])
    .filter((item) => item && (item.type === "document" || item.type === "image"))
    .map((item) => ({
      id: item.id || "",
      name: String(item.name || "file").slice(0, 240),
      type: item.type === "image" ? "image" : "document",
      mime: String(item.mime || (item.type === "image" ? "image/*" : "text/plain")).slice(0, 120),
      sizeBytes: Number(item.sizeBytes) || 0,
      ...(item.type === "document"
        ? {
            truncated: Boolean(item.truncated || truncatedNames.has?.(item.name)),
            ...(item.pages ? { pages: Number(item.pages) || 0 } : {}),
          }
        : {}),
    }));
}

/** Cheap pre-send count. It is shown with a ≈ sign in the UI. */
export function estimateTokens(text) {
  const value = String(text || "").trim();
  if (!value) return 0;
  const wordCount = value.split(/\s+/).filter(Boolean).length;
  return Math.max(wordCount, Math.ceil(value.length / 4));
}

export function estimateDraftTokens({ draft = "", messages = [], attachmentContext = "", systemPrompt = "" } = {}) {
  const history = (Array.isArray(messages) ? messages : []).reduce((total, message) => {
    const content = Array.isArray(message?.content)
      ? message.content.map((item) => item?.text || "").join(" ")
      : (message?.content || "");
    return total + estimateTokens(content) + estimateTokens(message?.reasoning || "");
  }, 0);
  return history
    + estimateTokens(systemPrompt)
    + estimateTokens(draft)
    + estimateTokens(attachmentContext);
}
