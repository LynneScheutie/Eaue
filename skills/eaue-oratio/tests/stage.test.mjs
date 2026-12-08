import assert from "node:assert/strict";
import { readFileSync, realpathSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { run, temp, write } from "./helpers.mjs";

test("init 建任务目录，checkpoint 与 resume 可续接", () => {
  const parent = temp();
  const requestFile = join(parent, "request.json");
  write(parent, "request.json", JSON.stringify({ topic: "测试题目", genre: "议论文", words: 1000, genre_profile: "议论文·书面" }));
  const init = run("stage.mjs", ["init", parent, requestFile]);
  assert.equal(init.status, 0, init.stderr);
  const task = init.stdout.trim();
  assert.ok(task.startsWith(realpathSync(parent)));

  const checkpointFile = join(parent, "next.json");
  write(parent, "next.json", JSON.stringify({ next: "第 3 步：生成 12 个题目并抽签", files: ["request.json"] }));
  const saved = run("stage.mjs", ["checkpoint", task, "plan", checkpointFile]);
  assert.equal(saved.status, 0, saved.stderr);
  const savedState = JSON.parse(saved.stdout.trim());
  assert.equal(savedState.stage, "plan");

  const again = run("stage.mjs", ["checkpoint", task, "plan", checkpointFile]);
  assert.equal(again.status, 0, again.stderr);
  assert.equal(JSON.parse(readFileSync(join(task, "checkpoint.json"), "utf8")).next, "第 3 步：生成 12 个题目并抽签");

  const resume = run("stage.mjs", ["resume", task]);
  assert.equal(resume.status, 0, resume.stderr);
  assert.match(resume.stdout, /"stage":"plan"/u);
});

test("需求缺字数与时长、缺文体档位时拒绝初始化", () => {
  const parent = temp();
  write(parent, "request.json", JSON.stringify({ topic: "题目", genre: "议论文", genre_profile: "议论文·书面" }));
  const missing = run("stage.mjs", ["init", parent, join(parent, "request.json")]);
  assert.equal(missing.status, 1);
  assert.match(missing.stderr, /字数或正数分钟/u);

  write(parent, "request.json", JSON.stringify({ topic: "题目", genre: "议论文", words: 800 }));
  const noProfile = run("stage.mjs", ["init", parent, join(parent, "request.json")]);
  assert.equal(noProfile.status, 1);
  assert.match(noProfile.stderr, /genre_profile/u);
});

test("未知阶段被拒绝", () => {
  const parent = temp();
  write(parent, "request.json", JSON.stringify({ topic: "题目", genre: "议论文", words: 800, genre_profile: "议论文·书面" }));
  const init = run("stage.mjs", ["init", parent, join(parent, "request.json")]);
  const task = init.stdout.trim();
  write(parent, "next.json", JSON.stringify({ next: "继续" }));
  const bad = run("stage.mjs", ["checkpoint", task, "unknown", join(parent, "next.json")]);
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /阶段须为/u);
});