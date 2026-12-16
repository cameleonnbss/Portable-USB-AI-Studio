/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * Reopening a tab during a running generation must follow the job on the
 * server and let Stop freeze the partial answer. These checks lock the resume
 * path and its AbortError handling in the chat screen.
 */

"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const CHAT = fs.readFileSync(
  path.resolve(__dirname, "..", "..", "app", "frontend", "src", "components", "TextChat.jsx"),
  "utf8",
);

test("a reopened tab polls the running server job and shows its tokens", () => {
  const resumeStart = CHAT.indexOf("getChatJobForConversation(activeConversationId)");
  assert.ok(resumeStart > 0, "the resume effect looks up the job by conversation");
  const resumeBlock = CHAT.slice(resumeStart, resumeStart + 9000);
  assert.match(resumeBlock, /\["starting", "running", "done", "cancelled"\]\.includes\(job\.status\)/);
  assert.match(resumeBlock, /await waitForChatJob\(job\.id, \{[\s\S]*?intervalMs: 600/);
  assert.match(resumeBlock, /onUpdate: \(snapshot\) => \{[\s\S]*?setMessages\(/);
  assert.match(resumeBlock, /activeJobRef\.current = job\.id/);
  assert.match(resumeBlock, /setIsBusy\(true\)/);
});

test("Stop during a resumed job freezes the answer as stopped and saves it", () => {
  const resumeStart = CHAT.indexOf("getChatJobForConversation(activeConversationId)");
  const resumeBlock = CHAT.slice(resumeStart, resumeStart + 11000);
  const abortBranch = resumeBlock.slice(resumeBlock.indexOf('err.name === "AbortError"'));
  assert.ok(abortBranch.length > 0, "the resume catch has an AbortError branch");
  assert.match(abortBranch, /status: "stopped"/);
  assert.match(abortBranch, /stopped: true/);
  assert.match(abortBranch, /saveChatState\(convId, updated, conversationModel\)/);
  assert.match(abortBranch.slice(0, 1400), /finalizeGenerationStats\(/);
  assert.match(CHAT, /const handleStopGeneration = \(\) => \{[\s\S]*?cancelChatJob\(jobId\)[\s\S]*?abortControllerRef\.current\.abort\(\)/);
});

test("a reopened tab gets the completed server answer even when the browser copy looked stopped", () => {
  const resumeStart = CHAT.indexOf("getChatJobForConversation(activeConversationId)");
  const resumeBlock = CHAT.slice(resumeStart, resumeStart + 9000);
  const doneStart = resumeBlock.indexOf('if (job.status === "done")');
  const cancelledStart = resumeBlock.indexOf('if (job.status === "cancelled")');
  assert.ok(doneStart > 0 && cancelledStart > doneStart, "the resume path handles a finished job before a cancelled one");
  const doneBranch = resumeBlock.slice(doneStart, cancelledStart);
  assert.match(doneBranch, /const processed = processMessageContent\(job\.content \|\| "", job\.reasoning \|\| "", deepThinkEnabled\)/);
  assert.match(doneBranch, /recoveredJobRef\.current = \{ id: convId, content: processed\.content \}/);
  assert.match(doneBranch, /alreadySaved/);
  assert.match(doneBranch, /generationStats: \{ \.\.\.\(job\.generationStats \|\| \{\}\), status: "complete" \}/);
  assert.match(doneBranch, /setMessages\(finalMessages\)/);
  assert.match(doneBranch, /saveChatState\(convId, finalMessages, conversationModel\)/);
  assert.match(resumeBlock, /const baseMessages = withoutStreamingTail\(stored\)/, "the stopped local tail is replaced, not duplicated");
  assert.match(CHAT, /const flushedMessages = last\?\.role === "assistant"[\s\S]{0,250}status: "stopped"/, "closing the tab freezes only the browser copy");
  assert.match(CHAT, /window\.addEventListener\("pagehide", flush\)/);
});

test("the header context gauge uses the live estimate and the last request count", () => {
  assert.match(
    CHAT,
    /const used = status\.ready \? Math\.max\(Number\(tokenUsage\.total_tokens\) \|\| 0, draftTotalTokens\) : 0;/,
  );
  assert.match(CHAT, /tr\("Context used"\)/);
});
