import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { example, run, exists, read, write, patchQuestions } from "./helpers.mjs";

test("示例任务端到端编译成功，题目与卡片齐全", () => {
  const dir = example();
  const result = run("compile.mjs", [dir]);
  assert.equal(result.status, 0, result.stderr);
  assert.ok(exists(dir, "questions.json"));
  assert.ok(exists(dir, join("交付", "错题本.md")));
  assert.ok(exists(dir, join("交付", "卡片.tsv")));

  const payload = JSON.parse(readFileSync(join(dir, "questions.json"), "utf8"));
  assert.equal(payload.questions.length, 4);
  assert.equal(payload.cards.length, 4);

  const ids = payload.questions.map((q) => q.id);
  assert.deepEqual(ids, ["Q1", "Q2", "Q3", "Q4"]);
  const statuses = Object.fromEntries(payload.questions.map((q) => [q.id, q.status]));
  assert.equal(statuses.Q1, "答错");
  assert.equal(statuses.Q2, "答对");
  assert.equal(statuses.Q3, "首次练习");
  assert.equal(statuses.Q4, "答对");

  const tsv = read(dir, join("交付", "卡片.tsv"));
  const rows = tsv.split(/\r?\n/).filter((l) => l && !l.startsWith("#"));
  for (const row of rows) assert.equal(row.split("\t").length, 3);

  const book = read(dir, join("交付", "错题本.md"));
  assert.match(book, /概念不清/);
  assert.match(book, /错题复盘/);
  assert.match(book, /变式题提示/);
});

test("单选答案为多个字母时拒绝编译且不落盘", () => {
  const dir = example();
  patchQuestions(dir, (t) => t.replace("\\ans{C}", "\\ans{CA}"));
  const result = run("compile.mjs", [dir]);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /单选答案应为 1 个字母/);
  assert.ok(!exists(dir, "交付"));
});

test("多选答案降序或仅一个字母时拒绝编译", () => {
  const dir = example();
  patchQuestions(dir, (t) => t.replace("\\ans{ABC}", "\\ans{CBA}"));
  const desc = run("compile.mjs", [dir]);
  assert.notEqual(desc.status, 0);
  assert.match(desc.stderr, /升序排列/);

  const dir2 = example();
  patchQuestions(dir2, (t) => t.replace("\\ans{ABC}", "\\ans{A}"));
  const single = run("compile.mjs", [dir2]);
  assert.notEqual(single.status, 0);
  assert.match(single.stderr, /多选答案至少 2 个字母/);
  assert.ok(!exists(dir2, "交付"));
});

test("判断题答案非 T/F 时拒绝编译", () => {
  const dir = example();
  patchQuestions(dir, (t) => t.replace("\\ans{F}", "\\ans{Y}"));
  const result = run("compile.mjs", [dir]);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /判断题答案应为 T\/F/);
  assert.ok(!exists(dir, "交付"));
});

test("答错缺少错因时拒绝编译", () => {
  const dir = example();
  patchQuestions(dir, (t) => t.replace(/\\cause\{概念不清\}\n/, ""));
  const result = run("compile.mjs", [dir]);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /答错必须填写错因/);
  assert.ok(!exists(dir, "交付"));
});

test("解析缺失时拒绝编译", () => {
  const dir = example();
  patchQuestions(dir, (t) => t.replace(/\\explain\{[^\n]*\}\n/, ""));
  const result = run("compile.mjs", [dir]);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /缺少解析/);
  assert.ok(!exists(dir, "交付"));
});

test("依据标记悬空（台账中不存在）时拒绝编译", () => {
  const dir = example();
  patchQuestions(dir, (t) => t.replace("[S1@第六十四条第二款]", "[S9@第六十四条第二款]"));
  const result = run("compile.mjs", [dir]);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /不存在/);
  assert.ok(!exists(dir, "交付"));
});

test("not_found 来源被当作依据时拒绝编译", () => {
  const dir = example();
  const fixed = read(dir, "sources.md").replace(
    "| S2 | statute | 中华人民共和国民法典第五百七十七条 | 全国人大 | 2020-05-28 | 全国人大法律法规数据库 | 第五百七十七条 | https://flk.npc.gov.cn/ | verified | 违约责任一般条款，原文已比对 |",
    "| S2 | statute | 中华人民共和国民法典第五百七十七条 | 全国人大 | 2020-05-28 | 全国人大法律法规数据库 | 第五百七十七条 | https://flk.npc.gov.cn/ | not_found | 违约责任一般条款 |"
  );
  write(dir, "sources.md", fixed);
  const result = run("compile.mjs", [dir]);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /not_found/);
  assert.ok(!exists(dir, "交付"));
});

test("卡片参数缺失（TSV 列数非法）时拒绝编译", () => {
  const dir = example();
  patchQuestions(dir, (t) =>
    t.replace(/\\card\{商标侵权商品销售者满足什么条件可主张合法来源抗辩？免除何种责任？\}\{[^}]*\}/, "\\card{只有正面}")
  );
  const result = run("compile.mjs", [dir]);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /卡片正面\/背面不能为空/);
  assert.ok(!exists(dir, "交付"));
});

test("同一输入编译两次，产物字节一致", () => {
  const dir1 = example();
  const dir2 = example();
  const r1 = run("compile.mjs", [dir1]);
  const r2 = run("compile.mjs", [dir2]);
  assert.equal(r1.status, 0, r1.stderr);
  assert.equal(r2.status, 0, r2.stderr);
  for (const name of [join("交付", "错题本.md"), join("交付", "卡片.tsv"), "questions.json"]) {
    assert.equal(read(dir1, name), read(dir2, name), name);
  }
});

test("--help 退出 0，缺少任务目录退出 2", () => {
  const help = run("compile.mjs", ["--help"]);
  assert.equal(help.status, 0);
  assert.match(help.stdout, /用法/);
  const missing = run("compile.mjs", []);
  assert.equal(missing.status, 2);
});
