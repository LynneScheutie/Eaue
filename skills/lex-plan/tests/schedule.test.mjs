import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { makeTaskDir, readJson, readText, runCli, writePlan } from "./helpers.mjs";

test("示例排程成功：产物齐全、容量合规、日期不越界", () => {
  const dir = makeTaskDir();
  const res = runCli("schedule.mjs", dir, ["--today", "2026-12-21"]);
  assert.equal(res.status, 0, res.stderr);

  const schedule = readJson(dir, "plan.json");
  assert.equal(schedule.meta.today, "2026-12-21");
  assert.equal(schedule.meta.examDate, "2027-01-08");
  assert.equal(schedule.meta.daily, 180);
  assert.equal(schedule.topics.length, 11);

  // 每日分钟不超过 daily；任务不排到 today 之前或 exam 之后。
  for (const day of schedule.days) {
    const minutes = day.tasks.reduce((s, t) => s + t.minutes, 0);
    assert.ok(minutes <= schedule.meta.daily, `${day.date} 超容量`);
    assert.ok(day.date >= schedule.meta.today, `${day.date} 早于 today`);
    assert.ok(day.date < schedule.meta.examDate, `${day.date} 晚于考试`);
  }

  // 机动日（exam 前一天）不排固定任务。
  const buffer = schedule.days.find((d) => d.buffer);
  assert.ok(buffer, "应存在机动日");
  assert.equal(buffer.date, "2027-01-07");
  assert.equal(buffer.tasks.length, 0);

  // 回访点全部落在计划区间内。
  for (const rp of schedule.reviewPoints) {
    assert.ok(rp.date > schedule.meta.today);
    assert.ok(rp.date < schedule.meta.examDate);
    assert.ok([1, 3, 7].includes(rp.interval));
  }

  const md = readText(dir, "交付/复习计划.md");
  assert.match(md, /倒计时/);
  assert.match(md, /周历表/);
  assert.match(md, /回访点/);
  assert.match(md, /基础轮/);
  assert.match(md, /强化轮/);
  assert.match(md, /冲刺轮/);
});

test("compile.mjs 总入口等价于 schedule.mjs", () => {
  const dir = makeTaskDir();
  const res = runCli("compile.mjs", dir, ["--today", "2026-12-21"]);
  assert.equal(res.status, 0, res.stderr);
  assert.ok(existsSync(join(dir, "plan.json")));
  const schedule = readJson(dir, "plan.json");
  assert.equal(schedule.meta.examDate, "2027-01-08");
});

test("--today 晚于考试日期时退出 1 且不落盘", () => {
  const dir = makeTaskDir();
  const res = runCli("schedule.mjs", dir, ["--today", "2027-01-09"]);
  assert.equal(res.status, 1);
  assert.match(res.stderr, /晚于最早考试日期/);
  assert.ok(!existsSync(join(dir, "交付")));
  assert.ok(!existsSync(join(dir, "plan.json")));
});

test("缺少考试日期、章节清单或格式非法时退出 1 且不落盘", () => {
  const base = readText(makeTaskDir(), "plan.md");
  const cases = [
    {
      name: "缺少 exam",
      text: base.split("\n").filter((l) => !l.startsWith("\\exam")).join("\n"),
      args: ["--today", "2026-12-21"],
    },
    {
      name: "缺少 topic",
      text: base.split("\n").filter((l) => !l.startsWith("\\topic")).join("\n"),
      args: ["--today", "2026-12-21"],
    },
    {
      name: "日期非法",
      text: base.replace("\\today{2026-12-21}", "\\today{2026-13-40}"),
      args: [],
    },
    {
      name: "难度越界",
      text: base.replace("\\topic{商法}{票据权利与抗辩}{5}{1}", "\\topic{商法}{票据权利与抗辩}{6}{1}"),
      args: ["--today", "2026-12-21"],
    },
    {
      name: "自评越界",
      text: base.replace("\\topic{民事诉讼法}{一审程序与判决}{3}{4}", "\\topic{民事诉讼法}{一审程序与判决}{3}{0}"),
      args: ["--today", "2026-12-21"],
    },
  ];

  for (const c of cases) {
    const dir = makeTaskDir();
    writePlan(dir, c.text);
    const res = runCli("schedule.mjs", dir, c.args);
    assert.equal(res.status, 1, `${c.name} 应退出 1`);
    assert.ok(!existsSync(join(dir, "交付")), `${c.name} 不得创建交付目录`);
    assert.ok(!existsSync(join(dir, "plan.json")), `${c.name} 不得写 plan.json`);
  }
});
