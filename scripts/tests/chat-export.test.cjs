/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const load = () => import("../../app/frontend/src/utils/chatExport.mjs");

test("the export keeps roles as headings", async () => {
  const { buildConversationMarkdown } = await load();
  const markdown = buildConversationMarkdown([
    { role: "user", content: "Hello" },
    { role: "assistant", content: "Hi there" },
  ], { title: "Greeting", exportedAt: new Date("2026-12-11T10:00:00Z") });
  assert.match(markdown, /^# Greeting$/m);
  assert.match(markdown, /^## User$/m);
  assert.match(markdown, /^## Assistant$/m);
  assert.match(markdown, /Hello/);
  assert.match(markdown, /Hi there/);
});

test("the export keeps fenced code blocks exactly", async () => {
  const { buildConversationMarkdown } = await load();
  const code = "```js\nconst x = 1;\nconsole.log(x);\n```";
  const markdown = buildConversationMarkdown([
    { role: "assistant", content: `Here is the fix:\n\n${code}\n\nIt runs.` },
  ], { title: "Code", exportedAt: new Date("2026-12-11T10:00:00Z") });
  assert.ok(markdown.includes(code), markdown);
  assert.match(markdown, /Here is the fix:/);
});

test("the export writes thinking in a details block and sources as links", async () => {
  const { buildConversationMarkdown } = await load();
  const markdown = buildConversationMarkdown([
    {
      role: "assistant",
      content: "The answer.",
      reasoning: "Step one, step two.",
      webSources: [{ index: 1, title: "Docs", url: "https://example.com/docs" }],
    },
  ], {
    title: "Reasoning",
    exportedAt: new Date("2026-12-11T10:00:00Z"),
    process: (message) => ({ content: message.content, reasoning: message.reasoning }),
  });
  assert.match(markdown, /<details>/);
  assert.match(markdown, /<summary>Thinking<\/summary>/);
  assert.match(markdown, /Step one, step two\./);
  assert.match(markdown, /### Sources/);
  assert.match(markdown, /\[Docs\]\(https:\/\/example\.com\/docs\)/);
});

test("the export handles attachment content and errors", async () => {
  const { buildConversationMarkdown } = await load();
  const markdown = buildConversationMarkdown([
    {
      role: "user",
      content: [{ type: "text", text: "What is this?" }, { type: "image_url", image_url: { url: "data:image/png;base64,xx" } }],
      attachments: [{ name: "atlas-notes.md", type: "document", sizeBytes: 128, truncated: false }],
    },
    { role: "assistant", content: "", error: "Model stopped" },
  ], { title: "Attachments", exportedAt: new Date("2026-12-11T10:00:00Z") });
  assert.match(markdown, /What is this\?/);
  assert.match(markdown, /\[Attached image\]/);
  assert.match(markdown, /\*\*Attachments:\*\*/);
  assert.match(markdown, /atlas-notes\.md/);
  assert.match(markdown, /_Error: Model stopped_/);
});

test("the HTML export is one self-contained page with no external resource", async () => {
  const { buildConversationHtml } = await load();
  const html = buildConversationHtml([
    { role: "user", content: "Hello there\nSecond line" },
    {
      role: "assistant",
      content: "The answer.",
      reasoning: "Step one, step two.",
      webSources: [{ title: "Docs", url: "https://example.com/docs" }],
    },
    { role: "system", content: "Be brief." },
  ], { title: "Greeting", exportedAt: new Date("2026-12-11T10:00:00Z") });

  assert.match(html, /^<!doctype html>/i);
  assert.match(html, /<html lang="en">/);
  assert.match(html, /<meta charset="utf-8">/);
  assert.match(html, /<style>[\s\S]*<\/style>/);
  assert.doesNotMatch(html, /<script\b/i);
  assert.doesNotMatch(html, /<link\b/i);
  assert.doesNotMatch(html, /\bsrc\s*=/i);
  assert.doesNotMatch(html, /@import/i);
  assert.doesNotMatch(html, /url\(/i);

  const hrefs = [...html.matchAll(/\bhref="([^"]*)"/g)].map((match) => match[1]);
  assert.deepEqual(hrefs, ["https://example.com/docs"]);
  for (const href of hrefs) assert.match(href, /^https:\/\/example\.com\//);

  assert.match(html, /class="message message-user"/);
  assert.match(html, /class="message message-assistant"/);
  assert.match(html, /class="message message-system"/);
  assert.match(html, /Hello there\nSecond line/);
  assert.match(html, /The answer\./);
  assert.match(html, /Be brief\./);
  assert.match(html, /<details><summary>Thinking<\/summary>/);
  assert.match(html, /Step one, step two\./);
  assert.match(html, /<a href="https:\/\/example\.com\/docs" rel="noreferrer">Docs<\/a>/);
});

test("the HTML export escapes tags, quotes and ampersands in title and messages", async () => {
  const { buildConversationHtml } = await load();
  const attack = `<script>alert("x")</script> & 'quotes' > <img src=x onerror=y>`;
  const html = buildConversationHtml([
    { role: "user", content: attack },
    { role: "assistant", content: "Safe", error: `Model <stopped> & "retry"` },
  ], { title: `<Chat & "quotes">`, exportedAt: new Date("2026-12-11T10:00:00Z") });

  assert.doesNotMatch(html, /<script>/i);
  assert.doesNotMatch(html, /<img\b/i);
  assert.ok(html.includes("&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; &#39;quotes&#39; &gt; &lt;img src=x onerror=y&gt;"));
  assert.ok(html.includes("&lt;Chat &amp; &quot;quotes&quot;&gt;"));
  assert.ok(html.includes("Error: Model &lt;stopped&gt; &amp; &quot;retry&quot;"));
  // The escaped text is visible, but it never becomes an element or an attribute.
  const body = html.slice(html.indexOf("<body>"));
  assert.equal((body.match(/<script\b/gi) || []).length, 0);
  assert.equal((body.match(/<img\b/gi) || []).length, 0);
});

test("the HTML export keeps attachments, errors and unsafe source links readable", async () => {
  const { buildConversationHtml } = await load();
  const html = buildConversationHtml([
    {
      role: "user",
      content: [{ type: "text", text: "What is this?" }, { type: "image_url", image_url: { url: "data:image/png;base64,xx" } }],
      attachments: [{ name: "atlas-notes.md", type: "document", pages: 2, truncated: true }],
    },
    {
      role: "assistant",
      content: "",
      error: "Model stopped",
      webSources: [
        { title: "<Docs>", url: "https://example.com/?a=1&b=2" },
        { title: "Unsafe", url: "javascript:alert(1)" },
      ],
    },
  ], { title: "Attachments", exportedAt: new Date("2026-12-11T10:00:00Z") });

  assert.match(html, /What is this\?/);
  assert.match(html, /\[Attached image\]/);
  assert.match(html, /atlas-notes\.md \(2 pages\) \[truncated\]/);
  assert.match(html, /<p class="error">Error: Model stopped<\/p>/);
  assert.match(html, /<a href="https:\/\/example\.com\/\?a=1&amp;b=2" rel="noreferrer">&lt;Docs&gt;<\/a>/);
  assert.match(html, /Unsafe/);
  assert.doesNotMatch(html, /javascript:/i);
});

test("the HTML export can embed the studio font and still needs no network", async () => {
  const { buildConversationHtml } = await load();
  const html = buildConversationHtml([{ role: "user", content: "Offline text" }], {
    title: "Offline",
    exportedAt: new Date("2026-12-13T10:00:00Z"),
    fontDataUrl: "data:font/woff2;base64,AAAA",
  });
  assert.match(html, /@font-face \{ font-family: 'StudioExport'/);
  assert.match(html, /data:font\/woff2;base64,AAAA/);
  assert.doesNotMatch(html, /<script/i);
  assert.doesNotMatch(html, /<link/i);
  assert.equal((html.match(/https?:\/\//gi) || []).length, 0);
  const bare = buildConversationHtml([{ role: "user", content: "Offline text" }], { title: "Bare" });
  assert.doesNotMatch(bare, /@font-face/);
  assert.match(bare, /system-ui/);
});

test("the HTML export uses the processed content and keeps the filename helper", async () => {
  const { buildConversationHtml, conversationFilename } = await load();
  const html = buildConversationHtml([
    {
      role: "assistant",
      content: "<|think|>hidden<|/think|>Visible",
      reasoning: "separate",
    },
  ], {
    title: "Code",
    exportedAt: new Date("2026-12-11T10:00:00Z"),
    process: (message) => ({ content: message.reasoning === "separate" ? "Visible" : message.content, reasoning: message.reasoning }),
  });
  assert.match(html, /Visible/);
  assert.doesNotMatch(html, /<\|think\|>/);
  assert.match(html, /separate/);
  assert.equal(conversationFilename("My chat / 2026", new Date("2026-12-11T10:00:00Z"), "html"), "My-chat-2026-2026-12-11.html");
});

test("the filename is safe and dated", async () => {
  const { conversationFilename } = await load();
  assert.equal(conversationFilename("My chat / 2026", new Date("2026-12-11T10:00:00Z")), "My-chat-2026-2026-12-11.md");
  assert.equal(conversationFilename("", new Date("2026-12-11T10:00:00Z")), "conversation-2026-12-11.md");
  assert.equal(conversationFilename("../../etc/passwd", new Date("2026-12-11T10:00:00Z")), "etc-passwd-2026-12-11.md");
});

test("Markdown keeps empty lines in code blocks, writes dates and keeps the error next to the text", async () => {
  const { buildConversationMarkdown, buildConversationHtml } = await load();
  const code = "```css\n.a {\n\n\n  color: red;\n}\n```";
  const markdown = buildConversationMarkdown([
    { role: "user", content: "Show CSS", timestamp: "2026-12-14T09:31:00Z" },
    { role: "assistant", content: `Sure:\n\n${code}`, timestamp: "2026-12-14T09:32:00Z", error: "Cut short" },
  ], { title: "CSS", exportedAt: new Date("2026-12-14T10:00:00Z") });

  assert.ok(markdown.includes(code), "the empty lines inside the fence survive");
  assert.match(markdown, /_Date: 2026-12-14T09:31:00\.000Z_/);
  assert.match(markdown, /_Date: 2026-12-14T09:32:00\.000Z_/);
  assert.match(markdown, /Sure:[\s\S]*_Error: Cut short_/);

  const html = buildConversationHtml([{ role: "user", content: "Hi", timestamp: "2026-12-14T09:31:00Z" }], { title: "CSS", exportedAt: new Date("2026-12-14T10:00:00Z") });
  assert.match(html, /<div class="date">2026-12-14T09:31:00\.000Z<\/div>/);
});

test("the chat header has a direct, translated Markdown export button", () => {
  const fs = require("node:fs");
  const path = require("node:path");
  const chat = fs.readFileSync(path.resolve(__dirname, "..", "..", "app", "frontend", "src", "components", "TextChat.jsx"), "utf8");
  const catalog = fs.readFileSync(path.resolve(__dirname, "..", "..", "app", "frontend", "src", "i18n", "catalog.mjs"), "utf8");
  assert.match(chat, /className="m3-btn m3-btn-filled chat-export-md-btn"/);
  assert.match(chat, /chat-export-md-btn[\s\S]{0,500}onClick=\{exportMarkdown\}/);
  assert.match(chat, /<span>\{tr\("Export Markdown"\)\}<\/span>/);
  assert.match(catalog, /"Export Markdown": "Exporter en Markdown"/);
  assert.match(catalog, /"Export this conversation as Markdown": "Exporter cette conversation en Markdown"/);
});
