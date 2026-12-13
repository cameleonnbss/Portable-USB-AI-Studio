/*
 * Tests for the copy, edit and regenerate plans. These are the data rules; the
 * browser proof covers the visible buttons and a real generation.
 */

"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const actionsPromise = import("../../app/frontend/src/utils/chatActions.mjs");

const MESSAGES = [
  { role: "user", content: "First question" },
  { role: "assistant", content: "First answer" },
  { role: "user", content: "Second question" },
  { role: "assistant", content: "Second answer" },
];

test("messageText copies plain text and attachment placeholders", async () => {
  const { messageText } = await actionsPromise;
  assert.equal(messageText({ role: "assistant", content: "  Hello  " }), "Hello");
  assert.equal(
    messageText({
      role: "user",
      content: [
        { type: "text", text: "Look at this" },
        { type: "image_url", image_url: { url: "data:image/png;base64,x" } },
      ],
    }),
    "Look at this\n\n[Attached image]"
  );
});

test("only a plain user message can be edited", async () => {
  const { canEditMessage } = await actionsPromise;
  assert.equal(canEditMessage({ role: "user", content: "Text" }), true);
  assert.equal(canEditMessage({ role: "assistant", content: "Text" }), false);
  assert.equal(canEditMessage({ role: "user", content: "   " }), false);
  assert.equal(canEditMessage({ role: "user", content: [{ type: "text", text: "x" }] }), false);
});

test("editing replaces the message and drops everything after it", async () => {
  const { editPlan } = await actionsPromise;
  const plan = editPlan(MESSAGES, 2);
  assert.equal(plan.text, "Second question");
  assert.deepEqual(plan.baseMessages, MESSAGES.slice(0, 2));
  assert.equal(plan.removedMessages, 2);
  assert.equal(editPlan(MESSAGES, 3), null);
});

test("regenerate is offered only for the last answer and starts at its question", async () => {
  const { regenerationPlan } = await actionsPromise;
  const plan = regenerationPlan(MESSAGES, 3);
  assert.equal(plan.prompt, "Second question");
  assert.deepEqual(plan.baseMessages, MESSAGES.slice(0, 2));
  assert.equal(regenerationPlan(MESSAGES, 1), null, "an older answer is not regenerated");
  assert.equal(regenerationPlan(MESSAGES, 2), null, "a user message is not an answer");
});

test("the live label always shows elapsed time and token count", async () => {
  const { formatElapsed, generationStatusText } = await actionsPromise;
  assert.equal(formatElapsed(0), "0.0 s");
  assert.equal(formatElapsed(2.47), "2.5 s");
  assert.equal(formatElapsed(12.4), "12 s");
  assert.equal(
    generationStatusText({ status: "starting", tokens: 0, elapsedSeconds: 1.2 }),
    "Model is thinking · 1.2 s · 0 tokens"
  );
  assert.equal(
    generationStatusText({ status: "streaming", tokens: 14, elapsedSeconds: 3.1 }),
    "Writing · 3.1 s · 14 tokens"
  );
});
