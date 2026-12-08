/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const jarvis = require("../server/jarvis.cjs");

test("status commands are understood in French and English", () => {
  assert.equal(jarvis.parseCommand("statut").intent, "status");
  assert.equal(jarvis.parseCommand("what's the status?").intent, "status");
  assert.equal(jarvis.parseCommand("quel modele est charge").intent, "status");
  assert.equal(jarvis.parseCommand("statut").lang, "fr");
  assert.equal(jarvis.parseCommand("status report").lang, "en");
});

test("load commands extract the model and detect the task", () => {
  const load = jarvis.parseCommand("charge qwen coder 7b");
  assert.equal(load.intent, "load");
  assert.equal(load.args.query, "qwen coder 7b");
  assert.equal(load.args.task, "agent");

  const auto = jarvis.parseCommand("load the best model for code");
  assert.equal(auto.intent, "load_best");
  assert.equal(auto.args.task, "agent");
});

test("unload commands pick the right backend", () => {
  assert.deepEqual(jarvis.parseCommand("decharge la memoire").args, { kind: "text" });
  assert.equal(jarvis.parseCommand("unload the image model").args.kind, "image");
  assert.equal(jarvis.parseCommand("unload all models").args.kind, "all");
});

test("video commands keep the prompt", () => {
  const fr = jarvis.parseCommand("génère une vidéo d'un chat sur la lune");
  assert.equal(fr.intent, "generate_video");
  assert.equal(fr.args.prompt, "un chat sur la lune");

  // Users type both "d'un" and "d un"; neither may leak a dangling connector
  // into the prompt the offline renderer receives.
  const spaced = jarvis.parseCommand("génère une vidéo d un chat sur la lune");
  assert.equal(spaced.intent, "generate_video");
  assert.equal(spaced.args.prompt, "un chat sur la lune");

  const en = jarvis.parseCommand("generate a video of a cat on the moon");
  assert.equal(en.intent, "generate_video");
  assert.equal(en.args.prompt, "a cat on the moon");
});

test("migration commands extract a path", () => {
  const windows = jarvis.parseCommand("migre vers E:\\Studio");
  assert.equal(windows.intent, "migrate");
  assert.equal(windows.args.target, "E:\\Studio");

  const posix = jarvis.parseCommand("migrate to /media/usb/Studio");
  assert.equal(posix.intent, "migrate");
  assert.equal(posix.args.target, "/media/usb/Studio");
});

test("permission commands name the capability and the direction", () => {
  const allow = jarvis.parseCommand("autorise les vidéos");
  assert.equal(allow.intent, "permissions");
  assert.equal(allow.args.capability, "media.video");
  assert.equal(allow.args.grant, true);

  const revoke = jarvis.parseCommand("revoke shell access");
  assert.equal(revoke.intent, "permissions");
  assert.equal(revoke.args.capability, "shell.run");
  assert.equal(revoke.args.grant, false);
});

test("open commands map aliases to tabs", () => {
  assert.equal(jarvis.parseCommand("ouvre le model manager").args.tab, "models");
  assert.equal(jarvis.parseCommand("open the code agent").args.tab, "code");
  assert.equal(jarvis.parseCommand("open setup").args.tab, "setup");
});

test("help, thanks and unknown inputs are distinct", () => {
  assert.equal(jarvis.parseCommand("aide").intent, "help");
  assert.equal(jarvis.parseCommand("help me").intent, "help");
  assert.equal(jarvis.parseCommand("merci").intent, "thanks");
  assert.equal(jarvis.parseCommand("arpente la pièce").intent, "unknown");
  assert.equal(jarvis.parseCommand("").intent, "empty");
});

test("replyFor writes a readable status line with loaded models", () => {
  const state = {
    hardware: { ramGb: 32, vramGb: 12 },
    counts: { text: 3, image: 2, totalGb: 24.5 },
    runtime: { text: { loaded: true, model: "qwen.gguf" }, image: { loaded: false, model: "" } },
  };
  const en = jarvis.replyFor("status", { state }, "en");
  assert.match(en, /qwen\.gguf/);
  assert.match(en, /32 GB RAM/);
  const fr = jarvis.replyFor("status", { state }, "fr");
  assert.match(fr, /modèle texte/);
});

test("replyFor covers load, unload, help and errors", () => {
  assert.match(jarvis.replyFor("load", { model: "a.gguf", kind: "text", reason: "Fits" }, "en"), /a\.gguf.*loaded/);
  assert.match(jarvis.replyFor("unload", { kind: "all" }, "fr"), /Mémoire libérée/);
  assert.match(jarvis.replyFor("help", {}, "en"), /load the best model/);
  assert.match(jarvis.replyFor("unknown", {}, "fr"), /Je n'ai pas compris/);
  assert.match(jarvis.replyFor("recommend", { best: { model: "", task: "chat" } }, "en"), /No suitable model/);
});
