import assert from "node:assert/strict";
import test from "node:test";
import { normalizeDate, parseLedger, parseMemo, render, validate } from "../scripts/core.mjs";
import { example, read } from "./helpers.mjs";

function load(dir) {
  const parsed = parseMemo(read(dir, "memo.md"));
  const ledger = parseLedger(read(dir, "sources.md"));
  return { parsed, ledger, result: validate(parsed, ledger) };
}

test("日期校验接受合法日期并拒绝非法值", () => {
  assert.equal(normalizeDate("2026-12-18"), "2026-12-18");
  assert.equal(normalizeDate("2026-02-29"), null);
  assert.equal(normalizeDate("2026-13-01"), null);
  assert.equal(normalizeDate("12/18/2026"), null);
  assert.equal(normalizeDate(""), null);
});

test("台账拒绝非法类型、核验状态与列数", () => {
  const ledger = parseLedger([
    "| id | kind | title | creator | date | container | locator | url | status | note |",
    "|---|---|---|---|---|---|---|---|---|---|",
    "| S1 | statute | 民法典 | 全国人大 | 2020-05-28 | 数据库 | 第五百七十七条 |  | verified |  |",
    "| S2 | alien | 某文献 | 某人 | 2024 | 讲义 | 第1页 |  | maybe |  |",
    "| S3 | journal | 缺列文献 | 某人 | 2024 |  |  |  | unverified |",
  ].join("\n"));
  assert.ok(ledger.errors.some((e) => /来源类型非法/.test(e)));
  assert.ok(ledger.errors.some((e) => /核验状态非法/.test(e)));
  assert.ok(ledger.errors.some((e) => /台账行列数/.test(e)));
});

test("示例任务校验通过且含一条 unverified 警告", () => {
  const { result } = load(example());
  assert.deepEqual(result.errors, []);
  assert.equal(result.warnings.length, 1);
  assert.match(result.warnings[0], /S3/);
});

test("局限章节中的悬空来源标记报错", () => {
  const dir = example();
  const parsed = parseMemo(read(dir, "memo.md").replace("未附，", "见 [S9@缺失来源]，"));
  const ledger = parseLedger(read(dir, "sources.md"));
  const { errors } = validate(parsed, ledger);
  assert.ok(errors.some((e) => /S9 不在/.test(e)));
});

test("某争点缺少适用条目时报错", () => {
  const dir = example();
  const parsed = parseMemo(read(dir, "memo.md"));
  parsed.applies = parsed.applies.filter((a) => a.qid !== "Q2");
  const ledger = parseLedger(read(dir, "sources.md"));
  const { errors } = validate(parsed, ledger);
  assert.ok(errors.some((e) => /Q2 至少需要一条 \\apply/.test(e)));
});

test("规则依据既无来源标记又无待核验时报错", () => {
  const dir = example();
  const parsed = parseMemo(read(dir, "memo.md"));
  parsed.rules[0].basis = "某未经核验的依据";
  const ledger = parseLedger(read(dir, "sources.md"));
  const { errors } = validate(parsed, ledger);
  assert.ok(errors.some((e) => /待核验/.test(e)));
});

test("not_found 来源进入正文时报错", () => {
  const dir = example();
  const { parsed, ledger } = load(dir);
  ledger.sources.get("S3").status = "not_found";
  const { errors } = validate(parsed, ledger);
  assert.ok(errors.some((e) => /S3.*not_found/.test(e)));
});

test("渲染交付物结构完整，覆盖备忘录全部章节", () => {
  const dir = example();
  const { parsed, ledger } = load(dir);
  const { md, json } = render(parsed, ledger);
  for (const section of [
    "Question Presented",
    "Brief Answer",
    "Facts",
    "Discussion",
    "局限与未决问题",
    "下一步建议",
    "来源与核验状态",
  ]) {
    assert.match(md, new RegExp(section));
  }
  assert.equal(json.questions.length, 2);
  assert.equal(json.analysis.counters.length, 2);
  assert.deepEqual(json.unverified, ["S3"]);
  assert.deepEqual(json.not_found, ["S4"]);
});
