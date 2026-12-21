import assert from "node:assert/strict";
import { existsSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { example, read, run, temp, write } from "./helpers.mjs";

const noDeliverable = (dir) => {
  assert.ok(!existsSync(join(dir, "交付")), "未创建交付目录");
  assert.ok(!existsSync(join(dir, "proposal.json")), "未写出 proposal.json");
};

test("--help 打印用法并退出 0", () => {
  const r = run("compile.mjs", ["--help"]);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /compile\.mjs/);
  assert.match(r.stdout, /开题报告/);
});

test("示例任务端到端编译成功，交付物齐全且内容正确", () => {
  const dir = example();
  const r = run("compile.mjs", [dir]);
  assert.equal(r.status, 0, r.stderr + r.stdout);

  const mdPath = join(dir, "交付", "开题报告.md");
  const jsonPath = join(dir, "proposal.json");
  assert.ok(existsSync(mdPath), "开题报告.md 已生成");
  assert.ok(existsSync(jsonPath), "proposal.json 已生成");

  const json = JSON.parse(read(dir, "proposal.json"));
  assert.match(json.title, /合理使用边界研究/);
  assert.equal(json.literature.length, 7);
  assert.equal(json.subq.length, 3);
  assert.deepEqual(json.unverified, ["S2", "S3", "S4", "S5", "S6", "S7"]);
  assert.deepEqual(json.not_found, []);
  assert.equal(json.topics.length, 6);

  const md = read(dir, "交付", "开题报告.md");
  for (const section of ["研究问题", "文献综述", "研究缺口", "研究框架", "章节大纲", "衔接写作"]) {
    assert.match(md, new RegExp(section));
  }
  assert.match(md, /未核验来源 6 条/);
});

test("同一输入两次编译产物字节一致（确定性）", () => {
  const dirA = example();
  const dirB = example();
  const ra = run("compile.mjs", [dirA]);
  const rb = run("compile.mjs", [dirB]);
  assert.equal(ra.status, 0, ra.stderr);
  assert.equal(rb.status, 0, rb.stderr);
  assert.equal(read(dirA, "交付", "开题报告.md"), read(dirB, "交付", "开题报告.md"));
  assert.equal(read(dirA, "proposal.json"), read(dirB, "proposal.json"));
});

test("候选选题不足 5 个时退出 1 且不落盘", () => {
  const dir = example();
  const lines = read(dir, "topics.md").split(/\r?\n/).slice(0, 3);
  write(dir, "topics.md", lines.join("\n"));
  const r = run("compile.mjs", [dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /候选选题至少 5 个/);
  noDeliverable(dir);
});

test("文献不足 6 条时退出 1 且不落盘", () => {
  const dir = example();
  const lines = read(dir, "literature.md").split(/\r?\n/).slice(0, 5);
  write(dir, "literature.md", lines.join("\n"));
  const r = run("compile.mjs", [dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /文献至少 6 条/);
  noDeliverable(dir);
});

test("文献字段缺失时退出 1 且不落盘", () => {
  const dir = example();
  const text = read(dir, "literature.md").replace("{2020}{法律}{", "{2020}{}{");
  write(dir, "literature.md", text);
  const r = run("compile.mjs", [dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /字段缺失/);
  noDeliverable(dir);
});

test("文献引用台账中不存在的来源时退出 1", () => {
  const dir = example();
  write(dir, "literature.md", read(dir, "literature.md").replace("[S1@第二十四条]", "[S9@第二十四条]"));
  const r = run("compile.mjs", [dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /S9/);
  noDeliverable(dir);
});

test("文献引用 not_found 来源时退出 1", () => {
  const dir = example();
  write(dir, "sources.md", read(dir, "sources.md").replace("| unverified |", "| not_found |"));
  const r = run("compile.mjs", [dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /not_found/);
  noDeliverable(dir);
});

test("文献综述引用悬空 S 号时退出 1", () => {
  const dir = example();
  write(dir, "proposal.md", read(dir, "proposal.md").replace("[S1@第二十四条]", "[S9@第二十四条]"));
  const r = run("compile.mjs", [dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /S9 不在 sources\.md/);
  noDeliverable(dir);
});

test("研究缺口为空时退出 1", () => {
  const dir = example();
  const text = read(dir, "proposal.md").replace(/^\\gap\{.*\}$/m, "\\gap{}");
  write(dir, "proposal.md", text);
  const r = run("compile.mjs", [dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /研究缺口/);
  noDeliverable(dir);
});

test("主研究问题为空时退出 1", () => {
  const dir = example();
  const text = read(dir, "proposal.md").replace(/^\\question\{.*\}$/m, "\\question{}");
  write(dir, "proposal.md", text);
  const r = run("compile.mjs", [dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /主研究问题/);
  noDeliverable(dir);
});

test("章节大纲为空时退出 1", () => {
  const dir = example();
  const text = read(dir, "proposal.md").replace(/^\\outline\{.*\}$/m, "\\outline{}");
  write(dir, "proposal.md", text);
  const r = run("compile.mjs", [dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /章节大纲/);
  noDeliverable(dir);
});

test("缺少 proposal.md 时退出 1", () => {
  const dir = example();
  unlinkSync(join(dir, "proposal.md"));
  const r = run("compile.mjs", [dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /proposal\.md/);
  noDeliverable(dir);
});

test("任务目录不存在时退出 2", () => {
  const r = run("compile.mjs", [join(temp(), "no-such-dir")]);
  assert.equal(r.status, 2, r.stderr);
  assert.match(r.stderr, /任务目录不存在/);
});

test("缺少任务目录参数时退出 2", () => {
  const r = run("compile.mjs", []);
  assert.equal(r.status, 2, r.stderr);
  assert.match(r.stderr, /用法/);
});
