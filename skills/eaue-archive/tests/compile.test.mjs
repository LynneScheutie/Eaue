import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { example, read, readArchive, readMaterials, run, stripLines, temp, write } from "./helpers.mjs";

const HEADER = ["id", "文件名", "材料类型", "形成日期", "来源", "页数", "原件", "备注"];

function tsv(rows) {
  return rows.map((r) => r.join("\t")).join("\n") + "\n";
}

test("--help 打印用法并退出 0", () => {
  const r = run(["--help"]);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /compile\.mjs/);
  assert.match(r.stdout, /任务目录/);
});

test("示例任务端到端编译成功，交付物齐全且内容正确", () => {
  const dir = example();
  const r = run([dir]);
  assert.equal(r.status, 0, r.stderr + r.stdout);

  const mdPath = join(dir, "交付", "卷宗目录.md");
  const csvPath = join(dir, "交付", "卷宗目录.csv");
  const jsonPath = join(dir, "archive.json");
  assert.ok(existsSync(mdPath), "卷宗目录.md 已生成");
  assert.ok(existsSync(csvPath), "卷宗目录.csv 已生成");
  assert.ok(existsSync(jsonPath), "archive.json 已生成");

  const json = JSON.parse(read(dir, "archive.json"));
  assert.equal(json.counts.materials, 12);
  assert.equal(json.counts.groups, 5);
  assert.equal(json.counts.totalPages, 35);
  assert.equal(json.materials.length, 12);

  // 总页数 = 各份页数之和；跨组页码连续累计。
  const sumPages = json.materials.reduce((s, m) => s + m.pages, 0);
  assert.equal(sumPages, json.counts.totalPages);
  assert.equal(json.materials[0].start, 1);
  let prevEnd = 0;
  for (const m of json.materials) {
    assert.equal(m.start, prevEnd + 1, `卷内序号 ${m.seqAll} 起始页不连续`);
    assert.equal(m.end, m.start + m.pages - 1);
    prevEnd = m.end;
  }
  assert.equal(prevEnd, 35);
  assert.ok(json.materials.some((m) => m.original === "否"), "含 1 份复印件原件=否");

  const md = read(dir, "交付", "卷宗目录.md");
  for (const section of ["缺失材料清单", "归档与保密说明", "来源与核验状态"]) {
    assert.match(md, new RegExp(section));
  }
  for (const g of ["G1", "G2", "G3", "G4", "G5"]) assert.match(md, new RegExp(g));
  assert.match(md, /起始页–结束页/);
  assert.match(md, /判决书送达回证/);

  const csv = read(dir, "交付", "卷宗目录.csv").trim().split(/\r?\n/);
  assert.equal(csv.length, 13);
  const header = csv[0].split(",");
  assert.deepEqual(header, ["组别", "组内序号", "卷内序号", "材料名称", "类型", "日期", "页数", "起始页", "结束页", "原件", "来源"]);
  assert.equal(csv[1].split(",")[2], "1");
  assert.equal(csv[12].split(",")[2], "12");
});

test("同一输入两次编译产物字节一致（确定性）", () => {
  const dirA = example();
  const dirB = example();
  const ra = run([dirA]);
  const rb = run([dirB]);
  assert.equal(ra.status, 0, ra.stderr);
  assert.equal(rb.status, 0, rb.stderr);
  for (const name of ["交付/卷宗目录.md", "交付/卷宗目录.csv", "archive.json"]) {
    assert.equal(read(dirA, name), read(dirB, name), `${name} 两次编译一致`);
  }
});

test("材料清单表头错误时退出 1 且不落盘", () => {
  const dir = example();
  write(dir, "materials.tsv", tsv([["编号", "名称", "类型", "日期", "来源", "页数", "原件", "备注"]]));
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /表头/);
  assert.ok(!existsSync(join(dir, "交付")));
  assert.ok(!existsSync(join(dir, "archive.json")));
});

test("页数非正整数时退出 1", () => {
  const dir = example();
  const rows = readMaterials(dir).trim().split(/\r?\n/).map((l) => l.split("\t"));
  rows[1][5] = "0";
  write(dir, "materials.tsv", tsv(rows));
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /页数必须为正整数/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("形成日期非法时退出 1", () => {
  const dir = example();
  const rows = readMaterials(dir).trim().split(/\r?\n/).map((l) => l.split("\t"));
  rows[1][3] = "2024-13-40";
  write(dir, "materials.tsv", tsv(rows));
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /形成日期非法/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("材料类型枚举非法时退出 1", () => {
  const dir = example();
  const rows = readMaterials(dir).trim().split(/\r?\n/).map((l) => l.split("\t"));
  rows[1][2] = "票据";
  write(dir, "materials.tsv", tsv(rows));
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /材料类型非法/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("清单材料未被任何 \\mat 挂接时退出 1", () => {
  const dir = example();
  write(dir, "archive.md", stripLines(readArchive(dir), "\\mat{M12}"));
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /D11 未被任何 \\mat 挂接/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("同一材料被重复挂接时退出 1", () => {
  const dir = example();
  const text = readArchive(dir);
  write(dir, "archive.md", `${text}\n\\mat{M13}{G5}{D11}{结案报告表}{其他}{2024-05-20}{1}`);
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /重复挂接/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("\\mat 引用不存在的材料 id 时退出 1", () => {
  const dir = example();
  write(dir, "archive.md", readArchive(dir).replace("{D11}", "{D99}"));
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /D99/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("材料类型与清单不一致时退出 1", () => {
  const dir = example();
  write(dir, "archive.md", readArchive(dir).replace("\\mat{M12}{G5}{D11}{结案报告表}{其他}", "\\mat{M12}{G5}{D11}{结案报告表}{证据材料}"));
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /材料类型与清单不一致/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("页数与清单不一致时退出 1", () => {
  const dir = example();
  write(dir, "archive.md", readArchive(dir).replace("{2024-05-20}{1}", "{2024-05-20}{3}"));
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /页数与清单不一致/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("\\mat 引用不存在的分组时退出 1", () => {
  const dir = example();
  write(dir, "archive.md", readArchive(dir).replace("{G5}{D11}", "{G9}{D11}"));
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /分组 G9 不存在/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("分组无材料时退出 1", () => {
  const dir = example();
  const text = readArchive(dir);
  write(dir, "archive.md", `${text}\n\\group{G6}{其他}{暂无材料}`);
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /分组 G6/);
  assert.match(r.stderr, /至少需要 1 份材料/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("排序规则枚举非法时退出 1", () => {
  const dir = example();
  write(dir, "archive.md", readArchive(dir).replace("\\order{时间}", "\\order{胡乱}"));
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /排序规则/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("阶段枚举非法时退出 1", () => {
  const dir = example();
  write(dir, "archive.md", readArchive(dir).replace("\\stage{结案}", "\\stage{再审}"));
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /阶段/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("归档说明为空时退出 1", () => {
  const dir = example();
  write(dir, "archive.md", readArchive(dir).replace("\\note{装订顺序按组别排列", "\\note{}"));
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /归档说明不能为空/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("缺失材料登记为空时退出 1", () => {
  const dir = example();
  write(dir, "archive.md", stripLines(readArchive(dir), "\\missing"));
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /至少需要一条 \\missing/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("正文引用台账中不存在的来源时退出 1", () => {
  const dir = example();
  write(dir, "archive.md", readArchive(dir).replace("[S1@送达相关条]", "[S9@送达相关条]"));
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /S9/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("not_found 来源被当依据引用时退出 1", () => {
  const dir = example();
  write(dir, "sources.md", read(dir, "sources.md").replace("| verified | 送达回证", "| not_found | 送达回证"));
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /not_found/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("台账列数非法时退出 1", () => {
  const dir = example();
  const bad = [
    "| id | kind | title | creator | date | container | locator | url | status | note |",
    "|---|---|---|---|---|---|---|---|---|---|",
    "| S1 | statute | 某法 | 某机关 | 2024 | 库 | 第一条 | verified | 仅九列 |",
  ].join("\n");
  write(dir, "sources.md", bad);
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /列数/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("台账类型与状态枚举非法时退出 1", () => {
  const dir = example();
  const bad = [
    "| id | kind | title | creator | date | container | locator | url | status | note |",
    "|---|---|---|---|---|---|---|---|---|---|",
    "| S1 | alien | 某文献 | 某人 | 2024 | 讲义 | 第1页 |  | maybe | 类型与状态均非法 |",
  ].join("\n");
  write(dir, "sources.md", bad);
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /来源类型非法/);
  assert.match(r.stderr, /核验状态非法/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("隐私门槛：完整身份证号命中时退出 1 并指出位置", () => {
  const dir = example();
  const idCard = "11010119900307" + "1234";
  write(dir, "archive.md", readArchive(dir).replace("当事人身份证号、手机号、银行账号已打码", `身份证号 ${idCard}、手机号、银行账号已打码`));
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /敏感信息/);
  assert.match(r.stderr, /身份证号/);
  assert.match(r.stderr, /archive.md/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("隐私门槛：银行卡号命中时退出 1", () => {
  const dir = example();
  const bank = "6222021234567890";
  write(dir, "archive.md", readArchive(dir).replace("银行账号已打码", `银行账号 ${bank} 已登记`));
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /敏感信息/);
  assert.match(r.stderr, /银行卡号/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("隐私门槛：完整手机号命中时退出 1", () => {
  const dir = example();
  const mobile = "139" + "1234" + "5678";
  const rows = readMaterials(dir).trim().split(/\r?\n/).map((l) => l.split("\t"));
  rows[1][7] = `联系电话 ${mobile}`;
  write(dir, "materials.tsv", tsv(rows));
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /敏感信息/);
  assert.match(r.stderr, /手机号/);
  assert.match(r.stderr, /materials.tsv/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("隐私门槛：打码形式的手机号不视为完整号码，可通过", () => {
  const dir = example();
  write(dir, "archive.md", readArchive(dir).replace("手机号、银行账号", "手机号 139****5678、银行账号"));
  const r = run([dir]);
  assert.equal(r.status, 0, r.stderr + r.stdout);
  assert.ok(existsSync(join(dir, "交付", "卷宗目录.csv")));
});

test("任务目录不存在时退出 2", () => {
  const r = run([join(temp(), "no-such-dir")]);
  assert.equal(r.status, 2, r.stderr);
  assert.match(r.stderr, /任务目录不存在/);
});

test("缺少任务目录参数时退出 2", () => {
  const r = run([]);
  assert.equal(r.status, 2, r.stderr);
  assert.match(r.stderr, /用法/);
});
