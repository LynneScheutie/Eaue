import assert from "node:assert/strict";
import test from "node:test";
import {
  hasPlaceholder,
  normalizeDate,
  parseDraft,
  parseLedger,
  render,
  validate,
} from "../scripts/core.mjs";
import { example, read } from "./helpers.mjs";

function load(dir) {
  const parsed = parseDraft(read(dir, "draft.md"));
  const ledger = parseLedger(read(dir, "sources.md"));
  return { parsed, ledger, result: validate(parsed, ledger) };
}

test("日期归一化接受合法日历日期并拒绝非法值", () => {
  assert.equal(normalizeDate("2026-12-15"), "2026-12-15");
  assert.equal(normalizeDate("2024-02-29"), "2024-02-29");
  assert.equal(normalizeDate("2026-02-30"), null);
  assert.equal(normalizeDate("2026-13-01"), null);
  assert.equal(normalizeDate("2026/12/15"), null);
  assert.equal(normalizeDate(""), null);
});

test("占位符识别各类未填标记", () => {
  assert.equal(hasPlaceholder("【待填】"), true);
  assert.equal(hasPlaceholder("TODO"), true);
  assert.equal(hasPlaceholder("×××"), true);
  assert.equal(hasPlaceholder("xxx"), true);
  assert.equal(hasPlaceholder("???"), true);
  assert.equal(hasPlaceholder("某市某区人民法院 张某"), false);
});

test("解析工作件：角色、编号、关联主张与依据标记", () => {
  const dir = example();
  const { parsed } = load(dir);
  assert.equal(parsed.doctype, "起诉状");
  assert.equal(parsed.court, "某市某区人民法院");
  assert.equal(parsed.parties.length, 2);
  assert.equal(parsed.claims.length, 2);
  assert.deepEqual(parsed.facts[0].assoc, ["C1", "C2"]);
  assert.deepEqual(parsed.reasons[0].assoc, ["C1"]);
  assert.deepEqual(parsed.evs[0].assoc, ["C1", "C2"]);
  assert.equal(parsed.reasons[0].refs[0].id, "S1");
  assert.equal(parsed.date, "2026-12-15");
  assert.equal(parsed.signer, "原告 张某（教学示例）");
});

test("台账拒绝非法类型、核验状态与列数", () => {
  const ledger = parseLedger([
    "| id | kind | title | creator | date | container | locator | url | status | note |",
    "|---|---|---|---|---|---|---|---|---|---|",
    "| S1 | statute | 民法典 | 全国人大 | 2020-05-28 | 数据库 | 第五百七十七条 |  | verified |  |",
    "| S2 | alien | 某文献 | 某人 | 2024 | 讲义 | 第1页 |  | maybe |  |",
    "| S3 | web | 缺列条目 | 某人 |  | 网页 | 第1页 |  | verified |",
  ].join("\n"));
  assert.equal(ledger.errors.length, 3);
  assert.match(ledger.errors.join("\n"), /来源类型非法/);
  assert.match(ledger.errors.join("\n"), /核验状态非法/);
  assert.match(ledger.errors.join("\n"), /列数/);
});

test("示例任务校验通过且含一条 unverified 警告", () => {
  const { result } = load(example());
  assert.deepEqual(result.errors, []);
  assert.equal(result.warnings.length, 1);
  assert.match(result.warnings[0], /S4/);
});

test("主张缺少支撑时报错", () => {
  const dir = example();
  const parsed = parseDraft(read(dir, "draft.md"));
  parsed.claims.push({ id: "C3", text: "请求第三项" });
  const ledger = parseLedger(read(dir, "sources.md"));
  const { errors } = validate(parsed, ledger);
  assert.ok(errors.some((e) => /C3 未被/.test(e)));
});

test("理由缺少依据且未写待核验时报错", () => {
  const dir = example();
  const parsed = parseDraft(read(dir, "draft.md"));
  parsed.reasons[0].refs = [];
  parsed.reasons[0].text = parsed.reasons[0].text.replace("[S1@第五百九十五条]", "");
  const ledger = parseLedger(read(dir, "sources.md"));
  const { errors } = validate(parsed, ledger);
  assert.ok(errors.some((e) => /R1/.test(e) && /待核验/.test(e)));
});

test("引用不存在的证据编号时报错", () => {
  const dir = example();
  const parsed = parseDraft(read(dir, "draft.md"));
  parsed.reasons[0].text += "（见 E9）";
  const ledger = parseLedger(read(dir, "sources.md"));
  const { errors } = validate(parsed, ledger);
  assert.ok(errors.some((e) => /E9 不存在/.test(e)));
});

test("台账 not_found 来源进入正文时报错", () => {
  const dir = example();
  const parsed = parseDraft(read(dir, "draft.md"));
  const ledger = parseLedger(read(dir, "sources.md"));
  ledger.sources.get("S4").status = "not_found";
  const { errors } = validate(parsed, ledger);
  assert.ok(errors.some((e) => /S4.*not_found/.test(e)));
});

test("渲染交付物结构完整，对照表证据列关联正确", () => {
  const dir = example();
  const { parsed, ledger } = load(dir);
  const { md } = render(parsed, ledger);
  for (const section of ["当事人", "诉讼请求", "事实", "理由", "证据清单", "法律依据", "风险提示", "事实-理由-证据对照表", "来源与核验状态"]) {
    assert.match(md, new RegExp(section));
  }
  const tableLine = md.split(/\r?\n/).find((l) => l.startsWith("| C1 "));
  assert.ok(tableLine, "对照表含 C1 行");
  assert.match(tableLine, /E1/);
  assert.match(tableLine, /E2/);
  assert.match(md, /未核验来源 1 条/);
});
