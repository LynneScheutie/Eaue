import assert from "node:assert/strict";
import { join } from "node:path";
import test from "node:test";
import { example, existsSync, read, run, temp, write } from "./helpers.mjs";

test("示例任务端到端编译成功，交付文件齐全且内容正确", () => {
  const dir = example();
  const res = run("compile.mjs", [dir]);
  assert.equal(res.status, 0, res.stderr);

  assert.ok(existsSync(join(dir, "交付", "庭审提纲.md")));
  assert.ok(existsSync(join(dir, "交付", "法官问答.md")));
  assert.ok(existsSync(join(dir, "交付", "卡片.tsv")));
  assert.ok(existsSync(join(dir, "moot.json")));

  const md = read(dir, join("交付", "庭审提纲.md"));
  for (const section of ["核心主张", "争点", "主张、法律依据与证据质证", "论证框架", "反驳要点", "结案陈词"]) {
    assert.match(md, new RegExp(section));
  }
  assert.match(md, /unverified/);

  const bench = read(dir, join("交付", "法官问答.md"));
  for (const id of ["B1", "B2", "B3", "B4"]) assert.match(bench, new RegExp(id));

  const tsv = read(dir, join("交付", "卡片.tsv")).trim().split("\n");
  assert.equal(tsv[0], "#separator:tab");
  assert.equal(tsv[1], "#html:false");
  assert.equal(tsv[2], "#columns:Front\tBack\tTags");
  assert.equal(tsv.length, 3 + 6);
  for (const row of tsv.slice(3)) assert.equal(row.split("\t").length, 3);

  const json = JSON.parse(read(dir, "moot.json"));
  assert.equal(json.side, "原告");
  assert.equal(json.issues.length, 3);
  assert.equal(json.claims.length, 3);
  assert.equal(json.evidences.length, 4);
  assert.equal(json.arguments.length, 3);
  assert.equal(json.bench.length, 4);
  assert.equal(json.cards.length, 6);
  assert.equal(json.warnings.length, 2);
});

test("主张缺少法律依据时退出 1，且不写任何交付文件", () => {
  const dir = example();
  const pack = read(dir, "pack.md").replace(/\\basis\{C1\}\{[^{}]*\}((?:\[[^\]]*\])*)\n?/g, "");
  write(dir, "pack.md", pack);

  const res = run("compile.mjs", [dir]);
  assert.equal(res.status, 1);
  assert.match(res.stderr, /缺少 \\basis/);
  assert.ok(!existsSync(join(dir, "交付")));
  assert.ok(!existsSync(join(dir, "moot.json")));
});

test("主张缺少待证事实（且无自认）时退出 1 且不落盘", () => {
  const dir = example();
  let pack = read(dir, "pack.md");
  pack = pack.replace(/\\proof\{C1\}\{E\d+\}\{[^{}]*\}\n?/g, "");
  write(dir, "pack.md", pack);

  const res = run("compile.mjs", [dir]);
  assert.equal(res.status, 1);
  assert.match(res.stderr, /缺少 \\proof/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("论证引用不存在的主张时退出 1 且不落盘", () => {
  const dir = example();
  const pack = read(dir, "pack.md").replace("\\argument{A1}{C1}", "\\argument{A1}{C9}");
  write(dir, "pack.md", pack);

  const res = run("compile.mjs", [dir]);
  assert.equal(res.status, 1);
  assert.match(res.stderr, /不存在的主张 C9/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("主张没有任何论证支撑时退出 1 且不落盘", () => {
  const dir = example();
  let pack = read(dir, "pack.md");
  pack = pack.replace(/\\argument\{A\d+\}\{C\d+\}\{[^{}]*\}\{[^{}]*\}\{[^{}]*\}\n?/g, "");
  pack = pack.replace(/\\rebuttal\{A\d+\}\{[^{}]*\}\{[^{}]*\}\n?/g, "");
  write(dir, "pack.md", pack);

  const res = run("compile.mjs", [dir]);
  assert.equal(res.status, 1);
  assert.match(res.stderr, /至少需要一个 \\argument/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("待证事实引用不存在的证据时退出 1 且不落盘", () => {
  const dir = example();
  const pack = read(dir, "pack.md").replace("\\proof{C1}{E2}", "\\proof{C1}{E9}");
  write(dir, "pack.md", pack);

  const res = run("compile.mjs", [dir]);
  assert.equal(res.status, 1);
  assert.match(res.stderr, /不存在的证据 E9/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("反驳要点少于 2 条时退出 1 且不落盘", () => {
  const dir = example();
  const pack = read(dir, "pack.md").replace(/\\rebuttal\{A3\}\{[^{}]*\}\{[^{}]*\}\n?/g, "");
  write(dir, "pack.md", pack);

  const res = run("compile.mjs", [dir]);
  assert.equal(res.status, 1);
  assert.match(res.stderr, /\\rebuttal 反驳要点至少 2 条/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("法官提问少于 3 条时退出 1 且不落盘", () => {
  const dir = example();
  let pack = read(dir, "pack.md");
  pack = pack.replace(/\\bench\{B3\}\{[^{}]*\}\{[^{}]*\}\n?/g, "");
  pack = pack.replace(/\\bench\{B4\}\{[^{}]*\}\{[^{}]*\}\n?/g, "");
  write(dir, "pack.md", pack);

  const res = run("compile.mjs", [dir]);
  assert.equal(res.status, 1);
  assert.match(res.stderr, /\\bench 法官提问至少 3 条/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("争点未被任何主张或论证覆盖时退出 1 且不落盘", () => {
  const dir = example();
  const pack = read(dir, "pack.md") + "\n\\issue{I4}{新增未覆盖争点}\n";
  write(dir, "pack.md", pack);

  const res = run("compile.mjs", [dir]);
  assert.equal(res.status, 1);
  assert.match(res.stderr, /争点 I4/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("悬空依据标记（台账不存在）时退出 1 且不落盘", () => {
  const dir = example();
  const pack = read(dir, "pack.md").replace("[S1@第一百四十八条]", "[S9@第一百四十八条]");
  write(dir, "pack.md", pack);

  const res = run("compile.mjs", [dir]);
  assert.equal(res.status, 1);
  assert.match(res.stderr, /S9/);
  assert.match(res.stderr, /不存在/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("not_found 来源被引用时退出 1 且不落盘", () => {
  const dir = example();
  const pack = read(dir, "pack.md").replace("[S1@第一百四十八条]", "[S5@第一百四十八条]");
  write(dir, "pack.md", pack);

  const res = run("compile.mjs", [dir]);
  assert.equal(res.status, 1);
  assert.match(res.stderr, /not_found/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("两次编译产物字节一致（确定性）", () => {
  const dirA = example();
  const dirB = example();
  const resA = run("compile.mjs", [dirA]);
  const resB = run("compile.mjs", [dirB]);
  assert.equal(resA.status, 0, resA.stderr);
  assert.equal(resB.status, 0, resB.stderr);

  for (const name of [join("交付", "庭审提纲.md"), join("交付", "法官问答.md"), join("交付", "卡片.tsv"), "moot.json"]) {
    assert.equal(read(dirA, name), read(dirB, name));
  }
});

test("CLI 用法与退出码：--help 退出 0，缺参与路径错误退出 2", () => {
  const help = run("compile.mjs", ["--help"]);
  assert.equal(help.status, 0);
  assert.match(help.stdout, /用法/);

  const missing = run("compile.mjs", []);
  assert.equal(missing.status, 2);

  const badDir = run("compile.mjs", [join(temp(), "no-such-dir")]);
  assert.equal(badDir.status, 2);
});
