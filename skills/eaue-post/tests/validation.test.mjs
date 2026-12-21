import { test } from "node:test";
import assert from "node:assert/strict";
import { makePost, compilePost, BASE_LEDGER } from "./helpers.mjs";

function expectFail(postText, ledgerText, snippet) {
  const { result } = compilePost(postText, ledgerText);
  assert.equal(result.status, 1, `应校验失败：${snippet}`);
  assert.ok(result.stderr.includes(snippet), `报错应包含「${snippet}」：${result.stderr}`);
}

test("硬门槛：平台枚举非法", () => {
  expectFail(makePost({ platform: "短视频" }), BASE_LEDGER, "平台取值非法");
});

test("硬门槛：受众枚举非法", () => {
  expectFail(makePost({ audience: "网民" }), BASE_LEDGER, "受众取值非法");
});

test("硬门槛：目标字数非 300–5000 整数", () => {
  expectFail(makePost({ words: "120" }), BASE_LEDGER, "目标字数必须为 300–5000 的正整数");
  expectFail(makePost({ words: "abc" }), BASE_LEDGER, "目标字数必须为 300–5000 的正整数");
});

test("硬门槛：主标题为空、备选标题不足 2 条", () => {
  expectFail(makePost({ title: "" }), BASE_LEDGER, "缺少 \\title{} 主标题");
  expectFail(makePost({ alts: ["只有一条"] }), BASE_LEDGER, "备选标题至少 2 条");
});

test("硬门槛：必需段落为空", () => {
  for (const [field, label] of [
    ["hook", "导语"],
    ["background", "背景"],
    ["takeaway", "要点速记"],
    ["risk", "误区与风险提示"],
    ["limits", "信息局限"],
    ["disclaimer", "普法声明"],
  ]) {
    expectFail(makePost({ [field]: "" }), BASE_LEDGER, label);
  }
});

test("硬门槛：争点编号跳号", () => {
  const post = makePost({
    issues: [
      { id: "P1", issue: "争点一", rule: "规则一", cite: "[S1@第三条]", apply: "分析一" },
      { id: "P3", issue: "争点三", rule: "规则三", cite: "[S2@第十条]", apply: "分析三" },
    ],
  });
  expectFail(post, BASE_LEDGER, "争点编号未连续");
});

test("硬门槛：争点缺少 rule 或 apply", () => {
  const noRule = makePost();
  expectFail(noRule.replace(/^\\rule\{P2\}.*\n/m, ""), BASE_LEDGER, "争点 P2 缺少 \\rule{}");
  const noApply = makePost();
  expectFail(noApply.replace(/^\\apply\{P2\}.*\n/m, ""), BASE_LEDGER, "争点 P2 缺少 \\apply{}");
});

test("硬门槛：规则既无台账依据也未写待核验", () => {
  const issues = makePost({}).split("\n").map((line) =>
    line.replace(/^\\rule\{P1\}\{([^{}]*)\}\{[^{}]*\}$/u, "\\rule{P1}{$1}{}"),
  );
  expectFail(issues.join("\n"), BASE_LEDGER, "缺少依据");
});

test("硬门槛：字数超出 ±20% 区间", () => {
  const short = makePost({
    hook: "短",
    background: "短",
    takeaway: "短",
    risk: "短",
    limits: "短",
    issues: [
      { id: "P1", issue: "争点", rule: "规则", cite: "[S1@第三条]", apply: "分析" },
    ],
  });
  expectFail(short, BASE_LEDGER, "不在目标 1200 字 ±20% 区间");
});

test("硬门槛：出现绝对承诺词", () => {
  expectFail(makePost({ hook: "这种官司包赢。" }), BASE_LEDGER, "包赢");
  expectFail(makePost({ hook: "胜诉把握 100% 胜。" }), BASE_LEDGER, "100% 胜");
});

test("硬门槛：悬空引用与 not_found 当依据", () => {
  const dangling = makePost({});
  expectFail(dangling.replace("[S1@第三条]", "[S9@第三条]"), BASE_LEDGER, "不在 sources.md 台账中");

  const ledgerNotFound = BASE_LEDGER.replace("| S3 | journal | 教学示例学理观点（化名） | 教学化名作者 | 2023 | 教学刊名 | 观点部分 |  | unverified | 仅见二手转述，待查原文 |",
    "| S3 | journal | 教学示例学理观点（化名） | 教学化名作者 | 2023 | 教学刊名 | 观点部分 |  | not_found | 未找到原文 |");
  expectFail(makePost({}), ledgerNotFound, "not_found，不得在正文中作为依据");
});

test("硬门槛：台账列数与枚举非法", () => {
  const badKind = BASE_LEDGER.replace("journal", "video");
  expectFail(makePost({}), badKind, "来源类型非法");

  const badStatus = BASE_LEDGER.replace("verified", "checked");
  expectFail(makePost({}), badStatus, "核验状态非法");
});

test("隐私门槛：身份证号、银行卡号、手机号命中即失败", () => {
  // 号码在测试代码内部拼接，避免在示例与说明中写出完整号码串。
  const idCard = "11010119900101" + "123" + "4";
  const bankCard = "6222" + "0000" + "0000" + "0000";
  const phone = "1" + "38" + "0000" + "0000";

  expectFail(makePost({ hook: `当事人证件号 ${idCard}。` }), BASE_LEDGER, "完整身份证号");
  expectFail(makePost({ hook: `银行卡号 ${bankCard}。` }), BASE_LEDGER, "完整银行卡号");
  expectFail(makePost({ hook: `联系电话 ${phone}。` }), BASE_LEDGER, "完整手机号");
});

test("隐私门槛：打码号码与化名视为合规", () => {
  const masked = makePost({ note: "联系电话 138****5678，当事人为张某。" });
  const { result } = compilePost(masked);
  assert.equal(result.status, 0, result.stderr);
});
