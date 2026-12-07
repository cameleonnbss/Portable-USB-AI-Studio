/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * telegram-bot.cjs — talk to the studio from your phone.
 *
 * A USB studio is not always within reach, but a phone is. This implements a
 * real Telegram bot with long polling: you message the bot, the studio asks
 * Jarvis (the same command parser the UI uses), and the answer is sent back.
 * Only chat ids you allow can talk to it, and every command still runs through
 * the agent permissions.
 *
 * The fetch function and clock are injectable, so the protocol is tested without
 * touching Telegram.
 */

"use strict";

const DEFAULT_POLL_SECONDS = 25;

function createTelegramBot({ token, allowedChatIds = [], onMessage, fetchImpl = globalThis.fetch, now = () => Date.now() } = {}) {
  let offset = 0;
  let running = false;
  let timer = null;
  let loop = null;
  const state = {
    running: false,
    lastError: "",
    lastUpdateAt: "",
    received: 0,
    answered: 0,
    rejected: 0,
    startedAt: "",
    messages: [],
  };

  function allowed(chatId) {
    const ids = (Array.isArray(allowedChatIds) ? allowedChatIds : String(allowedChatIds || "").split(/[,\s]+/))
      .map((entry) => String(entry).trim())
      .filter(Boolean);
    if (ids.length === 0) return false; // never open a bot to the whole world by default
    return ids.includes(String(chatId)) || ids.includes("*");
  }

  async function call(method, body, { timeoutMs = 35000 } = {}) {
    if (!token) throw new Error("No Telegram bot token configured.");
    const controller = typeof AbortController === "function" ? new AbortController() : null;
    const abortTimer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
    try {
      const response = await fetchImpl(`https://api.telegram.org/bot${token}/${method}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body || {}),
        signal: controller ? controller.signal : undefined,
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || data.ok === false) {
        throw new Error(data.description || `Telegram HTTP ${response.status}`);
      }
      return data.result;
    } finally {
      if (abortTimer) clearTimeout(abortTimer);
    }
  }

  async function send(text, chatId) {
    const target = String(chatId || (Array.isArray(allowedChatIds) ? allowedChatIds[0] : allowedChatIds) || "");
    if (!target) throw new Error("No chat id to send to.");
    const message = String(text || "").trim();
    if (!message) throw new Error("Nothing to send.");
    // Telegram caps a message at 4096 characters; split long answers cleanly.
    const chunks = [];
    let rest = message;
    while (rest.length > 4000) {
      let cut = rest.lastIndexOf("\n", 4000);
      if (cut < 2000) cut = 4000;
      chunks.push(rest.slice(0, cut));
      rest = rest.slice(cut);
    }
    chunks.push(rest);
    let last = null;
    for (const chunk of chunks) {
      last = await call("sendMessage", { chat_id: target, text: chunk, disable_web_page_preview: true }, { timeoutMs: 20000 });
    }
    return last;
  }

  async function handleUpdate(update) {
    const message = update?.message || update?.edited_message;
    if (!message || typeof message.text !== "string") return null;
    const chatId = message.chat?.id;
    const text = message.text.trim();
    state.lastUpdateAt = new Date(now()).toISOString();
    state.received += 1;
    state.messages.unshift({ at: state.lastUpdateAt, chatId, text: text.slice(0, 300) });
    state.messages = state.messages.slice(0, 20);

    if (!allowed(chatId)) {
      state.rejected += 1;
      try {
        await call("sendMessage", { chat_id: chatId, text: "This studio only answers approved chats. Add this chat id in Studio Agent → Telegram." }, { timeoutMs: 15000 });
      } catch (_) {}
      return { handled: false, reason: "chat not allowed" };
    }
    if (text === "/start" || text === "/help") {
      await call("sendMessage", {
        chat_id: chatId,
        text: "Studio remote is connected. Send a command such as «statut», «charge le meilleur modèle pour du code» or «génère une vidéo d'un chat sur la lune». Every action obeys the studio's agent permissions.",
      }, { timeoutMs: 15000 });
      return { handled: true, command: text };
    }
    if (text === "/status") {
      const reply = typeof onMessage === "function" ? await onMessage("statut", { chatId }) : "No handler.";
      await send(reply?.text || String(reply || ""), chatId);
      state.answered += 1;
      return { handled: true, command: text };
    }
    if (typeof onMessage !== "function") throw new Error("The studio has no message handler.");
    const reply = await onMessage(text, { chatId, from: message.from?.username || "" });
    await send(reply?.text || String(reply || ""), chatId);
    state.answered += 1;
    return { handled: true, command: text, reply: reply?.text || String(reply || "") };
  }

  /** One long-poll round. Returns the updates handled in this round. */
  async function pollOnce({ timeoutSeconds = DEFAULT_POLL_SECONDS } = {}) {
    const updates = await call("getUpdates", { offset, timeout: Math.max(0, Math.round(timeoutSeconds)), allowed_updates: ["message"] }, { timeoutMs: (timeoutSeconds + 15) * 1000 });
    const handled = [];
    for (const update of updates || []) {
      if (typeof update.update_id === "number") offset = Math.max(offset, update.update_id + 1);
      try {
        const result = await handleUpdate(update);
        if (result) handled.push(result);
      } catch (err) {
        state.lastError = err.message || String(err);
      }
    }
    return handled;
  }

  function start({ timeoutSeconds = DEFAULT_POLL_SECONDS, onError = null } = {}) {
    if (running) return status();
    running = true;
    state.running = true;
    state.startedAt = new Date(now()).toISOString();
    loop = (async () => {
      while (running) {
        try {
          await pollOnce({ timeoutSeconds });
          state.lastError = "";
        } catch (err) {
          state.lastError = err.message || String(err);
          if (typeof onError === "function") onError(err);
          await new Promise((resolve) => setTimeout(resolve, 5000));
        }
      }
    })();
    return status();
  }

  async function stop() {
    running = false;
    state.running = false;
    if (timer) clearTimeout(timer);
    // The in-flight long poll ends by itself; nothing to kill.
    return status();
  }

  function status() {
    return { ...state, offset, allowedChats: (Array.isArray(allowedChatIds) ? allowedChatIds : [allowedChatIds]).filter(Boolean).length };
  }

  return { pollOnce, handleUpdate, send, start, stop, status, state, allowed };
}

module.exports = { createTelegramBot, DEFAULT_POLL_SECONDS };
