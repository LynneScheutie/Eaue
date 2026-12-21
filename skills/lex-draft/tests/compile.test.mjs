import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { example, read, readDraft, run, temp, write } from "./helpers.mjs";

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

  const mdPath = join(dir, "交付", "法律文书.md");
  const jsonPath = join(dir, "draft.json");
  assert.ok(existsSync(mdPath), "法律文书.md 已生成");
  assert.ok(existsSync(jsonPath), "draft.json 已生成");

  const json = JSON.parse(read(dir, "draft.json"));
  assert.equal(json.doctype, "起诉状");
  assert.match(json.court, /某市某区人民法院/);
  assert.equal(json.parties.length, 2);
  assert.equal(json.claims.length, 2);
  assert.equal(json.facts.length, 3);
  assert.equal(json.reasons.length, 4);
  assert.equal(json.evs.length, 2);
  assert.deepEqual(json.unverified, ["S4"]);
  assert.deepEqual(json.not_found, []);

  const md = read(dir, "交付", "法律文书.md");
  for (const id of ["C1", "C2", "F1", "F2", "F3", "R1", "R2", "R3", "R4", "E1", "E2"]) {
    assert.match(md, new RegExp(id));
  }
  assert.match(md, /事实-理由-证据对照表/);
  assert.match(md, /风险提示/);
  assert.match(md, /未核验来源 1 条/);
});

test("同一输入两次编译产物字节一致（确定性）", () => {
  const dirA = example();
  const dirB = example();
  const ra = run([dirA]);
  const rb = run([dirB]);
  assert.equal(ra.status, 0, ra.stderr);
  assert.equal(rb.status, 0, rb.stderr);
  for (const name of ["交付/法律文书.md", "draft.json"]) {
    assert.equal(read(dirA, name), read(dirB, name), `${name} 两次编译一致`);
  }
});

test("缺少文书类型时退出 1 且不落盘", () => {
  const dir = example();
  write(dir, "draft.md", readDraft(dir).replace(/^\\doctype\{.*\}\n/m, ""));
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /doctype/);
  assert.ok(!existsSync(join(dir, "交付")));
  assert.ok(!existsSync(join(dir, "draft.json")));
});

test("缺少受理法院时退出 1", () => {
  const dir = example();
  write(dir, "draft.md", readDraft(dir).replace(/^\\court\{.*\}\n/m, ""));
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /court/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("缺少当事人时退出 1", () => {
  const dir = example();
  const text = readDraft(dir)
    .split(/\r?\n/)
    .filter((line) => !line.startsWith("\\parties{"))
    .join("\n");
  write(dir, "draft.md", text);
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /parties/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("缺少诉讼请求时退出 1", () => {
  const dir = example();
  const text = readDraft(dir)
    .split(/\r?\n/)
    .filter((line) => !line.startsWith("\\claim{"))
    .join("\n");
  write(dir, "draft.md", text);
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /claim/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("缺少事实时退出 1", () => {
  const dir = example();
  const text = readDraft(dir)
    .split(/\r?\n/)
    .filter((line) => !line.startsWith("\\fact{"))
    .join("\n");
  write(dir, "draft.md", text);
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /fact/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("缺少理由时退出 1", () => {
  const dir = example();
  const text = readDraft(dir)
    .split(/\r?\n/)
    .filter((line) => !line.startsWith("\\reason{"))
    .join("\n");
  write(dir, "draft.md", text);
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /reason/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("日期非法时退出 1", () => {
  const dir = example();
  write(dir, "draft.md", readDraft(dir).replace("2026-12-15", "2026-02-30"));
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /date/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("缺少签名人时退出 1", () => {
  const dir = example();
  write(dir, "draft.md", readDraft(dir).replace(/^\\signer\{.*\}\n/m, ""));
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /signer/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("主张未被任何理由或事实支撑时退出 1", () => {
  const dir = example();
  const text = readDraft(dir) + "\n\\claim{3}{请求第三项}\n";
  write(dir, "draft.md", text);
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /C3 未被/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("理由缺少依据标记且未写待核验时退出 1", () => {
  const dir = example();
  write(dir, "draft.md", readDraft(dir).replace("[S1@第五百九十五条]", ""));
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /待核验/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("引用不存在的证据编号时退出 1", () => {
  const dir = example();
  write(dir, "draft.md", readDraft(dir).replace("证明合同关系成立", "证明合同关系成立（见 E9）"));
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /E9 不存在/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("正文残留【占位符】时退出 1", () => {
  const dir = example();
  write(dir, "draft.md", readDraft(dir).replace("某市某区人民法院", "【某法院】"));
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /占位/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("正文残留 TODO 时退出 1", () => {
  const dir = example();
  write(dir, "draft.md", readDraft(dir).replace("本示例为课堂练习用途", "TODO 待填"));
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /占位/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("正文引用台账中不存在的来源时退出 1", () => {
  const dir = example();
  write(dir, "draft.md", readDraft(dir).replace("[S1@", "[S9@"));
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /S9/);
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

test("证据关联的主张不存在时退出 1", () => {
  const dir = example();
  write(dir, "draft.md", readDraft(dir).replace("关联 C1,C2", "关联 C9"));
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /C9 不存在/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("缺少任务目录参数时退出 2", () => {
  const r = run([]);
  assert.equal(r.status, 2, r.stderr);
  assert.match(r.stderr, /用法/);
});

test("任务目录不存在时退出 2", () => {
  const r = run([join(temp(), "no-such-dir")]);
  assert.equal(r.status, 2, r.stderr);
  assert.match(r.stderr, /任务目录不存在/);
});
