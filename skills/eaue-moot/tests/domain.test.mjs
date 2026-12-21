import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import {
  REVIEW_DIMENSIONS,
  compileTask,
  parseReview,
  reviewLevel,
  reviewSummary,
} from "../scripts/core.mjs";
import { example } from "./helpers.mjs";

function readReview(dir) {
  return readFileSync(join(dir, "review.md"), "utf8");
}

test("复盘总分与平均分按六维确定性计算，主张结构完整", () => {
  const dir = example();
  const result = compileTask(dir);
  assert.equal(result.claims.length, 3);
  for (const claim of result.claims) {
    assert.ok(claim.bases.length >= 1, `${claim.id} 至少一条依据`);
    assert.ok(claim.proofs.length + claim.admits.length >= 1, `${claim.id} 至少一条待证事实或自认`);
    assert.ok(result.arguments.some((a) => a.claimId === claim.id), `${claim.id} 有论证支撑`);
  }

  const session = parseReview(readReview(dir))[0];
  const summary = reviewSummary(session);
  assert.equal(summary.total, 23);
  assert.equal(summary.max, 30);
  assert.equal(summary.average, 3.83);
});

test("分值等级映射：1–2 薄弱，3 中等，4–5 良好", () => {
  assert.equal(reviewLevel(1), "薄弱");
  assert.equal(reviewLevel(2), "薄弱");
  assert.equal(reviewLevel(3), "中等");
  assert.equal(reviewLevel(4), "良好");
  assert.equal(reviewLevel(5), "良好");
});

test("parseReview：六维齐全时解析为场次，缺失维度抛错", () => {
  const valid = [
    "\\session{R1}{2026-12-18}{原告方代理人}",
    ...REVIEW_DIMENSIONS.map((dim) => `\\score{${dim}}{3}{评语}`),
    "\\next{改进项一}",
  ].join("\n");
  const sessions = parseReview(valid);
  assert.equal(sessions.length, 1);
  assert.equal(sessions[0].scores.size, 6);
  assert.deepEqual(sessions[0].nexts, ["改进项一"]);

  const missing = valid.replace("\\score{时间控制}{3}{评语}", "");
  assert.throws(() => parseReview(missing), /缺少维度打分：时间控制/);
});

test("parseReview：分值越界、非法维度、重复打分均抛错", () => {
  const base = [
    "\\session{R1}{2026-12-18}{辩方代理人}",
    ...REVIEW_DIMENSIONS.map((dim) => `\\score{${dim}}{3}{评语}`),
  ].join("\n");

  assert.throws(() => parseReview(base.replace("{3}{评语}", "{0}{评语}")), /分值须为 1–5/);
  assert.throws(() => parseReview(base.replace("论点命中", "论点偏差")), /复盘维度非法/);

  const duplicate = base + "\n\\score{论点命中}{4}{补充评语}\n";
  assert.throws(() => parseReview(duplicate), /重复打分/);
});

test("示例卡片内容不含 Tab 或换行，数量达标", () => {
  const result = compileTask(example());
  assert.ok(result.cards.length >= 4);
  for (const card of result.cards) {
    assert.ok(card.front && card.back);
    assert.doesNotMatch(card.front, /[\t\n]/);
    assert.doesNotMatch(card.back, /[\t\n]/);
  }
});

test("示例复盘解析得到总分与平均分，场次标记为 R1", () => {
  const dir = example();
  const session = parseReview(readReview(dir))[0];
  assert.equal(session.id, "R1");
  const { total, average } = reviewSummary(session);
  assert.equal(total, 23);
  assert.equal(average, 3.83);
});
