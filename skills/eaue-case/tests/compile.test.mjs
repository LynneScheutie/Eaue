import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { example, read, readCase, run, temp, write } from "./helpers.mjs";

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

  const mdPath = join(dir, "交付", "案例研习.md");
  const tsvPath = join(dir, "交付", "卡片.tsv");
  const jsonPath = join(dir, "case.json");
  assert.ok(existsSync(mdPath), "案例研习.md 已生成");
  assert.ok(existsSync(tsvPath), "卡片.tsv 已生成");
  assert.ok(existsSync(jsonPath), "case.json 已生成");

  const tsv = read(dir, "交付", "卡片.tsv");
  const rows = tsv.split(/\r?\n/).filter((l) => l && !l.startsWith("#"));
  assert.equal(rows.length, 5);
  for (const row of rows) assert.equal(row.split("\t").length, 3);

  const json = JSON.parse(read(dir, "case.json"));
  assert.equal(json.mode, "gutachten");
  assert.match(json.title, /设备买卖合同/);
  assert.equal(json.basis.claims.length, 3);
  assert.equal(json.basis.subs.length, 7);
  assert.equal(json.cards.length, 5);
  assert.deepEqual(json.unverified, ["S4"]);
  assert.deepEqual(json.not_found, ["S6"]);

  const md = read(dir, "交付", "案例研习.md");
  for (const issue of ["I1", "I2", "I3"]) assert.match(md, new RegExp(issue));
  for (const claim of ["C1", "C2", "C3"]) assert.match(md, new RegExp(claim));
  assert.match(md, /未核验来源 1 条/);
});

test("同一输入两次编译产物字节一致（确定性）", () => {
  const dirA = example();
  const dirB = example();
  const ra = run([dirA]);
  const rb = run([dirB]);
  assert.equal(ra.status, 0, ra.stderr);
  assert.equal(rb.status, 0, rb.stderr);
  for (const name of ["交付/案例研习.md", "交付/卡片.tsv", "case.json"]) {
    assert.equal(read(dirA, name), read(dirB, name), `${name} 两次编译一致`);
  }
});

test("缺少标题时退出 1 且不落盘", () => {
  const dir = example();
  write(dir, "case.md", readCase(dir).replace(/^\\title\{.*\}\n/m, ""));
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /title/);
  assert.ok(!existsSync(join(dir, "交付")));
  assert.ok(!existsSync(join(dir, "case.json")));
});

test("brief 模式缺少裁判要旨时退出 1", () => {
  const dir = example();
  let text = readCase(dir).replace("\\mode{gutachten}", "\\mode{brief}");
  text = text.replace(/^\\holding\{.*\}\n/m, "");
  write(dir, "case.md", text);
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /holding/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("gutachten 模式缺少请求权检索时退出 1", () => {
  const dir = example();
  const text = readCase(dir).replace(/\\basis\{\}[\s\S]*?(?=\\counter\{\})/, "");
  write(dir, "case.md", text);
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /claim/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("\\sub 引用不存在的请求权时退出 1", () => {
  const dir = example();
  write(dir, "case.md", readCase(dir).replace("\\sub{C1}{", "\\sub{C9}{"));
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /C9 不存在/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("正文引用台账中不存在的来源时退出 1", () => {
  const dir = example();
  write(dir, "case.md", readCase(dir).replace("[S1@", "[S9@"));
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /S9/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("争点编号跳号时退出 1", () => {
  const dir = example();
  write(dir, "case.md", readCase(dir).replace("\\issue{I2}", "\\issue{I3}"));
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /I 编号/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("时间轴日期非降序时退出 1", () => {
  const dir = example();
  write(dir, "case.md", readCase(dir).replace("2024-03-12", "2024-07-01"));
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /时间轴/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("not_found 来源被当依据引用时退出 1", () => {
  const dir = example();
  write(dir, "sources.md", read(dir, "sources.md").replace("| unverified |", "| not_found |"));
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /not_found/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("卡片不足 4 张时退出 1", () => {
  const dir = example();
  const text = readCase(dir)
    .split(/\r?\n/)
    .filter((line) => !line.startsWith("\\card{"))
    .join("\n");
  write(dir, "case.md", text);
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /卡片/);
  assert.ok(!existsSync(join(dir, "交付")));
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
