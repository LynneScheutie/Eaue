import assert from "node:assert/strict";
import test from "node:test";
import {
  countChinese,
  countWords,
  normalizeDate,
  parseEmail,
  parseLedger,
  scanPrivacy,
  validate,
} from "../scripts/core.mjs";

const MINIMAL_EMAIL = [
  "\\to{带教律师}{王律师}",
  "\\lang{zh}",
  "\\tone{正式}",
  "\\topic{主题}",
  "\\purpose{目的}",
  "\\facts{}",
  "\\fact{F1}{事实}",
  "\\asks{}",
  "\\ask{A1}{请求}{无}",
  "\\closing{此致 敬礼}",
  "\\sender{陈某}{实习律师}",
  "\\date{2026-12-21}",
].join("\n");

test("中文字数统计剔除空白字符", () => {
  assert.equal(countChinese("你好 世界"), 4);
  assert.equal(countChinese("a b c"), 3);
  assert.equal(countChinese(""), 0);
});

test("英文词数按空白分词统计", () => {
  assert.equal(countWords("hello world"), 2);
  assert.equal(countWords("one, two three"), 3);
  assert.equal(countWords(""), 0);
});

test("日期归一化识别合法日历日期并拒绝非法日期", () => {
  assert.equal(normalizeDate("2026-12-21"), "2026-12-21");
  assert.equal(normalizeDate("2026-02-30"), null);
  assert.equal(normalizeDate("2026-13-01"), null);
  assert.equal(normalizeDate(""), null);
});

test("隐私扫描识别三类号码并忽略打码形式", () => {
  const idNumber = ["110101", "19900307", "888", "X"].join("");
  const bankCard = ["622202", "123456789012"].join("");
  const mobile = ["139", "1234", "5678"].join("");
  const masked = ["139", "****", "5678"].join("");

  const idHits = scanPrivacy("email.md", `身份证 ${idNumber}`);
  assert.equal(idHits.length, 1);
  assert.equal(idHits[0].kind, "身份证号");

  const bankHits = scanPrivacy("email.md", `账户 ${bankCard}`);
  assert.equal(bankHits.length, 1);
  assert.equal(bankHits[0].kind, "银行卡号");

  const mobileHits = scanPrivacy("email.md", `电话 ${mobile}`);
  assert.equal(mobileHits.length, 1);
  assert.equal(mobileHits[0].kind, "手机号");

  const maskedHits = scanPrivacy("email.md", `电话 ${masked}`);
  assert.equal(maskedHits.length, 0);
});

test("最小合法邮件通过枚举与必填校验", () => {
  const parsed = parseEmail(MINIMAL_EMAIL);
  const ledger = parseLedger("");
  const { errors, warnings } = validate(parsed, ledger);
  assert.deepEqual(errors, []);
  assert.deepEqual(warnings, []);
  assert.equal(parsed.facts.length, 1);
  assert.equal(parsed.asks.length, 1);
});

test("身份非法时校验报错", () => {
  const parsed = parseEmail(MINIMAL_EMAIL.replace("\\to{带教律师}{王律师}", "\\to{法官}{王律师}"));
  const ledger = parseLedger("");
  const { errors } = validate(parsed, ledger);
  assert.ok(errors.some((e) => e.includes("身份")));
});

test("请求期限为空时校验报错", () => {
  const parsed = parseEmail(MINIMAL_EMAIL.replace("\\ask{A1}{请求}{无}", "\\ask{A1}{请求}{}"));
  const ledger = parseLedger("");
  const { errors } = validate(parsed, ledger);
  assert.ok(errors.some((e) => e.includes("期限")));
});

test("台账枚举非法时解析报错", () => {
  const ledger = parseLedger(
    "| id | kind | title | creator | date | container | locator | url | status | note |\n|---|---|---|---|---|---|---|---|---|---|\n| S1 | statute | 某法 | 全国人大 | 2020 | 数据库 | 第一条 |  | banned | 备注 |\n"
  );
  assert.ok(ledger.errors.some((e) => e.includes("核验状态")));
});
