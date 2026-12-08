import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { compileTask, sourceNote } from "../scripts/core.mjs";
import { example, run, write } from "./helpers.mjs";

test("示例任务编译通过，字数、时长与注释一致", () => {
  const result = compileTask(example());
  assert.equal(result.stats.chars, 725);
  assert.equal(result.stats.minutes, 3.3);
  assert.equal(result.citations.length, 2);
  assert.match(sourceNote(result.citations[0].source, result.citations[0].locator), /学术表达与口头汇报/u);
  assert.match(sourceNote(result.citations[0].source, result.citations[0].locator), /第 12 段/u);
  assert.deepEqual(result.warnings, []);
});

test("台账未通过核验时阻止编译", () => {
  const dir = example();
  const sources = readFileSync(join(dir, "sources.md"), "utf8").replace("核验：pass 2026-12-07 讲义原文逐段比对", "核验：pending");
  write(dir, "sources.md", sources);
  assert.throws(() => compileTask(dir), /尚未通过核验/u);
});

test("正文引用不存在的来源时报错", () => {
  const dir = example();
  const text = readFileSync(join(dir, "article.txt"), "utf8").replace("[S2@00:18:40]", "[S9@第 3 页]");
  write(dir, "article.txt", text);
  assert.throws(() => compileTask(dir), /sources\.md 中不存在/u);
});

test("与目标字数偏差超过 10% 给出警告", () => {
  const dir = example();
  const job = JSON.parse(readFileSync(join(dir, "job.json"), "utf8"));
  job.words = 1200;
  job.minutes = 5;
  write(dir, "job.json", JSON.stringify(job));
  const warnings = compileTask(dir).warnings.join("\n");
  assert.match(warnings, /偏差超过 10%/u);
  assert.match(warnings, /偏差超过 15%/u);
});

test("CLI 写出 article.json 并编号注释", () => {
  const dir = example();
  const result = run("compile.mjs", [dir]);
  assert.equal(result.status, 0, result.stderr);
  const compiled = JSON.parse(readFileSync(join(dir, "article.json"), "utf8"));
  assert.equal(compiled.citations[0].n, 1);
  assert.equal(compiled.citations[1].n, 2);
  assert.equal(compiled.sections.length, 4);
});