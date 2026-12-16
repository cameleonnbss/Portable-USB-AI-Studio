/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * When the local server stops during an answer, the chat screen must say so
 * clearly, keep the text already received, offer Retry, and never leave the
 * answer marked as streaming.
 */

"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const { isServerStoppedError } = require("../../app/frontend/src/utils/chatActions.mjs");

const root = path.join(__dirname, "..", "..");
const CHAT = fs.readFileSync(path.join(root, "app", "frontend", "src", "components", "TextChat.jsx"), "utf8");
const SERVE = fs.readFileSync(path.join(root, "scripts", "server", "serve.cjs"), "utf8");
const CSS = fs.readFileSync(path.join(root, "app", "frontend", "src", "App.css"), "utf8");

test("network and dead-backend errors are recognized as a stopped server", () => {
  assert.equal(isServerStoppedError(new TypeError("Failed to fetch")), true);
  assert.equal(isServerStoppedError(new Error("fetch failed")), true);
  assert.equal(isServerStoppedError(new Error("The server lost this answer. Send the message again.")), true);
  assert.equal(isServerStoppedError(new Error("socket hang up")), true);
  assert.equal(isServerStoppedError(new Error("The local model server stopped while it was answering.")), true);
  assert.equal(isServerStoppedError(Object.assign(new Error("invalid answer state"), { status: 502 })), true);
  assert.equal(isServerStoppedError(new Error("Context overflow: too many tokens")), false);
  assert.equal(isServerStoppedError(Object.assign(new Error("Bad request"), { status: 400 })), false);
});

test("a stopped server keeps the partial text as interrupted and offers Retry and Continue", () => {
  const catchStart = CHAT.indexOf("} else if (isServerStoppedError(err)) {");
  assert.ok(catchStart > 0, "sendMessage has a dedicated stopped-server branch");
  const branch = CHAT.slice(catchStart, catchStart + 3500);
  assert.match(branch, /const partialContent = buffered\?\.content \|\| assistantText \|\| ""/, "the streamed text is reused");
  assert.match(branch, /isContinuation \? `\$\{continuationResume\}\$\{partialContent\}` : partialContent/, "a continuation keeps its prefix");
  assert.match(branch, /interrupted: true/);
  assert.match(branch, /status: "interrupted"/);
  assert.match(branch, /isContinuation\s*\n?\s*\?\s*\[\.\.\.baseMessages, interruptedAnswer\]\s*\n?\s*:\s*\[\.\.\.nextMessages, interruptedAnswer\]/, "the interrupted answer replaces the placeholder");
  assert.match(branch, /setMessages\(interrupted\)/);
  assert.match(branch, /saveChatState\(convId, interrupted, conversationModel\)/);
  assert.match(CHAT, /const handleRetryInterrupted = \(index\) => \{[\s\S]*?sendMessage\(prompt, \{ baseMessages, seed:/, "Retry resends the user question");
  assert.match(CHAT, /onClick=\{\(\) => handleRetryInterrupted\(index\)\}/, "the Retry button is wired");
  assert.match(CHAT, /className="chat-interrupted-actions"/, "Retry and Continue live together");
  assert.match(CHAT, /tr\("The local server is stopped\. Start it again, then retry this answer\."\)/, "the UI says the server is stopped");
  assert.match(CHAT, /message\.generationStats\.status === "interrupted" \? \(/, "the stats pill has its own interrupted state");
  assert.match(CSS, /\.chat-generation-stats\.interrupted/, "interrupted stats use the error colour");
  assert.match(CSS, /\.chat-interrupted-actions/, "the action row has its own layout");
});

test("the resumed job catch marks the answer interrupted instead of leaving it streaming", () => {
  const resumeStart = CHAT.indexOf("getChatJobForConversation(activeConversationId)");
  const resumeBlock = CHAT.slice(resumeStart, resumeStart + 14000);
  const elseBranch = resumeBlock.slice(resumeBlock.indexOf("const serverStopped = isServerStoppedError(err);"));
  assert.ok(elseBranch.length > 0, "the resume catch handles a stopped server");
  assert.match(elseBranch, /status: "interrupted"/);
  assert.match(elseBranch, /interrupted: true/);
  assert.match(elseBranch, /saveChatState\(convId, updated, conversationModel\)/);
  assert.match(elseBranch, /setIsBusy\(false\)/);
  assert.doesNotMatch(resumeBlock.slice(resumeBlock.indexOf("const serverStopped = isServerStoppedError(err);"), resumeBlock.indexOf("const serverStopped = isServerStoppedError(err);") + 500), /showAlert\?\.\(\{ title: "Answer not finished", message: err\.message \|\| String\(err\), danger: true \}\)/, "the old alert-only catch is gone");
});

test("the server job stops with a clear message when llama.cpp closes the stream", () => {
  assert.match(SERVE, /const backendStoppedError = \(cause\) => \{[\s\S]*?The local model server stopped while it was answering\.[\s\S]*?LLM_BACKEND_STOPPED/);
  assert.match(SERVE, /clientRes\.on\("aborted", \(\) => fail\(backendStoppedError/);
  assert.match(SERVE, /clientRes\.on\("close", \(\) => \{[\s\S]*?!clientRes\.complete[\s\S]*?backendStoppedError/);
  assert.match(SERVE, /request\.on\("error", \(err\) => fail\(backendStoppedError\(err\)\)\)/);
});
