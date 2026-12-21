import assert from "node:assert/strict";
import test from "node:test";
import {
  normalizeText,
  parseChineseNumber,
  parseStatuteFile,
} from "../scripts/core.mjs";

test("中文数字条号解析：个、十、百", () => {
  assert.equal(parseChineseNumber("一"), 1);
  assert.equal(parseChineseNumber("五"), 5);
  assert.equal(parseChineseNumber("十"), 10);
  assert.equal(parseChineseNumber("十一"), 11);
  assert.equal(parseChineseNumber("二十"), 20);
  assert.equal(parseChineseNumber("一百二十"), 120);
  assert.equal(parseChineseNumber("三"), 3);
  assert.equal(parseChineseNumber("12"), 12);
});

test("归一化：全半角标点、空白与换行差异视为一致", () => {
  assert.equal(
    normalizeText("（一） 未经许可\n在同一种商品"),
    normalizeText("(一)未经许可在同一种商品"),
  );
  assert.equal(normalizeText("  第一条  "), "第一条");
  assert.equal(
    normalizeText("分类分级保护；重要数据、核心数据"),
    normalizeText("分类分级保护;重要数据,核心数据"),
  );
});

test("条文切分：识别普通条号、之一后缀与首行元信息", () => {
  const raw = [
    "示范条例|2026 年版",
    "第一条 为规范数据处理活动，制定本条例。",
    "第十条之一 数据处理者应当履行告知义务。",
    "第十条之二 重要数据处理者应当开展安全评估。",
  ].join("\n");
  const statute = parseStatuteFile(raw);
  assert.equal(statute.order.length, 3);
  assert.ok(statute.articles.has("第1条"));
  assert.ok(statute.articles.has("第10条之1"));
  assert.ok(statute.articles.has("第10条之2"));
  assert.match(statute.articles.get("第1条").body, /为规范数据处理活动/);
  assert.match(statute.articles.get("第10条之1").body, /告知义务/);
});

test("摘录匹配：归一化后片段可在条文中找到", () => {
  const body = "数据处理者应当按照分类分级要求，对重要数据采取管理措施。";
  assert.ok(normalizeText(body).includes(normalizeText("按照分类分级要求")));
  assert.ok(normalizeText(body).includes(normalizeText("重要数据采取管理措施")));
  assert.equal(normalizeText(body).includes(normalizeText("不存在的片段")), false);
});

test("条号重复时报错", () => {
  const raw = ["第一条 内容甲。", "第一条 内容乙。"].join("\n");
  assert.throws(() => parseStatuteFile(raw), /条号重复/);
});
