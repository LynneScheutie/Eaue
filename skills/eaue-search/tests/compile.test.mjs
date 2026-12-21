import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { example, read, run, write } from "./helpers.mjs";

function assertNoDelivery(dir) {
  assert.equal(existsSync(join(dir, "交付")), false, "校验失败不得创建交付目录");
  assert.equal(existsSync(join(dir, "search.json")), false, "校验失败不得写 search.json");
}

test("示例任务端到端编译成功，交付文件与关键内容齐全", () => {
  const dir = example();
  const result = run("compile.mjs", [dir]);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.signal, null);

  const reportPath = join(dir, "交付", "类案检索报告.md");
  const jsonPath = join(dir, "search.json");
  assert.equal(existsSync(reportPath), true);
  assert.equal(existsSync(jsonPath), true);

  const report = read(dir, join("交付", "类案检索报告.md"));
  const payload = JSON.parse(readFileSync(jsonPath, "utf8"));

  assert.match(payload.meta.topic, /电商平台商标侵权/);
  assert.match(payload.meta.question, /帮助侵权/);
  assert.equal(payload.meta.scope.date, "2026-12-15");
  assert.equal(payload.results.length, 3);
  assert.equal(payload.runs.length, 3);
  assert.equal(payload.sources.length, 6);
  assert.equal(payload.warnings.length, 2);

  assert.match(report, /类案检索报告/);
  assert.match(report, /检索记录/);
  assert.match(report, /检索局限/);
  assert.match(report, /未核验来源提示/);
  assert.match(report, /S1｜statute/);
  assert.match(report, /S6｜case/);
  assert.ok(!report.includes("S6@"), "not_found 来源不得作为依据出现在结果引注中");
});

test("同一输入两次编译产物字节一致（确定性）", () => {
  const first = example();
  const second = example();
  const r1 = run("compile.mjs", [first]);
  const r2 = run("compile.mjs", [second]);
  assert.equal(r1.status, 0, r1.stderr);
  assert.equal(r2.status, 0, r2.stderr);

  const aReport = readFileSync(join(first, "交付", "类案检索报告.md"));
  const bReport = readFileSync(join(second, "交付", "类案检索报告.md"));
  const aJson = readFileSync(join(first, "search.json"));
  const bJson = readFileSync(join(second, "search.json"));
  assert.equal(aReport.equals(bReport), true, "报告两次编译字节一致");
  assert.equal(aJson.equals(bJson), true, "search.json 两次编译字节一致");
  assert.deepEqual(JSON.parse(aJson.toString()), JSON.parse(bJson.toString()));
});

test("结果引用不存在的检索运行号 R 时退出 1 且不落盘", () => {
  const dir = example();
  const report = read(dir, "report.md").replace("\\result{R1}{", "\\result{R9}{");
  write(dir, "report.md", report);

  const result = run("compile.mjs", [dir]);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /R9/);
  assertNoDelivery(dir);
});

test("引注 S 号悬空（台账中不存在）时退出 1 且不落盘", () => {
  const dir = example();
  const report = read(dir, "report.md").replace("[S4@裁判理由第三段]", "[S9@裁判理由第三段]");
  write(dir, "report.md", report);

  const result = run("compile.mjs", [dir]);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /S9/);
  assertNoDelivery(dir);
});

test("status=not_found 的来源被当类案引用时退出 1 且不落盘", () => {
  const dir = example();
  const report = read(dir, "report.md").replace(
    "{S4}[S4@裁判理由第三段]",
    "{S6}[S6@裁判理由第三段]",
  );
  write(dir, "report.md", report);

  const result = run("compile.mjs", [dir]);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /not_found/);
  assertNoDelivery(dir);
});

test("检索局限为空时退出 1 且不落盘", () => {
  const dir = example();
  const report = read(dir, "report.md").replace(/\\limits\{[^}]*\}/, "\\limits{}");
  write(dir, "report.md", report);

  const result = run("compile.mjs", [dir]);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /局限/);
  assertNoDelivery(dir);
});

test("必需章节缺失（无结论）时退出 1 且不落盘", () => {
  const dir = example();
  const report = read(dir, "report.md")
    .split("\n")
    .filter((line) => !line.startsWith("\\conclusion{"))
    .join("\n");
  write(dir, "report.md", report);

  const result = run("compile.mjs", [dir]);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /conclusion/);
  assertNoDelivery(dir);
});

test("台账 kind 枚举非法时退出 1 且不落盘", () => {
  const dir = example();
  const sources = read(dir, "sources.md").replace("| S1 | statute |", "| S1 | norm |");
  write(dir, "sources.md", sources);

  const result = run("compile.mjs", [dir]);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /kind/);
  assertNoDelivery(dir);
});

test("CLI：无参数或路径不存在退出 2，--help 退出 0", () => {
  const noArg = run("compile.mjs", []);
  assert.equal(noArg.status, 2);
  assert.match(noArg.stderr, /用法/);

  const missing = run("compile.mjs", ["/definitely/not/a/directory/eaue-search-test"]);
  assert.equal(missing.status, 2);
  assert.match(missing.stderr, /不存在/);

  const help = run("compile.mjs", ["--help"]);
  assert.equal(help.status, 0);
  assert.match(help.stdout, /用法/);
  assert.match(help.stdout, /类案检索报告/);
});
