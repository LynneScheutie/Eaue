import assert from "node:assert/strict";
import test from "node:test";
import {
  escapeCell,
  isBlankAnswer,
  parseExam,
  parseLedger,
  validate,
} from "../scripts/core.mjs";

const LEDGER_TEXT = [
  "| id | kind | title | creator | date | container | locator | url | status | note |",
  "|---|---|---|---|---|---|---|---|---|---|",
  "| S1 | statute | 民法典第五百七十七条 | 全国人大 | 2020-05-28 | 全国人大法律法规数据库 | 第五百七十七条 | https://flk.npc.gov.cn/ | verified | 已逐字比对 |",
].join("\n");

const VALID_TEXT = [
  "\\title{单元测试示例}",
  "\\q{Q1}{案例分析}{10}",
  "\\stem{题干内容：乙公司交付不合格设备。}",
  "\\mine{考生作答：乙公司构成违约，应当赔偿。}",
  "\\got{6}",
  "\\point{P1}{合同有效成立并生效}{4}{《民法典》第五百七十七条[S1@第五百七十七条]}",
  "\\point{P2}{履行不符合约定构成违约}{3}{待核验}",
  "\\point{P3}{违约责任方式与赔偿范围}{3}{待核验}",
  "\\gap{D1}{遗漏责任方式}{未列补救措施}{对照法条逐项写出}",
  "\\model{示范作答：合同有效，乙公司违约，应承担相应责任。}",
  "\\structure{结论 → 依据 → 涵摄 → 法律效果}",
  "\\minutes{15}",
  "\\card{违约责任一般条款是哪一条？}{《民法典》第五百七十七条。}",
  "\\card{补救措施有哪些？}{修理、更换、退货、减少价款等。}",
  "\\card{违约赔偿范围如何限定？}{以可预见的实际损失为限，可得利益须有因果关系。}",
  "\\card{举证不能由谁承担后果？}{由负有举证责任的一方承担不利后果。}",
].join("\n");

function runValidate(text) {
  const parsed = parseExam(text);
  const ledger = parseLedger(LEDGER_TEXT);
  return validate(parsed, ledger);
}

test("isBlankAnswer 正确识别空作答", () => {
  assert.equal(isBlankAnswer(""), true);
  assert.equal(isBlankAnswer("未作答"), true);
  assert.equal(isBlankAnswer("   "), true);
  assert.equal(isBlankAnswer(" 未作答 "), true);
  assert.equal(isBlankAnswer("甲公司构成违约"), false);
});

test("escapeCell 去除单元格内 Tab 与换行", () => {
  assert.equal(escapeCell("a\tb\nc"), "a b c");
  assert.equal(escapeCell("  首尾  "), "首尾");
  assert.equal(escapeCell(null), "");
});

test("合法工作件通过校验且结构解析正确", () => {
  const { errors, warnings } = runValidate(VALID_TEXT);
  assert.deepEqual(errors, []);
  assert.deepEqual(warnings, []);

  const parsed = parseExam(VALID_TEXT);
  assert.equal(parsed.title, "单元测试示例");
  assert.equal(parsed.questions.length, 1);
  const q = parsed.questions[0];
  assert.equal(q.type, "案例分析");
  assert.equal(q.score, 10);
  assert.equal(q.points.length, 3);
  assert.equal(q.gaps.length, 1);
  assert.equal(q.cards.length, 4);
  assert.equal(q.minutes, "15");
});

test("采分点分值之和不等于题目分值时报错", () => {
  const text = VALID_TEXT.replace("\\point{P1}{合同有效成立并生效}{4}", "\\point{P1}{合同有效成立并生效}{5}");
  const { errors } = runValidate(text);
  assert.ok(errors.some((e) => e.includes("不等于题目分值")));
  assert.ok(errors.some((e) => e.includes("11")));
});

test("自评得分超过题目分值时报错", () => {
  const text = VALID_TEXT.replace("\\got{6}", "\\got{12}");
  const { errors } = runValidate(text);
  assert.ok(errors.some((e) => e.includes("不能超过题目分值")));
});

test("空作答允许不写失分诊断", () => {
  const text = VALID_TEXT.replace("\\mine{考生作答：乙公司构成违约，应当赔偿。}", "\\mine{未作答}").replace("\\gap{D1}{遗漏责任方式}{未列补救措施}{对照法条逐项写出}\n", "");
  const { errors } = runValidate(text);
  assert.deepEqual(errors, []);
  const parsed = parseExam(text);
  assert.equal(isBlankAnswer(parsed.questions[0].mine), true);
});

test("采分点依据标记与待核验判定", () => {
  const parsed = parseExam(VALID_TEXT);
  const [p1, p2] = parsed.questions[0].points;
  assert.equal(p1.refs.length, 1);
  assert.equal(p1.refs[0].id, "S1");
  assert.equal(p2.basis, "待核验");
  assert.equal(p2.refs.length, 0);
});
