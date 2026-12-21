import assert from "node:assert/strict";
import test from "node:test";
import { normalizeText } from "../scripts/core.mjs";

test("归一化：全半角标点、空白与换行差异视为一致", () => {
  assert.equal(
    normalizeText("（一） 开发成果\n归乙方所有"),
    normalizeText("(一)开发成果归乙方所有"),
  );
  assert.equal(normalizeText("  第五百八十五条  "), "第五百八十五条");
  assert.equal(
    normalizeText("甲方　仅获得使用权；验收以满意为准。"),
    normalizeText("甲方仅获得使用权;验收以满意为准."),
  );
});

test("归一化子串匹配：摘录带换行、全角空格时仍能在合同原文中找到", () => {
  const contract = [
    "第四条 知识产权归属",
    "开发成果的全部知识产权归乙方所有，",
    "甲方仅获得使用权。",
  ].join("\n");
  const excerpt = "开发成果的全部知识产权归乙方所有，\n甲方仅获得使用权。";
  const normalizedContract = normalizeText(contract);
  const normalizedExcerpt = normalizeText(excerpt);
  assert.ok(normalizedContract.includes(normalizedExcerpt));
});

test("归一化不抹平真实文字差异", () => {
  const a = normalizeText("甲方仅获得使用权");
  const b = normalizeText("甲方仅得到使用权");
  assert.notEqual(a, b);
  assert.ok(!normalizeText("甲方仅得到使用权。").includes(a));
});
