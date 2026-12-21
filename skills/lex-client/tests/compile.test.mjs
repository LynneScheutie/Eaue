import assert from "node:assert/strict";
import { join } from "node:path";
import test from "node:test";
import { example, existsSync, read, run, temp, write } from "./helpers.mjs";

test("示例任务端到端编译成功，交付文件齐全且内容正确", () => {
  const dir = example();
  const res = run("compile.mjs", [dir]);
  assert.equal(res.status, 0, res.stderr);

  assert.ok(existsSync(join(dir, "交付", "法律咨询意见书.md")));
  assert.ok(existsSync(join(dir, "交付", "访谈提纲.md")));
  assert.ok(existsSync(join(dir, "consult.json")));

  const md = read(dir, join("交付", "法律咨询意见书.md"));
  for (const section of [
    "事实摘要",
    "法律分析",
    "方案比较",
    "风险与局限",
    "行动清单",
    "还需确认的问题",
    "声明",
  ]) {
    assert.match(md, new RegExp(section));
  }
  for (const source of ["已知", "当事人陈述", "待核实"]) {
    assert.match(md, new RegExp(source));
  }
  assert.match(md, /方案比较/);
  assert.match(md, /O1|O2|O3/);
  assert.match(md, /unverified/);

  const interview = read(dir, join("交付", "访谈提纲.md"));
  for (const id of ["S1", "S2", "S3", "S4", "S5"]) assert.match(interview, new RegExp(id));

  const json = JSON.parse(read(dir, "consult.json"));
  assert.equal(json.client, "王某");
  assert.equal(json.facts.length, 3);
  assert.equal(json.issues.length, 3);
  assert.equal(json.advice.length, 3);
  assert.equal(json.options.length, 3);
  assert.equal(json.todos.length, 3);
  assert.equal(json.followups.length, 3);
  assert.equal(json.slots.length, 5);
  assert.equal(json.warnings.length, 1);
});

test("缺少事实条目时退出 1，且不写任何交付文件", () => {
  const dir = example();
  const intake = read(dir, "intake.md").replace(/\\fact\{F\d+\}\{[^{}]*\}\{[^{}]*\}\n?/g, "");
  write(dir, "intake.md", intake);

  const res = run("compile.mjs", [dir]);
  assert.equal(res.status, 1);
  assert.match(res.stderr, /\\fact/);
  assert.ok(!existsSync(join(dir, "交付")));
  assert.ok(!existsSync(join(dir, "consult.json")));
});

test("缺少争点时退出 1 且不落盘", () => {
  const dir = example();
  const intake = read(dir, "intake.md").replace(/\\issue\{I\d+\}\{[^{}]*\}\n?/g, "");
  write(dir, "intake.md", intake);

  const res = run("compile.mjs", [dir]);
  assert.equal(res.status, 1);
  assert.match(res.stderr, /\\issue/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("缺少法律分析时退出 1 且不落盘", () => {
  const dir = example();
  const intake = read(dir, "intake.md").replace(/\\advice\{A\d+\}\{[^{}]*\}\{[^{}]*\}\{[^{}]*\}\n?/g, "");
  write(dir, "intake.md", intake);

  const res = run("compile.mjs", [dir]);
  assert.equal(res.status, 1);
  assert.match(res.stderr, /\\advice/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("方案少于 2 条时退出 1 且不落盘", () => {
  const dir = example();
  let intake = read(dir, "intake.md");
  intake = intake.replace(/\\option\{O2\}\{[^{}]*\}\{[^{}]*\}\{[^{}]*\}\n?/g, "");
  intake = intake.replace(/\\option\{O3\}\{[^{}]*\}\{[^{}]*\}\{[^{}]*\}\n?/g, "");
  write(dir, "intake.md", intake);

  const res = run("compile.mjs", [dir]);
  assert.equal(res.status, 1);
  assert.match(res.stderr, /\\option/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("缺少行动事项时退出 1 且不落盘", () => {
  const dir = example();
  const intake = read(dir, "intake.md").replace(/\\todo\{T\d+\}\{[^{}]*\}\{[^{}]*\}\n?/g, "");
  write(dir, "intake.md", intake);

  const res = run("compile.mjs", [dir]);
  assert.equal(res.status, 1);
  assert.match(res.stderr, /\\todo/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("缺少局限说明或伦理声明时退出 1 且不落盘", () => {
  const dir = example();
  let intake = read(dir, "intake.md").replace(/\\limits\{[^{}]*\}\n?/g, "");
  write(dir, "intake.md", intake);

  let res = run("compile.mjs", [dir]);
  assert.equal(res.status, 1);
  assert.match(res.stderr, /\\limits/);
  assert.ok(!existsSync(join(dir, "交付")));

  const dir2 = example();
  intake = read(dir2, "intake.md").replace(/\\ethics\{[^{}]*\}\n?/g, "");
  write(dir2, "intake.md", intake);
  res = run("compile.mjs", [dir2]);
  assert.equal(res.status, 1);
  assert.match(res.stderr, /\\ethics/);
  assert.ok(!existsSync(join(dir2, "交付")));
});

test("争点缺少对应法律分析时退出 1 且不落盘", () => {
  const dir = example();
  const intake = read(dir, "intake.md") + "\n\\issue{I4}{新增未覆盖争点}\n";
  write(dir, "intake.md", intake);

  const res = run("compile.mjs", [dir]);
  assert.equal(res.status, 1);
  assert.match(res.stderr, /I4/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("分析既无依据标记也未写待核验时退出 1 且不落盘", () => {
  const dir = example();
  const intake = read(dir, "intake.md").replace("[S1@第三十条、第三十八条、第四十六条、第四十七条]", "");
  write(dir, "intake.md", intake);

  const res = run("compile.mjs", [dir]);
  assert.equal(res.status, 1);
  assert.match(res.stderr, /待核验/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("方案成本/风险为空时退出 1 且不落盘", () => {
  const dir = example();
  const intake = read(dir, "intake.md").replace(
    /\\option\{O1\}\{([^{}]*)\}\{([^{}]*)\}\{([^{}]*)\}/,
    "\\option{O1}{$1}{$2}{}",
  );
  write(dir, "intake.md", intake);

  const res = run("compile.mjs", [dir]);
  assert.equal(res.status, 1);
  assert.match(res.stderr, /成本\/风险/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("时间线倒序或日期非法时退出 1 且不落盘", () => {
  const dir = example();
  const intake = read(dir, "intake.md").replace("2026-11-15", "2023-02-20");
  write(dir, "intake.md", intake);

  let res = run("compile.mjs", [dir]);
  assert.equal(res.status, 1);
  assert.match(res.stderr, /非降序/);
  assert.ok(!existsSync(join(dir, "交付")));

  const dir2 = example();
  const bad = read(dir2, "intake.md").replace("约 2026-12", "2026-13-40");
  write(dir2, "intake.md", bad);
  res = run("compile.mjs", [dir2]);
  assert.equal(res.status, 1);
  assert.match(res.stderr, /日期/);
  assert.ok(!existsSync(join(dir2, "交付")));
});

test("访谈阶段少于 4 条时退出 1 且不落盘", () => {
  const dir = example();
  const interview = read(dir, "interview.md")
    .replace(/\\slot\{S4\}\{[^{}]*\}\{[^{}]*\}\{[^{}]*\}\n?/g, "")
    .replace(/\\slot\{S5\}\{[^{}]*\}\{[^{}]*\}\{[^{}]*\}\n?/g, "");
  write(dir, "interview.md", interview);

  const res = run("compile.mjs", [dir]);
  assert.equal(res.status, 1);
  assert.match(res.stderr, /\\slot/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("访谈编号断档或缺目的时退出 1 且不落盘", () => {
  const dir = example();
  let interview = read(dir, "interview.md").replace("\\slot{S4}", "\\slot{S7}");
  write(dir, "interview.md", interview);

  let res = run("compile.mjs", [dir]);
  assert.equal(res.status, 1);
  assert.match(res.stderr, /编号/);
  assert.ok(!existsSync(join(dir, "交付")));

  const dir2 = example();
  interview = read(dir2, "interview.md").replace(
    /\\slot\{S1\}\{([^{}]*)\}\{([^{}]*)\}\{([^{}]*)\}/,
    "\\slot{S1}{$1}{$2}{}",
  );
  write(dir2, "interview.md", interview);
  res = run("compile.mjs", [dir2]);
  assert.equal(res.status, 1);
  assert.match(res.stderr, /目的/);
  assert.ok(!existsSync(join(dir2, "交付")));
});

test("悬空依据、not_found 来源与台账非法时退出 1 且不落盘", () => {
  const dir = example();
  let intake = read(dir, "intake.md").replace("[S1@第三十条、第三十八条、第四十六条、第四十七条]", "[S9@第三十条]");
  write(dir, "intake.md", intake);
  let res = run("compile.mjs", [dir]);
  assert.equal(res.status, 1);
  assert.match(res.stderr, /S9/);
  assert.ok(!existsSync(join(dir, "交付")));

  const dir2 = example();
  intake = read(dir2, "intake.md").replace("[S1@第三十条、第三十八条、第四十六条、第四十七条]", "[S4@第三十条]");
  write(dir2, "intake.md", intake);
  res = run("compile.mjs", [dir2]);
  assert.equal(res.status, 1);
  assert.match(res.stderr, /not_found/);
  assert.ok(!existsSync(join(dir2, "交付")));

  const dir3 = example();
  const sources = read(dir3, "sources.md").replace("| verified |", "| bogus |");
  write(dir3, "sources.md", sources);
  res = run("compile.mjs", [dir3]);
  assert.equal(res.status, 1);
  assert.match(res.stderr, /状态非法/);
  assert.ok(!existsSync(join(dir3, "交付")));
});

test("两次编译产物字节一致（确定性）", () => {
  const dirA = example();
  const dirB = example();
  const resA = run("compile.mjs", [dirA]);
  const resB = run("compile.mjs", [dirB]);
  assert.equal(resA.status, 0, resA.stderr);
  assert.equal(resB.status, 0, resB.stderr);

  for (const name of [
    join("交付", "法律咨询意见书.md"),
    join("交付", "访谈提纲.md"),
    "consult.json",
  ]) {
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
