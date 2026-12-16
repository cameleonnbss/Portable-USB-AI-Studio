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

test("a cut answer resumes from the exact partial text already saved", async () => {
  const { lastCompleteSentence, interruptedPlan } = await actionsPromise;
  assert.equal(lastCompleteSentence("Une phrase. Puis une cou"), "Une phrase.");
  const messages = [
    { role: "user", content: "Raconte" },
    { role: "assistant", content: "Début. Milieu cou", generationStats: { status: "interrupted" } },
  ];
  const plan = interruptedPlan(messages, 1);
  assert.equal(plan.prefix, "Début. Milieu cou", "the incomplete tail is kept, not dropped");
  assert.equal(plan.baseMessages.length, 1);
  assert.equal(interruptedPlan(messages, 0), null);
  assert.equal(interruptedPlan([{ role: "assistant", content: "Done.", generationStats: { status: "complete" } }], 0), null);
});

test("editing keeps the old wording and answer, and restores them", async () => {
  const { editRevision, restoreRevisionPlan } = await actionsPromise;
  const messages = [
    { role: "user", content: "Old question" },
    { role: "assistant", content: "Old answer" },
    { role: "assistant", content: "New answer" },
  ];
  const revision = editRevision(messages, 0, 123);
  assert.deepEqual(revision, { text: "Old question", answer: "Old answer", at: 123 });

  const edited = [
    { role: "user", content: "New question", editHistory: [revision] },
    { role: "assistant", content: "New answer" },
  ];
  const restore = restoreRevisionPlan(edited, 0, 0, 456);
  assert.equal(restore.restored.text, "Old question");
  assert.equal(restore.messages[0].content, "Old question");
  assert.equal(restore.messages[1].content, "Old answer");
  assert.equal(restore.messages[0].editHistory.length, 2, "the current wording stays in the history");
  assert.equal(restore.messages[0].editHistory[1].text, "New question");
  assert.equal(restoreRevisionPlan(edited, 0, 9), null);
});

test("a stopped local tail is dropped before a recovered job is shown", async () => {
  const { withoutStreamingTail } = await actionsPromise;
  const base = [{ role: "user", content: "Question" }];
  const tail = (status) => [...base, { role: "assistant", content: "Partial", generationStats: { status } }];
  assert.deepEqual(withoutStreamingTail(tail("stopped")), base);
  assert.deepEqual(withoutStreamingTail(tail("streaming")), base);
  assert.deepEqual(withoutStreamingTail(base), base);
  const cut = [{ role: "assistant", content: "Cut", generationStats: { status: "interrupted" } }];
  assert.deepEqual(withoutStreamingTail(cut), cut, "an interrupted answer is kept for Continue");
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
