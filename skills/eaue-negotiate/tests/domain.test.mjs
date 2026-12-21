import assert from "node:assert/strict";
import test from "node:test";
import {
  checkContinuous,
  compileTask,
  coversPhases,
  parseNegotiation,
  parseSources,
  validateImportance,
} from "../scripts/core.mjs";
import { example, read } from "./helpers.mjs";

test("编号连续校验：连续通过，跳号抛错", () => {
  checkContinuous(["I1", "I2", "I3"], "I", "利益");
  assert.throws(() => checkContinuous(["I1", "I3"], "I", "利益"), /编号不连续/);
  assert.throws(() => checkContinuous(["C1", "C2", "C4"], "C", "让步"), /期望 C3/);
});

test("五阶段覆盖校验：齐全为真，缺阶段为假", () => {
  const full = [
    { phase: "开场" },
    { phase: "试探" },
    { phase: "报价" },
    { phase: "交换" },
    { phase: "收尾" },
  ];
  assert.equal(coversPhases(full), true);
  const missing = full.filter((l) => l.phase !== "收尾");
  assert.equal(coversPhases(missing), false);
});

test("重要性仅限 1–5 整数，越界抛错", () => {
  assert.equal(validateImportance("1", "利益 I1"), 1);
  assert.equal(validateImportance("5", "利益 I2"), 5);
  assert.throws(() => validateImportance("0", "利益 I3"), /1–5/);
  assert.throws(() => validateImportance("6", "利益 I4"), /1–5/);
  assert.throws(() => validateImportance("x", "利益 I5"), /1–5/);
});

test("示例任务解析：双方利益、BATNA、阶段覆盖齐全", () => {
  const dir = example();
  const raw = read(dir, "negotiation.md");
  const result = parseNegotiation(raw);

  assert.equal(result.interests.length, 6);
  assert.equal(result.interests.filter((i) => i.party === "我方").length, 3);
  assert.equal(result.interests.filter((i) => i.party === "对方").length, 3);
  assert.equal(result.batnas.filter((b) => b.party === "我方").length, 1);
  assert.equal(result.batnas.filter((b) => b.party === "对方").length, 1);
  assert.equal(coversPhases(result.lines), true);
  assert.equal(result.redlines.length, 2);
  assert.equal(result.risks.length, 2);
  assert.ok(result.ethics.length >= 1);
});

test("台账解析：列数与枚举合法，非法输入抛错", () => {
  const raw = [
    "| id | kind | title | creator | date | container | locator | url | status | note |",
    "|---|---|---|---|---|---|---|---|---|---|",
    "| S1 | statute | 某法 | 某机关 | 2026 | 某库 | 第一条 |  | verified | 备注 |",
  ].join("\n");
  const records = parseSources(raw);
  assert.equal(records.size, 1);
  assert.equal(records.get("S1").status, "verified");

  const badKind = raw.replace("statute", "alien");
  assert.throws(() => parseSources(badKind), /来源类型非法/);

  const badStatus = raw.replace("verified", "maybe");
  assert.throws(() => parseSources(badStatus), /核验状态非法/);

  const badColumn = raw.replace("| S1 |", "| S1 | x |");
  assert.throws(() => parseSources(badColumn), /列数应为 10/);
});

test("compileTask 示例：依据标记合规，unverified 汇总为警告", () => {
  const dir = example();
  const result = compileTask(dir);
  assert.equal(result.citations.length, 5);
  assert.equal(result.warnings.length, 1);
  assert.match(result.warnings[0], /unverified/);
  const cited = new Set(result.citations.map((c) => c.id));
  assert.ok(cited.has("S1"));
  assert.ok(cited.has("S2"));
  assert.ok(cited.has("S3"));
  assert.ok(cited.has("S4"));
  assert.ok(!cited.has("S5"));
});
