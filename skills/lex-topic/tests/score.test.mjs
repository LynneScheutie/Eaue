import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { example, read, run, temp, write } from "./helpers.mjs";

test("--help 打印用法并退出 0", () => {
  const r = run("score.mjs", ["--help"]);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /score\.mjs/);
  assert.match(r.stdout, /任务目录/);
});

test("示例任务打分成功，默认权重排序正确", () => {
  const dir = example();
  const r = run("score.mjs", [dir]);
  assert.equal(r.status, 0, r.stderr + r.stdout);

  const jsonPath = join(dir, "topics.json");
  assert.ok(existsSync(jsonPath), "topics.json 已生成");

  const json = JSON.parse(read(dir, "topics.json"));
  assert.deepEqual(json.ranked, ["T4", "T1", "T3", "T2", "T6", "T5"]);
  assert.equal(json.weights.n, 0.3);
  assert.equal(json.weights.f, 0.3);
  assert.equal(json.weights.d, 0.25);
  assert.equal(json.weights.w, 0.15);

  const byId = Object.fromEntries(json.candidates.map((c) => [c.id, c]));
  assert.equal(byId.T4.score, 3.95);
  assert.equal(byId.T1.score, 3.85);
  assert.equal(byId.T5.score, 3.15);
  assert.match(r.stdout, /T4/);
});

test("自定义权重改变排序结果：只看新颖性时 T5 居首", () => {
  const dir = example();
  const r = run("score.mjs", [dir, "--weights", "1,0,0,0"]);
  assert.equal(r.status, 0, r.stderr + r.stdout);

  const json = JSON.parse(read(dir, "topics.json"));
  assert.equal(json.ranked[0], "T5");
  assert.equal(json.weights.n, 1);
  assert.equal(json.weights.f, 0);
  // 同分按编号升序：新颖性 4 的 T1、T2 排在新颖性 3 的候选之前
  const four = json.ranked.filter((id) => ["T1", "T2"].includes(id));
  assert.deepEqual(four, ["T1", "T2"]);
});

test("非法权重退出 1 且不写 topics.json", () => {
  const dir = example();
  const before = existsSync(join(dir, "topics.json"));
  const r = run("score.mjs", [dir, "--weights", "1,2,3"]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /四个/);
  assert.equal(existsSync(join(dir, "topics.json")), before);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("同一输入两次打分产物字节一致（确定性）", () => {
  const dirA = example();
  const dirB = example();
  const ra = run("score.mjs", [dirA]);
  const rb = run("score.mjs", [dirB]);
  assert.equal(ra.status, 0, ra.stderr);
  assert.equal(rb.status, 0, rb.stderr);
  assert.equal(read(dirA, "topics.json"), read(dirB, "topics.json"));
});

test("候选不足 5 个时退出 1 且不落盘", () => {
  const dir = example();
  const lines = read(dir, "topics.md").split(/\r?\n/).slice(0, 3);
  write(dir, "topics.md", lines.join("\n"));
  const r = run("score.mjs", [dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /候选选题至少 5 个/);
  assert.ok(!existsSync(join(dir, "topics.json")));
});

test("评分越界（1–5 以外）时退出 1", () => {
  const dir = example();
  write(dir, "topics.md", read(dir, "topics.md").replace("}{4}{4}{4}{3}{", "}{9}{4}{4}{3}{"));
  const r = run("score.mjs", [dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /1–5 的整数/);
  assert.ok(!existsSync(join(dir, "topics.json")));
});

test("任务目录不存在时退出 2", () => {
  const r = run("score.mjs", [join(temp(), "no-such-dir")]);
  assert.equal(r.status, 2, r.stderr);
  assert.match(r.stderr, /任务目录不存在/);
});

test("缺少任务目录参数时退出 2", () => {
  const r = run("score.mjs", []);
  assert.equal(r.status, 2, r.stderr);
  assert.match(r.stderr, /用法/);
});
