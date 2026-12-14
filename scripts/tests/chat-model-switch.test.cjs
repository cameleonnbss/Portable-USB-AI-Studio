/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * Two fake models are loaded in turn: the header resolves the model of the
 * conversation, and the next answer snapshot names the model now selected.
 */

const assert = require("node:assert/strict");
const test = require("node:test");

const { resolveChatModel } = require("../../app/frontend/src/utils/chatSettings.mjs");
const { answerSnapshot } = require("../../app/frontend/src/utils/chatActions.mjs");

test("switching from model A to model B makes the next answer name B", () => {
  const statusA = { settings: { model: "model-a.gguf" }, ready: true };
  const statusB = { settings: { model: "model-b.gguf" }, ready: true };

  assert.equal(resolveChatModel({
    chatSettings: { model: "model-a.gguf" },
    status: statusA,
    selectedModel: "model-a.gguf",
  }), "model-a.gguf");

  // The header switch writes the chosen model into the conversation settings,
  // so the same conversation now resolves to B before generation starts.
  const afterSwitch = { model: "model-b.gguf", temperature: 0.7, topP: 0.95 };
  const model = resolveChatModel({
    chatSettings: afterSwitch,
    status: statusA,
    selectedModel: "model-b.gguf",
  });
  assert.equal(model, "model-b.gguf", "the new choice wins over the old loaded engine");

  const answer = answerSnapshot({ content: "Hello from B" }, { model, chatSettings: afterSwitch });
  assert.equal(answer.model, "model-b.gguf");
  assert.equal(answer.content, "Hello from B");

  // A loaded engine is used when the conversation has no explicit model.
  assert.equal(resolveChatModel({ chatSettings: {}, status: statusB, selectedModel: "" }), "model-b.gguf");
  assert.equal(resolveChatModel({ chatSettings: {}, status: statusA, selectedModel: "model-b.gguf" }), "model-a.gguf");
  assert.equal(resolveChatModel({ cloudActive: true, cloud: { model: "gpt-x" }, chatSettings: { model: "model-b.gguf" } }), "cloud:gpt-x");
});
