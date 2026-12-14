/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * Two regenerations in a row: the screen shows the third answer, and the two
 * earlier answers stay in the message with their own model and settings.
 * "Keep this one" puts any of them back and keeps the others.
 */

const assert = require("node:assert/strict");
const test = require("node:test");

test("two regenerations keep both older answers, and any version can be kept", async () => {
  const { regenerationPlan, regenerationVersions, keepAnswerVersion, answerSnapshot } =
    await import("../../app/frontend/src/utils/chatActions.mjs");

  const question = { role: "user", content: "Explain the tide." };
  const settingsOne = { temperature: 0.7, topP: 0.95, maxTokens: 512 };
  const settingsTwo = { temperature: 1.1, topP: 0.5, maxTokens: 700 };
  const settingsThree = { temperature: 0.3, topP: 0.8, maxTokens: 900 };

  const first = {
    role: "assistant",
    content: "The moon pulls the sea. First answer.",
    model: "small.gguf",
    chatSettings: settingsOne,
    generationStats: { status: "complete", tokens: 40, seconds: 2 },
  };
  const messagesOne = [question, first];

  // Regenerate #1: the old answer moves into the history of the new one.
  const planOne = regenerationPlan(messagesOne, 1);
  assert.ok(planOne);
  const historyOne = regenerationVersions(first, { model: "small.gguf", chatSettings: settingsOne });
  const second = {
    role: "assistant",
    content: "The moon and the sun pull the sea. Second answer.",
    model: "small.gguf",
    chatSettings: settingsTwo,
    generationStats: { status: "complete", tokens: 52, seconds: 3 },
    previousVersions: historyOne,
  };
  const messagesTwo = [question, second];
  assert.equal(historyOne.length, 1);
  assert.equal(historyOne[0].content, first.content);
  assert.deepEqual(historyOne[0].chatSettings, settingsOne);

  // Regenerate #2: now both earlier answers are in the history.
  const historyTwo = regenerationVersions(second, { model: "small.gguf", chatSettings: settingsTwo });
  const third = {
    role: "assistant",
    content: "Tides come from gravity. Third answer.",
    model: "large.gguf",
    chatSettings: settingsThree,
    generationStats: { status: "complete", tokens: 61, seconds: 4 },
    previousVersions: historyTwo,
  };
  const messagesThree = [question, third];

  assert.equal(messagesThree[1].content, "Tides come from gravity. Third answer.", "the newest answer is visible");
  assert.equal(messagesThree[1].previousVersions.length, 2, "two older answers are kept");
  assert.equal(messagesThree[1].previousVersions[0].content, first.content);
  assert.equal(messagesThree[1].previousVersions[1].content, second.content);
  assert.deepEqual(messagesThree[1].previousVersions[0].chatSettings, settingsOne);
  assert.deepEqual(messagesThree[1].previousVersions[1].chatSettings, settingsTwo);

  // Keep the oldest version: it becomes visible, the other two stay in history.
  const kept = keepAnswerVersion(messagesThree, 1, 0);
  assert.ok(kept);
  assert.equal(kept.messages[1].content, first.content);
  assert.deepEqual(kept.messages[1].chatSettings, settingsOne);
  assert.equal(kept.messages[1].previousVersions.length, 2);
  assert.deepEqual(
    kept.messages[1].previousVersions.map((version) => version.content),
    [second.content, third.content],
  );
  assert.equal(kept.messages[1].generationStats.status, "complete");

  // Keep the current version again: content stays, the history does not grow.
  const currentIndex = messagesThree[1].previousVersions.length;
  const keptCurrent = keepAnswerVersion(messagesThree, 1, currentIndex);
  assert.equal(keptCurrent.messages[1].content, third.content);
  assert.equal(keptCurrent.messages[1].previousVersions.length, 2);

  const snapshot = answerSnapshot(third);
  assert.equal(snapshot.model, "large.gguf");
  assert.deepEqual(snapshot.chatSettings, settingsThree);
});
