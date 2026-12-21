import assert from "node:assert/strict";
import { join } from "node:path";
import test from "node:test";
import { checkCitationFormat, compileTask, renderTsv } from "../scripts/core.mjs";
import { example, existsSync, read, run, temp, write } from "./helpers.mjs";

test("示例任务端到端编译成功，交付文件齐全且内容正确", () => {
  const dir = example();
  const res = run("compile.mjs", [dir]);
  assert.equal(res.status, 0, res.stderr);

  assert.ok(existsSync(join(dir, "交付", "case-brief.md")));
  assert.ok(existsSync(join(dir, "交付", "术语卡.tsv")));
  assert.ok(existsSync(join(dir, "brief.json")));

  const md = read(dir, join("交付", "case-brief.md"));
  assert.match(md, /争点 Issue/);
  assert.match(md, /规则 Rule/);
  assert.match(md, /裁判结论 Holding/);
  assert.match(md, /推理 Reasoning/);
  assert.match(md, /术语表 Glossary/);
  assert.match(md, /比较法观察 Comparative Note/);
  assert.match(md, /unverified/);

  const tsv = read(dir, join("交付", "术语卡.tsv")).trim().split("\n");
  assert.equal(tsv[0], "#separator:tab");
  assert.equal(tsv[1], "#html:false");
  assert.equal(tsv[2], "#columns:Front\tBack\tTags");
  assert.equal(tsv.length, 3 + 7 + 4);
  for (const row of tsv.slice(3)) {
    assert.equal(row.split("\t").length, 3);
  }

  const json = JSON.parse(read(dir, "brief.json"));
  assert.equal(json.case, "Donoghue v Stevenson");
  assert.equal(json.citation, "[1932] AC 562");
  assert.equal(json.year, "1932");
  assert.equal(json.steps.length, 4);
  assert.equal(json.vocab.length, 7);
  assert.equal(json.cards.length, 4);
  assert.equal(json.citations.length, 5);
  assert.equal(json.warnings.length, 2);
});

test("引证格式检查：合法英美引证通过，空值、缺年份、缺出处报错", () => {
  assert.equal(checkCitationFormat("[1932] AC 562"), true);
  assert.equal(checkCitationFormat("248 N.Y. 339 (1928)"), true);
  assert.equal(checkCitationFormat("(1854) 9 Exch 341"), true);

  assert.throws(() => checkCitationFormat(""), /引证/);
  assert.throws(() => checkCitationFormat("英国上议院判决"), /年份/);
  assert.throws(() => checkCitationFormat("1932"), /出处/);
});

test("TSV 渲染：表头三列，术语卡与补充卡片逐行三列", () => {
  const dir = example();
  const result = compileTask(dir);
  const tsv = renderTsv(result).trim().split("\n");
  assert.equal(tsv[0], "#separator:tab");
  assert.equal(tsv[2], "#columns:Front\tBack\tTags");
  assert.equal(tsv.length, 3 + result.vocab.length + result.cards.length);
  for (const row of tsv.slice(3)) {
    const cols = row.split("\t");
    assert.equal(cols.length, 3);
    assert.ok(cols[0].length > 0);
    assert.ok(cols[1].length > 0);
  }
});

test("两次编译产物字节一致（确定性）", () => {
  const dirA = example();
  const dirB = example();
  const resA = run("compile.mjs", [dirA]);
  const resB = run("compile.mjs", [dirB]);
  assert.equal(resA.status, 0, resA.stderr);
  assert.equal(resB.status, 0, resB.stderr);

  for (const name of [
    join("交付", "case-brief.md"),
    join("交付", "术语卡.tsv"),
    "brief.json",
  ]) {
    assert.equal(read(dirA, name), read(dirB, name));
  }
});

test("IRAC 字段缺失（holding）时退出 1，且不写任何交付文件", () => {
  const dir = example();
  const notes = read(dir, "notes.md").replace(/\\holding\{[^{}]*\}\n?/, "");
  write(dir, "notes.md", notes);

  const res = run("compile.mjs", [dir]);
  assert.equal(res.status, 1);
  assert.match(res.stderr, /holding/);
  assert.ok(!existsSync(join(dir, "交付")));
  assert.ok(!existsSync(join(dir, "brief.json")));
});

test("推理步骤编号不连续时退出 1 且不落盘", () => {
  const dir = example();
  const notes = read(dir, "notes.md").replace("\\step{R2}", "\\step{R3}");
  write(dir, "notes.md", notes);

  const res = run("compile.mjs", [dir]);
  assert.equal(res.status, 1);
  assert.match(res.stderr, /连续/);
  assert.ok(!existsSync(join(dir, "交付")));
  assert.ok(!existsSync(join(dir, "brief.json")));
});

test("术语不足 5 条时退出 1 且不落盘", () => {
  const dir = example();
  const re = /\\vocab\{[^{}]*\}\{[^{}]*\}\{[^{}]*\}\n?/g;
  const matches = [...read(dir, "notes.md").matchAll(re)];
  let notes = read(dir, "notes.md");
  for (const m of matches.slice(0, 3)) notes = notes.replace(m[0], "");
  write(dir, "notes.md", notes);

  const res = run("compile.mjs", [dir]);
  assert.equal(res.status, 1);
  assert.match(res.stderr, /术语/);
  assert.ok(!existsSync(join(dir, "交付")));
  assert.ok(!existsSync(join(dir, "brief.json")));
});

test("引证为空或格式非法时退出 1 且不落盘", () => {
  const dirEmpty = example();
  write(
    dirEmpty,
    "notes.md",
    read(dirEmpty, "notes.md").replace("\\citation{[1932] AC 562}", "\\citation{}"),
  );
  const resEmpty = run("compile.mjs", [dirEmpty]);
  assert.equal(resEmpty.status, 1);
  assert.match(resEmpty.stderr, /citation/);
  assert.ok(!existsSync(join(dirEmpty, "交付")));

  const dirBad = example();
  write(
    dirBad,
    "notes.md",
    read(dirBad, "notes.md").replace("\\citation{[1932] AC 562}", "\\citation{英国上议院判决}"),
  );
  const resBad = run("compile.mjs", [dirBad]);
  assert.equal(resBad.status, 1);
  assert.match(resBad.stderr, /年份/);
  assert.ok(!existsSync(join(dirBad, "交付")));
});

test("悬空依据标记（台账不存在）时退出 1 且不落盘", () => {
  const dir = example();
  const notes = read(dir, "notes.md").replace("[S1@562]", "[S9@562]");
  write(dir, "notes.md", notes);

  const res = run("compile.mjs", [dir]);
  assert.equal(res.status, 1);
  assert.match(res.stderr, /S9/);
  assert.match(res.stderr, /不存在/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("not_found 来源被引用时退出 1 且不落盘", () => {
  const dir = example();
  const sources = read(dir, "sources.md").replace(
    /(\| S1 \| case \|.*?\| )unverified( \|)/,
    "$1not_found$2",
  );
  write(dir, "sources.md", sources);

  const res = run("compile.mjs", [dir]);
  assert.equal(res.status, 1);
  assert.match(res.stderr, /not_found/);
  assert.ok(!existsSync(join(dir, "交付")));
  assert.ok(!existsSync(join(dir, "brief.json")));
});

test("卡片单元格含 Tab 时退出 1 且不落盘", () => {
  const dir = example();
  const notes = read(dir, "notes.md") + "\n\\card{问\t答}{背面答案}\n";
  write(dir, "notes.md", notes);

  const res = run("compile.mjs", [dir]);
  assert.equal(res.status, 1);
  assert.match(res.stderr, /Tab/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("CLI 用法与退出码：--help 退出 0，缺参与路径错误退出 2", () => {
  const help = run("compile.mjs", ["--help"]);
  assert.equal(help.status, 0);
  assert.match(help.stdout, /用法/);

  const missing = run("compile.mjs", []);
  assert.equal(missing.status, 2);

  const badDir = run("compile.mjs", [join(temp(), "no-such-dir")]);
  assert.equal(badDir.status, 2);
  assert.match(badDir.stderr, /任务目录不存在/);
});
