import assert from "node:assert/strict";
import { join } from "node:path";
import test from "node:test";
import { normalizeText, diffPosition } from "../scripts/core.mjs";
import { example, existsSync, read, run, temp, write } from "./helpers.mjs";

test("示例任务端到端编译成功，交付文件齐全且内容正确", () => {
  const dir = example();
  const res = run("compile.mjs", [dir]);
  assert.equal(res.status, 0, res.stderr);

  assert.ok(existsSync(join(dir, "交付", "法条精读.md")));
  assert.ok(existsSync(join(dir, "交付", "卡片.tsv")));
  assert.ok(existsSync(join(dir, "statute.json")));

  const md = read(dir, join("交付", "法条精读.md"));
  assert.match(md, /条文原文/);
  assert.match(md, /构成要件/);
  assert.match(md, /法律效果/);
  assert.match(md, /学习卡片/);
  assert.match(md, /unverified/);

  const tsv = read(dir, join("交付", "卡片.tsv")).trim().split("\n");
  assert.equal(tsv[0], "#separator:tab");
  assert.equal(tsv[1], "#html:false");
  assert.equal(tsv[2], "#columns:Front\tBack\tTags");
  assert.equal(tsv.length, 3 + 5);
  for (const row of tsv.slice(3)) {
    assert.equal(row.split("\t").length, 3);
  }

  const json = JSON.parse(read(dir, "statute.json"));
  assert.equal(json.law, "中华人民共和国商标法");
  assert.equal(json.article, "第五十七条");
  assert.equal(json.elements.length, 4);
  assert.equal(json.cards.length, 5);
  assert.equal(json.warnings.length, 2);
});

test("归一化：全半角标点、空白与换行差异视为一致，真实差异可定位", () => {
  assert.equal(
    normalizeText("（一） 未经许可\n在同一种商品"),
    normalizeText("(一)未经许可在同一种商品"),
  );
  assert.equal(diffPosition("（一） 未经许可\n在同一种商品", "(一)未经许可在同一种商品"), null);
  assert.equal(normalizeText("  第五十七条  "), "第五十七条");

  const diff = diffPosition("相同商品上使用相同商标", "相同商标上使用相同商标");
  assert.notEqual(diff, null);
  assert.equal(diff.index, 3);
  assert.match(diff.aContext, /相同商品/);
  assert.match(diff.bContext, /相同商标/);

  const realDiff = diffPosition("均属侵犯注册商标专用权", "均属侵害注册商标专用权");
  assert.notEqual(realDiff, null);
  assert.equal(realDiff.index, 3);
});

test("归一化容差：statute.txt 改用半角标点与多余空白仍可通过", () => {
  const dir = example();
  const statute = read(dir, "statute.txt")
    .replace(/（/g, "(")
    .replace(/）/g, ")")
    .replace(/：/g, ":")
    .replace(/；/g, ";")
    .replace(/\n/g, "  \n  ");
  write(dir, "statute.txt", statute);
  const res = run("compile.mjs", [dir]);
  assert.equal(res.status, 0, res.stderr);
  assert.ok(existsSync(join(dir, "交付", "法条精读.md")));
});

test("条文逐字不一致时退出 1，且不写任何交付文件", () => {
  const dir = example();
  const statute = read(dir, "statute.txt").replace("均属侵犯", "均属侵害");
  write(dir, "statute.txt", statute);

  const res = run("compile.mjs", [dir]);
  assert.equal(res.status, 1);
  assert.match(res.stderr, /不一致/);
  assert.match(res.stderr, /首个差异/);
  assert.ok(!existsSync(join(dir, "交付")));
  assert.ok(!existsSync(join(dir, "statute.json")));
});

test("article 与 statute.txt 条号不一致时退出 1 且不落盘", () => {
  const dir = example();
  const notes = read(dir, "notes.md").replace("\\article{第五十七条}", "\\article{第五十八条}");
  write(dir, "notes.md", notes);

  const res = run("compile.mjs", [dir]);
  assert.equal(res.status, 1);
  assert.match(res.stderr, /条号/);
  assert.ok(!existsSync(join(dir, "交付")));
  assert.ok(!existsSync(join(dir, "statute.json")));
});

test("构成要件不足两个时退出 1 且不落盘", () => {
  const dir = example();
  const re = /\\element\{[^{}]*\}\{[^{}]*\}\{[^{}]*\}\n?/g;
  const matches = [...read(dir, "notes.md").matchAll(re)];
  let notes = read(dir, "notes.md");
  for (const m of matches.slice(1)) notes = notes.replace(m[0], "");
  write(dir, "notes.md", notes);

  const res = run("compile.mjs", [dir]);
  assert.equal(res.status, 1);
  assert.match(res.stderr, /要件/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("学习卡片不足四张时退出 1 且不落盘", () => {
  const dir = example();
  const re = /\\card\{[^{}]*\}\{[^{}]*\}\n?/g;
  const matches = [...read(dir, "notes.md").matchAll(re)];
  let notes = read(dir, "notes.md");
  for (const m of matches.slice(3)) notes = notes.replace(m[0], "");
  write(dir, "notes.md", notes);

  const res = run("compile.mjs", [dir]);
  assert.equal(res.status, 1);
  assert.match(res.stderr, /卡片/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("悬空依据标记（台账不存在）时退出 1", () => {
  const dir = example();
  const notes = read(dir, "notes.md").replace("[S1@第四十八条]", "[S9@第四十八条]");
  write(dir, "notes.md", notes);

  const res = run("compile.mjs", [dir]);
  assert.equal(res.status, 1);
  assert.match(res.stderr, /S9/);
  assert.match(res.stderr, /不存在/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("not_found 来源被引用时退出 1", () => {
  const dir = example();
  const sources = read(dir, "sources.md").replace(
    "| S2 | judicial_interpretation |",
    "| S2 | judicial_interpretation |",
  ).replace("unverified | 仅据目录印象", "not_found | 未检索到");
  write(dir, "sources.md", sources);

  const res = run("compile.mjs", [dir]);
  assert.equal(res.status, 1);
  assert.match(res.stderr, /not_found/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("两次编译产物字节一致（确定性）", () => {
  const dirA = example();
  const dirB = example();
  const resA = run("compile.mjs", [dirA]);
  const resB = run("compile.mjs", [dirB]);
  assert.equal(resA.status, 0, resA.stderr);
  assert.equal(resB.status, 0, resB.stderr);

  for (const name of [join("交付", "法条精读.md"), join("交付", "卡片.tsv"), "statute.json"]) {
    assert.equal(read(dirA, name), read(dirB, name));
  }
});

test("CLI 用法与退出码：--help 退出 0，缺参与路径错误退出 2", () => {
  const help = run("compile.mjs", ["--help"]);
  assert.equal(help.status, 0);
  assert.match(help.stdout, /用法/);

  const missing = run("compile.mjs", []);
  assert.equal(missing.status, 2);

  const badDir = run("compile.mjs", [join(temp(), "no-such-dir")]);
  assert.equal(badDir.status, 2);
});
