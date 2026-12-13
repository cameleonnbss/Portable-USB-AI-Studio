/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");

const storePromise = import("../../app/frontend/src/utils/chatStore.mjs");

function memoryStorage(seed = {}) {
  const map = new Map(Object.entries(seed).map(([key, value]) => [key, String(value)]));
  const storage = {
    map,
    failAbove: Infinity,
    getItem(key) {
      return map.has(key) ? map.get(key) : null;
    },
    setItem(key, value) {
      const text = String(value);
      const count = (text.match(/"id":"chat_/g) || []).length;
      if (count > storage.failAbove) {
        const error = new Error("QuotaExceededError");
        error.name = "QuotaExceededError";
        throw error;
      }
      map.set(key, text);
    },
    removeItem(key) {
      map.delete(key);
    },
  };
  return storage;
}

function conversation(id, timestamp, extra = {}) {
  return {
    id: `chat_${id}`,
    title: `Chat ${id}`,
    model: "test-model",
    timestamp,
    messages: [
      { role: "user", content: `Hello ${id}` },
      { role: "assistant", content: `Answer ${id}` },
    ],
    ...extra,
  };
}

test("a saved conversation comes back with version 2", async () => {
  const store = await storePromise;
  const storage = memoryStorage();
  const saved = store.saveChatStore([conversation("a", 1000)], storage);
  assert.equal(saved.saved, true);

  const raw = JSON.parse(storage.getItem(store.CHAT_STORE_KEY));
  assert.equal(raw.version, 2);
  assert.equal(raw.conversations[0].id, "chat_a");

  const loaded = store.loadChatStore(storage);
  assert.equal(loaded.migrated, false);
  assert.equal(loaded.conversations.length, 1);
  assert.equal(loaded.conversations[0].messages[1].content, "Answer a");
});

test("only the newest 100 conversations are kept", async () => {
  const store = await storePromise;
  const storage = memoryStorage();
  const list = Array.from({ length: 120 }, (_, index) => conversation(String(index), index + 1));
  const saved = store.saveChatStore(list, storage);
  assert.equal(saved.conversations.length, 100);
  assert.equal(saved.conversations[0].id, "chat_119");
  assert.equal(saved.conversations.at(-1).id, "chat_20");
  assert.equal(saved.dropped.length, 20);
});

test("upsert replaces a chat, rename keeps the order, remove deletes it", async () => {
  const store = await storePromise;
  let list = [conversation("a", 1000), conversation("b", 2000)];
  list = store.upsertConversation(list, { ...list[0], title: "Renamed", timestamp: 1000 });
  assert.equal(list.length, 2);
  assert.equal(list.find((item) => item.id === "chat_a").title, "Renamed");

  const renamed = store.renameConversation(list, "chat_a", "  New name  ");
  assert.equal(renamed.find((item) => item.id === "chat_a").title, "New name");
  assert.equal(renamed.find((item) => item.id === "chat_a").timestamp, 1000);

  const removed = store.removeConversation(renamed, "chat_a");
  assert.deepEqual(removed.map((item) => item.id), ["chat_b"]);
});

test("a pinned conversation stays at the top and keeps its flag", async () => {
  const store = await storePromise;
  const list = [conversation("new", 3000), conversation("old", 1000), conversation("mid", 2000)];
  const pinned = store.pinConversation(list, "chat_old", true);
  assert.deepEqual(pinned.map((item) => item.id), ["chat_old", "chat_new", "chat_mid"]);
  assert.equal(pinned[0].pinned, true);
  assert.equal(typeof pinned[0].pinnedAt, "number");

  const kept = store.limitConversations(pinned);
  assert.equal(kept[0].id, "chat_old");
  assert.equal(kept[0].pinned, true);

  const unpinned = store.pinConversation(pinned, "chat_old", false);
  assert.deepEqual(unpinned.map((item) => item.id), ["chat_new", "chat_mid", "chat_old"]);
  assert.equal(unpinned[2].pinned, false);

  // The sanitized copy keeps the flag, so a reload does not lose the pin.
  const saved = store.sanitizeConversation({ ...conversation("p", 500), pinned: true });
  assert.equal(saved.pinned, true);
  assert.equal(saved.pinnedAt, 500);
});

test("a pinned conversation survives a full store and the limit", async () => {
  const store = await storePromise;
  const storage = memoryStorage();
  const list = Array.from({ length: 120 }, (_, index) => conversation(String(index), index + 1));
  list[0].pinned = true; // chat_0 is the oldest, but pinned
  const saved = store.saveChatStore(list, storage);
  assert.equal(saved.conversations.length, 100);
  assert.equal(saved.conversations[0].id, "chat_0");
  assert.equal(saved.conversations[0].pinned, true);
});

test("the old chat_conversations key is migrated and removed", async () => {
  const store = await storePromise;
  const old = [conversation("old", 500)];
  const storage = memoryStorage({ chat_conversations: JSON.stringify(old) });

  const loaded = store.loadChatStore(storage);
  assert.equal(loaded.migrated, true);
  assert.equal(loaded.conversations.length, 1);
  assert.equal(loaded.conversations[0].id, "chat_old");
  assert.equal(storage.getItem("chat_conversations"), null);

  const migrated = JSON.parse(storage.getItem(store.CHAT_STORE_KEY));
  assert.equal(migrated.version, 2);
  assert.equal(migrated.conversations[0].title, "Chat old");
});

test("a version 1 store is migrated to version 2", async () => {
  const store = await storePromise;
  const storage = memoryStorage({
    [store.CHAT_STORE_KEY]: JSON.stringify({ version: 1, chats: [conversation("v1", 700)] }),
  });

  const loaded = store.loadChatStore(storage);
  assert.equal(loaded.migrated, true);
  assert.equal(loaded.conversations[0].id, "chat_v1");
  assert.equal(JSON.parse(storage.getItem(store.CHAT_STORE_KEY)).version, 2);
});

test("a corrupt store is empty and does not crash", async () => {
  const store = await storePromise;
  const storage = memoryStorage({ [store.CHAT_STORE_KEY]: "{not valid json" });
  const loaded = store.loadChatStore(storage);
  assert.deepEqual(loaded.conversations, []);
  assert.equal(loaded.migrated, false);
});

test("image data is replaced before the local save", async () => {
  const store = await storePromise;
  const saved = store.sanitizeConversation({
    id: "chat_image",
    timestamp: 10,
    messages: [{
      role: "user",
      content: [
        { type: "text", text: "Look" },
        { type: "image_url", image_url: { url: "data:image/png;base64,AAAA" } },
      ],
      imageData: "data:image/png;base64,AAAA",
    }],
  });
  assert.equal(saved.messages[0].content[1].type, "text");
  assert.match(saved.messages[0].content[1].text, /image omitted/);
  assert.equal(saved.messages[0].imageData, undefined);
  assert.doesNotMatch(JSON.stringify(saved), /base64,AAAA/);
});

test("the active chat is restored and an explicit new chat stays empty", async () => {
  const store = await storePromise;
  const storage = memoryStorage();
  const list = [conversation("new", 2000), conversation("old", 1000)];

  assert.equal(store.readActiveConversationId(list, storage), "chat_new");
  store.rememberActiveConversationId("chat_old", storage);
  assert.equal(store.readActiveConversationId(list, storage), "chat_old");
  store.forgetActiveConversationId(storage);
  assert.equal(store.readActiveConversationId(list, storage), null);
});

test("a full quota keeps the newest conversations instead of losing all", async () => {
  const store = await storePromise;
  const storage = memoryStorage();
  storage.failAbove = 10;
  const list = Array.from({ length: 20 }, (_, index) => conversation(String(index), index + 1));
  const result = store.saveChatStore(list, storage);
  assert.equal(result.saved, true);
  assert.equal(result.conversations.length, 10);
  assert.equal(result.conversations[0].id, "chat_19");
});

test("the JSON export has a format, a version and the messages", async () => {
  const store = await storePromise;
  const { conversationFilename } = await import("../../app/frontend/src/utils/chatExport.mjs");
  const exportedAt = new Date("2026-12-13T10:00:00Z");
  const json = store.buildConversationJsonExport(
    conversation("json", 1000),
    { exportedAt },
  );
  const parsed = JSON.parse(json);
  assert.equal(parsed.format, "uncensored-ai-studio.chat");
  assert.equal(parsed.version, 2);
  assert.equal(parsed.exportedAt, "2026-12-13T10:00:00.000Z");
  assert.equal(parsed.conversation.messages.length, 2);
  assert.equal(conversationFilename("My chat", exportedAt, "json"), "My-chat-2026-12-13.json");
  assert.equal(conversationFilename("My chat", exportedAt), "My-chat-2026-12-13.md");
});
