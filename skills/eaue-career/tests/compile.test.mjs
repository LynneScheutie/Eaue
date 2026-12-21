import { test } from "node:test";
import assert from "node:assert/strict";
import {
  BASE_PROFILE,
  exists,
  makeTaskDir,
  readJson,
  readText,
  runCli,
  writeFile,
  writeProfile,
} from "./helpers.mjs";

test("示例端到端编译成功：三交付与 career.json 齐全，STAR 解析正确", () => {
  const dir = makeTaskDir();
  const res = runCli(dir);
  assert.equal(res.status, 0, res.stderr);

  assert.ok(exists(dir, "交付/职业规划.md"));
  assert.ok(exists(dir, "交付/简历.md"));
  assert.ok(exists(dir, "交付/面试准备.md"));
  assert.ok(exists(dir, "career.json"));

  const json = readJson(dir, "career.json");
  assert.equal(json.meta.today, "2026-12-21");
  assert.equal(json.meta.goal, "红圈所知产实习 + 保研");
  assert.equal(json.strengths.length, 2);
  for (const s of json.strengths) {
    assert.equal(s.star.length, 4);
    assert.ok(s.star.every((p) => p && p.length > 0));
  }
  assert.equal(json.resume.exps.length, 2);
  for (const e of json.resume.exps) assert.equal(e.star.length, 4);
  assert.equal(json.interview.iqs.length, 6);
  const types = new Set(json.interview.iqs.map((q) => q.type));
  for (const t of ["专业", "行为", "动机", "反问"]) assert.ok(types.has(t));

  const plan = readText(dir, "交付/职业规划.md");
  assert.match(plan, /倒计时时间线表/);
  assert.match(plan, /能力盘点/);
  assert.match(plan, /补齐计划/);
  assert.match(plan, /里程碑路线/);
  assert.match(plan, /信息核查清单/);

  const resume = readText(dir, "交付/简历.md");
  assert.match(resume, /教育背景/);
  assert.match(resume, /实习与经历/);
  const interview = readText(dir, "交付/面试准备.md");
  assert.match(interview, /反问环节/);
});

test("缺少必填目标方向 → 退出 1 且不落盘", () => {
  const dir = makeTaskDir();
  writeProfile(dir, BASE_PROFILE.replace("\\goal{红圈所知产实习 + 保研}", ""));
  const res = runCli(dir);
  assert.equal(res.status, 1);
  assert.ok(!exists(dir, "交付/职业规划.md"));
  assert.ok(!exists(dir, "career.json"));
  assert.match(res.stderr, /goal/);
});

test("deadline 日期非法 → 退出 1", () => {
  const dir = makeTaskDir();
  writeProfile(
    dir,
    BASE_PROFILE.replace("2027-01-10", "2027/01/10"),
  );
  const res = runCli(dir);
  assert.equal(res.status, 1);
  assert.match(res.stderr, /日期/);
  assert.ok(!exists(dir, "交付/职业规划.md"));
});

test("deadline 早于 today → 标记已过期并告警，退出 0", () => {
  const dir = makeTaskDir();
  writeProfile(
    dir,
    BASE_PROFILE.replace("2027-01-10", "2026-12-01"),
  );
  const res = runCli(dir);
  assert.equal(res.status, 0, res.stderr);
  const plan = readText(dir, "交付/职业规划.md");
  assert.match(plan, /已过期/);
  assert.match(res.stdout, /已过期/);
});

test("deadline 来源字段为空 → 退出 1", () => {
  const dir = makeTaskDir();
  writeProfile(
    dir,
    BASE_PROFILE.replace("\\deadline{D1}{寒假实习投递}{2027-01-10}{示例任务设定}", "\\deadline{D1}{寒假实习投递}{2027-01-10}{ }"),
  );
  const res = runCli(dir);
  assert.equal(res.status, 1);
  assert.match(res.stderr, /来源字段为空/);
  assert.ok(!exists(dir, "交付/职业规划.md"));
});

test("里程碑不足 3 条 / 日期 ≤ today / 乱序 → 退出 1", () => {
  const dir1 = makeTaskDir();
  writeProfile(
    dir1,
    BASE_PROFILE.replace("\\milestone{M3}{2027-09-30}{保研}{清单}\n", ""),
  );
  assert.equal(runCli(dir1).status, 1);

  const dir2 = makeTaskDir();
  writeProfile(
    dir2,
    BASE_PROFILE.replace("\\milestone{M1}{2027-02-28}{初稿}{简历}", "\\milestone{M1}{2026-12-21}{初稿}{简历}"),
  );
  const res2 = runCli(dir2);
  assert.equal(res2.status, 1);
  assert.match(res2.stderr, /晚于基准日期/);

  const dir3 = makeTaskDir();
  writeProfile(
    dir3,
    BASE_PROFILE
      .replace("\\milestone{M1}{2027-02-28}{初稿}{简历}", "\\milestone{M1}{2027-05-31}{初稿}{简历}")
      .replace("\\milestone{M2}{2027-05-31}{实习}{证明}", "\\milestone{M2}{2027-02-28}{实习}{证明}"),
  );
  const res3 = runCli(dir3);
  assert.equal(res3.status, 1);
  assert.match(res3.stderr, /升序/);
});

test("strength STAR 缺要素 → 退出 1", () => {
  const dir = makeTaskDir();
  writeProfile(
    dir,
    BASE_PROFILE.replace("情境\\|任务\\|行动\\|结果", "情境\\|任务\\|行动"),
  );
  const res = runCli(dir);
  assert.equal(res.status, 1);
  assert.match(res.stderr, /STAR/);
  assert.ok(!exists(dir, "交付/职业规划.md"));
});

test("gap 缺失 → 退出 1", () => {
  const dir = makeTaskDir();
  writeProfile(
    dir,
    BASE_PROFILE.replace("\\gap{G1}{检索不足}{每周完成 2 个案例检索}\n", ""),
  );
  const res = runCli(dir);
  assert.equal(res.status, 1);
  assert.match(res.stderr, /gap/);
});

test("resume.md 存在但 exp 缺 STAR → 退出 1", () => {
  const dir = makeTaskDir();
  writeFile(
    dir,
    "resume.md",
    "\\exp{E1}{标题}{情境\\|任务\\|行动}\n\\skill{K1}{检索}{熟练}\n\\skill{K2}{写作}{熟练}\n\\skill{K3}{英语}{熟练}\n\\edu{某大学}{知产法}{2024-09 至今}{排名前 15%}\n",
  );
  const res = runCli(dir);
  assert.equal(res.status, 1);
  assert.match(res.stderr, /E1/);
  assert.ok(!exists(dir, "交付/简历.md"));
});

test("interview.md 存在但 iq<5 或回答要点空 → 退出 1", () => {
  const dir1 = makeTaskDir();
  writeFile(
    dir1,
    "interview.md",
    [1, 2, 3, 4].map((n) => `\\iq{Q${n}}{专业}{问题${n}}{要点${n}}`).join("\n") + "\n",
  );
  assert.equal(runCli(dir1).status, 1);

  const dir2 = makeTaskDir();
  writeFile(
    dir2,
    "interview.md",
    [1, 2, 3, 4, 5].map((n) => `\\iq{Q${n}}{专业}{问题${n}}{${n === 3 ? " " : "要点"}}`).join("\n") + "\n",
  );
  const res2 = runCli(dir2);
  assert.equal(res2.status, 1);
  assert.match(res2.stderr, /回答要点不能为空/);
});

test("悬空 [S#@]、not_found 当依据、台账枚举非法 → 退出 1", () => {
  const dir1 = makeTaskDir();
  writeProfile(dir1, `${BASE_PROFILE}\n[S9@某通知]\n`);
  const res1 = runCli(dir1);
  assert.equal(res1.status, 1);
  assert.match(res1.stderr, /S9/);

  const dir2 = makeTaskDir();
  writeFile(
    dir2,
    "sources.md",
    [
      "## 来源",
      "",
      "| id | kind | title | creator | date | container | locator | url | status | note |",
      "|---|---|---|---|---|---|---|---|---|---|",
      "| S4 | web | 示例通知 | 某院 | 2026-09-01 | 公告 | 第三条 |  | not_found | 未检索到 |",
    ].join("\n"),
  );
  writeProfile(dir2, `${BASE_PROFILE}\n[S4@第三条]\n`);
  const res2 = runCli(dir2);
  assert.equal(res2.status, 1);
  assert.match(res2.stderr, /not_found/);

  const dir3 = makeTaskDir();
  writeFile(
    dir3,
    "sources.md",
    [
      "## 来源",
      "",
      "| id | kind | title | creator | date | container | locator | url | status | note |",
      "|---|---|---|---|---|---|---|---|---|---|",
      "| S1 | bogus | 示例 | 某院 | 2026-09-01 | 公告 | 第三条 |  | verified | 非法类型 |",
    ].join("\n"),
  );
  const res3 = runCli(dir3);
  assert.equal(res3.status, 1);
  assert.match(res3.stderr, /来源类型非法/);
});

test("同一输入两次运行产物字节一致（确定性）", () => {
  const dir = makeTaskDir();
  const first = runCli(dir);
  assert.equal(first.status, 0, first.stderr);
  const files = ["交付/职业规划.md", "交付/简历.md", "交付/面试准备.md", "career.json"];
  const before = files.map((f) => readText(dir, f));
  const second = runCli(dir);
  assert.equal(second.status, 0, second.stderr);
  const after = files.map((f) => readText(dir, f));
  assert.deepEqual(after, before);
});

test("--help 退出 0；用法或路径错误退出 2", () => {
  const help = runCli(makeTaskDir(), ["--help"]);
  assert.equal(help.status, 0);
  assert.match(help.stdout, /用法/);

  const noArg = runCli("/nonexistent-eaue-career-dir");
  assert.equal(noArg.status, 2);

  const missing = runCli(makeTaskDir().replace(/eaue-career-.*/, "eaue-career-missing"));
  assert.equal(missing.status, 2);
});
