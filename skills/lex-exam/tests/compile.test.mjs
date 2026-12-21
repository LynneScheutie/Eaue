import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { example, read, readExam, removeRecord, run, temp, write } from "./helpers.mjs";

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

  const mdPath = join(dir, "交付", "主观题复盘.md");
  const tsvPath = join(dir, "交付", "卡片.tsv");
  const jsonPath = join(dir, "exam.json");
  assert.ok(existsSync(mdPath), "主观题复盘.md 已生成");
  assert.ok(existsSync(tsvPath), "卡片.tsv 已生成");
  assert.ok(existsSync(jsonPath), "exam.json 已生成");

  const tsv = read(dir, "交付", "卡片.tsv");
  const rows = tsv.split(/\r?\n/).filter((l) => l && !l.startsWith("#"));
  assert.equal(rows.length, 5);
  for (const row of rows) assert.equal(row.split("\t").length, 3);

  const json = JSON.parse(read(dir, "exam.json"));
  assert.equal(json.questions.length, 2);
  assert.equal(json.cards, 5);
  const q1 = json.questions[0];
  const q2 = json.questions[1];
  assert.equal(q1.type, "案例分析");
  assert.equal(q1.score, 10);
  assert.equal(q1.answered, true);
  assert.equal(q1.gaps.length, 3);
  assert.equal(q1.points.reduce((n, p) => n + Number(p.scoreText), 0), 10);
  assert.equal(q2.type, "论述");
  assert.equal(q2.score, 12);
  assert.equal(q2.answered, false);
  assert.equal(q2.gaps.length, 0);
  assert.equal(q2.points.reduce((n, p) => n + Number(p.scoreText), 0), 12);
  assert.deepEqual(json.unverified, ["S4"]);
  assert.deepEqual(json.not_found, []);

  const md = read(dir, "交付", "主观题复盘.md");
  for (const section of ["采分点表", "失分诊断", "示范作答", "答题结构模板", "限时建议"]) {
    assert.match(md, new RegExp(section));
  }
  assert.match(md, /未核验来源 1 条/);
});

test("同一输入两次编译产物字节一致（确定性）", () => {
  const dirA = example();
  const dirB = example();
  const ra = run([dirA]);
  const rb = run([dirB]);
  assert.equal(ra.status, 0, ra.stderr);
  assert.equal(rb.status, 0, rb.stderr);
  for (const name of ["交付/主观题复盘.md", "交付/卡片.tsv", "exam.json"]) {
    assert.equal(read(dirA, name), read(dirB, name), `${name} 两次编译一致`);
  }
});

test("题号跳号时退出 1 且不落盘", () => {
  const dir = example();
  write(dir, "exam.md", readExam(dir).replace("\\q{Q2}", "\\q{Q3}"));
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /Q 编号/);
  assert.ok(!existsSync(join(dir, "交付")));
  assert.ok(!existsSync(join(dir, "exam.json")));
});

test("题型非法时退出 1", () => {
  const dir = example();
  write(dir, "exam.md", readExam(dir).replace("\\q{Q1}{案例分析}", "\\q{Q1}{案例分析题}"));
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /题型/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("题目分值为 0 时退出 1", () => {
  const dir = example();
  write(dir, "exam.md", readExam(dir).replace("\\q{Q1}{案例分析}{10}", "\\q{Q1}{案例分析}{0}"));
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /分值/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("采分点分值之和不等于题目分值时退出 1", () => {
  const dir = example();
  write(dir, "exam.md", readExam(dir).replace("\\point{P1}{合同有效成立并生效，双方应全面履行义务}{2}", "\\point{P1}{合同有效成立并生效，双方应全面履行义务}{3}"));
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /不等于题目分值/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("缺少采分点时退出 1", () => {
  const dir = example();
  write(dir, "exam.md", removeRecord(readExam(dir), "point"));
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /point/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("示范作答为空时退出 1", () => {
  const dir = example();
  write(dir, "exam.md", removeRecord(readExam(dir), "model"));
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /model/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("答题结构建议为空时退出 1", () => {
  const dir = example();
  write(dir, "exam.md", removeRecord(readExam(dir), "structure"));
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /structure/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("已有作答但缺少失分诊断时退出 1", () => {
  const dir = example();
  write(dir, "exam.md", removeRecord(readExam(dir), "gap"));
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /gap/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("采分点既无依据标记又无待核验时退出 1", () => {
  const dir = example();
  write(dir, "exam.md", readExam(dir).replace("{《民法典》第五百零九条[S1@第五百零九条]}", "{}"));
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /待核验/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("正文引用台账中不存在的来源时退出 1", () => {
  const dir = example();
  write(dir, "exam.md", readExam(dir).replace("[S1@", "[S9@"));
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

test("卡片不足 4 张时退出 1", () => {
  const dir = example();
  const text = readExam(dir)
    .split(/\r?\n/)
    .filter((line) => !line.startsWith("\\card{"))
    .join("\n");
  write(dir, "exam.md", text);
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /卡片/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("台账行列数非法时退出 1", () => {
  const dir = example();
  const broken = read(dir, "sources.md").replace(/\| S5 \|.*\n/, "| S5 | book | 教学讲义转述 |\n");
  write(dir, "sources.md", broken);
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /台账行/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("空作答却填写失分诊断时退出 1", () => {
  const dir = example();
  const text = `${readExam(dir).trim()}\n\\gap{D1}{空作答不应写诊断}{反向校验}{补充作答后再复盘}\n`;
  write(dir, "exam.md", text);
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /为空作答/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("任务目录不存在时退出 2", () => {
  const r = run([join(temp(), "no-such-dir")]);
  assert.equal(r.status, 2, r.stderr);
  assert.match(r.stderr, /任务目录不存在/);
});

test("缺少任务目录参数时退出 2", () => {
  const r = run([]);
  assert.equal(r.status, 2, r.stderr);
  assert.match(r.stderr, /用法/);
});
