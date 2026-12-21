import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { example, read, readManuscript, readRefs, run, temp, write } from "./helpers.mjs";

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

  const reportPath = join(dir, "交付", "引注校对报告.md");
  const manuscriptPath = join(dir, "交付", "规范化文稿.md");
  const jsonPath = join(dir, "cite.json");
  assert.ok(existsSync(reportPath), "引注校对报告.md 已生成");
  assert.ok(existsSync(manuscriptPath), "规范化文稿.md 已生成");
  assert.ok(existsSync(jsonPath), "cite.json 已生成");

  const json = JSON.parse(read(dir, "cite.json"));
  assert.equal(json.totals.notes, 6);
  assert.equal(json.notes.length, 6);
  assert.equal(json.totals.issues, 1);
  assert.deepEqual(json.unverified, ["S2", "S3"]);
  assert.deepEqual(json.not_found, []);
  assert.equal(json.style, "handbook");

  const report = read(dir, "交付", "引注校对报告.md");
  assert.match(report, /N2/);
  assert.match(report, /缺少期数/);
  assert.match(report, /参考文献表/);
  assert.match(report, /未核验来源 2 条/);

  const manuscript = read(dir, "交付", "规范化文稿.md");
  for (const n of [1, 2, 3, 4, 5, 6]) assert.match(manuscript, new RegExp(`\\[${n}\\]`));
  assert.match(manuscript, /## 参考文献/);
  assert.match(manuscript, /王某某：《著作权法教程》/);
});

test("同一输入两次编译产物字节一致（确定性）", () => {
  const dirA = example();
  const dirB = example();
  const ra = run([dirA]);
  const rb = run([dirB]);
  assert.equal(ra.status, 0, ra.stderr);
  assert.equal(rb.status, 0, rb.stderr);
  for (const name of ["交付/引注校对报告.md", "交付/规范化文稿.md", "cite.json"]) {
    assert.equal(read(dirA, name), read(dirB, name), `${name} 两次编译一致`);
  }
});

test("正文脚注在台账中缺对应 note 时退出 1 且不落盘", () => {
  const dir = example();
  const refs = readRefs(dir)
    .split(/\r?\n/)
    .filter((line) => !/^\\(note|meta|norm|issue)\{N2\}/.test(line))
    .join("\n");
  write(dir, "refs.md", refs);
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /\[\^2\]/);
  assert.ok(!existsSync(join(dir, "交付")));
  assert.ok(!existsSync(join(dir, "cite.json")));
});

test("台账登记的 note 未在正文出现时退出 1", () => {
  const dir = example();
  const manuscript = readManuscript(dir).replace(/\[\^2\]/g, "");
  write(dir, "manuscript.md", manuscript);
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /N2 未在正文出现/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("脚注编号跳号时退出 1", () => {
  const dir = example();
  const refs = readRefs(dir)
    .split(/\r?\n/)
    .filter((line) => !/^\\(note|meta|norm|issue)\{N2\}/.test(line))
    .join("\n");
  write(dir, "refs.md", refs);
  const manuscript = readManuscript(dir).replace(/\[\^2\]/g, "");
  write(dir, "manuscript.md", manuscript);
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /编号未从 1 连续排列/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("kind 非法时退出 1", () => {
  const dir = example();
  write(dir, "refs.md", readRefs(dir).replace("kind=book", "kind=blog"));
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /类型非法/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("book 缺页码且无 issue 登记时退出 1", () => {
  const dir = example();
  write(dir, "refs.md", readRefs(dir).replace("{pages=第32页}", ""));
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /pages/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("\\norm 缺关键要素时退出 1", () => {
  const dir = example();
  const refs = readRefs(dir).replace(
    "王某某：《著作权法教程》，北京大学出版社2020年版，第32页。",
    "某著者：《著作权法教程》，北京大学出版社2020年版，第32页。",
  );
  write(dir, "refs.md", refs);
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /未包含关键要素 authors/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("正文存在孤立 [^ 残片时退出 1", () => {
  const dir = example();
  write(dir, "manuscript.md", `${readManuscript(dir)}\n残片 [^ 未闭合标记\n`);
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /孤立/);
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

test("正文引用台账中不存在的 S 号时退出 1", () => {
  const dir = example();
  write(dir, "manuscript.md", readManuscript(dir).replace("[S2@裁判理由]", "[S9@裁判理由]"));
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /S9/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("台账列数非法时退出 1", () => {
  const dir = example();
  write(dir, "sources.md", read(dir, "sources.md").replace("| status | note |", "| status |"));
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /台账表头|列数/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("--style gbt7714 切换体例并通过编译", () => {
  const dir = example();
  const r = run([dir, "--style", "gbt7714"]);
  assert.equal(r.status, 0, r.stderr + r.stdout);
  const json = JSON.parse(read(dir, "cite.json"));
  assert.equal(json.style, "gbt7714");
  assert.match(json.styleLabel, /顺序编码制/);
  const report = read(dir, "交付", "引注校对报告.md");
  assert.match(report, /GB\/T 7714/);
  assert.match(report, /顺序编码制/);
});

test("用法错误退出 2", () => {
  const noArgs = run([]);
  assert.equal(noArgs.status, 2, noArgs.stderr);
  assert.match(noArgs.stderr, /用法/);

  const missingDir = run([join(temp(), "no-such-dir")]);
  assert.equal(missingDir.status, 2, missingDir.stderr);
  assert.match(missingDir.stderr, /任务目录不存在/);

  const badStyle = run([example(), "--style", "apa"]);
  assert.equal(badStyle.status, 2, badStyle.stderr);
  assert.match(badStyle.stderr, /--style/);
});
