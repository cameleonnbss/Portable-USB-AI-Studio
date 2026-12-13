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
