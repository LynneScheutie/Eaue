import assert from "node:assert/strict";
import { join } from "node:path";
import test from "node:test";
import { example, existsSync, read, run, temp, write } from "./helpers.mjs";

test("示例复盘端到端成功，报告总分、六维概览与改进清单齐全", () => {
  const dir = example();
  const res = run("review.mjs", [dir]);
  assert.equal(res.status, 0, res.stderr);
  assert.ok(existsSync(join(dir, "交付", "复盘报告.md")));

  const report = read(dir, join("交付", "复盘报告.md"));
  assert.match(report, /总分：23\/30/);
  assert.match(report, /平均：3\.83\/5/);
  for (const dim of ["论点命中", "法律依据", "证据运用", "临场回应", "表达节奏", "时间控制"]) {
    assert.match(report, new RegExp(dim));
  }
  assert.match(report, /补强二手商品现状买卖规则的类案检索/);
  assert.match(report, /预留交叉询问与法官问答时间/);
});

test("缺少维度打分时退出 1 且不落盘", () => {
  const dir = example();
  const review = read(dir, "review.md").replace(/\\score\{时间控制\}\{[^{}]*\}\{[^{}]*\}\n?/g, "");
  write(dir, "review.md", review);

  const res = run("review.mjs", [dir]);
  assert.equal(res.status, 1);
  assert.match(res.stderr, /缺少维度打分：时间控制/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("分值越界（非 1–5 整数）时退出 1 且不落盘", () => {
  const dir = example();
  const review = read(dir, "review.md").replace("\\score{论点命中}{4}", "\\score{论点命中}{7}");
  write(dir, "review.md", review);

  const res = run("review.mjs", [dir]);
  assert.equal(res.status, 1);
  assert.match(res.stderr, /分值须为 1–5 的整数/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("维度名称非法时退出 1 且不落盘", () => {
  const dir = example();
  const review = read(dir, "review.md").replace("\\score{论点命中}", "\\score{论证说服力}");
  write(dir, "review.md", review);

  const res = run("review.mjs", [dir]);
  assert.equal(res.status, 1);
  assert.match(res.stderr, /复盘维度非法/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("复盘 CLI 用法与退出码：--help 退出 0，缺参与路径错误退出 2", () => {
  const help = run("review.mjs", ["--help"]);
  assert.equal(help.status, 0);
  assert.match(help.stdout, /用法/);

  const missing = run("review.mjs", []);
  assert.equal(missing.status, 2);

  const badDir = run("review.mjs", [join(temp(), "no-such-dir")]);
  assert.equal(badDir.status, 2);
});
