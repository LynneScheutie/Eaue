import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import {
  computeProgress,
  parseProgress,
} from "../scripts/lib.mjs";
import { makeTaskDir, readJson, readText, runCli } from "./helpers.mjs";

function planFromSchedule(dir) {
  const s = readJson(dir, "plan.json");
  return {
    today: s.meta.today,
    examDate: s.meta.examDate,
    exams: s.meta.exams,
    daily: s.meta.daily,
    topics: s.topics,
    days: s.days,
  };
}

test("进度追加：done/partial/missed 统计、连续天数与落后建议正确", () => {
  const dir = makeTaskDir();
  const setup = runCli("schedule.mjs", dir, ["--today", "2026-12-21"]);
  assert.equal(setup.status, 0, setup.stderr);

  const records = [
    ["--date", "2026-12-22", "--topic", "票据权利与抗辩", "--status", "done", "--minutes", "90"],
    ["--date", "2026-12-22", "--topic", "管辖制度", "--status", "partial", "--minutes", "40"],
    ["--date", "2026-12-23", "--topic", "民事法律行为", "--status", "missed"],
  ];
  for (const args of records) {
    const res = runCli("progress.mjs", dir, args);
    assert.equal(res.status, 0, res.stderr);
  }

  const plan = planFromSchedule(dir);
  const saved = parseProgress(readText(dir, "progress.jsonl"));
  assert.equal(saved.length, 3);

  const report = computeProgress(plan, saved);
  assert.equal(report.total, 3);
  assert.equal(report.counts.done, 1);
  assert.equal(report.counts.partial, 1);
  assert.equal(report.counts.missed, 1);
  assert.equal(report.completionRate, 33.3);
  assert.equal(report.streak, 2);

  const behindChapters = report.behind.map((b) => b.chapter);
  assert.ok(behindChapters.includes("民事法律行为"));
  assert.ok(behindChapters.includes("管辖制度"));
  assert.ok(!behindChapters.includes("票据权利与抗辩"));

  const missed = report.behind.find((b) => b.chapter === "民事法律行为");
  assert.equal(missed.latest, "missed");
  assert.equal(missed.nextDate, "2026-12-22");

  const md = readText(dir, "交付/进度追踪.md");
  assert.match(md, /完成率/);
  assert.match(md, /连续打卡/);
  assert.match(md, /落后任务/);
});

test("非法 topic、日期、状态与分钟数退出 1 且不写 progress.jsonl", () => {
  const cases = [
    ["--date", "2026-12-22", "--topic", "不存在章节", "--status", "done"],
    ["--date", "2027-01-20", "--topic", "票据权利与抗辩", "--status", "done"],
    ["--date", "2026-12-22", "--topic", "票据权利与抗辩", "--status", "finish"],
    ["--date", "2026-12-22", "--topic", "票据权利与抗辩", "--status", "done", "--minutes", "-5"],
  ];

  for (const args of cases) {
    const dir = makeTaskDir();
    const setup = runCli("schedule.mjs", dir, ["--today", "2026-12-21"]);
    assert.equal(setup.status, 0, setup.stderr);
    const res = runCli("progress.mjs", dir, args);
    assert.equal(res.status, 1, `参数 ${args.join(" ")} 应退出 1`);
    assert.ok(!existsSync(join(dir, "progress.jsonl")), "非法记录不得落盘");
  }
});

test("--report 只刷新追踪表，不追加记录", () => {
  const dir = makeTaskDir();
  const setup = runCli("schedule.mjs", dir, ["--today", "2026-12-21"]);
  assert.equal(setup.status, 0, setup.stderr);
  const res = runCli("progress.mjs", dir, ["--report"]);
  assert.equal(res.status, 0, res.stderr);
  assert.ok(!existsSync(join(dir, "progress.jsonl")));
  const md = readText(dir, "交付/进度追踪.md");
  assert.match(md, /记录总数：0/);
  assert.match(md, /完成率/);
});

test("确定性：同一输入两次运行，计划与追踪产物字节一致", () => {
  const dirA = makeTaskDir();
  const dirB = makeTaskDir();
  for (const dir of [dirA, dirB]) {
    const res = runCli("schedule.mjs", dir, ["--today", "2026-12-21"]);
    assert.equal(res.status, 0, res.stderr);
  }
  assert.equal(readText(dirA, "交付/复习计划.md"), readText(dirB, "交付/复习计划.md"));
  assert.equal(readText(dirA, "plan.json"), readText(dirB, "plan.json"));

  const record = ["--date", "2026-12-22", "--topic", "票据权利与抗辩", "--status", "done", "--minutes", "90"];
  for (const dir of [dirA, dirB]) {
    const res = runCli("progress.mjs", dir, record);
    assert.equal(res.status, 0, res.stderr);
  }
  assert.equal(readText(dirA, "交付/进度追踪.md"), readText(dirB, "交付/进度追踪.md"));
  assert.equal(readText(dirA, "progress.jsonl"), readText(dirB, "progress.jsonl"));
});
