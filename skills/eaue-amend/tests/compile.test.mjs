import assert from "node:assert/strict";
import { join } from "node:path";
import test from "node:test";
import { example, existsSync, read, run, temp, write } from "./helpers.mjs";

const OLD_MIN = [
  "示范条例|2024 年版",
  "第一条 内容甲条文。",
  "第二条 内容乙条文。",
].join("\n");

function minimalTask(newText, amendText) {
  const dir = temp();
  write(dir, "old.txt", OLD_MIN);
  write(dir, "new.txt", newText);
  write(dir, "amend.md", amendText);
  write(dir, "sources.md", "## 来源\n");
  return dir;
}

const CARDS = [
  "\\card{问一}{答一}",
  "\\card{问二}{答二}",
  "\\card{问三}{答三}",
  "\\card{问四}{答四}",
].join("\n");

test("示例任务端到端编译成功，交付文件齐全且内容正确", () => {
  const dir = example();
  const res = run("compile.mjs", [dir]);
  assert.equal(res.status, 0, res.stderr);

  assert.ok(existsSync(join(dir, "交付", "修法对照表.md")));
  assert.ok(existsSync(join(dir, "交付", "卡片.tsv")));
  assert.ok(existsSync(join(dir, "amend.json")));

  const md = read(dir, join("交付", "修法对照表.md"));
  assert.match(md, /概览/);
  assert.match(md, /变动总表/);
  assert.match(md, /逐条对照/);
  assert.match(md, /学习卡片/);
  assert.match(md, /位置调整/);

  const tsv = read(dir, join("交付", "卡片.tsv")).trim().split("\n");
  assert.equal(tsv[0], "#separator:tab");
  assert.equal(tsv[1], "#html:false");
  assert.equal(tsv[2], "#columns:Front\tBack\tTags");
  assert.equal(tsv.length, 3 + 5);
  for (const row of tsv.slice(3)) {
    assert.equal(row.split("\t").length, 3);
    assert.match(row.split("\t")[2], /^eaue-amend /);
  }

  const json = JSON.parse(read(dir, "amend.json"));
  assert.equal(json.law, "示范数据条例（教学示例）");
  assert.equal(json.items.length, 6);
  assert.equal(json.cards.length, 5);
  assert.equal(json.warnings.length, 1);
  assert.equal(json.counts.新增, 1);
  assert.equal(json.counts.删除, 1);
  assert.equal(json.counts.实质修改, 1);
  assert.equal(json.counts.文字调整, 1);
  assert.equal(json.counts.位置调整, 2);
});

function renumberAfterRemove(notes) {
  const map = { A3: "A2", A4: "A3", A5: "A4", A6: "A5" };
  let out = notes;
  for (const [from, to] of Object.entries(map)) out = out.replaceAll(from, to);
  return out;
}

test("old.txt 有条号未被引用时报错且不落盘", () => {
  const dir = example();
  let notes = read(dir, "amend.md");
  notes = notes.replace(
    /\\item\{A2\}\{第二条\}\{第二条\}\{实质修改\}\n(\\detail\{A2\}[^\n]*\n)(\\impact\{A2\}[^\n]*\n)(\\basis\{A2\}[^\n]*\n)/,
    "",
  );
  notes = renumberAfterRemove(notes);
  write(dir, "amend.md", notes);

  const res = run("compile.mjs", [dir]);
  assert.equal(res.status, 1);
  assert.match(res.stderr, /old\.txt/);
  assert.match(res.stderr, /第二条/);
  assert.ok(!existsSync(join(dir, "交付")));
  assert.ok(!existsSync(join(dir, "amend.json")));
});

test("new.txt 有条号未被引用时报错且不落盘", () => {
  const dir = example();
  let notes = read(dir, "amend.md");
  notes = notes.replace(
    /\\item\{A2\}\{第二条\}\{第二条\}\{实质修改\}\n(\\detail\{A2\}[^\n]*\n)(\\impact\{A2\}[^\n]*\n)(\\basis\{A2\}[^\n]*\n)/,
    "",
  );
  notes = renumberAfterRemove(notes);
  write(dir, "amend.md", notes);
  const oldTxt = read(dir, "old.txt").replace(/第二条[^\n]*\n/, "");
  write(dir, "old.txt", oldTxt);

  const res = run("compile.mjs", [dir]);
  assert.equal(res.status, 1);
  assert.match(res.stderr, /new\.txt/);
  assert.match(res.stderr, /第二条/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("摘录在对应条文中找不到时报 A 号且不落盘", () => {
  const dir = example();
  const notes = read(dir, "amend.md").replace(
    "数据处理者应当按照本条例规定开展数据收集、存储和使用活动",
    "片段不存在XYZ",
  );
  write(dir, "amend.md", notes);

  const res = run("compile.mjs", [dir]);
  assert.equal(res.status, 1);
  assert.match(res.stderr, /A2/);
  assert.match(res.stderr, /找不到/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("新增条目旧条号非「无」时报错", () => {
  const dir = example();
  const notes = read(dir, "amend.md").replace(
    "\\item{A6}{无}{第四条}{新增}",
    "\\item{A6}{第三条}{第四条}{新增}",
  );
  write(dir, "amend.md", notes);

  const res = run("compile.mjs", [dir]);
  assert.equal(res.status, 1);
  assert.match(res.stderr, /新增/);
  assert.match(res.stderr, /旧条号应为「无」/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("删除条目新条号非「无」时报错", () => {
  const dir = example();
  const notes = read(dir, "amend.md").replace(
    "\\item{A3}{第三条}{无}{删除}",
    "\\item{A3}{第三条}{第四条}{删除}",
  );
  write(dir, "amend.md", notes);

  const res = run("compile.mjs", [dir]);
  assert.equal(res.status, 1);
  assert.match(res.stderr, /删除/);
  assert.match(res.stderr, /新条号应为「无」/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("实质修改缺少 basis 时报错", () => {
  const dir = example();
  const notes = read(dir, "amend.md").replace(/\\basis\{A2\}[^\n]*\n/, "");
  write(dir, "amend.md", notes);

  const res = run("compile.mjs", [dir]);
  assert.equal(res.status, 1);
  assert.match(res.stderr, /实质修改/);
  assert.match(res.stderr, /basis/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("basis 既无 [S#@] 又无「待核验」时报错", () => {
  const dir = example();
  const notes = read(dir, "amend.md").replace(
    /\\basis\{A2\}[^\n]*/,
    "\\basis{A2}{学理通说认为应加强分级保护}",
  );
  write(dir, "amend.md", notes);

  const res = run("compile.mjs", [dir]);
  assert.equal(res.status, 1);
  assert.match(res.stderr, /basis/);
  assert.match(res.stderr, /待核验/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("影响说明为空时报错", () => {
  const dir = example();
  const notes = read(dir, "amend.md").replace(/\\impact\{A1\}[^\n]*\n/, "");
  write(dir, "amend.md", notes);

  const res = run("compile.mjs", [dir]);
  assert.equal(res.status, 1);
  assert.match(res.stderr, /impact/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("整体概览为空时报错", () => {
  const dir = example();
  const notes = read(dir, "amend.md").replace(/\\summary\{[^\n]*\}/, "\\summary{}");
  write(dir, "amend.md", notes);

  const res = run("compile.mjs", [dir]);
  assert.equal(res.status, 1);
  assert.match(res.stderr, /summary/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("学习卡片不足四张时报错", () => {
  const dir = example();
  let notes = read(dir, "amend.md");
  const cardRe = /\\card\{[^{}]*\}\{[^{}]*\}\n?/g;
  const matches = [...notes.matchAll(cardRe)];
  for (const m of matches.slice(3)) notes = notes.replace(m[0], "");
  write(dir, "amend.md", notes);

  const res = run("compile.mjs", [dir]);
  assert.equal(res.status, 1);
  assert.match(res.stderr, /卡片/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("悬空依据标记（台账不存在）时报错", () => {
  const dir = example();
  const notes = read(dir, "amend.md").replace("[S2@第四条]", "[S9@第四条]");
  write(dir, "amend.md", notes);

  const res = run("compile.mjs", [dir]);
  assert.equal(res.status, 1);
  assert.match(res.stderr, /S9/);
  assert.match(res.stderr, /不存在/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("not_found 来源被引用时报错", () => {
  const dir = example();
  const sources = read(dir, "sources.md").replace(
    /(\| S2 \| statute \|[^\n]*?\| )unverified( \|)/,
    "$1not_found$2",
  );
  write(dir, "sources.md", sources);

  const res = run("compile.mjs", [dir]);
  assert.equal(res.status, 1);
  assert.match(res.stderr, /not_found/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("台账列数非法时报错", () => {
  const dir = example();
  const sources =
    read(dir, "sources.md") +
    "\n| S4 | web | 测试条目 | 待考 |  |  |  | unverified | 少一列 |\n";
  write(dir, "sources.md", sources);

  const res = run("compile.mjs", [dir]);
  assert.equal(res.status, 1);
  assert.match(res.stderr, /列数应为 10/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("位置调整：相同正文且条序未变时报「无变动不得单列」", () => {
  const newText = [
    "示范条例|2026 年版",
    "第一条 内容甲条文。",
    "第二条 内容乙条文。",
  ].join("\n");
  const amendText = [
    "\\law{示范条例}",
    "\\oldversion{2024 年版}",
    "\\newversion{2026 年版}",
    "\\summary{位置调整测试}",
    "\\item{A1}{第一条}{第一条}{位置调整}",
    "\\detail{A1}{内容甲条文}{内容甲条文}",
    "\\impact{A1}{测试影响}",
    "\\item{A2}{第二条}{第二条}{位置调整}",
    "\\detail{A2}{内容乙条文}{内容乙条文}",
    "\\impact{A2}{测试影响}",
    CARDS,
  ].join("\n");
  const dir = minimalTask(newText, amendText);

  const res = run("compile.mjs", [dir]);
  assert.equal(res.status, 1);
  assert.match(res.stderr, /位置调整/);
  assert.match(res.stderr, /条序未变/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("位置调整：相同正文且条序变化时编译通过", () => {
  const newText = [
    "示范条例|2026 年版",
    "第一条 内容乙条文。",
    "第二条 内容甲条文。",
  ].join("\n");
  const amendText = [
    "\\law{示范条例}",
    "\\oldversion{2024 年版}",
    "\\newversion{2026 年版}",
    "\\summary{位置调整测试}",
    "\\item{A1}{第二条}{第一条}{位置调整}",
    "\\detail{A1}{内容乙条文}{内容乙条文}",
    "\\impact{A1}{乙条移动到首位}",
    "\\item{A2}{第一条}{第二条}{位置调整}",
    "\\detail{A2}{内容甲条文}{内容甲条文}",
    "\\impact{A2}{甲条移动到次位}",
    CARDS,
  ].join("\n");
  const dir = minimalTask(newText, amendText);

  const res = run("compile.mjs", [dir]);
  assert.equal(res.status, 0, res.stderr);
  assert.ok(existsSync(join(dir, "交付", "修法对照表.md")));
  assert.ok(existsSync(join(dir, "交付", "卡片.tsv")));
  const json = JSON.parse(read(dir, "amend.json"));
  assert.equal(json.items.length, 2);
  assert.ok(json.items.every((item) => item.type === "位置调整"));
});

test("位置调整：正文不同时报错，不得归入位置调整", () => {
  const newText = [
    "示范条例|2026 年版",
    "第一条 内容甲修订条文。",
    "第二条 内容乙修订条文。",
  ].join("\n");
  const amendText = [
    "\\law{示范条例}",
    "\\oldversion{2024 年版}",
    "\\newversion{2026 年版}",
    "\\summary{位置调整测试}",
    "\\item{A1}{第一条}{第一条}{实质修改}",
    "\\detail{A1}{内容甲条文}{内容甲修订条文}",
    "\\impact{A1}{实质修改影响}",
    "\\basis{A1}{待核验：测试用依据}",
    "\\item{A2}{第二条}{第二条}{位置调整}",
    "\\detail{A2}{内容乙条文}{内容乙修订条文}",
    "\\impact{A2}{测试影响}",
    CARDS,
  ].join("\n");
  const dir = minimalTask(newText, amendText);

  const res = run("compile.mjs", [dir]);
  assert.equal(res.status, 1);
  assert.match(res.stderr, /位置调整/);
  assert.match(res.stderr, /正文不同/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("新旧条文归一化相同却列为实质修改时报「无变动不得单列」", () => {
  const dir = example();
  let notes = read(dir, "amend.md");
  notes = notes.replace(
    "\\item{A1}{第一条}{第一条}{文字调整}",
    "\\item{A1}{第五条}{第三条}{实质修改}",
  );
  notes = notes.replace(
    "\\detail{A1}{保护自然人、法人和非法人组织的合法权益}{促进数据依法有序流动}",
    "\\detail{A1}{重要数据处理者应当定期开展安全评估，评估报告报送行业主管部门}{重要数据处理者应当定期开展安全评估，评估报告报送行业主管部门}",
  );
  write(dir, "amend.md", notes);

  const res = run("compile.mjs", [dir]);
  assert.equal(res.status, 1);
  assert.match(res.stderr, /无变动/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("两次编译产物字节一致（确定性）", () => {
  const dirA = example();
  const dirB = example();
  const resA = run("compile.mjs", [dirA]);
  const resB = run("compile.mjs", [dirB]);
  assert.equal(resA.status, 0, resA.stderr);
  assert.equal(resB.status, 0, resB.stderr);

  for (const name of [join("交付", "修法对照表.md"), join("交付", "卡片.tsv"), "amend.json"]) {
    assert.equal(read(dirA, name), read(dirB, name));
  }
});

test("CLI 用法与退出码：--help 退出 0，缺参与路径错误退出 2", () => {
  const help = run("compile.mjs", ["--help"]);
  assert.equal(help.status, 0);
  assert.match(help.stdout, /用法/);

  const missing = run("compile.mjs", []);
  assert.equal(missing.status, 2);

  const badDir = run("compile.mjs", [join(example(), "no-such-dir")]);
  assert.equal(badDir.status, 2);
});
