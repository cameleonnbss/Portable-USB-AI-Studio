// Message actions that do not need React: copy text, edit a sent message and
// regenerate the last answer. Keeping the plans here makes their edge cases
// testable in plain Node.

export function messageText(message) {
  if (!message) return "";
  if (Array.isArray(message.content)) {
    return message.content
      .map((item) => {
        if (item?.type === "text") return item.text || "";
        if (item?.type === "image_url") return "[Attached image]";
        return "";
      })
      .filter(Boolean)
      .join("\n\n")
      .trim();
  }
  return String(message.content || message.error || "").trim();
}

/** True when the local server or its model process stopped mid-answer. */
export function isServerStoppedError(error) {
  if (Number(error?.status) >= 500) return true;
  const text = String(error?.message || error || "");
  return /lost this answer|failed to fetch|fetch failed|networkerror|network error|econnrefused|econnreset|epipe|socket hang up|backend is not ready|llama\.cpp exited|local model server stopped|server stopped|invalid answer state/i.test(text);
}

/** Only plain text from the user can be edited and sent again. */
export function canEditMessage(message) {
  return Boolean(
    message
    && message.role === "user"
    && !Array.isArray(message.content)
    && String(message.content || "").trim(),
  );
}

/**
 * The edit replaces the old user message and drops every later message. The
 * next request starts from the messages before it.
 */
export function editPlan(messages, index) {
  const list = Array.isArray(messages) ? messages : [];
  const message = list[index];
  if (!canEditMessage(message)) return null;
  return {
    index,
    text: String(message.content).trim(),
    baseMessages: list.slice(0, index),
    removedMessages: list.length - index,
  };
}

/** Regenerate is offered on the last assistant answer only. */
export function regenerationPlan(messages, index) {
  const list = Array.isArray(messages) ? messages : [];
  const message = list[index];
  if (!message || message.role !== "assistant" || index !== list.length - 1) return null;
  const userIndex = index - 1;
  const userMessage = list[userIndex];
  if (!canEditMessage(userMessage)) return null;
  return {
    index,
    userIndex,
    prompt: String(userMessage.content).trim(),
    baseMessages: list.slice(0, userIndex),
    removedMessages: 2,
  };
}

/** Text up to the last sentence-ending punctuation (keeps the punctuation). */
export function lastCompleteSentence(text) {
  const value = String(text || "");
  if (!value.trim()) return "";
  const pattern = /[.!?…](?:["'»”’)\]]*)?(?=\s|$)/g;
  let end = -1;
  let match;
  while ((match = pattern.exec(value)) !== null) {
    end = match.index + match[0].length;
  }
  return end > 0 ? value.slice(0, end).trim() : value.trim();
}

/** A cut answer can be resumed from its last full sentence. */
export function interruptedPlan(messages, index) {
  const list = Array.isArray(messages) ? messages : [];
  const message = list[index];
  if (!message || message.role !== "assistant") return null;
  if (message.generationStats?.status !== "interrupted" && message.interrupted !== true) return null;
  return {
    index,
    prefix: lastCompleteSentence(messageText(message)),
    baseMessages: list.slice(0, index),
  };
}

/** The previous wording and answer, kept when a sent message is edited. */
export function editRevision(messages, index, at = Date.now()) {
  const list = Array.isArray(messages) ? messages : [];
  const message = list[index];
  if (!canEditMessage(message)) return null;
  const answer = list[index + 1]?.role === "assistant" ? messageText(list[index + 1]) : "";
  return { text: String(message.content).trim(), answer, at };
}

/** Messages after a restore still hold every older wording in the history. */
export function restoreRevisionPlan(messages, index, revisionIndex, at = Date.now()) {
  const list = Array.isArray(messages) ? messages : [];
  const message = list[index];
  const revision = Array.isArray(message?.editHistory) ? message.editHistory[Number(revisionIndex)] : null;
  if (!canEditMessage(message) || !revision) return null;
  const current = editRevision(list, index, at);
  const answer = list[index + 1]?.role === "assistant" ? list[index + 1] : null;
  return {
    messages: [
      ...list.slice(0, index),
      { ...message, content: revision.text, editHistory: [...message.editHistory, current] },
      ...(answer ? [{ ...answer, content: revision.answer || "" }] : []),
    ],
    restored: revision,
  };
}

/** One answer with everything a side-by-side comparison shows. */
export function answerSnapshot(message, fallback = {}) {
  if (!message) return null;
  return {
    content: message.content ?? "",
    reasoning: message.reasoning || "",
    thinkingDuration: Number(message.thinkingDuration) || 0,
    generationStats: message.generationStats ? { ...message.generationStats } : null,
    webSources: Array.isArray(message.webSources) ? message.webSources : [],
    model: String(message.model || fallback.model || ""),
    chatSettings: message.chatSettings ? { ...message.chatSettings } : (fallback.chatSettings || null),
    at: Number(message.at) || Date.now(),
  };
}

/**
 * Regenerate replaces the last answer, so the old one moves to
 * `previousVersions`. A second regeneration keeps the first one too.
 */
export function regenerationVersions(message, fallback = {}) {
  const older = Array.isArray(message?.previousVersions) ? message.previousVersions : [];
  const snapshot = answerSnapshot(message, fallback);
  return snapshot ? [...older, snapshot] : [...older];
}

/**
 * Keep one version as the visible answer. Every other version, including the
 * one that was visible, stays in the history with its model and parameters.
 */
export function keepAnswerVersion(messages, index, versionIndex, at = Date.now()) {
  const list = Array.isArray(messages) ? messages : [];
  const message = list[index];
  if (!message || message.role !== "assistant") return null;
  const older = Array.isArray(message.previousVersions) ? message.previousVersions : [];
  const versions = [...older, answerSnapshot(message)];
  const chosen = versions[Number(versionIndex)];
  if (!chosen) return null;
  const kept = versions
    .filter((_, position) => position !== Number(versionIndex))
    .map((version) => ({ ...version, supersededAt: at }));
  return {
    messages: [
      ...list.slice(0, index),
      {
        ...message,
        content: chosen.content,
        reasoning: chosen.reasoning,
        thinkingDuration: chosen.thinkingDuration,
        generationStats: chosen.generationStats
          ? { ...chosen.generationStats, status: "complete" }
          : message.generationStats,
        webSources: chosen.webSources || [],
        model: chosen.model || message.model,
        chatSettings: chosen.chatSettings || message.chatSettings,
        previousVersions: kept,
      },
      ...list.slice(index + 1),
    ],
    kept: chosen,
  };
}

/**
 * A tab can close while the last answer is still marked stopped or streaming in
 * the browser copy. The server job is the source of truth, so drop that tail
 * before the recovered answer is shown. A deliberate "interrupted" answer is
 * kept: it is the prefix a continuation must merge with.
 */
export function withoutStreamingTail(messages) {
  const list = Array.isArray(messages) ? messages : [];
  const last = list[list.length - 1];
  if (last?.role !== "assistant") return [...list];
  const status = last.generationStats?.status;
  if (status === "starting" || status === "streaming" || status === "stopped") {
    return list.slice(0, -1);
  }
  return [...list];
}

/** Short, stable label for the live generation bar. */
export function formatElapsed(totalSeconds) {
  const seconds = Math.max(0, Number(totalSeconds) || 0);
  return seconds < 10 ? `${seconds.toFixed(1)} s` : `${Math.round(seconds)} s`;
}

export function generationStatusText({ status, tokens, elapsedSeconds }) {
  const elapsed = formatElapsed(elapsedSeconds);
  const count = Math.max(0, Number(tokens) || 0);
  if (status === "starting" || count === 0) {
    return `Model is thinking · ${elapsed} · 0 tokens`;
  }
  return `Writing · ${elapsed} · ${count} tokens`;
}
