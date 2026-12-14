/*
 * Tests for per-conversation chat settings: defaults, clamps, persisted
 * conversation fields, and the system-prompt priority.
 */

"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const settingsPromise = import("../../app/frontend/src/utils/chatSettings.mjs");
const storePromise = import("../../app/frontend/src/utils/chatStore.mjs");

test("defaults are empty prompt, 0.7 temperature, 0.95 top P, 1024 tokens and current model", async () => {
  const {
    CHAT_SETTINGS_DEFAULTS,
    sanitizeChatSettings,
    isDefaultChatSettings,
  } = await settingsPromise;
  assert.deepEqual(sanitizeChatSettings({}), {
    systemPrompt: "",
    temperature: 0.7,
    topP: 0.95,
    maxTokens: 1024,
    model: "",
  });
  assert.equal(isDefaultChatSettings(CHAT_SETTINGS_DEFAULTS), true);
  assert.equal(isDefaultChatSettings({ ...CHAT_SETTINGS_DEFAULTS, temperature: 0 }), false);
});

test("settings are clamped and keep a valid zero temperature", async () => {
  const { sanitizeChatSettings } = await settingsPromise;
  const clean = sanitizeChatSettings({
    systemPrompt: "x".repeat(9000),
    temperature: -4,
    maxTokens: 999999,
    model: " qwen.gguf ",
  });
  assert.equal(clean.systemPrompt.length, 8000);
  assert.equal(clean.temperature, 0);
  assert.equal(clean.topP, 0.95);
  assert.equal(clean.maxTokens, 8192);
  assert.equal(clean.model, "qwen.gguf");

  const high = sanitizeChatSettings({ temperature: 9, topP: 7, maxTokens: 1 });
  assert.equal(high.temperature, 2);
  assert.equal(high.topP, 1);
  assert.equal(high.maxTokens, 16);
  assert.equal(sanitizeChatSettings({ topP: 0 }).topP, 0.05);
});

test("the conversation prompt wins over the global prompt", async () => {
  const { resolveSystemPrompt } = await settingsPromise;
  assert.equal(resolveSystemPrompt({ systemPrompt: "Réponds en français." }, "Global"), "Réponds en français.");
  assert.equal(resolveSystemPrompt({ systemPrompt: "  " }, " Global "), "Global");
  assert.match(resolveSystemPrompt({}, ""), /helpful local AI assistant/);
});

test("the request starts with the conversation Instructions, not the global prompt", async () => {
  const { buildChatRequestMessages, resolveSystemPrompt, sanitizeChatSettings } = await settingsPromise;
  const settings = sanitizeChatSettings({ systemPrompt: "Réponds uniquement par le mot BANANE." });
  const request = buildChatRequestMessages({
    systemPrompt: resolveSystemPrompt(settings, "Global prompt that must lose."),
    messages: [
      { role: "user", content: "Quel fruit es-tu ?" },
    ],
  });
  assert.equal(request[0].role, "system");
  assert.equal(request[0].content, "Réponds uniquement par le mot BANANE.");
  assert.equal(request.at(-1).role, "user");
  assert.deepEqual(buildChatRequestMessages({ systemPrompt: "   ", messages: [] }), []);
});

test("a conversation keeps its settings through the local store", async () => {
  const store = await storePromise;
  const saved = store.sanitizeConversation({
    id: "chat_settings",
    title: "Settings",
    timestamp: 10,
    chatSettings: {
      systemPrompt: "Réponds en français.",
      temperature: 1.2,
      topP: 0.55,
      maxTokens: 512,
      model: "qwen2.5-0.5b-instruct-q4_k_m.gguf",
    },
    messages: [{ role: "user", content: "Bonjour" }],
  });
  assert.deepEqual(saved.chatSettings, {
    systemPrompt: "Réponds en français.",
    temperature: 1.2,
    topP: 0.55,
    maxTokens: 512,
    model: "qwen2.5-0.5b-instruct-q4_k_m.gguf",
  });

  const roundTrip = JSON.parse(JSON.stringify(saved));
  assert.equal(roundTrip.chatSettings.temperature, 1.2);
});

test("old conversations get the defaults without losing their messages", async () => {
  const store = await storePromise;
  const saved = store.sanitizeConversation({
    id: "chat_old",
    title: "Old",
    timestamp: 10,
    messages: [{ role: "user", content: "Hello" }],
  });
  assert.equal(saved.chatSettings.systemPrompt, "");
  assert.equal(saved.chatSettings.temperature, 0.7);
  assert.equal(saved.chatSettings.topP, 0.95);
  assert.equal(saved.chatSettings.maxTokens, 1024);
  assert.equal(saved.messages[0].content, "Hello");
});
