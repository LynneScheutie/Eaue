import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { makeTaskDir, readExample, readText, runCli, writeFile } from "./helpers.mjs";

const BASE = readExample("deadline.md");

function caseDir(mutate, { sources, holidays } = {}) {
  const dir = makeTaskDir();
  writeFile(dir, "deadline.md", mutate(BASE));
  if (sources !== undefined) writeFile(dir, "sources.md", sources);
  if (holidays !== undefined) writeFile(dir, "holidays.txt", holidays);
  return dir;
}

function expectFail(name, mutate, options, match) {
  test(`校验失败：${name}（退出 1，不落盘）`, () => {
    const dir = caseDir(mutate, options);
    const res = runCli("compile.mjs", dir);
    assert.equal(res.status, 1, res.stderr);
    if (match) assert.match(res.stderr, match);
    assert.ok(!existsSync(join(dir, "交付")), "不得创建交付目录");
    assert.ok(!existsSync(join(dir, "deadline.json")), "不得写 deadline.json");
  });
}

expectFail(
  "缺少基准日",
  (t) => t.split("\n").filter((l) => !l.startsWith("\\today")).join("\n"),
  {},
  /缺少基准日/,
);

expectFail(
  "缺少期限事件",
  (t) => t.split("\n").filter((l) => !l.startsWith("\\event")).join("\n"),
  {},
  /至少需要一个期限事件/,
);

expectFail(
  "基准日格式非法",
  (t) => t.replace("\\today{2026-12-21}", "\\today{2026-13-40}"),
  {},
  /基准日非法/,
);

expectFail(
  "事件编号跳号",
  (t) => t.split("\n").filter((l) => !l.startsWith("\\event{E2}")).join("\n"),
  {},
  /编号不连续/,
);

expectFail(
  "期间为 0 日",
  (t) => t.replace("\\event{E1}{上诉期}{2026-12-19}{15日}", "\\event{E1}{上诉期}{2026-12-19}{0日}"),
  {},
  /期间为 0/,
);

expectFail(
  "期间为负数",
  (t) => t.replace("\\event{E1}{上诉期}{2026-12-19}{15日}", "\\event{E1}{上诉期}{2026-12-19}{-3日}"),
  {},
  /负数/,
);

expectFail(
  "期间单位非法（15周）",
  (t) => t.replace("\\event{E1}{上诉期}{2026-12-19}{15日}", "\\event{E1}{上诉期}{2026-12-19}{15周}"),
  {},
  /期间写法非法/,
);

expectFail(
  "工作日类型写 2 个月",
  (t) => t.replace("\\event{E4}{证据交换准备}{2026-12-21}{10日}{工作日}", "\\event{E4}{证据交换准备}{2026-12-21}{2个月}{工作日}"),
  {},
  /N日/,
);

expectFail(
  "类型枚举非法",
  (t) => t.replace("\\event{E1}{上诉期}{2026-12-19}{15日}{自然日}", "\\event{E1}{上诉期}{2026-12-19}{15日}{自然}"),
  {},
  /类型非法/,
);

expectFail(
  "顺延枚举非法",
  (t) => t.replace("\\event{E1}{上诉期}{2026-12-19}{15日}{自然日}{是}", "\\event{E1}{上诉期}{2026-12-19}{15日}{自然日}{也许}"),
  {},
  /顺延选项非法/,
);

expectFail(
  "程序阶段为空",
  (t) => t.replace("\\event{E1}{上诉期}{2026-12-19}{15日}{自然日}{是}{一审判决后}", "\\event{E1}{上诉期}{2026-12-19}{15日}{自然日}{是}{}"),
  {},
  /程序阶段为空/,
);

expectFail(
  "负责人为空",
  (t) => t.replace("\\event{E1}{上诉期}{2026-12-19}{15日}{自然日}{是}{一审判决后}{张某}", "\\event{E1}{上诉期}{2026-12-19}{15日}{自然日}{是}{一审判决后}{}"),
  {},
  /负责人为空/,
);

expectFail(
  "依据为空",
  (t) => t.replace("\\event{E1}{上诉期}{2026-12-19}{15日}{自然日}{是}{一审判决后}{张某}{[S1@上诉期间]}", "\\event{E1}{上诉期}{2026-12-19}{15日}{自然日}{是}{一审判决后}{张某}{}"),
  {},
  /依据为空/,
);

expectFail(
  "悬空来源引用 [S9@]",
  (t) => t.replace("[S1@上诉期间]", "[S9@上诉期间]"),
  {},
  /不存在的来源：S9/,
);

expectFail(
  "使用 not_found 来源作为依据",
  (t) => t,
  {
    sources: readExample("sources.md").replace(
      "| S1 | statute | 中华人民共和国民事诉讼法（上诉期间条款） | 全国人民代表大会 | 2023 | 全国人大法律法规数据库 | 上诉期间条款 | https://flk.npc.gov.cn/ | unverified |",
      "| S1 | statute | 中华人民共和国民事诉讼法（上诉期间条款） | 全国人民代表大会 | 2023 | 全国人大法律法规数据库 | 上诉期间条款 | https://flk.npc.gov.cn/ | not_found |",
    ),
  },
  /not_found/,
);

expectFail(
  "holidays.txt 含非法日期",
  (t) => t,
  { holidays: "2026-13-01\n" },
  /非法日期/,
);

expectFail(
  "台账 kind 枚举非法",
  (t) => t,
  {
    sources: readExample("sources.md").replace("| statute |", "| fake_kind |"),
  },
  /kind 非法/,
);

expectFail(
  "依据既无引用也无待核验",
  (t) => t.replace("待核验", "未写依据").replace("[S1@上诉期间]", "法律规定"),
  {},
  /依据不合规/,
);
