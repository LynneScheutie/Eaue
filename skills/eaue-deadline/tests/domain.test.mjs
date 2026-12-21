import assert from "node:assert/strict";
import test from "node:test";
import {
  addDays,
  addMonths,
  addYears,
  computeDue,
  daysBetween,
  parsePeriod,
  parseDate,
  isValidDate,
  toDateStr,
  CalcError,
} from "../scripts/calc.mjs";

const HOLIDAYS = new Set(["2026-12-25", "2027-01-01"]);

test("自然日：起算日 + N 天，开始当日不计入", () => {
  const r = computeDue({
    startDate: "2026-12-20",
    period: "15日",
    type: "自然日",
    extend: "是",
    holidaySet: HOLIDAYS,
  });
  assert.equal(r.due, "2027-01-04");
  assert.equal(r.rawDue, "2027-01-04");

  // 1 日期间：到期日为次日，起算日不计入。
  const one = computeDue({
    startDate: "2026-12-21",
    period: "1日",
    type: "自然日",
    extend: "否",
    holidaySet: HOLIDAYS,
  });
  assert.equal(one.due, "2026-12-22");
});

test("工作日：跨周末并跳过节假日", () => {
  // 1 个工作日：起算日次日 12-25（节假日）跳过，周末跳过，12-28 周一。
  const r = computeDue({
    startDate: "2026-12-24",
    period: "1日",
    type: "工作日",
    extend: "否",
    holidaySet: HOLIDAYS,
  });
  assert.equal(r.due, "2026-12-28");

  // 示例 E4：10 个工作日，跳过 12-25、01-01 与周末，到期 2027-01-06。
  const ten = computeDue({
    startDate: "2026-12-21",
    period: "10日",
    type: "工作日",
    extend: "是",
    holidaySet: HOLIDAYS,
  });
  assert.equal(ten.due, "2027-01-06");
});

test("月：月末钳位，平年 2 月 28、闰年 2 月 29", () => {
  const flat = computeDue({
    startDate: "2026-01-31",
    period: "1个月",
    type: "月",
    extend: "否",
    holidaySet: HOLIDAYS,
  });
  assert.equal(flat.due, "2026-02-28");

  const leap = computeDue({
    startDate: "2024-01-31",
    period: "1个月",
    type: "月",
    extend: "否",
    holidaySet: HOLIDAYS,
  });
  assert.equal(leap.due, "2024-02-29");

  // 直接调用月/年加减函数。
  assert.equal(toDateStr(addMonths(parseDate("2026-03-31"), 1)), "2026-04-30");
});

test("年：2 月 29 日平年钳位、闰年还原", () => {
  const one = computeDue({
    startDate: "2024-02-29",
    period: "1年",
    type: "年",
    extend: "否",
    holidaySet: HOLIDAYS,
  });
  assert.equal(one.due, "2025-02-28");

  const four = computeDue({
    startDate: "2024-02-29",
    period: "4年",
    type: "年",
    extend: "否",
    holidaySet: HOLIDAYS,
  });
  assert.equal(four.due, "2028-02-29");

  assert.equal(toDateStr(addYears(parseDate("2023-02-28"), 1)), "2024-02-28");
});

test("顺延：到期日为非工作日时顺延到下一工作日；不顺延时保留日期并标记", () => {
  // rawDue 2027-01-03 周日，顺延到 01-04 周一。
  const extended = computeDue({
    startDate: "2026-12-19",
    period: "15日",
    type: "自然日",
    extend: "是",
    holidaySet: HOLIDAYS,
  });
  assert.equal(extended.rawDue, "2027-01-03");
  assert.equal(extended.due, "2027-01-04");
  assert.equal(extended.extended, true);
  assert.equal(extended.extendedFrom, "2027-01-03");

  const kept = computeDue({
    startDate: "2026-12-19",
    period: "15日",
    type: "自然日",
    extend: "否",
    holidaySet: HOLIDAYS,
  });
  assert.equal(kept.due, "2027-01-03");
  assert.equal(kept.nonWorkday, true);
  assert.equal(kept.extended, false);
});

test("期间解析：合法写法与非法写法", () => {
  assert.deepEqual(parsePeriod("15日", "自然日"), { value: 15, unit: "day" });
  assert.deepEqual(parsePeriod("10日", "工作日"), { value: 10, unit: "day" });
  assert.deepEqual(parsePeriod("3个月", "月"), { value: 3, unit: "month" });
  assert.deepEqual(parsePeriod("3年", "年"), { value: 3, unit: "year" });

  const bad = [
    ["0日", "自然日"],
    ["-3日", "自然日"],
    ["15周", "自然日"],
    ["2个月", "工作日"],
    ["10日", "月"],
    ["2个月", "年"],
  ];
  for (const [period, type] of bad) {
    assert.throws(() => parsePeriod(period, type), CalcError, `${period}/${type} 应报错`);
  }
});

test("日期工具：合法性与相差天数", () => {
  assert.equal(isValidDate("2026-12-21"), true);
  assert.equal(isValidDate("2026-02-30"), false);
  assert.equal(isValidDate("2026-13-01"), false);
  assert.equal(daysBetween("2026-12-21", "2027-01-04"), 14);
  assert.equal(daysBetween("2026-12-21", "2026-12-21"), 0);
  assert.equal(daysBetween("2026-12-21", "2026-12-18"), -3);
  assert.equal(addDays(parseDate("2026-12-31"), 1), parseDate("2027-01-01"));
});
