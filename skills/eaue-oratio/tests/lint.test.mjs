import assert from "node:assert/strict";
import test from "node:test";
import { compileTask } from "../scripts/core.mjs";
import { lint } from "../scripts/lint.mjs";
import { run, task } from "./helpers.mjs";

const ARTICLE = `@title 语体测试
@genre 演讲稿
@minutes 3

# 开场
${"这是一句很长的句子".repeat(10)}。

# 主体
众所周知，这个问题非常重要。我们首先要重视，其次要落实，最后要总结。
`;

test("lint 命中长句、空话与机械三段", () => {
  const dir = task({ "article.txt": ARTICLE });
  const result = lint(compileTask(dir));
  const rules = new Set(result.findings.map((item) => item.rule));
  assert.ok(rules.has("长句"));
  assert.ok(rules.has("空话"));
  assert.ok(rules.has("机械三段"));
  assert.ok(result.stats.longestSentence > 60);
});

test("lint CLI 输出 JSON 报告", () => {
  const dir = task({ "article.txt": ARTICLE });
  const result = run("lint.mjs", [dir, "--json"]);
  assert.equal(result.status, 0, result.stderr);
  const report = JSON.parse(result.stdout);
  assert.ok(Array.isArray(report.findings));
  assert.ok(report.stats.paragraphs >= 2);
});