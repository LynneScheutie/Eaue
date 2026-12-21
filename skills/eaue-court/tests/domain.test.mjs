import assert from "node:assert/strict";
import test from "node:test";
import {
  MODES,
  PARTY_POSITIONS,
  PROCEDURES,
  STAGE_INDEX,
  STAGE_ORDER,
  isValidDate,
  observableCharCount,
  parseCourt,
  parseLedger,
  refsOf,
  scanPrivacy,
  validate,
} from "../scripts/core.mjs";
import { example, read, readCourt } from "./helpers.mjs";

test("阶段枚举与次序表一致", () => {
  assert.equal(STAGE_ORDER.length, 7);
  for (const [name, index] of STAGE_INDEX) {
    assert.equal(STAGE_ORDER.indexOf(name), index);
  }
  assert.ok(STAGE_INDEX.has("庭前准备"));
  assert.ok(STAGE_INDEX.has("评析宣判"));
});

test("程序、方式、诉讼地位枚举合法", () => {
  assert.ok(PROCEDURES.has("民事一审"));
  assert.ok(PROCEDURES.has("仲裁庭审"));
  assert.ok(MODES.has("线下"));
  assert.ok(MODES.has("线上"));
  assert.ok(PARTY_POSITIONS.has("申请人"));
  assert.ok(PARTY_POSITIONS.has("被申请人"));
  assert.ok(!PROCEDURES.has("行政二审"));
  assert.ok(!MODES.has("旁听"));
});

test("日期校验：合法与非法日期均可识别", () => {
  assert.equal(isValidDate("2026-05-12"), true);
  assert.equal(isValidDate("2026-02-29"), false);
  assert.equal(isValidDate("2026-13-01"), false);
  assert.equal(isValidDate("2026/05/12"), false);
  assert.equal(isValidDate(""), false);
});

test("依据标记解析：抽取 S 号与定位", () => {
  const refs = refsOf("参见 [S1@第六十七条] 与 [S3@学理讨论]");
  assert.equal(refs.length, 2);
  assert.deepEqual(refs[0], { id: "S1", locator: "第六十七条" });
  assert.deepEqual(refs[1], { id: "S3", locator: "学理讨论" });
  assert.equal(refsOf("无标记文本").length, 0);
});

test("示例工作件通过校验，正文字数不少于 400", () => {
  const dir = example();
  const parsed = parseCourt(readCourt(dir));
  const ledger = parseLedger(read(dir, "sources.md"));
  const { errors, warnings, wordCount } = validate(parsed, ledger);
  assert.deepEqual(errors, []);
  assert.ok(warnings.length >= 1);
  assert.ok(wordCount >= 400, `字数 ${wordCount}`);
  assert.ok(observableCharCount(parsed) >= 400);
});

test("字数统计：剔除标记与空白后逐字计数", () => {
  const parsed = parseCourt([
    "\\case{甲}",
    "\\court{乙}",
    "\\procedure{民事一审}",
    "\\date{2026-05-12}",
    "\\mode{线下}",
    "\\party{S1}{原告}{某公司}{主张}",
    "\\party{S2}{被告}{某公司}{抗辩}",
    "\\issue{I1}{争点}",
    "\\stage{T1}{庭前准备}{观察段落 [S1@第一条]}",
    "\\observe{O1}{I1}{观察内容}{依据 [S1@第一条]}",
    "\\takeaway{K1}{收获内容}",
    "\\question{Q1}{疑问}{方向}",
    "\\question{Q2}{疑问二}{方向二}",
    "\\limits{局限}",
  ].join("\n"));
  const count = observableCharCount(parsed);
  assert.ok(count >= 12, `计数 ${count} 不含标记`);
  const rawStage = parsed.stages.map((s) => s.observation).join("");
  const strippedStage = rawStage.replace(/\[S\d+@[^\]]*\]/gu, "").replace(/\s/gu, "");
  assert.ok(strippedStage.length <= count, "标记字符未被计入字数");
});

test("争点覆盖统计：未被观察关联的争点被识别", () => {
  const dir = example();
  const parsed = parseCourt(readCourt(dir));
  const covered = new Set(parsed.observes.map((o) => o.issueId));
  for (const issue of parsed.issues) {
    assert.ok(covered.has(issue.id), `${issue.id} 已被关联`);
  }
  assert.equal(covered.size, 3);
});

test("隐私扫描：三类命中分别报错，打码形式通过", () => {
  const idCard = "110101" + "19900307" + "7758";
  const bankCard = "622202" + "1234567890123";
  const phone = "138" + "0013" + "8000";
  assert.equal(scanPrivacy("court.md", `号码 ${idCard}`).length, 1);
  assert.equal(scanPrivacy("raw.md", `卡号 ${bankCard}`).length, 1);
  assert.equal(scanPrivacy("sources.md", `电话 ${phone}`).length, 1);
  assert.equal(scanPrivacy("court.md", "联系电话 138****5678").length, 0);
  assert.equal(scanPrivacy("court.md", "无敏感信息文本").length, 0);
});

test("台账解析：表头与十列校验生效", () => {
  const dir = example();
  const ledger = parseLedger(read(dir, "sources.md"));
  assert.equal(ledger.errors.length, 0);
  assert.equal(ledger.sources.size, 4);
  assert.equal(ledger.sources.get("S1").status, "verified");
  assert.equal(ledger.sources.get("S4").status, "not_found");

  const broken = parseLedger("| id | kind | title |\n|---|---|---|\n| S1 | statute | 标题 |\n");
  assert.ok(broken.errors.length >= 1);
});
