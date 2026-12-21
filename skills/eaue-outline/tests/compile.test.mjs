import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { example, read, readOutline, removeAllRecords, run, temp, write } from "./helpers.mjs";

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

  const mdPath = join(dir, "交付", "复习提纲.md");
  const tsvPath = join(dir, "交付", "卡片.tsv");
  const jsonPath = join(dir, "outline.json");
  assert.ok(existsSync(mdPath), "复习提纲.md 已生成");
  assert.ok(existsSync(tsvPath), "卡片.tsv 已生成");
  assert.ok(existsSync(jsonPath), "outline.json 已生成");

  const tsv = read(dir, "交付", "卡片.tsv");
  const tsvLines = tsv.split(/\r?\n/).filter((l) => l && !l.startsWith("#"));
  assert.equal(tsvLines.length, 5);
  for (const row of tsvLines) {
    const cols = row.split("\t");
    assert.equal(cols.length, 3);
    assert.ok(cols[2].startsWith("eaue-outline"));
  }

  const json = JSON.parse(read(dir, "outline.json"));
  assert.equal(json.subject, "著作权法");
  assert.equal(json.purpose, "期末");
  assert.equal(json.chapters.length, 4);
  assert.equal(json.chapters.reduce((n, c) => n + c.points.length, 0), 13);
  assert.equal(json.statutes.length, 4);
  assert.equal(json.compares.length, 3);
  assert.equal(json.pitfalls.length, 2);
  assert.equal(json.quizzes.length, 5);
  assert.equal(json.cardsCount, 5);
  assert.deepEqual(json.unverified, ["S4", "S5"]);
  assert.deepEqual(json.not_found, []);

  const md = read(dir, "交付", "复习提纲.md");
  for (const section of ["树状知识大纲", "重点法条表", "易混对比表", "易错点", "自测题", "卡片清单"]) {
    assert.match(md, new RegExp(section));
  }
  assert.match(md, /P13/);
  assert.match(md, /未核验来源 2 条/);
});

test("同一输入两次编译产物字节一致（确定性）", () => {
  const dirA = example();
  const dirB = example();
  const ra = run([dirA]);
  const rb = run([dirB]);
  assert.equal(ra.status, 0, ra.stderr);
  assert.equal(rb.status, 0, rb.stderr);
  for (const name of ["交付/复习提纲.md", "交付/卡片.tsv", "outline.json"]) {
    assert.equal(read(dirA, name), read(dirB, name), `${name} 两次编译一致`);
  }
});

test("科目为空时退出 1 且不落盘", () => {
  const dir = example();
  write(dir, "outline.md", readOutline(dir).replace("\\subject{著作权法}", "\\subject{}"));
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /subject/);
  assert.ok(!existsSync(join(dir, "交付")));
  assert.ok(!existsSync(join(dir, "outline.json")));
});

test("范围说明为空时退出 1", () => {
  const dir = example();
  const text = readOutline(dir).replace(/\\text\{[^}]*\}/, "\\text{}");
  write(dir, "outline.md", text);
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /text/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("用途枚举非法时退出 1", () => {
  const dir = example();
  write(dir, "outline.md", readOutline(dir).replace("\\purpose{期末}", "\\purpose{考研复试}"));
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /purpose/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("章节编号跳号时退出 1", () => {
  const dir = example();
  write(dir, "outline.md", readOutline(dir).replace("\\chapter{C2}{著作权内容与限制}", "\\chapter{C3}{著作权内容与限制}"));
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /C 编号/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("仅 1 章时退出 1", () => {
  const dir = example();
  const text = readOutline(dir)
    .split(/\r?\n/)
    .filter((line) => !/^\\chapter\{C[234]\}/.test(line) && !/^\\point\{C[234]\}/.test(line))
    .join("\n");
  write(dir, "outline.md", text);
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /章节至少 2 章/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("某章知识点不足 2 个时退出 1", () => {
  const dir = example();
  const text = readOutline(dir)
    .split(/\r?\n/)
    .filter((line) => !line.startsWith("\\point{C3}{P10}"))
    .join("\n");
  write(dir, "outline.md", text);
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /至少需要 2 个知识点/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("知识点编号重复时退出 1", () => {
  const dir = example();
  write(dir, "outline.md", readOutline(dir).replace("\\point{C1}{P2}", "\\point{C1}{P1}"));
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /重复：P1/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("知识点编号格式非法（PX）时退出 1", () => {
  const dir = example();
  write(dir, "outline.md", readOutline(dir).replace("\\point{C1}{P2}", "\\point{C1}{PX}"));
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /编号格式非法/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("知识点依据既无标记又无待核验时退出 1", () => {
  const dir = example();
  const text = readOutline(dir).replace(/\{\[S1@第三条\]\[S5@独创性认定部分\]\}/, "{}");
  write(dir, "outline.md", text);
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /待核验/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("重点法条不足 2 条时退出 1", () => {
  const dir = example();
  const text = ["statute"]
    .reduce((t, cmd) => removeAllRecords(t, cmd), readOutline(dir));
  write(dir, "outline.md", text);
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /重点法条至少/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("法条依据缺失时退出 1", () => {
  const dir = example();
  const text = readOutline(dir).replace("\\statute{L1}{《著作权法》第三条}{作品的定义与法定类型列举，划定著作权客体范围}{[S1@第三条]}", "\\statute{L1}{《著作权法》第三条}{作品的定义与法定类型列举，划定著作权客体范围}{}");
  write(dir, "outline.md", text);
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /L1/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("易混对比不足 3 组时退出 1", () => {
  const dir = example();
  const text = removeAllRecords(readOutline(dir), "compare");
  write(dir, "outline.md", text);
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /易混对比至少/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("对比的两个概念相同时退出 1", () => {
  const dir = example();
  write(dir, "outline.md", readOutline(dir).replace("\\compare{B1}{著作权}{邻接权}", "\\compare{B1}{著作权}{著作权}"));
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /两个概念相同/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("易错点不足 2 条时退出 1", () => {
  const dir = example();
  const text = removeAllRecords(readOutline(dir), "pitfall");
  write(dir, "outline.md", text);
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /易错点至少/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("自测题不足 5 道时退出 1", () => {
  const dir = example();
  const text = removeAllRecords(readOutline(dir), "quiz");
  write(dir, "outline.md", text);
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /自测题至少/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("自测题关联不存在的知识点时退出 1", () => {
  const dir = example();
  const text = readOutline(dir).replace(/(\\quiz\{Q1\}\{[^}]*\}\{[^}]*\})\{P1\}/, "$1{P99}");
  write(dir, "outline.md", text);
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /P99/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("自测题参考答案为空时退出 1", () => {
  const dir = example();
  const text = readOutline(dir).replace(/(\\quiz\{Q1\}\{[^}]*\})\{[^}]*\}\{P1\}/, "$1{}{P1}");
  write(dir, "outline.md", text);
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /参考答案为空/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("卡片不足 4 张时退出 1", () => {
  const dir = example();
  write(dir, "outline.md", removeAllRecords(readOutline(dir), "card"));
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /卡片至少/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("正文引用台账中不存在的来源时退出 1", () => {
  const dir = example();
  write(dir, "outline.md", readOutline(dir).replace("[S1@", "[S9@"));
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

test("台账行列数非法时退出 1", () => {
  const dir = example();
  const broken = read(dir, "sources.md").replace(/\| S5 \|.*\n/, "| S5 | book | 教学讲义转述 |\n");
  write(dir, "sources.md", broken);
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /台账行/);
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
