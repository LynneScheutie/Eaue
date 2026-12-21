import assert from "node:assert/strict";
import test from "node:test";
import { escapeCell, normalizeDate, parseCase, parseLedger, render, validate } from "../scripts/core.mjs";
import { example, read } from "./helpers.mjs";

function load(dir) {
  const parsed = parseCase(read(dir, "case.md"));
  const ledger = parseLedger(read(dir, "sources.md"));
  return { parsed, ledger, result: validate(parsed, ledger) };
}

test("日期归一化接受两种格式并拒绝非法值", () => {
  assert.equal(normalizeDate("2024-03-12"), "2024-03-12");
  assert.equal(normalizeDate("2024-03"), "2024-03-00");
  assert.equal(normalizeDate("12/03/2024"), null);
  assert.equal(normalizeDate(""), null);
});

test("TSV 单元格转义原始 Tab 与换行", () => {
  assert.equal(escapeCell("a\tb\nc"), "a b c");
  assert.equal(escapeCell("  空格  "), "空格");
});

test("台账拒绝非法类型与核验状态", () => {
  const ledger = parseLedger([
    "| id | kind | title | creator | date | container | locator | url | status | note |",
    "|---|---|---|---|---|---|---|---|---|---|",
    "| S1 | statute | 民法典 | 全国人大 | 2020-05-28 | 数据库 | 第五百七十七条 |  | verified |  |",
    "| S2 | alien | 某文献 | 某人 | 2024 | 讲义 | 第1页 |  | maybe |  |",
  ].join("\n"));
  assert.equal(ledger.errors.length, 2);
  assert.match(ledger.errors.join("\n"), /来源类型非法/);
  assert.match(ledger.errors.join("\n"), /核验状态非法/);
});

test("示例任务校验通过且含 unverified 警告", () => {
  const { result } = load(example());
  assert.deepEqual(result.errors, []);
  assert.equal(result.warnings.length, 1);
  assert.match(result.warnings[0], /S4/);
});

test("争点未被回应时报错", () => {
  const dir = example();
  const parsed = parseCase(read(dir, "case.md"));
  parsed.holding = parsed.holding.replace(/I[123]/g, "争点");
  const ledger = parseLedger(read(dir, "sources.md"));
  const { errors } = validate(parsed, ledger);
  assert.ok(errors.some((e) => /争点 I1/.test(e)));
  assert.ok(errors.some((e) => /争点 I2/.test(e)));
  assert.ok(errors.some((e) => /争点 I3/.test(e)));
});

test("请求权缺少涵摄要件时报错", () => {
  const dir = example();
  const parsed = parseCase(read(dir, "case.md"));
  parsed.basis.subs = parsed.basis.subs.filter((s) => s.cid !== "C2");
  const ledger = parseLedger(read(dir, "sources.md"));
  const { errors } = validate(parsed, ledger);
  assert.ok(errors.some((e) => /C2 至少需要一个/.test(e)));
});

test("已排除候选缺少排除理由时报错", () => {
  const dir = example();
  const parsed = parseCase(read(dir, "case.md"));
  parsed.basis.rejected = [];
  const ledger = parseLedger(read(dir, "sources.md"));
  const { errors } = validate(parsed, ledger);
  assert.ok(errors.some((e) => /C3.*rejected/.test(e)));
});

test("渲染交付物结构完整、卡片 Tags 以 eaue-case 开头", () => {
  const dir = example();
  const { parsed, ledger } = load(dir);
  const { md, tsv } = render(parsed, ledger);
  for (const section of ["案情速览", "争点", "裁判逻辑", "鉴定式涵摄", "反方意见与疑点", "卡片清单"]) {
    assert.match(md, new RegExp(section));
  }
  const rows = tsv.split(/\r?\n/).filter((l) => l && !l.startsWith("#"));
  assert.equal(rows.length, 5);
  for (const row of rows) {
    const [, , tags] = row.split("\t");
    assert.match(tags, /^eaue-case /);
  }
});

test("not_found 来源进入正文时报错", () => {
  const dir = example();
  const parsed = parseCase(read(dir, "case.md"));
  const ledger = parseLedger(read(dir, "sources.md"));
  ledger.sources.get("S4").status = "not_found";
  const { errors } = validate(parsed, ledger);
  assert.ok(errors.some((e) => /S4.*not_found/.test(e)));
});
