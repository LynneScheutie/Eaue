import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CareerError,
  checkReferences,
  diffDays,
  parseDateKey,
  parseLedger,
  parseProfile,
  splitStar,
  validateProfile,
} from "../scripts/core.mjs";
import { BASE_PROFILE } from "./helpers.mjs";

test("日期差计算与合法性校验", () => {
  assert.equal(diffDays("2026-12-21", "2026-12-21"), 0);
  assert.equal(diffDays("2026-12-21", "2027-01-10"), 20);
  assert.equal(diffDays("2026-12-21", "2027-09-25"), 278);
  assert.equal(typeof parseDateKey("2026-12-21"), "number");

  assert.throws(() => parseDateKey("2027/01/10"), CareerError);
  assert.throws(() => parseDateKey("2026-02-30"), CareerError);
  assert.throws(() => parseDateKey("2026-13-01"), CareerError);
});

test("STAR 四段切分与去空白", () => {
  const parts = splitStar(" 情境 \\| 任务 \\| 行动 \\| 结果 ");
  assert.deepEqual(parts, ["情境", "任务", "行动", "结果"]);
  assert.equal(splitStar("只有一段").length, 1);
  assert.deepEqual(splitStar(""), [""]);
});

test("parseProfile 解析基础字段与节点", () => {
  const profile = parseProfile(BASE_PROFILE);
  assert.equal(profile.today, "2026-12-21");
  assert.equal(profile.grade, "大二");
  assert.equal(profile.school, "某大学法学院");
  assert.equal(profile.goal, "红圈所知产实习 + 保研");
  assert.equal(profile.deadlines.length, 1);
  assert.equal(profile.strengths[0].star.length, 4);
  assert.equal(profile.milestones.length, 3);
  assert.equal(profile.channels.length, 2);
  assert.equal(profile.risks.length, 1);
  assert.equal(profile.deadlines[0].expired, false);
});

test("validateProfile 汇总必填与数量错误", () => {
  const profile = parseProfile(BASE_PROFILE);
  const good = validateProfile(profile);
  assert.equal(good.errors.length, 0);

  const missingGoal = { ...profile, goal: "" };
  const bad = validateProfile(missingGoal);
  assert.ok(bad.errors.some((e) => e.includes("goal")));

  const noGap = { ...profile, gaps: [] };
  assert.ok(validateProfile(noGap).errors.some((e) => e.includes("gap")));

  const oneChannel = { ...profile, channels: profile.channels.slice(0, 1) };
  assert.ok(validateProfile(oneChannel).errors.some((e) => e.includes("channel")));
});

test("里程碑日期在 today 之后且升序", () => {
  const profile = parseProfile(BASE_PROFILE);
  assert.ok(profile.milestones.every((m) => m.afterToday));

  const reversed = {
    ...profile,
    milestones: [profile.milestones[2], profile.milestones[1], profile.milestones[0]],
  };
  const res = validateProfile(reversed);
  assert.ok(res.errors.some((e) => e.includes("升序")));

  const past = {
    ...profile,
    milestones: [
      { ...profile.milestones[0], date: "2026-12-21" },
      profile.milestones[1],
      profile.milestones[2],
    ],
  };
  assert.ok(validateProfile(past).errors.some((e) => e.includes("晚于基准日期")));
});

test("台账解析：列数、枚举与定位校验", () => {
  const ledger = parseLedger([
    "## 来源",
    "",
    "| id | kind | title | creator | date | container | locator | url | status | note |",
    "|---|---|---|---|---|---|---|---|---|---|",
    "| S1 | web | 示例通知 | 某院 | 2026-09-01 | 公告 | 第三条 |  | verified | 示例 |",
  ].join("\n"));
  assert.equal(ledger.errors.length, 0);
  assert.equal(ledger.sources.get("S1").status, "verified");

  const badKind = parseLedger([
    "| id | kind | title | creator | date | container | locator | url | status | note |",
    "|---|---|---|---|---|---|---|---|---|---|",
    "| S1 | nope | 示例 | 某院 | 2026-09-01 | 公告 | 第三条 |  | verified | 非法类型 |",
  ].join("\n"));
  assert.ok(badKind.errors.some((e) => e.includes("来源类型非法")));

  const noLocator = parseLedger([
    "| id | kind | title | creator | date | container | locator | url | status | note |",
    "|---|---|---|---|---|---|---|---|---|---|",
    "| S1 | web | 示例 | 某院 | 2026-09-01 | 公告 |  |  | verified | 定位为空 |",
  ].join("\n"));
  assert.ok(noLocator.errors.some((e) => e.includes("定位为空")));
});

test("依据标记校验：悬空报错、not_found 报错、unverified 警告", () => {
  const ledger = parseLedger([
    "| id | kind | title | creator | date | container | locator | url | status | note |",
    "|---|---|---|---|---|---|---|---|---|---|",
    "| S1 | web | 已核验通知 | 某院 | 2026-09-01 | 公告 | 第一条 |  | verified | 示例 |",
    "| S2 | web | 未核验线索 | 某院 | 2026-09-01 | 公告 | 第二条 |  | unverified | 待复核 |",
    "| S3 | web | 未检索到 | 某院 | 2026-09-01 | 公告 | 第三条 |  | not_found | 找不到 |",
  ].join("\n"));

  const dangling = checkReferences("见 [S9@某通知]", ledger);
  assert.ok(dangling.errors.some((e) => e.includes("S9")));

  const ok = checkReferences("依据 [S1@第一条] 与 [S2@第二条]", ledger);
  assert.equal(ok.errors.length, 0);
  assert.deepEqual(ok.unverified, ["S2"]);

  const forbidden = checkReferences("引用 [S3@第三条]", ledger);
  assert.ok(forbidden.errors.some((e) => e.includes("not_found")));

  const emptyLocator = checkReferences("引用 [S1@]", ledger);
  assert.ok(emptyLocator.errors.some((e) => e.includes("定位标记为空")));
});
