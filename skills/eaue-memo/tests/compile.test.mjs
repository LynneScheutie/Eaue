import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { example, read, readMemo, run, temp, write } from "./helpers.mjs";

test("--help 打印用法并退出 0", () => {
  const r = run(["--help"]);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /compile\.mjs/);
  assert.match(r.stdout, /任务目录/);
});

test("示例任务端到端编译成功，交付物齐全且内容正确", () => {
  const dir = example();
  const r = run([dir]);
  assert.equal(r.status, 0, r.stderr + r.stdout);

  const mdPath = join(dir, "交付", "备忘录.md");
  const jsonPath = join(dir, "memo.json");
  assert.ok(existsSync(mdPath), "备忘录.md 已生成");
  assert.ok(existsSync(jsonPath), "memo.json 已生成");

  const md = read(dir, "交付", "备忘录.md");
  for (const section of [
    "Question Presented",
    "Brief Answer",
    "Facts",
    "Discussion",
    "局限与未决问题",
    "下一步建议",
  ]) {
    assert.match(md, new RegExp(section), `备忘录含 ${section}`);
  }
  for (const q of ["Q1", "Q2"]) assert.match(md, new RegExp(q));

  const json = JSON.parse(read(dir, "memo.json"));
  assert.equal(json.questions.length, 2);
  assert.equal(json.answers.length, 2);
  assert.equal(json.facts.length, 4);
  assert.equal(json.analysis.rules.length, 2);
  assert.equal(json.analysis.applies.length, 2);
  assert.equal(json.analysis.counters.length, 2);
  assert.equal(json.analysis.conclusions.length, 2);
  assert.deepEqual(json.unverified, ["S3"]);
  assert.deepEqual(json.not_found, ["S4"]);
  assert.match(md, /未核验来源 1 条/);
});

test("同一输入两次编译产物字节一致（确定性）", () => {
  const dirA = example();
  const dirB = example();
  const ra = run([dirA]);
  const rb = run([dirB]);
  assert.equal(ra.status, 0, ra.stderr);
  assert.equal(rb.status, 0, rb.stderr);
  for (const name of ["交付/备忘录.md", "memo.json"]) {
    assert.equal(read(dirA, name), read(dirB, name), `${name} 两次编译一致`);
  }
});

test("缺少收件人头部时退出 1 且不落盘", () => {
  const dir = example();
  write(dir, "memo.md", readMemo(dir).replace(/^\\to\{.*\}\n/m, ""));
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /\\to/);
  assert.ok(!existsSync(join(dir, "交付")));
  assert.ok(!existsSync(join(dir, "memo.json")));
});

test("日期非法时退出 1", () => {
  const dir = example();
  write(dir, "memo.md", readMemo(dir).replace("2026-12-18", "2026-13-40"));
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /日期/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("争点编号跳号时退出 1", () => {
  const dir = example();
  write(dir, "memo.md", readMemo(dir).replace("\\question{Q2}", "\\question{Q3}"));
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /Q 编号/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("缺少简要结论时退出 1", () => {
  const dir = example();
  write(dir, "memo.md", readMemo(dir).replace(/^\\answer\{Q2\}.*\n/m, ""));
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /answer/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("事实为零时退出 1", () => {
  const dir = example();
  const text = readMemo(dir)
    .split(/\r?\n/)
    .filter((line) => !line.startsWith("\\fact{"))
    .join("\n");
  write(dir, "memo.md", text);
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /fact/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("某争点缺少规则条目时退出 1", () => {
  const dir = example();
  write(dir, "memo.md", readMemo(dir).replace(/^\\rule\{Q1\}.*\n/m, ""));
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /rule/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("规则既无来源标记又无待核验时退出 1", () => {
  const dir = example();
  const text = readMemo(dir).replace(
    /^\\rule\{Q1\}.*$/m,
    "\\rule{Q1}{规则表述}{某未经核验的依据}",
  );
  write(dir, "memo.md", text);
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /待核验/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("反方条目字段为空时退出 1", () => {
  const dir = example();
  const text = readMemo(dir).replace(
    /^\\counter\{Q1\}.*$/m,
    "\\counter{Q1}{}{我方回应内容}",
  );
  write(dir, "memo.md", text);
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /counter/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("局限章节为空时退出 1", () => {
  const dir = example();
  const text = readMemo(dir).replace(
    /^原视频完整时长.*$/m,
    "",
  );
  write(dir, "memo.md", text);
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /limits/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("悬空来源标记时退出 1", () => {
  const dir = example();
  write(dir, "memo.md", readMemo(dir).replace("[S1@", "[S9@"));
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /S9/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("not_found 来源被当依据引用时退出 1", () => {
  const dir = example();
  write(dir, "sources.md", read(dir, "sources.md").replace("| unverified |", "| not_found |"));
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /not_found/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("台账列数或枚举非法时退出 1", () => {
  const dir = example();
  write(
    dir,
    "sources.md",
    [
      "| id | kind | title | creator | date | container | locator | url | status | note |",
      "|---|---|---|---|---|---|---|---|---|---|",
      "| S1 | alien | 某文献 | 某人 | 2024 | 讲义 | 第1页 |  | maybe |  |",
    ].join("\n"),
  );
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.ok(/台账|类型|状态/.test(r.stderr));
  assert.ok(!existsSync(join(dir, "交付")));
});

test("缺少任务目录参数时退出 2", () => {
  const r = run([]);
  assert.equal(r.status, 2, r.stderr);
  assert.match(r.stderr, /用法/);
});

test("任务目录不存在时退出 2", () => {
  const r = run([join(temp(), "no-such-dir")]);
  assert.equal(r.status, 2, r.stderr);
  assert.match(r.stderr, /任务目录不存在/);
});
