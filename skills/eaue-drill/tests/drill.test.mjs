import assert from "node:assert/strict";
import { join } from "node:path";
import test from "node:test";
import { emptyState, scheduleItem, serializeState, addDays } from "../scripts/core.mjs";
import { example, run, exists, read } from "./helpers.mjs";

test("首次 good 间隔 1 天，due 为次日", () => {
  const state = emptyState();
  const item = scheduleItem(state, "Q1", "good", "2026-01-01");
  assert.equal(item.interval, 1);
  assert.equal(item.due, "2026-01-02");
  assert.equal(item.ease, 2.5);
  assert.equal(item.reviews, 1);
  assert.equal(item.lastGrade, "good");
});

test("后续 good 按 ease 递增，easy 乘 1.3，hard 微增，again 重置为 1 天", () => {
  const state = emptyState();

  // good → good：间隔 1 → round(1×2.5)=3，至少 +1。
  let item = scheduleItem(state, "Q1", "good", "2026-01-01");
  item = scheduleItem(state, "Q1", "good", item.due);
  assert.equal(item.interval, 3);
  assert.equal(item.ease, 2.5);
  assert.equal(item.due, "2026-01-05");

  // easy（首次）：interval 2，ease 2.65；再次 easy：interval round(2×2.8×1.3)。
  const easy = scheduleItem(state, "Q2", "easy", "2026-01-01");
  assert.equal(easy.interval, 2);
  assert.equal(easy.ease, 2.65);
  const easy2 = scheduleItem(state, "Q2", "easy", easy.due);
  assert.equal(easy2.ease, 2.8);
  assert.equal(easy2.interval, Math.max(2 + 1, Math.round(2 * 2.8 * 1.3)));

  // hard（首次）：interval 1；再次 hard：interval=max(2, ceil(1×1.2))=2。
  const hard = scheduleItem(state, "Q3", "hard", "2026-01-01");
  assert.equal(hard.interval, 1);
  assert.equal(hard.ease, 2.35);
  const hard2 = scheduleItem(state, "Q3", "hard", hard.due);
  assert.equal(hard2.ease, 2.2);
  assert.equal(hard2.interval, 2);

  // again：间隔重置为 1，ease 向下修正。
  const again = scheduleItem(state, "Q1", "again", "2026-01-05");
  assert.equal(again.interval, 1);
  assert.equal(again.ease, 2.3);
  assert.equal(again.due, "2026-01-06");
});

test("日期计算纯 UTC，跨月正确，不含时区偏移", () => {
  assert.equal(addDays("2026-01-01", 1), "2026-01-02");
  assert.equal(addDays("2026-01-31", 1), "2026-02-01");
  assert.equal(addDays("2026-12-31", 2), "2027-01-02");
});

test("同一状态同一日期同一评级，序列化结果字节一致", () => {
  const s1 = emptyState();
  const s2 = emptyState();
  scheduleItem(s1, "Q1", "good", "2026-01-01");
  scheduleItem(s2, "Q1", "good", "2026-01-01");
  assert.equal(serializeState(s1), serializeState(s2));
});

test("CLI 列出今日到期与积压，评级写入状态文件", () => {
  const dir = example();
  const compile = run("compile.mjs", [dir]);
  assert.equal(compile.status, 0, compile.stderr);

  const grade = run("drill.mjs", [dir, "--date", "2026-01-01", "--grade", "Q1:good"]);
  assert.equal(grade.status, 0, grade.stderr);
  assert.match(grade.stdout, /间隔 1 天/);
  assert.ok(exists(dir, "review-state.json"));

  const dueToday = run("drill.mjs", [dir, "--date", "2026-01-02"]);
  assert.equal(dueToday.status, 0);
  assert.match(dueToday.stdout, /今日到期（1）/);
  assert.match(dueToday.stdout, /Q1/);

  const backlog = run("drill.mjs", [dir, "--date", "2026-01-03"]);
  assert.equal(backlog.status, 0);
  assert.match(backlog.stdout, /积压（1）/);
  assert.match(backlog.stdout, /Q1/);
});

test("CLI 统计输出总量、到期、积压与评级分布", () => {
  const dir = example();
  run("compile.mjs", [dir]);
  run("drill.mjs", [dir, "--date", "2026-01-01", "--grade", "Q1:good"]);
  run("drill.mjs", [dir, "--date", "2026-01-01", "--grade", "Q2:again"]);
  const stats = run("drill.mjs", [dir, "--date", "2026-01-01", "--stats"]);
  assert.equal(stats.status, 0);
  assert.match(stats.stdout, /题目总数：2/);
  assert.match(stats.stdout, /已复习：2/);
  assert.match(stats.stdout, /again 1/);
  assert.match(stats.stdout, /good 1/);
});

test("CLI 用法与参数错误退出 2，--help 退出 0", () => {
  const help = run("drill.mjs", ["--help"]);
  assert.equal(help.status, 0);
  assert.match(help.stdout, /--grade/);

  const noDate = run("drill.mjs", [example()]);
  assert.equal(noDate.status, 2);
  assert.match(noDate.stderr, /--date/);

  const badGrade = run("drill.mjs", [example(), "--date", "2026-01-01", "--grade", "Q1:later"]);
  assert.equal(badGrade.status, 2);

  const unknownQid = run("drill.mjs", [example(), "--date", "2026-01-01", "--grade", "Q9:good"]);
  assert.equal(unknownQid.status, 2);
});
