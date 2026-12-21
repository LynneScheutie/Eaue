import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { BASE_MINUTES, BASE_SOURCES, example, makeTask, read, run, write } from "./helpers.mjs";

function expectFailure(minutes, expectSubstring, sources) {
  const dir = makeTask(minutes, sources);
  const res = run([dir]);
  assert.notEqual(res.status, 0, `应退出 1：${expectSubstring}`);
  assert.ok(res.stderr.includes(expectSubstring), res.stderr);
  assert.equal(existsSync(join(dir, "交付")), false, "失败用例不得写出交付目录");
  return res;
}

test("示例端到端编译成功，交付物齐全", () => {
  const dir = example();
  const res = run([dir]);
  assert.equal(res.status, 0);

  const md = read(dir, "交付", "会议纪要.md");
  for (const section of ["## 会议信息", "## 议题与讨论", "## 决议", "## 待办事项", "## 少数意见", "## 下次会议", "## 说明"]) {
    assert.match(md, new RegExp(section));
  }

  const rows = md.split("\n").filter((l) => /^\| T\d/.test(l));
  assert.equal(rows.length, 5);
  assert.match(rows[2], /2026-12-12【已逾期】/);
  assert.doesNotMatch(rows[0], /【已逾期】/);

  const csv = read(dir, "交付", "待办跟踪.csv");
  const csvLines = csv.split("\n").filter(Boolean);
  assert.equal(csvLines[0], "编号,待办事项,负责人,截止日,状态,关联议题或决议");
  assert.equal(csvLines.length, 6);
  assert.match(csvLines[3], /【已逾期】/);

  const json = JSON.parse(read(dir, "minutes.json"));
  assert.equal(json.title, "挑战杯调研分工会议");
  assert.equal(json.date, "2026-12-15");
  assert.equal(json.actions.length, 5);
  assert.equal(json.actions[2].overdue, true);
  assert.equal(json.agendas.length, 3);
  assert.equal(json.decisions.length, 3);
  assert.equal(json.unverified.length, 2);
});

test("硬门槛失败：缺必需字段与非法日期", () => {
  expectFailure(BASE_MINUTES.replace("\\title{测试会议}", "\\title{}"), "缺少 \\title{} 会议名称");
  expectFailure(BASE_MINUTES.replace("\\date{2026-12-15}", "\\date{}"), "缺少 \\date{} 会议日期");
  expectFailure(BASE_MINUTES.replace("\\date{2026-12-15}", "\\date{2026-13-40}"), "日期应为合法 YYYY-MM-DD");
  expectFailure(BASE_MINUTES.replace("\\time{14:00–15:00}", "\\time{}"), "缺少 \\time{} 起止时间");
  expectFailure(BASE_MINUTES.replace("\\place{研讨室}", "\\place{}"), "缺少 \\place{} 会议地点");
  expectFailure(BASE_MINUTES.replace("\\host{陈某}", "\\host{}"), "缺少 \\host{} 主持人");
  expectFailure(BASE_MINUTES.replace("\\next{2026-12-22 19:00 例会}", "\\next{}"), "缺少 \\next{} 下次会议安排");
});

test("硬门槛失败：编号连续、讨论覆盖与决议待办关联", () => {
  const gapMinutes = [
    "\\title{测试会议}",
    "\\date{2026-12-15}",
    "\\time{14:00–15:00}",
    "\\place{研讨室}",
    "\\host{陈某}",
    "\\attendees{林某、陈某}",
    "\\absent{无}",
    "\\agenda{A1}{议题一}",
    "\\discuss{A1}{讨论要点}",
    "\\agenda{A3}{议题三}",
    "\\discuss{A3}{讨论要点}",
    "\\decision{D1}{决议一}{A1}",
    "\\action{T1}{待办事项}{林某}{2026-12-18}{A1}{待办}",
    "\\dissent{无}",
    "\\next{2026-12-22 例会}",
  ].join("\n");
  expectFailure(gapMinutes, "编号未从 1 连续排列");

  const noDiscuss = BASE_MINUTES.replace("\\discuss{A1}{讨论要点}\n", "");
  expectFailure(noDiscuss, "议题 A1 至少需要一条 \\discuss{} 讨论要点");

  const uncovered = BASE_MINUTES.replace(
    "\\agenda{A1}{议题一}",
    "\\agenda{A1}{议题一}\n\\agenda{A2}{议题二}\n\\discuss{A2}{议题二讨论}"
  );
  expectFailure(uncovered, "议题 A2 既没有关联决议，也没有关联待办");

  expectFailure(BASE_MINUTES.replace("\\decision{D1}{决议一}{A1}", "\\decision{D1}{决议一}{A9}"), "引用的议题 A9 不存在");
  expectFailure(BASE_MINUTES.replace("\\action{T1}{待办事项}{林某}{2026-12-18}{A1}{待办}", "\\action{T1}{待办事项}{林某}{2026-12-18}{A9}{待办}"), "关联的议题或决议 A9 不存在");
  expectFailure(BASE_MINUTES.replace("\\action{T1}{待办事项}{林某}{2026-12-18}{A1}{待办}", "\\action{T1}{待办事项}{林某}{2026-12-18}{D9}{待办}"), "关联的议题或决议 D9 不存在");

  const noAction = BASE_MINUTES.replace("\\action{T1}{待办事项}{林某}{2026-12-18}{A1}{待办}\n", "");
  expectFailure(noAction, "\\action{} 至少需要一条待办事项");

  expectFailure(BASE_MINUTES.replace("\\action{T1}{待办事项}{林某}", "\\action{T1}{待办事项}{}"), "负责人为空");
  expectFailure(BASE_MINUTES.replace("2026-12-18", "2026-02-30"), "截止日应为合法 YYYY-MM-DD");
  expectFailure(BASE_MINUTES.replace("待办}", "待定}"), "状态必须为 待办/进行中/已完成");
});

test("硬门槛失败：来源台账与引用", () => {
  const dangling = BASE_MINUTES.replace("\\discuss{A1}{讨论要点}", "\\discuss{A1}{讨论要点 [S9@定位]}");
  expectFailure(dangling, "不在 sources.md 台账中");

  const notFoundSources = BASE_SOURCES.replace("verified", "not_found");
  const notFoundMinutes = BASE_MINUTES.replace("\\discuss{A1}{讨论要点}", "\\discuss{A1}{讨论要点 [S1@第一条]}");
  expectFailure(notFoundMinutes, "not_found，不得在正文中作为依据使用", notFoundSources);

  const badLedger = BASE_SOURCES.replace("| S1 | statute | 示例规范 | 某机关 | 2026-01-01 | 示例库 | 第一条 |  | verified | 测试 |", "| S1 | statute | 示例规范 | 某机关 | 2026-01-01 | 示例库 | 第一条 | verified | 测试 |");
  expectFailure(BASE_MINUTES, "台账行列数不为 10", badLedger);
});

test("隐私检查：完整手机号、身份证号、银行卡号均退出 1；打码形式通过", () => {
  const phone = "138" + "1234" + "5678";
  const idCard = "11010119900307775" + "X";
  const bankCard = "622202" + "1234567890123";

  const phoneRes = expectFailure(BASE_MINUTES.replace("讨论要点", `讨论要点，电话 ${phone}`), "手机号");
  assert.ok(phoneRes.stderr.includes("minutes.md"), phoneRes.stderr);

  const idRes = expectFailure(BASE_MINUTES.replace("讨论要点", `讨论要点，身份证 ${idCard}`), "身份证号");
  assert.ok(idRes.stderr.includes("第"), idRes.stderr);

  const bankRes = expectFailure(BASE_MINUTES.replace("讨论要点", `讨论要点，卡号 ${bankCard}`), "银行卡号");
  assert.ok(bankRes.stderr.includes("第"), bankRes.stderr);

  // 打码形式不算完整号码，应通过。
  const dir = makeTask(BASE_MINUTES, BASE_SOURCES, "联系 138****5678");
  const masked = run([dir]);
  assert.equal(masked.status, 0, masked.stderr);
});

test("逾期事项：退出 0 并在纪要与 CSV 中标【已逾期】", () => {
  const dir = example();
  const res = run([dir]);
  assert.equal(res.status, 0);
  assert.match(res.stdout, /逾期 1 项/);
  const md = read(dir, "交付", "会议纪要.md");
  assert.match(md, /T3[\s\S]*2026-12-12【已逾期】/);
  const csv = read(dir, "交付", "待办跟踪.csv");
  assert.match(csv, /2026-12-12,?.*【已逾期】/);
  const json = JSON.parse(read(dir, "minutes.json"));
  assert.equal(json.actions.find((t) => t.id === "T3").overdue, true);
});

test("确定性：两次编译产物字节一致", () => {
  const dir = example();
  const first = run([dir]);
  assert.equal(first.status, 0);
  const md1 = read(dir, "交付", "会议纪要.md");
  const csv1 = read(dir, "交付", "待办跟踪.csv");
  const json1 = read(dir, "minutes.json");

  const second = run([dir]);
  assert.equal(second.status, 0);
  assert.equal(read(dir, "交付", "会议纪要.md"), md1);
  assert.equal(read(dir, "交付", "待办跟踪.csv"), csv1);
  assert.equal(read(dir, "minutes.json"), json1);
});

test("CLI：--help 退出 0；缺参数与路径不存在退出 2", () => {
  const help = run(["--help"]);
  assert.equal(help.status, 0);
  assert.match(help.stdout, /用法：node scripts\/compile\.mjs/);

  const noArg = run([]);
  assert.equal(noArg.status, 2);

  const missing = run([join(example(), "no-such-task")]);
  assert.equal(missing.status, 2);
  assert.match(missing.stderr, /任务目录不存在/);
});
