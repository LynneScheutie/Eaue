import assert from "node:assert/strict";
import { join } from "node:path";
import test from "node:test";
import { example, existsSync, read, run, temp, write } from "./helpers.mjs";

const DELIVERY = join("交付", "合同审查意见书.md");

test("示例任务端到端编译成功，交付文件齐全且风险排序正确", () => {
  const dir = example();
  const res = run([dir]);
  assert.equal(res.status, 0, res.stderr);

  assert.ok(existsSync(join(dir, DELIVERY)));
  assert.ok(existsSync(join(dir, "contract.json")));

  const md = read(dir, DELIVERY);
  assert.match(md, /总体审阅意见/);
  assert.match(md, /风险总表/);
  assert.match(md, /逐条条款分析/);
  assert.match(md, /缺失条款清单/);
  assert.match(md, /谈判优先级建议/);
  assert.match(md, /待核验/);

  const json = JSON.parse(read(dir, "contract.json"));
  assert.equal(json.contract, "软件委托开发合同（教学示例）");
  assert.equal(json.stance, "中立");
  assert.equal(json.clauses.length, 4);
  assert.equal(json.risks.length, 4);
  assert.equal(json.fixes.length, 4);
  assert.equal(json.bases.length, 4);
  assert.equal(json.missing.length, 3);
  assert.deepEqual(json.risk_order, ["K1", "K3", "K2", "K4"]);
  assert.ok(json.unverified.includes("S5"));
  assert.ok(json.not_found.includes("S6"));
});

test("K 编号跳号时退出 1，且不写任何交付文件", () => {
  const dir = example();
  const review = read(dir, "review.md").replace(
    /^\\(?:clause|risk|fix|basis)\{K3\}.*$/gm,
    "",
  );
  write(dir, "review.md", review);

  const res = run([dir]);
  assert.equal(res.status, 1);
  assert.match(res.stderr, /连续|编号/);
  assert.ok(!existsSync(join(dir, "交付")));
  assert.ok(!existsSync(join(dir, "contract.json")));
});

test("缺少 risk / fix / basis 时分别退出 1，且不落盘", () => {
  const cases = [
    { cmd: "risk", label: /风险/ },
    { cmd: "fix", label: /修改建议/ },
    { cmd: "basis", label: /依据/ },
  ];
  for (const { cmd, label } of cases) {
    const dir = example();
    const review = read(dir, "review.md").replace(
      new RegExp(`^\\\\${cmd}\\{K2\\}.*$`, "gm"),
      "",
    );
    write(dir, "review.md", review);

    const res = run([dir]);
    assert.equal(res.status, 1, `${cmd} 应退出 1`);
    assert.match(res.stderr, label);
    assert.ok(!existsSync(join(dir, "交付")));
    assert.ok(!existsSync(join(dir, "contract.json")));
  }
});

test("条款原文摘录在 contract.txt 中找不到时退出 1，并指出 K 号", () => {
  const dir = example();
  const contract = read(dir, "contract.txt").replace("甲方仅获得使用权", "甲方仅得到使用权");
  write(dir, "contract.txt", contract);

  const res = run([dir]);
  assert.equal(res.status, 1);
  assert.match(res.stderr, /K1/);
  assert.match(res.stderr, /未找到/);
  assert.ok(!existsSync(join(dir, "交付")));
  assert.ok(!existsSync(join(dir, "contract.json")));
});

test("缺失条款少于一条、总体意见为空时退出 1 且不落盘", () => {
  const dirMissing = example();
  write(
    dirMissing,
    "review.md",
    read(dirMissing, "review.md").replace(/^\\missing\{M\d\}.*$/gm, ""),
  );
  const resMissing = run([dirMissing]);
  assert.equal(resMissing.status, 1);
  assert.match(resMissing.stderr, /缺失条款/);
  assert.ok(!existsSync(join(dirMissing, "交付")));

  const dirSummary = example();
  write(
    dirSummary,
    "review.md",
    read(dirSummary, "review.md").replace(/\\summary\{[^}]*\}/, "\\summary{}"),
  );
  const resSummary = run([dirSummary]);
  assert.equal(resSummary.status, 1);
  assert.match(resSummary.stderr, /总体审阅意见/);
  assert.ok(!existsSync(join(dirSummary, "交付")));
  assert.ok(!existsSync(join(dirSummary, "contract.json")));
});

test("悬空依据标记（台账不存在）时退出 1", () => {
  const dir = example();
  write(
    dir,
    "review.md",
    read(dir, "review.md").replace("[S4@第八百五十九条]", "[S9@第八百五十九条]"),
  );

  const res = run([dir]);
  assert.equal(res.status, 1);
  assert.match(res.stderr, /S9/);
  assert.match(res.stderr, /不存在|不在/);
  assert.ok(!existsSync(join(dir, "交付")));
  assert.ok(!existsSync(join(dir, "contract.json")));
});

test("not_found 来源被当依据引用时退出 1", () => {
  const dir = example();
  const sources = read(dir, "sources.md").replace("verified | 全面履行", "not_found | 全面履行");
  write(dir, "sources.md", sources);

  const res = run([dir]);
  assert.equal(res.status, 1);
  assert.match(res.stderr, /not_found/);
  assert.ok(!existsSync(join(dir, "交付")));
  assert.ok(!existsSync(join(dir, "contract.json")));
});

test("台账列数非法时退出 1 且不落盘", () => {
  const dir = example();
  const sources = `${read(dir, "sources.md")}\n| S7 | book | 缺列教材 | 某作者 | 2020 | 讲义 | 第1页 | verified | 备注 |\n`;
  write(dir, "sources.md", sources);

  const res = run([dir]);
  assert.equal(res.status, 1);
  assert.match(res.stderr, /列数/);
  assert.ok(!existsSync(join(dir, "交付")));
  assert.ok(!existsSync(join(dir, "contract.json")));
});

test("两次编译产物字节一致（确定性）", () => {
  const dirA = example();
  const dirB = example();
  const resA = run([dirA]);
  const resB = run([dirB]);
  assert.equal(resA.status, 0, resA.stderr);
  assert.equal(resB.status, 0, resB.stderr);

  for (const name of [DELIVERY, "contract.json"]) {
    assert.equal(read(dirA, name), read(dirB, name));
  }
});

test("--check-only 只校验不落盘，退出码与校验结果一致", () => {
  const dir = example();
  const res = run([dir, "--check-only"]);
  assert.equal(res.status, 0, res.stderr);
  assert.match(res.stdout, /check-only/);
  assert.ok(!existsSync(join(dir, "交付")));
  assert.ok(!existsSync(join(dir, "contract.json")));
});

test("CLI 用法与退出码：--help 退出 0，缺参与路径错误退出 2", () => {
  const help = run(["--help"]);
  assert.equal(help.status, 0);
  assert.match(help.stdout, /用法/);

  const missing = run([]);
  assert.equal(missing.status, 2);

  const badDir = run([join(temp(), "no-such-dir")]);
  assert.equal(badDir.status, 2);
});
