import assert from "node:assert/strict";
import test from "node:test";
import {
  DEFAULT_WEIGHTS,
  normalizeWeights,
  rankCandidates,
  scoreCandidate,
} from "../scripts/core.mjs";

const cand = (id, num, novelty, feasibility, availability, difficulty) => ({
  id,
  num,
  title: `题目 ${id}`,
  novelty,
  feasibility,
  availability,
  difficulty,
  note: "",
});

test("默认权重与契约字面量一致", () => {
  assert.deepEqual(DEFAULT_WEIGHTS, { n: 0.3, f: 0.3, d: 0.25, w: 0.15 });
  const { weights, error } = normalizeWeights(undefined);
  assert.equal(error, null);
  assert.deepEqual(weights, DEFAULT_WEIGHTS);
});

test("自定义权重按总和归一化", () => {
  const { weights, error } = normalizeWeights("1,1,1,1");
  assert.equal(error, null);
  assert.equal(weights.n, 0.25);
  assert.equal(weights.f, 0.25);
  assert.equal(weights.d, 0.25);
  assert.equal(weights.w, 0.25);
});

test("非法权重返回错误：负数、全零、个数不对、非数字", () => {
  assert.match(normalizeWeights("-1,0,0,0").error, /非负/);
  assert.match(normalizeWeights("0,0,0,0").error, /同时为 0/);
  assert.match(normalizeWeights("1,2,3").error, /四个/);
  assert.match(normalizeWeights("a,b,c,d").error, /非负数字/);
});

test("得分公式：难度按 6−分值 折成易度计入", () => {
  const c = cand("T1", 1, 4, 4, 4, 3);
  // 0.3*4 + 0.3*4 + 0.25*4 + 0.15*(6-3) = 1.2+1.2+1.0+0.45 = 3.85
  assert.equal(scoreCandidate(c, DEFAULT_WEIGHTS), 3.85);

  const highRisk = cand("T5", 5, 5, 2, 3, 4);
  // 1.5+0.6+0.75+0.3 = 3.15
  assert.equal(scoreCandidate(highRisk, DEFAULT_WEIGHTS), 3.15);
});

test("同分按 T 编号升序稳定排序", () => {
  const list = [cand("T2", 2, 3, 3, 3, 3), cand("T1", 1, 3, 3, 3, 3)];
  const ranked = rankCandidates(list, DEFAULT_WEIGHTS);
  assert.equal(ranked[0].id, "T1");
  assert.equal(ranked[1].id, "T2");
  assert.equal(ranked[0].score, ranked[1].score);
});

test("排序按得分降序，不保留输入顺序", () => {
  const list = [cand("T1", 1, 3, 4, 4, 2), cand("T2", 2, 4, 4, 4, 3)];
  const ranked = rankCandidates(list, DEFAULT_WEIGHTS);
  assert.equal(ranked[0].id, "T2"); // 3.85 高于 3.7
  assert.equal(ranked[1].id, "T1");
});
