import assert from "node:assert/strict";
import test from "node:test";
import {
  baseDd,
  example,
  read,
} from "./helpers.mjs";
import {
  continuousIds,
  csvCell,
  parseDd,
  parseLedger,
  scanPrivacy,
  validate,
} from "../scripts/core.mjs";

test("编号连续性：连续编号通过，跳号不通过", () => {
  const ok = continuousIds(["D1", "D2", "D3"], "D");
  assert.equal(ok.ok, true);
  const bad = continuousIds(["D1", "D3"], "D");
  assert.equal(bad.ok, false);
  assert.match(bad.reason, /连续/);
});

test("CSV 转义：逗号、引号、换行按 RFC 4180 处理", () => {
  assert.equal(csvCell("普通文本"), "普通文本");
  assert.equal(csvCell("材料一,材料二"), "\"材料一,材料二\"");
  assert.equal(csvCell('引用"含引号"'), "\"引用\"\"含引号\"\"\"");
  assert.equal(csvCell("第一行\n第二行"), "\"第一行\n第二行\"");
});

test("隐私扫描：手机号、身份证号、银行卡号命中，打码形式不命中", () => {
  const mobile = "139" + "1234" + "5678";
  const id = "11010119900101123" + "X";
  const card = "622202" + "12345678" + "901";
  assert.equal(scanPrivacy(`联系 ${mobile}`).length, 1);
  assert.equal(scanPrivacy(`身份 ${id}`).length, 1);
  assert.equal(scanPrivacy(`账户 ${card}`).length, 1);
  assert.equal(scanPrivacy("联系 138****5678").length, 0);
  assert.equal(scanPrivacy("无敏感信息文本").length, 0);
});

test("parseDd 解析最小工作件：条目、红旗、缺口与类别齐全", () => {
  const parsed = parseDd(baseDd());
  assert.equal(parsed.target, "某测试公司（教学化名）");
  assert.equal(parsed.deal, "股权投资");
  assert.equal(parsed.stance, "投资方");
  assert.equal(parsed.items.length, 5);
  assert.equal(parsed.flags.length, 1);
  assert.equal(parsed.gaps.length, 1);
  const categories = new Set(parsed.items.map((i) => i.category));
  assert.equal(categories.size, 5);
  for (const item of parsed.items) {
    assert.ok(item.matter && item.review && item.materials && item.priority);
  }
});

test("validate：最小工作件配合示例台账无错误", () => {
  const dir = example();
  const ledger = parseLedger(read(dir, "sources.md"));
  const parsed = parseDd(baseDd());
  const { errors, warnings } = validate(parsed, ledger);
  assert.deepEqual(errors, []);
  assert.ok(Array.isArray(warnings));
});

test("validate：少于 5 个类别时报错", () => {
  const parsed = parseDd(
    baseDd()
      .split("\n")
      .filter((line) => !line.startsWith("\\item{D5}"))
      .join("\n"),
  );
  const ledger = parseLedger(read(example(), "sources.md"));
  const { errors } = validate(parsed, ledger);
  assert.ok(errors.some((e) => e.includes("5 个不同类别")));
});

test("台账解析：表头与枚举合法，非法类型报错", () => {
  const dir = example();
  const ledger = parseLedger(read(dir, "sources.md"));
  assert.equal(ledger.errors.length, 0);
  assert.equal(ledger.sources.size, 5);
  const bad = parseLedger([
    "| id | kind | title | creator | date | container | locator | url | status | note |",
    "|---|---|---|---|---|---|---|---|---|---|",
    "| S1 | alien | 某文献 | 某人 | 2024 | 讲义 | 第1页 |  | maybe | 非法 |",
  ].join("\n"));
  assert.ok(bad.errors.some((e) => e.includes("来源类型非法")));
  assert.ok(bad.errors.some((e) => e.includes("核验状态非法")));
});
