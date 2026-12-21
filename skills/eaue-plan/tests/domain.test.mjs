import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import {
  PlanError,
  addDays,
  buildSchedule,
  diffDays,
  minutesFor,
  parseDateKey,
  parsePlan,
  priorityScore,
  weekdayKey,
} from "../scripts/lib.mjs";
import { SKILL_ROOT } from "./helpers.mjs";

function examplePlan() {
  const text = readFileSync(join(SKILL_ROOT, "examples", "task", "plan.md"), "utf8");
  return parsePlan(text, "2026-12-21");
}

test("日期加法、差值与合法性校验", () => {
  assert.equal(addDays("2026-12-21", 1), "2026-12-22");
  assert.equal(addDays("2026-12-21", 7), "2026-12-28");
  assert.equal(diffDays("2026-12-21", "2027-01-08"), 18);
  assert.equal(weekdayKey("2026-12-21"), "周一");

  assert.throws(() => parseDateKey("2026-13-01"), PlanError);
  assert.throws(() => parseDateKey("2026-02-30"), PlanError);
  assert.throws(() => parseDateKey("2026/12/21"), PlanError);
});

test("难度时长映射与基础轮优先级", () => {
  assert.deepEqual([1, 2, 3, 4, 5].map(minutesFor), [25, 40, 55, 70, 90]);
  // 自评低、难度高优先：自评 1 难度 5 得分 55，自评 5 难度 1 得分 11。
  assert.equal(priorityScore({ selfRating: 1, difficulty: 5 }), 55);
  assert.equal(priorityScore({ selfRating: 5, difficulty: 1 }), 11);
  assert.ok(priorityScore({ selfRating: 1, difficulty: 5 }) > priorityScore({ selfRating: 2, difficulty: 3 }));
});

test("排程结构：三轮划分、任务计数与每日容量", () => {
  const plan = examplePlan();
  const schedule = buildSchedule(plan);

  assert.equal(schedule.stats.scheduledDays, 16);
  assert.equal(schedule.stats.rounds.base.length, 8);
  assert.equal(schedule.stats.rounds.strengthen.length, 4);
  assert.equal(schedule.stats.rounds.sprint.length, 4);
  assert.equal(schedule.reviewPoints.length, 33);

  const learn = schedule.days.flatMap((d) => d.tasks).filter((t) => t.type === "learn");
  assert.equal(learn.length, 11);
  assert.equal(learn[0].chapter, "票据权利与抗辩");

  for (const day of schedule.days) {
    const minutes = day.tasks.reduce((s, t) => s + t.minutes, 0);
    assert.ok(minutes <= plan.daily);
    if (day.buffer) assert.equal(day.tasks.length, 0);
  }

  // 所有任务日期落在计划区间，机动日不排任务。
  for (const day of schedule.days) {
    assert.ok(day.date >= plan.today);
    assert.ok(day.date < plan.examDate);
  }
});

test("剩余天数过少时降级：强化轮不单列", () => {
  const text = [
    "\\exam{民法}{2027-01-02}",
    "\\today{2026-12-29}",
    "\\daily{120}",
    "\\topic{民法}{物权变动}{4}{2}",
    "\\topic{民法}{合同解除}{3}{3}",
  ].join("\n");
  const plan = parsePlan(text, "2026-12-29");
  const schedule = buildSchedule(plan);
  assert.ok(schedule.stats.scheduledDays <= 5);
  assert.equal(schedule.stats.rounds.strengthen.length, 0);
  for (const day of schedule.days) {
    const minutes = day.tasks.reduce((s, t) => s + t.minutes, 0);
    assert.ok(minutes <= plan.daily);
  }
});
