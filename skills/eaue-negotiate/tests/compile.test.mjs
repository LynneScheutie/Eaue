import assert from "node:assert/strict";
import { join } from "node:path";
import test from "node:test";
import { example, existsSync, read, run, temp, write } from "./helpers.mjs";

test("示例任务端到端编译成功，交付文件齐全且内容正确", () => {
  const dir = example();
  const res = run("compile.mjs", [dir]);
  assert.equal(res.status, 0, res.stderr);

  assert.ok(existsSync(join(dir, "交付", "谈判方案.md")));
  assert.ok(existsSync(join(dir, "negotiation.json")));

  const md = read(dir, join("交付", "谈判方案.md"));
  for (const section of [
    "争议与目标",
    "利益地图",
    "BATNA",
    "ZOPA",
    "方案包对比",
    "开价与让步阶梯",
    "底线条款",
    "分阶段谈判剧本",
    "破裂风险与应对",
    "伦理提示",
  ]) {
    assert.match(md, new RegExp(section));
  }
  for (const phase of ["开场", "试探", "报价", "交换", "收尾"]) {
    assert.match(md, new RegExp(`### ${phase}`));
  }
  assert.match(md, /unverified/);

  const json = JSON.parse(read(dir, "negotiation.json"));
  assert.equal(json.interests.length, 6);
  assert.equal(json.batnas.length, 2);
  assert.equal(json.options.length, 3);
  assert.equal(json.steps.length, 3);
  assert.equal(json.redlines.length, 2);
  assert.equal(json.lines.length, 6);
  assert.equal(json.risks.length, 2);
  assert.equal(json.warnings.length, 1);
  assert.equal(json.citations.length, 5);
});

test("利益编号跳号时退出 1，且不写任何交付文件", () => {
  const dir = example();
  let md = read(dir, "negotiation.md");
  md = md.replace(/\\int\{我方\}\{I3\}\{[^{}]*\}\{[^{}]*\}\{[^{}]*\}\n?/g, "");
  write(dir, "negotiation.md", md);

  const res = run("compile.mjs", [dir]);
  assert.equal(res.status, 1);
  assert.match(res.stderr, /编号不连续/);
  assert.ok(!existsSync(join(dir, "交付")));
  assert.ok(!existsSync(join(dir, "negotiation.json")));
});

test("我方缺少利益时退出 1 且不落盘", () => {
  const dir = example();
  const md = read(dir, "negotiation.md").replace(/\\int\{我方\}\{I\d+\}\{[^{}]*\}\{[^{}]*\}\{[^{}]*\}\n?/g, "");
  write(dir, "negotiation.md", md);

  const res = run("compile.mjs", [dir]);
  assert.equal(res.status, 1);
  assert.match(res.stderr, /我方利益至少一条/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("对方缺少利益时退出 1 且不落盘", () => {
  const dir = example();
  const md = read(dir, "negotiation.md").replace(/\\int\{对方\}\{I\d+\}\{[^{}]*\}\{[^{}]*\}\{[^{}]*\}\n?/g, "");
  write(dir, "negotiation.md", md);

  const res = run("compile.mjs", [dir]);
  assert.equal(res.status, 1);
  assert.match(res.stderr, /对方利益至少一条/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("我方缺少 BATNA 时退出 1 且不落盘", () => {
  const dir = example();
  const md = read(dir, "negotiation.md").replace(/\\batna\{我方\}\{[^{}]*\}\{[^{}]*\}\{[^{}]*\}\n?/g, "");
  write(dir, "negotiation.md", md);

  const res = run("compile.mjs", [dir]);
  assert.equal(res.status, 1);
  assert.match(res.stderr, /我方 BATNA 至少一条/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("BATNA 改善措施字段为空时退出 1 且不落盘", () => {
  const dir = example();
  let md = read(dir, "negotiation.md");
  md = md.replace(/(\\batna\{我方\}\{[^{}]*\}\{[^{}]*\})\{[^{}]*\}/, "$1{}");
  write(dir, "negotiation.md", md);

  const res = run("compile.mjs", [dir]);
  assert.equal(res.status, 1);
  assert.match(res.stderr, /四字段均不得为空/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("ZOPA 为空时退出 1 且不落盘", () => {
  const dir = example();
  const md = read(dir, "negotiation.md").replace(/\\zopa\{[^{}]*\}/, "\\zopa{}");
  write(dir, "negotiation.md", md);

  const res = run("compile.mjs", [dir]);
  assert.equal(res.status, 1);
  assert.match(res.stderr, /\\zopa/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("方案包少于 2 个时退出 1 且不落盘", () => {
  const dir = example();
  const md = read(dir, "negotiation.md").replace(/\\option\{N[23]\}\{[^{}]*\}\{[^{}]*\}\{[^{}]*\}\{[^{}]*\}\n?/g, "");
  write(dir, "negotiation.md", md);

  const res = run("compile.mjs", [dir]);
  assert.equal(res.status, 1);
  assert.match(res.stderr, /方案包 \\option 至少 2 个/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("方案包附带条件为空时退出 1 且不落盘", () => {
  const dir = example();
  let md = read(dir, "negotiation.md");
  md = md.replace(/(\\option\{N1\}\{[^{}]*\}\{[^{}]*\}\{[^{}]*\})\{[^{}]*\}/, "$1{}");
  write(dir, "negotiation.md", md);

  const res = run("compile.mjs", [dir]);
  assert.equal(res.status, 1);
  assert.match(res.stderr, /附带条件均不得为空/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("底线条款少于 1 条时退出 1 且不落盘", () => {
  const dir = example();
  const md = read(dir, "negotiation.md").replace(/\\redline\{L\d+\}\{[^{}]*\}\{[^{}]*\}\n?/g, "");
  write(dir, "negotiation.md", md);

  const res = run("compile.mjs", [dir]);
  assert.equal(res.status, 1);
  assert.match(res.stderr, /底线条款 \\redline 至少 1 条/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("让步阶梯少于 2 条时退出 1 且不落盘", () => {
  const dir = example();
  const md = read(dir, "negotiation.md").replace(/\\step\{C[23]\}\{[^{}]*\}\{[^{}]*\}\n?/g, "");
  write(dir, "negotiation.md", md);

  const res = run("compile.mjs", [dir]);
  assert.equal(res.status, 1);
  assert.match(res.stderr, /让步阶梯 \\step 至少 2 条/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("让步阶梯编号跳号时退出 1 且不落盘", () => {
  const dir = example();
  const md = read(dir, "negotiation.md").replace(/\\step\{C2\}\{[^{}]*\}\{[^{}]*\}\n?/g, "");
  write(dir, "negotiation.md", md);

  const res = run("compile.mjs", [dir]);
  assert.equal(res.status, 1);
  assert.match(res.stderr, /编号不连续/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("剧本少于 5 条时退出 1 且不落盘", () => {
  const dir = example();
  const md = read(dir, "negotiation.md").replace(/\\line\{S[456]\}\{[^{}]*\}\{[^{}]*\}\{[^{}]*\}\n?/g, "");
  write(dir, "negotiation.md", md);

  const res = run("compile.mjs", [dir]);
  assert.equal(res.status, 1);
  assert.match(res.stderr, /谈判剧本 \\line 至少 5 条/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("剧本缺少开场阶段时退出 1 且不落盘", () => {
  const dir = example();
  let n = 0;
  const md = read(dir, "negotiation.md")
    .split("\n")
    .filter((line) => !/\\line\{S\d+\}\{开场\}/.test(line))
    .map((line) => {
      const m = /\\line\{S(\d+)\}/.exec(line);
      if (!m) return line;
      n += 1;
      return line.replace(/S\d+/, `S${n}`);
    })
    .join("\n");
  write(dir, "negotiation.md", md);

  const res = run("compile.mjs", [dir]);
  assert.equal(res.status, 1);
  assert.match(res.stderr, /未覆盖阶段：开场/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("破裂风险少于 1 条时退出 1 且不落盘", () => {
  const dir = example();
  const md = read(dir, "negotiation.md").replace(/\\risk\{R\d+\}\{[^{}]*\}\{[^{}]*\}\n?/g, "");
  write(dir, "negotiation.md", md);

  const res = run("compile.mjs", [dir]);
  assert.equal(res.status, 1);
  assert.match(res.stderr, /破裂风险 \\risk 至少 1 条/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("伦理提示为空时退出 1 且不落盘", () => {
  const dir = example();
  const md = read(dir, "negotiation.md").replace(/\\ethics\{[^{}]*\}/, "\\ethics{}");
  write(dir, "negotiation.md", md);

  const res = run("compile.mjs", [dir]);
  assert.equal(res.status, 1);
  assert.match(res.stderr, /\\ethics/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("悬空依据标记（台账不存在）时退出 1 且不落盘", () => {
  const dir = example();
  const md = read(dir, "negotiation.md").replace("[S1@第五百七十七条]", "[S9@第五百七十七条]");
  write(dir, "negotiation.md", md);

  const res = run("compile.mjs", [dir]);
  assert.equal(res.status, 1);
  assert.match(res.stderr, /S9/);
  assert.match(res.stderr, /不存在/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("not_found 来源被引用时退出 1 且不落盘", () => {
  const dir = example();
  const md = read(dir, "negotiation.md").replace("[S1@第五百七十七条]", "[S5@第五百七十七条]");
  write(dir, "negotiation.md", md);

  const res = run("compile.mjs", [dir]);
  assert.equal(res.status, 1);
  assert.match(res.stderr, /not_found/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("台账列数或枚举非法时退出 1 且不落盘", () => {
  const dir = example();
  write(dir, "sources.md", [
    "## 来源",
    "",
    "| id | kind | title | creator | date | container | locator | url | status | note |",
    "|---|---|---|---|---|---|---|---|---|---|",
    "| S1 | alien | 某文献 | 某人 | 2026 | 某刊 | 第1页 |  | verified | 类型非法 |",
  ].join("\n"));

  const res = run("compile.mjs", [dir]);
  assert.equal(res.status, 1);
  assert.match(res.stderr, /来源类型非法/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("两次编译产物字节一致（确定性）", () => {
  const dirA = example();
  const dirB = example();
  const resA = run("compile.mjs", [dirA]);
  const resB = run("compile.mjs", [dirB]);
  assert.equal(resA.status, 0, resA.stderr);
  assert.equal(resB.status, 0, resB.stderr);

  for (const name of [join("交付", "谈判方案.md"), "negotiation.json"]) {
    assert.equal(read(dirA, name), read(dirB, name));
  }
});

test("CLI 用法与退出码：--help 退出 0，缺参与路径错误退出 2", () => {
  const help = run("compile.mjs", ["--help"]);
  assert.equal(help.status, 0);
  assert.match(help.stdout, /用法/);

  const missing = run("compile.mjs", []);
  assert.equal(missing.status, 2);

  const badDir = run("compile.mjs", [join(temp(), "no-such-dir")]);
  assert.equal(badDir.status, 2);
});
