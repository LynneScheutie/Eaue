import { test } from "node:test";
import assert from "node:assert/strict";
import {
  countWords,
  bannedHits,
  checkPrivacy,
  parseLedger,
  parsePost,
  validate,
  PLATFORMS,
  AUDIENCES,
} from "../scripts/core.mjs";
import { makePost, BASE_LEDGER } from "./helpers.mjs";

test("字数统计：汉字计 1，连续英文/数字串计 1，剔除引用标记与空白", () => {
  assert.equal(countWords("AI 生成图 123"), 5);
  assert.equal(countWords("[S1@第三条]生成"), 2);
  assert.equal(countWords("   \n\t"), 0);
  assert.equal(countWords("著作权法"), 4);
});

test("禁词检测：命中绝对承诺词，正常文本不命中", () => {
  assert.deepEqual(bannedHits("这种官司包赢"), ["包赢"]);
  assert.ok(bannedHits("必然胜诉").includes("必然胜诉"));
  assert.deepEqual(bannedHits("本文不承诺结果"), []);
});

test("隐私检测：拼接号码可被识别，打码形式不命中", () => {
  const phone = "1" + "38" + "0000" + "0000";
  const idCard = "11010119900101" + "123" + "4";
  const bankCard = "6222" + "0000" + "0000" + "0000";
  assert.equal(checkPrivacy(phone, "post.md").length, 1);
  assert.equal(checkPrivacy(idCard, "post.md").length, 1);
  assert.equal(checkPrivacy(bankCard, "post.md").length, 1);
  assert.equal(checkPrivacy("联系电话 138****5678", "post.md").length, 0);
});

test("台账解析：表头、列数与枚举非法时报错", () => {
  const ok = parseLedger(BASE_LEDGER);
  assert.equal(ok.errors.length, 0);
  assert.equal(ok.sources.size, 3);

  const badKind = parseLedger(BASE_LEDGER.replace("journal", "video"));
  assert.ok(badKind.errors.some((e) => e.includes("来源类型非法")));

  const badStatus = parseLedger(BASE_LEDGER.replace("verified", "checked"));
  assert.ok(badStatus.errors.some((e) => e.includes("核验状态非法")));
});

test("枚举与结构校验：平台/受众必须落在枚举内", () => {
  assert.ok(PLATFORMS.includes("微信公众号"));
  assert.ok(AUDIENCES.includes("社会公众"));

  const post = parsePost(makePost({ platform: "短视频" }));
  const ledger = parseLedger(BASE_LEDGER);
  const result = validate(post, ledger, makePost({ platform: "短视频" }), BASE_LEDGER);
  assert.ok(result.errors.some((e) => e.includes("平台取值非法")));
});

test("解析：争点、规则、分析与标签正确归集", () => {
  const post = parsePost(makePost());
  assert.equal(post.title, "AI 生成图片有没有著作权？");
  assert.equal(post.alts.length, 2);
  assert.equal(post.issues.size, 3);
  assert.equal(post.rules.size, 3);
  assert.equal(post.applies.size, 3);
  assert.equal(post.hashtags.size, 4);
  assert.equal(post.rules.get("P2").cite, "待核验");
});
