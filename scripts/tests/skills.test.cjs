"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");

const skills = require("../server/skills.cjs");

function workspace() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "studio-skills-"));
  fs.mkdirSync(path.join(root, "deep-work"), { recursive: true });
  fs.writeFileSync(path.join(root, "deep-work", "SKILL.md"), [
    "---",
    "name: deep-work",
    "description: Plan a long focus session with breaks.",
    "tags: [focus, planning]",
    "---",
    "",
    "# Deep work",
    "",
    "Run 90 minute blocks and log the outcome.",
  ].join("\n"), "utf8");
  fs.writeFileSync(path.join(root, "release.md"), [
    "---",
    "name: release",
    "description: Push a version to GitHub and attach assets.",
    "tags: [github, release]",
    "---",
    "",
    "Bump the version, build, commit, push, create the release.",
  ].join("\n"), "utf8");
  fs.writeFileSync(path.join(root, "notes.txt"), "not a skill", "utf8");
  return root;
}

test("parses YAML frontmatter and body", () => {
  const { meta, body } = skills.parseFrontmatter("---\nname: demo\ntags: [a, b]\n---\n\n# Demo\nText");
  assert.equal(meta.name, "demo");
  assert.deepEqual(meta.tags, ["a", "b"]);
  assert.match(body, /# Demo/);
});

test("files without frontmatter still parse", () => {
  const { meta, body } = skills.parseFrontmatter("# Plain\nBody");
  assert.deepEqual(meta, {});
  assert.equal(body, "# Plain\nBody");
});

test("discovers SKILL.md and flat markdown files", () => {
  const { skills: found, errors } = skills.discoverSkills([workspace()]);
  assert.deepEqual(errors, []);
  assert.deepEqual(found.map((skill) => skill.slug).sort(), ["deep-work", "release"]);
  const release = skills.findSkill(found, "release");
  assert.match(release.body, /Bump the version/);
  assert.deepEqual(release.tags, ["github", "release"]);
});

test("summaries never include the body", () => {
  const { skills: found } = skills.discoverSkills([workspace()]);
  const summary = skills.summariseSkills(found);
  assert.equal(summary[0].body, undefined);
  assert.ok(summary[0].description);
});

test("matches a request to skills", () => {
  const { skills: found } = skills.discoverSkills([workspace()]);
  const hits = skills.matchSkills(found, "I need to push a release to GitHub");
  assert.equal(hits[0].slug, "release");
  assert.equal(skills.matchSkills(found, "banana").length, 0);
});

test("builds context only for loaded skills", () => {
  const { skills: found } = skills.discoverSkills([workspace()]);
  const context = skills.buildSkillContext(found, ["deep-work"]);
  assert.match(context, /SKILLS LOADED/);
  assert.match(context, /90 minute blocks/);
  assert.doesNotMatch(context, /Bump the version/);
  assert.equal(skills.buildSkillContext(found, ["missing"]), "");
});

test("a missing folder is not an error", () => {
  const { skills: found, errors } = skills.discoverSkills(["/definitely/not/here"]);
  assert.deepEqual(found, []);
  assert.deepEqual(errors, []);
});
