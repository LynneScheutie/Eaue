import assert from "node:assert/strict";
import test from "node:test";
import { parseDate, parseSources, compileTask } from "../scripts/core.mjs";
import { example, read, temp, write } from "./helpers.mjs";

const SOURCES_OK = [
  "## 来源",
  "",
  "| id | kind | title | creator | date | container | locator | url | status | note |",
  "|---|---|---|---|---|---|---|---|---|---|",
  "| S1 | statute | 示例法条 | 全国人大常委会 | 2012-12-28 | 法律法规数据库 | 第一条 | https://flk.npc.gov.cn/ | verified | 示例 |",
].join("\n");

function minimalIntake(overrides = {}) {
  const base = {
    client: "测试当事人",
    question: "测试诉求",
    facts: "\\fact{F1}{事实一}{已知}",
    events: "\\event{2026-01-01}{事件一}\n\\event{2026-02-01}{事件二}",
    issues: "\\issue{I1}{问题一}",
    advice: "\\advice{A1}{I1}{分析内容[S1@第一条]}{结论内容}",
    options: "\\option{O1}{方案一}{利弊一}{风险一}\n\\option{O2}{方案二}{利弊二}{风险二}",
    todos: "\\todo{T1}{行动一}{期限一}",
    followups: "\\followup{F1}{问题一}",
    limits: "局限一",
    ethics: "伦理一",
    ...overrides,
  };
  return [
    `\\client{${base.client}}`,
    `\\question{${base.question}}`,
    base.facts,
    base.events,
    base.issues,
    base.advice,
    base.options,
    base.todos,
    base.followups,
    `\\limits{${base.limits}}`,
    `\\ethics{${base.ethics}}`,
  ].join("\n");
}

test("parseDate 接受完整日期、年月与约记格式并生成可比较键", () => {
  const d1 = parseDate("2026-03-15");
  assert.equal(d1.key, "2026-03-15");
  assert.equal(d1.approx, false);

  const d2 = parseDate("2026-03");
  assert.equal(d2.key, "2026-03-01");
  assert.equal(d2.approx, false);

  const d3 = parseDate("约 2026-03-15");
  assert.equal(d3.key, "2026-03-15");
  assert.equal(d3.approx, true);

  const d4 = parseDate("约 2026-03");
  assert.equal(d4.key, "2026-03-01");
  assert.equal(d4.approx, true);
});

test("parseDate 拒绝非法日期", () => {
  assert.throws(() => parseDate("2026-13-01"), /月份/);
  assert.throws(() => parseDate("2026-02-31"), /日期/);
  assert.throws(() => parseDate("二〇二六年"), /格式非法/);
});

test("parseSources 校验列数、类型与状态枚举", () => {
  const records = parseSources(SOURCES_OK);
  assert.equal(records.size, 1);
  assert.equal(records.get("S1").status, "verified");

  const badKind = SOURCES_OK.replace("| statute |", "| novel |");
  assert.throws(() => parseSources(badKind), /来源类型非法/);

  const badStatus = SOURCES_OK.replace("| verified |", "| checked |");
  assert.throws(() => parseSources(badStatus), /核验状态非法/);

  const badCols = SOURCES_OK.replace("| S1 |", "| S1 | 多余列 |");
  assert.throws(() => parseSources(badCols), /列数应为 10/);
});

test("最小合法任务通过编译，结构字段齐全", () => {
  const dir = temp();
  write(dir, "intake.md", minimalIntake());
  write(dir, "sources.md", SOURCES_OK);

  const result = compileTask(dir, { hasInterview: false });
  assert.equal(result.client, "测试当事人");
  assert.equal(result.facts.length, 1);
  assert.equal(result.issues.length, 1);
  assert.equal(result.advice.length, 1);
  assert.equal(result.options.length, 2);
  assert.equal(result.todos.length, 1);
  assert.equal(result.events.length, 2);
  assert.equal(result.warnings.length, 0);
});

test("事实来源枚举非法时报错", () => {
  const dir = temp();
  write(dir, "intake.md", minimalIntake({ facts: "\\fact{F1}{事实一}{听说}" }));
  write(dir, "sources.md", SOURCES_OK);
  assert.throws(() => compileTask(dir, { hasInterview: false }), /来源非法/);
});

test("时间线倒序时报错", () => {
  const dir = temp();
  write(dir, "intake.md", minimalIntake({ events: "\\event{2026-03-01}{后发生}\n\\event{2026-01-01}{先发生}" }));
  write(dir, "sources.md", SOURCES_OK);
  assert.throws(() => compileTask(dir, { hasInterview: false }), /非降序/);
});

test("争点编号断档时报错", () => {
  const dir = temp();
  write(dir, "intake.md", minimalIntake({ issues: "\\issue{I1}{问题一}\n\\issue{I3}{问题三}" }));
  write(dir, "sources.md", SOURCES_OK);
  assert.throws(() => compileTask(dir, { hasInterview: false }), /编号/);
});

test("分析关联不存在的争点时报错", () => {
  const dir = temp();
  write(dir, "intake.md", minimalIntake({ advice: "\\advice{A1}{I9}{分析[S1@第一条]}{结论}" }));
  write(dir, "sources.md", SOURCES_OK);
  assert.throws(() => compileTask(dir, { hasInterview: false }), /不存在的争点 I9/);
});

test("示例任务台账中 unverified 来源进入警告，not_found 仅作线索", () => {
  const dir = example();
  const result = compileTask(dir, { hasInterview: true });
  assert.equal(result.warnings.length, 1);
  assert.match(result.warnings[0], /unverified/);
  const notFound = result.sources.find((s) => s.status === "not_found");
  assert.ok(notFound);
  assert.equal(notFound.id, "S4");
});
