import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { example, read, readEvidence, run, temp, write } from "./helpers.mjs";

function stripLines(text, prefix) {
  return text
    .split(/\r?\n/)
    .filter((line) => !line.startsWith(prefix))
    .join("\n");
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

  const analysisPath = join(dir, "交付", "证据分析.md");
  const outlinePath = join(dir, "交付", "质证提纲.md");
  const jsonPath = join(dir, "evidence.json");
  assert.ok(existsSync(analysisPath), "证据分析.md 已生成");
  assert.ok(existsSync(outlinePath), "质证提纲.md 已生成");
  assert.ok(existsSync(jsonPath), "evidence.json 已生成");

  const json = JSON.parse(read(dir, "evidence.json"));
  assert.equal(json.side, "中立");
  assert.equal(json.issues.length, 3);
  assert.equal(json.evs.length, 5);
  assert.equal(json.challenges.length, 4);
  assert.deepEqual(json.not_found, ["S6"]);
  assert.ok(json.unverified.includes("S2"));

  const analysis = read(dir, "交付", "证据分析.md");
  for (const section of ["举证责任分配", "待证事实-证据矩阵", "三性评估表", "证据链", "证据缺口与补强建议"]) {
    assert.match(analysis, new RegExp(section));
  }
  for (const issue of ["I1", "I2", "I3"]) assert.match(analysis, new RegExp(issue));
  for (const ev of ["E1", "E2", "E3", "E4", "E5"]) assert.match(analysis, new RegExp(ev));

  const outline = read(dir, "交付", "质证提纲.md");
  assert.match(outline, /对方可能质证点/);
  assert.match(outline, /我方回应/);
  assert.match(outline, /存疑或偏弱/);
});

test("同一输入两次编译产物字节一致（确定性）", () => {
  const dirA = example();
  const dirB = example();
  const ra = run([dirA]);
  const rb = run([dirB]);
  assert.equal(ra.status, 0, ra.stderr);
  assert.equal(rb.status, 0, rb.stderr);
  for (const name of ["交付/证据分析.md", "交付/质证提纲.md", "evidence.json"]) {
    assert.equal(read(dirA, name), read(dirB, name), `${name} 两次编译一致`);
  }
});

test("待证事实编号跳号时退出 1 且不落盘", () => {
  const dir = example();
  write(dir, "evidence.md", readEvidence(dir).replace("\\issue{I2}", "\\issue{I3}"));
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /I 编号/);
  assert.ok(!existsSync(join(dir, "交付")));
  assert.ok(!existsSync(join(dir, "evidence.json")));
});

test("证据缺少 link 关联时退出 1", () => {
  const dir = example();
  write(dir, "evidence.md", stripLines(readEvidence(dir), "\\link{E3}"));
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /E3 至少需要一条 \\link/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("link 引用不存在的待证事实时退出 1", () => {
  const dir = example();
  write(dir, "evidence.md", readEvidence(dir).replace("\\link{E3}{I2}", "\\link{E3}{I9}"));
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /待证事实 I9 不存在/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("待证事实无证据关联且无 gap 时退出 1", () => {
  const dir = example();
  let text = stripLines(readEvidence(dir), "\\link{E3}");
  write(dir, "evidence.md", text);
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /I2/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("证据三性缺一项时退出 1", () => {
  const dir = example();
  write(dir, "evidence.md", stripLines(readEvidence(dir), "\\tri{E3}{真实性}"));
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /E3 缺少 真实性/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("三性评价枚举非法时退出 1", () => {
  const dir = example();
  write(dir, "evidence.md", readEvidence(dir).replace("{强：银行出具", "{优：银行出具"));
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /评价非法/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("待证事实缺少 burden 时退出 1", () => {
  const dir = example();
  write(dir, "evidence.md", stripLines(readEvidence(dir), "\\burden{I2}"));
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /I2 缺少 \\burden/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("待证事实既无 chain 也无 gap 时退出 1", () => {
  const dir = example();
  let text = stripLines(readEvidence(dir), "\\chain{I2}");
  write(dir, "evidence.md", text);
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /I2/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("非中立立场下被争议证据缺少 challenge 时退出 1", () => {
  const dir = example();
  let text = readEvidence(dir).replace("\\side{中立}", "\\side{被告}");
  text = stripLines(text, "\\challenge{E4}");
  write(dir, "evidence.md", text);
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /E4/);
  assert.match(r.stderr, /\\challenge/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("证据类型非法时退出 1", () => {
  const dir = example();
  write(dir, "evidence.md", readEvidence(dir).replace("\\ev{E3}{银行转账凭证}{书证}", "\\ev{E3}{银行转账凭证}{票据}"));
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /证据类型非法/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("正文引用台账中不存在的来源时退出 1", () => {
  const dir = example();
  write(dir, "evidence.md", readEvidence(dir).replace("[S1@第六十七条]", "[S9@第六十七条]"));
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /S9/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("not_found 来源被当依据引用时退出 1", () => {
  const dir = example();
  write(dir, "sources.md", read(dir, "sources.md").replace("| verified | 当事人对自己", "| not_found | 当事人对自己"));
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

test("台账枚举非法时退出 1", () => {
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
