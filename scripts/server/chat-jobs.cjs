/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * Server-side chat jobs. A closed tab must not throw away a long answer: the
 * server keeps generating, stores the partial text, and saves the finished
 * reply into app/chat-history. When the tab comes back, the client asks for the
 * job of the conversation and shows the text that already exists.
 */

const MAX_JOBS = 60;
const MAX_CONTENT_CHARS = 4 * 1024 * 1024;

function copyStats(stats) {
  return stats && typeof stats === "object" ? { ...stats } : null;
}

function publicSnapshot(job) {
  return {
    id: job.id,
    conversationId: job.conversationId,
    status: job.status,
    content: job.content,
    reasoning: job.reasoning,
    tokens: job.tokens,
    startedAt: job.startedAt,
    updatedAt: job.updatedAt,
    finishedAt: job.finishedAt,
    error: job.error || "",
    finishReason: job.finishReason || null,
    generationStats: copyStats(job.generationStats),
    firstTokenMs: job.firstTokenAt ? Math.max(0, job.firstTokenAt - job.startedAt) : null,
    webSources: Array.isArray(job.webSources) ? job.webSources : [],
    saved: Boolean(job.saved),
  };
}

function mergeContinuation(messages, prefix, assistant) {
  const list = Array.isArray(messages) ? messages : [];
  const last = list[list.length - 1];
  if (!last || last.role !== "assistant") return [...list, assistant];
  const space = prefix && assistant.content && !/\s$/.test(prefix) ? " " : "";
  return [...list.slice(0, -1), { ...assistant, content: `${prefix}${space}${assistant.content}` }];
}

function assistantMessage(job) {
  return {
    role: "assistant",
    content: job.content,
    ...(job.reasoning ? { reasoning: job.reasoning } : {}),
    ...(job.generationStats ? { generationStats: copyStats(job.generationStats) } : {}),
    ...(job.webSources.length ? { webSources: job.webSources } : {}),
  };
}

/**
 * @param {object} options
 * @param {(payload: object, callbacks: object) => Promise<object>} options.generate
 * @param {(conversation: object) => object} options.saveConversation
 * @param {() => number} [options.now]
 * @param {() => string} [options.idFactory]
 */
function createChatJobManager({ generate, saveConversation, savePartial, onComplete, now = Date.now, idFactory, partialIntervalMs = 500 } = {}) {
  if (typeof generate !== "function") throw new Error("A generate function is required.");
  if (typeof saveConversation !== "function") throw new Error("A saveConversation function is required.");

  const jobs = new Map();
  const createId = idFactory || (() => `job_${now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`);

  function prune() {
    if (jobs.size <= MAX_JOBS) return;
    const finished = [...jobs.values()]
      .filter((job) => job.status !== "running" && job.status !== "starting")
      .sort((a, b) => (a.finishedAt || a.updatedAt) - (b.finishedAt || b.updatedAt));
    while (jobs.size > MAX_JOBS && finished.length > 0) {
      jobs.delete(finished.shift().id);
    }
  }

  function complete(job, result) {
    const snapshot = result && typeof result === "object" ? result : {};
    const content = String(snapshot.content || job.content || "").slice(0, MAX_CONTENT_CHARS);
    job.content = content;
    job.reasoning = String(snapshot.reasoning || job.reasoning || "").slice(0, MAX_CONTENT_CHARS);
    job.finishReason = snapshot.finishReason || null;
    job.webSources = Array.isArray(snapshot.webSources) ? snapshot.webSources : job.webSources;
    const timings = snapshot.timings || {};
    const tokens = Number(timings.predicted_n) || job.tokens;
    const seconds = Math.max(0.001, (now() - job.startedAt) / 1000);
    const tokensPerSecond = Number(timings.predicted_per_second) > 0
      ? Number(timings.predicted_per_second)
      : tokens / seconds;
    const firstTokenMs = job.firstTokenAt ? Math.max(0, job.firstTokenAt - job.startedAt) : null;
    job.generationStats = {
      status: "complete",
      tokens,
      seconds,
      tokensPerSecond: Math.round(tokensPerSecond * 100) / 100,
      firstTokenMs,
      finishReason: job.finishReason,
      truncated: job.finishReason === "length",
    };
    if (snapshot.usage) job.usage = snapshot.usage;
    job.status = "done";
    job.finishedAt = now();
    job.updatedAt = job.finishedAt;
    const baseMessages = Array.isArray(job.conversation.messages) ? job.conversation.messages : [];
    const assistant = assistantMessage(job);
    const messages = job.continuation
      ? mergeContinuation(baseMessages, baseMessages[baseMessages.length - 1]?.content || "", assistant)
      : [...baseMessages, assistant];
    const conversation = {
      ...job.conversation,
      messages,
      timestamp: job.finishedAt,
    };
    try {
      const saved = saveConversation(conversation, job.meta);
      job.conversation = saved && typeof saved === "object" ? saved : conversation;
      job.saved = true;
    } catch (err) {
      job.saved = false;
      job.saveError = err.message || String(err);
    }
    if (typeof onComplete === "function") {
      try {
        onComplete({
          id: job.id,
          conversationId: job.conversationId,
          model: String(job.conversation.model || job.conversation.chatSettings?.model || ""),
          firstTokenMs,
          generationStats: copyStats(job.generationStats),
        });
      } catch (_) {
        // A metrics write must never turn a finished answer into a failure.
      }
    }
  }

  /**
   * Start a job and return its id at once. The generation runs after the
   * response, so the caller never owns the lifetime of the answer.
   */
  function start(payload = {}) {
    const id = createId();
    const startedAt = now();
    const job = {
      id,
      conversationId: String(payload.conversationId || payload.conversation?.id || ""),
      conversation: payload.conversation && typeof payload.conversation === "object" ? payload.conversation : {},
      messages: Array.isArray(payload.messages) ? payload.messages : [],
      options: payload.options && typeof payload.options === "object" ? payload.options : {},
      status: "starting",
      content: "",
      reasoning: "",
      tokens: 0,
      webSources: [],
      startedAt,
      updatedAt: startedAt,
      finishedAt: null,
      error: "",
      finishReason: null,
      generationStats: null,
      saved: false,
      continuation: payload.continuation === true,
      partialSavedAt: 0,
      lastPartialAt: 0,
      firstTokenAt: null,
      hasPartial: false,
      cancelFlushed: false,
      scope: payload.scope === undefined || payload.scope === null ? "" : String(payload.scope),
      chatHistory: String(payload.chatHistory || ""),
      meta: {
        scope: payload.scope === undefined || payload.scope === null ? "" : String(payload.scope),
        chatHistory: String(payload.chatHistory || ""),
      },
      control: { cancelled: false, listeners: new Set() },
    };
    jobs.set(id, job);

    const buildStats = (status) => {
      const elapsedSeconds = Math.max(0.001, (now() - job.startedAt) / 1000);
      const firstTokenMs = job.firstTokenAt ? Math.max(0, job.firstTokenAt - job.startedAt) : null;
      const decodeSeconds = job.firstTokenAt
        ? Math.max(0.001, (now() - job.firstTokenAt) / 1000)
        : elapsedSeconds;
      const tokensPerSecond = job.tokens > 0
        ? Math.round((job.tokens / decodeSeconds) * 100) / 100
        : 0;
      return { status, tokens: job.tokens, seconds: elapsedSeconds, tokensPerSecond, firstTokenMs };
    };

    const partialSnapshot = (status = "streaming") => {
      if (typeof savePartial !== "function") return;
      const stats = buildStats(status);
      const baseMessages = Array.isArray(job.conversation.messages) ? job.conversation.messages : [];
      const assistant = {
        role: "assistant",
        content: job.content,
        ...(job.reasoning ? { reasoning: job.reasoning } : {}),
        ...(job.webSources.length ? { webSources: job.webSources } : {}),
        generationStats: stats,
      };
      const messages = job.continuation
        ? mergeContinuation(baseMessages, baseMessages[baseMessages.length - 1]?.content || "", assistant)
        : [...baseMessages, assistant];
      job.generationStats = { ...stats };
      try {
        savePartial({ ...job.conversation, messages, timestamp: now() }, job.meta);
        job.hasPartial = true;
        job.partialSavedAt = now();
      } catch (_) {}
    };
    job.flushPartial = partialSnapshot;

    const persistPartial = () => {
      if (job.control.cancelled || !job.content) return;
      const at = now();
      if (at - job.lastPartialAt < partialIntervalMs) return;
      job.lastPartialAt = at;
      partialSnapshot("streaming");
    };

    const run = async () => {
      job.status = "running";
      job.updatedAt = now();
      try {
        const result = await generate(
          {
            id,
            conversationId: job.conversationId,
            messages: job.messages,
            options: job.options,
          },
          {
            isCancelled: () => job.control.cancelled,
            // The server calls this the moment Stop arrives, so the upstream
            // model request is destroyed without waiting for the next poll.
            onCancel: (handler) => {
              if (typeof handler !== "function") return () => {};
              if (job.control.cancelled) {
                try { handler(); } catch (_) {}
                return () => {};
              }
              job.control.listeners.add(handler);
              return () => job.control.listeners.delete(handler);
            },
            onDelta: (text, fullText) => {
              if (job.control.cancelled) return;
              if (job.firstTokenAt === null && (String(text || "").length > 0 || String(fullText || "").length > 0)) {
                job.firstTokenAt = now();
              }
              if (typeof fullText === "string") job.content = fullText.slice(0, MAX_CONTENT_CHARS);
              else if (typeof text === "string") job.content = (job.content + text).slice(0, MAX_CONTENT_CHARS);
              job.tokens += 1;
              job.updatedAt = now();
              job.generationStats = buildStats("streaming");
              persistPartial();
            },
            onReasoning: (fullReasoning) => {
              if (job.control.cancelled) return;
              if (job.firstTokenAt === null && String(fullReasoning || "").length > 0) {
                job.firstTokenAt = now();
              }
              job.reasoning = String(fullReasoning || "").slice(0, MAX_CONTENT_CHARS);
              job.updatedAt = now();
              job.generationStats = buildStats("streaming");
            },
            onWebSources: (sources) => {
              if (Array.isArray(sources)) job.webSources = sources;
            },
          },
        );
        if (job.control.cancelled) {
          job.status = "cancelled";
          job.finishedAt = now();
          job.updatedAt = job.finishedAt;
          if (job.hasPartial && !job.cancelFlushed) partialSnapshot("stopped");
          return;
        }
        complete(job, result);
      } catch (err) {
        if (job.control.cancelled) {
          job.status = "cancelled";
        } else {
          job.status = "error";
          job.error = err?.message || String(err);
        }
        job.finishedAt = now();
        job.updatedAt = job.finishedAt;
        if (job.hasPartial && !job.cancelFlushed) partialSnapshot(job.control.cancelled ? "stopped" : "interrupted");
      } finally {
        job.control.listeners.clear();
      }
    };

    // Detached on purpose: the HTTP response returns before this promise does.
    Promise.resolve().then(run);
    return { id, startedAt, status: job.status };
  }

  function matchesScope(job, scope) {
    if (scope === undefined || scope === null) return true;
    return job.scope === String(scope);
  }

  function get(id, scope) {
    const job = jobs.get(String(id || ""));
    if (!job || !matchesScope(job, scope)) return null;
    return publicSnapshot(job);
  }

  function findByConversation(conversationId, scope) {
    const wanted = String(conversationId || "");
    if (!wanted) return null;
    let found = null;
    for (const job of jobs.values()) {
      if (job.conversationId !== wanted || !matchesScope(job, scope)) continue;
      if (!found || job.startedAt >= found.startedAt) found = job;
    }
    return found ? publicSnapshot(found) : null;
  }

  function cancel(id, scope) {
    const job = jobs.get(String(id || ""));
    if (!job || !matchesScope(job, scope)) return null;
    if (job.status === "running" || job.status === "starting") {
      job.control.cancelled = true;
      job.status = "cancelled";
      job.finishedAt = now();
      job.updatedAt = job.finishedAt;
      for (const handler of [...job.control.listeners]) {
        try { handler(); } catch (_) {}
      }
      job.control.listeners.clear();
      // The text received before Stop is frozen on disk before this returns.
      if ((job.content || job.reasoning) && typeof job.flushPartial === "function") {
        try { job.flushPartial("stopped"); } catch (_) {}
        job.cancelFlushed = Boolean(job.hasPartial);
      }
    }
    return publicSnapshot(job);
  }

  function cancelAll() {
    const cancelled = [];
    for (const job of jobs.values()) {
      if (job.status === "running" || job.status === "starting") {
        cancelled.push(cancel(job.id));
      }
    }
    return cancelled.filter(Boolean);
  }

  function list(scope) {
    return [...jobs.values()]
      .filter((job) => matchesScope(job, scope))
      .sort((a, b) => b.startedAt - a.startedAt)
      .map(publicSnapshot);
  }

  return { start, get, findByConversation, cancel, cancelAll, list, prune };
}

module.exports = { createChatJobManager, MAX_JOBS, publicSnapshot };
