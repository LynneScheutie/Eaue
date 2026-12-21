import { test } from "node:test";
import assert from "node:assert/strict";
import {
  BASE_MINUTES,
  BASE_SOURCES,
} from "./helpers.mjs";
import {
  compareDate,
  csvCell,
  csvRow,
  normalizeDate,
  parseLedger,
  parseMinutes,
  validate,
} from "../scripts/core.mjs";

test("日期合法性与纯数字比较", () => {
  assert.equal(normalizeDate("2026-12-15"), "2026-12-15");
  assert.equal(normalizeDate("2026-02-30"), null);
  assert.equal(normalizeDate("2026-13-01"), null);
  assert.equal(normalizeDate("12/15/2026"), null);

  assert.equal(compareDate("2026-12-12", "2026-12-15"), -1);
  assert.equal(compareDate("2026-12-15", "2026-12-15"), 0);
  assert.equal(compareDate("2026-12-18", "2026-12-15"), 1);
  assert.equal(compareDate("2026-13-01", "2026-12-15"), null);
});

test("CSV 转义符合 RFC 4180", () => {
  assert.equal(csvCell("普通文本"), "普通文本");
  assert.equal(csvCell("含,逗号"), '"含,逗号"');
  assert.equal(csvCell('含"引号'), '"含""引号"');
  assert.equal(csvCell("含\n换行"), '"含\n换行"');
  assert.equal(csvRow(["A", "B,B", 'C"D']), 'A,"B,B","C""D"');
});

test("台账解析：表头与列数校验", () => {
  const good = parseLedger(BASE_SOURCES);
  assert.equal(good.errors.length, 0);
  assert.equal(good.sources.get("S1").status, "verified");

  const bad = parseLedger(BASE_SOURCES.replace("| S1 | statute | 示例规范 | 某机关 | 2026-01-01 | 示例库 | 第一条 |  | verified | 测试 |", "| S1 | statute | 示例规范 | 某机关 | 2026-01-01 | 示例库 | 第一条 | verified | 测试 |"));
  assert.ok(bad.errors.some((e) => e.includes("台账行列数")));
});

test("域逻辑：基础纪要通过校验；议题跳号报错", () => {
  const parsed = parseMinutes(BASE_MINUTES);
  const ledger = parseLedger(BASE_SOURCES);
  const good = validate(parsed, ledger);
  assert.equal(good.errors.length, 0);

  const gap = parseMinutes(BASE_MINUTES.replace("\\agenda{A1}{议题一}", "\\agenda{A2}{议题二}"));
  const bad = validate(gap, ledger);
  assert.ok(bad.errors.some((e) => e.includes("议题编号")));

  const status = parseMinutes(BASE_MINUTES.replace("待办}", "已完成}"));
  const okStatus = validate(status, ledger);
  assert.equal(okStatus.errors.length, 0);
});
