import assert from "node:assert/strict";
import test from "node:test";
import { parseLedger, parseOutline, validate, escapeCell, render } from "../scripts/core.mjs";
import { example, read } from "./helpers.mjs";

function loadExample() {
  const dir = example();
  const outline = parseOutline(read(dir, "outline.md"));
  const ledger = parseLedger(read(dir, "sources.md"));
  return { dir, outline, ledger };
}

test("解析工作件：头部字段与各命令分组齐全", () => {
  const { outline } = loadExample();
  assert.equal(outline.subject, "著作权法");
  assert.equal(outline.purpose, "期末");
  assert.ok(outline.text.includes("复习范围"));
  assert.equal(outline.chapters.length, 4);
  assert.equal(outline.statutes.length, 4);
  assert.equal(outline.compares.length, 3);
  assert.equal(outline.pitfalls.length, 2);
  assert.equal(outline.quizzes.length, 5);
  assert.equal(outline.cards.length, 5);
  assert.equal((outline._points ?? []).length, 13);
});

test("示例工作件校验无错误，仅含未核验警告", () => {
  const { outline, ledger } = loadExample();
  const { errors, warnings } = validate(outline, ledger);
  assert.deepEqual(errors, []);
  assert.equal(warnings.length, 2);
  assert.ok(warnings.some((w) => w.includes("S4")));
  assert.ok(warnings.some((w) => w.includes("S5")));
});

test("P 编号全局唯一校验：重复编号报错", () => {
  const { outline, ledger } = loadExample();
  outline._points[1].id = outline._points[0].id;
  const { errors } = validate(outline, ledger);
  assert.ok(errors.some((e) => e.includes("重复：P1")));
});

test("章节连续性校验：编号跳号报错", () => {
  const { outline, ledger } = loadExample();
  outline.chapters[1].id = "C3";
  const { errors } = validate(outline, ledger);
  assert.ok(errors.some((e) => e.includes("C 编号")));
});

test("TSV 单元格转义：Tab 与换行折叠为空格", () => {
  assert.equal(escapeCell("正面\t背面"), "正面 背面");
  assert.equal(escapeCell("第一行\n第二行"), "第一行 第二行");
  assert.equal(escapeCell("  已去空白  "), "已去空白");
  assert.equal(escapeCell(null), "");
});

test("渲染产物：TSV 三行表头与卡片 Tags 前缀", () => {
  const { outline, ledger } = loadExample();
  const { tsv } = render(outline, ledger);
  const lines = tsv.split("\n");
  assert.equal(lines[0], "#separator:tab");
  assert.equal(lines[1], "#html:false");
  assert.equal(lines[2], "#columns:Front\tBack\tTags");
  for (const row of lines.slice(3).filter((l) => l)) {
    const cols = row.split("\t");
    assert.equal(cols.length, 3);
    assert.ok(cols[2].startsWith("eaue-outline 著作权法"));
  }
});

test("台账解析：表头十列且枚举合法", () => {
  const { ledger } = loadExample();
  assert.equal(ledger.errors.length, 0);
  assert.equal(ledger.sources.size, 5);
  assert.equal(ledger.sources.get("S1").status, "verified");
  assert.equal(ledger.sources.get("S5").kind, "book");
});

test("自测题关联 P 不存在时校验报错", () => {
  const { outline, ledger } = loadExample();
  outline.quizzes[0].refP = "P99";
  const { errors } = validate(outline, ledger);
  assert.ok(errors.some((e) => e.includes("P99")));
});
