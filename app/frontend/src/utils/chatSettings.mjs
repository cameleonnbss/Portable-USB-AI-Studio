/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * Per-conversation chat settings. A conversation can carry its own system
 * prompt, sampling temperature, maximum reply length and local model choice.
 * Old conversations without settings get the defaults below.
 */

export const CHAT_SETTINGS_DEFAULTS = Object.freeze({
  systemPrompt: "",
  temperature: 0.7,
  topP: 0.95,
  maxTokens: 1024,
  model: "",
});

export const CHAT_SETTINGS_LIMITS = Object.freeze({
  maxPromptChars: 8000,
  minTemperature: 0,
  maxTemperature: 2,
  minTopP: 0.05,
  maxTopP: 1,
  minMaxTokens: 16,
  maxMaxTokens: 8192,
  maxModelChars: 260,
});

function finiteNumber(value, fallback) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

/** Clamp every field. A bad or missing value becomes the sensible default. */
export function sanitizeChatSettings(value = {}) {
  const source = value && typeof value === "object" ? value : {};
  const temperature = Math.min(
    CHAT_SETTINGS_LIMITS.maxTemperature,
    Math.max(CHAT_SETTINGS_LIMITS.minTemperature, finiteNumber(source.temperature, CHAT_SETTINGS_DEFAULTS.temperature))
  );
  const maxTokens = Math.min(
    CHAT_SETTINGS_LIMITS.maxMaxTokens,
    Math.max(CHAT_SETTINGS_LIMITS.minMaxTokens, Math.round(finiteNumber(source.maxTokens, CHAT_SETTINGS_DEFAULTS.maxTokens)))
  );
  const topP = Math.min(
    CHAT_SETTINGS_LIMITS.maxTopP,
    Math.max(CHAT_SETTINGS_LIMITS.minTopP, finiteNumber(source.topP, CHAT_SETTINGS_DEFAULTS.topP))
  );
  return {
    systemPrompt: String(source.systemPrompt ?? "").slice(0, CHAT_SETTINGS_LIMITS.maxPromptChars),
    temperature: Math.round(temperature * 100) / 100,
    topP: Math.round(topP * 100) / 100,
    maxTokens,
    model: String(source.model ?? "").trim().slice(0, CHAT_SETTINGS_LIMITS.maxModelChars),
  };
}

export function isDefaultChatSettings(value) {
  const settings = sanitizeChatSettings(value);
  return settings.systemPrompt === ""
    && settings.temperature === CHAT_SETTINGS_DEFAULTS.temperature
    && settings.topP === CHAT_SETTINGS_DEFAULTS.topP
    && settings.maxTokens === CHAT_SETTINGS_DEFAULTS.maxTokens
    && settings.model === "";
}

/** The model an answer must name: cloud model, conversation choice, loaded model. */
export function resolveChatModel({ chatSettings, status, selectedModel, cloudActive, cloud } = {}) {
  if (cloudActive) return `cloud:${cloud?.model || ""}`;
  return chatSettings?.model || status?.settings?.model || selectedModel || "";
}

/** The exact request sent to the backend: one system message, then the chat. */
export function buildChatRequestMessages({ systemPrompt = "", messages = [] } = {}) {
  const clean = String(systemPrompt ?? "").trim();
  return [
    ...(clean ? [{ role: "system", content: clean }] : []),
    ...(Array.isArray(messages) ? messages : []),
  ];
}

/** The instruction actually sent: conversation prompt, then global, then default. */
export function resolveSystemPrompt(chatSettings, globalPrompt = "", fallback = "You are a helpful local AI assistant.") {
  const own = String(chatSettings?.systemPrompt ?? "").trim();
  if (own) return own;
  const shared = String(globalPrompt ?? "").trim();
  return shared || fallback;
}
