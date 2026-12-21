import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { SKILL_ROOT, makeTaskDir, readJson, readText, runCli } from "./helpers.mjs";

test("示例编译成功：产物齐全，总表、ICS 与 JSON 内容正确", () => {
  const dir = makeTaskDir();
  const res = runCli("compile.mjs", dir);
  assert.equal(res.status, 0, res.stderr);

  const mdPath = join(dir, "交付", "期限日历.md");
  const icsPath = join(dir, "交付", "期限日历.ics");
  const jsonPath = join(dir, "deadline.json");
  assert.ok(existsSync(mdPath), "期限日历.md 应存在");
  assert.ok(existsSync(icsPath), "期限日历.ics 应存在");
  assert.ok(existsSync(jsonPath), "deadline.json 应存在");

  const md = readText(dir, "交付/期限日历.md");
  assert.match(md, /倒计时总表/);
  assert.match(md, /逐项说明/);
  assert.match(md, /逾期与顺延提示/);
  assert.match(md, /依据核验汇总/);
  assert.match(md, /未提供节假日表|已加载 holidays\.txt/);

  const ics = readText(dir, "交付/期限日历.ics");
  assert.match(ics, /BEGIN:VCALENDAR/);
  assert.match(ics, /END:VCALENDAR/);
  assert.equal((ics.match(/BEGIN:VEVENT/gu) || []).length, 4);
  assert.match(ics, /UID:E1@eaue-deadline/);
  assert.match(ics, /UID:E2@eaue-deadline/);
  assert.match(ics, /UID:E3@eaue-deadline/);
  assert.match(ics, /UID:E4@eaue-deadline/);
  assert.match(ics, /DTSTART;VALUE=DATE:20270104/);
  assert.match(ics, /DTSTART;VALUE=DATE:20270106/);
  // ICS 行结束使用 CRLF。
  assert.ok(ics.includes("\r\n"), "ICS 应使用 CRLF 行结束");
  assert.ok(!ics.includes("\n\r"), "不应出现 LF/CR 倒置");

  const json = readJson(dir, "deadline.json");
  assert.equal(json.meta.today, "2026-12-21");
  assert.equal(json.events.length, 4);
  const byId = Object.fromEntries(json.events.map((e) => [e.id, e]));
  assert.equal(byId.E1.due, "2027-01-04");
  assert.equal(byId.E1.extended, true);
  assert.equal(byId.E2.due, "2027-01-05");
  assert.equal(byId.E3.due, "2027-01-04");
  assert.equal(byId.E3.extended, true);
  assert.equal(byId.E4.due, "2027-01-06");
  // 输出按到期日升序。
  const dues = json.events.map((e) => e.due);
  assert.deepEqual(dues, [...dues].sort());
});

test("逾期警示：基准日晚于到期日且未完成，交付标【已逾期】且退出 0", () => {
  const dir = makeTaskDir();
  const res = runCli("compile.mjs", dir, ["--today", "2027-01-10"]);
  assert.equal(res.status, 0, res.stderr);

  const md = readText(dir, "交付/期限日历.md");
  assert.match(md, /【已逾期】/);
  const json = readJson(dir, "deadline.json");
  assert.ok(json.events.every((e) => e.overdue), "未完成事件均应标记逾期");
  assert.ok(json.events.every((e) => e.remainingDays < 0));
});

test("确定性：同一输入两次运行产物字节一致", () => {
  const dir = makeTaskDir();
  runCli("compile.mjs", dir);
  const first = {
    md: readFileSync(join(dir, "交付", "期限日历.md")),
    ics: readFileSync(join(dir, "交付", "期限日历.ics")),
    json: readFileSync(join(dir, "deadline.json")),
  };
  runCli("compile.mjs", dir);
  const second = {
    md: readFileSync(join(dir, "交付", "期限日历.md")),
    ics: readFileSync(join(dir, "交付", "期限日历.ics")),
    json: readFileSync(join(dir, "deadline.json")),
  };
  assert.deepEqual(first.md, second.md);
  assert.deepEqual(first.ics, second.ics);
  assert.deepEqual(first.json, second.json);
});

test("--help 退出 0；用法错误与路径错误退出 2", () => {
  const dir = makeTaskDir();
  const help = runCli("compile.mjs", dir, ["--help"]);
  assert.equal(help.status, 0, help.stderr);
  assert.match(help.stdout, /用法/);

  const noArgRes = spawnSync(
    process.execPath,
    [join(SKILL_ROOT, "scripts", "compile.mjs")],
    { encoding: "utf8" },
  );
  assert.equal(noArgRes.status, 2);

  const missing = runCli("compile.mjs", join(dir, "不存在的目录"));
  assert.equal(missing.status, 2);

  // 非法 --today 日期按校验失败退出 1。
  const badToday = runCli("compile.mjs", dir, ["--today", "2026-13-40"]);
  assert.equal(badToday.status, 1);
});

test("--today 覆盖文件中的 \\today，优先级更高", () => {
  const dir = makeTaskDir();
  const res = runCli("compile.mjs", dir, ["--today", "2026-12-22"]);
  assert.equal(res.status, 0, res.stderr);
  const json = readJson(dir, "deadline.json");
  assert.equal(json.meta.today, "2026-12-22");
});
