"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const { createTelegramBot } = require("../server/telegram-bot.cjs");

function fakeTelegram({ updates = [], failSend = false } = {}) {
  const calls = [];
  const fetchImpl = async (url, init = {}) => {
    const body = JSON.parse(init.body || "{}");
    calls.push({ url, body });
    const method = url.split("/").pop();
    if (method === "getUpdates") {
      return { ok: true, status: 200, json: async () => ({ ok: true, result: updates }) };
    }
    if (failSend) {
      return { ok: false, status: 400, json: async () => ({ ok: false, description: "chat not found" }) };
    }
    return { ok: true, status: 200, json: async () => ({ ok: true, result: { message_id: calls.length } }) };
  };
  fetchImpl.calls = calls;
  return fetchImpl;
}

test("an unset allow-list rejects every chat", async () => {
  const fetchImpl = fakeTelegram();
  const bot = createTelegramBot({ token: "t", allowedChatIds: [], fetchImpl });
  assert.equal(bot.allowed(123), false);
  const result = await bot.handleUpdate({ update_id: 1, message: { chat: { id: 5 }, text: "hello" } });
  assert.equal(result.handled, false);
  assert.equal(bot.status().rejected, 1);
});

test("only listed chats are answered", async () => {
  const fetchImpl = fakeTelegram();
  const bot = createTelegramBot({ token: "t", allowedChatIds: ["5"], onMessage: async (text) => ({ text: `echo ${text}` }), fetchImpl });
  assert.equal(bot.allowed("5"), true);
  assert.equal(bot.allowed("6"), false);
  const result = await bot.handleUpdate({ update_id: 1, message: { chat: { id: 5 }, text: "bonjour" } });
  assert.equal(result.handled, true);
  assert.equal(result.reply, "echo bonjour");
  assert.equal(fetchImpl.calls.filter((call) => /sendMessage$/.test(call.url)).length, 1);
});

test("pollOnce advances the offset and ignores non-text updates", async () => {
  const fetchImpl = fakeTelegram({ updates: [{ update_id: 8, message: { chat: { id: 5 }, text: "/start" } }, { update_id: 9, message: { chat: { id: 5 } } }] });
  const bot = createTelegramBot({ token: "t", allowedChatIds: ["5"], onMessage: async () => ({ text: "ok" }), fetchImpl });
  const handled = await bot.pollOnce({ timeoutSeconds: 0 });
  assert.equal(handled.length, 1);
  assert.equal(bot.status().offset, 10);
});

test("long answers are split under the Telegram limit", async () => {
  const fetchImpl = fakeTelegram();
  const bot = createTelegramBot({ token: "t", allowedChatIds: ["5"], fetchImpl });
  await bot.send(`${"a".repeat(4500)}\nend`, "5");
  const sends = fetchImpl.calls.filter((call) => /sendMessage$/.test(call.url));
  assert.equal(sends.length, 2);
  assert.ok(sends.every((call) => call.body.text.length <= 4000));
});

test("a telegram failure surfaces its description", async () => {
  const fetchImpl = fakeTelegram({ failSend: true });
  const bot = createTelegramBot({ token: "t", allowedChatIds: ["5"], fetchImpl });
  await assert.rejects(() => bot.send("hi", "5"), /chat not found/);
});

test("sending without a token is refused", async () => {
  const bot = createTelegramBot({ token: "", fetchImpl: fakeTelegram() });
  await assert.rejects(() => bot.send("hi", "5"), /No Telegram bot token/);
});
