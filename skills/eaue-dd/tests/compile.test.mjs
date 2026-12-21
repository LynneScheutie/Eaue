import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { baseDd, example, read, run, temp, write } from "./helpers.mjs";

function stripLines(text, prefix) {
  return text
    .split(/\r?\n/)
    .filter((line) => !line.startsWith(prefix))
    .join("\n");
}

function expectFail(dir, matchText) {
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr + r.stdout);
  if (matchText) assert.match(r.stderr, matchText);
  assert.ok(!existsSync(join(dir, "交付")), "失败时不写出交付目录");
  assert.ok(!existsSync(join(dir, "dd.json")), "失败时不写出编译 JSON");
  return r;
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

  const mdPath = join(dir, "交付", "尽职调查清单.md");
  const csvPath = join(dir, "交付", "资料清单.csv");
  const jsonPath = join(dir, "dd.json");
  assert.ok(existsSync(mdPath), "尽职调查清单.md 已生成");
  assert.ok(existsSync(csvPath), "资料清单.csv 已生成");
  assert.ok(existsSync(jsonPath), "dd.json 已生成");

  const json = JSON.parse(read(dir, "dd.json"));
  assert.equal(json.target, "某智法科技有限公司（教学化名）");
  assert.equal(json.deal, "股权投资");
  assert.equal(json.stance, "投资方");
  assert.equal(json.items.length, 10);
  assert.equal(json.flags.length, 2);
  assert.equal(json.gaps.length, 2);
  assert.deepEqual(json.not_found, ["S5"]);
  assert.ok(json.unverified.includes("S1"));
  assert.ok(json.unverified.includes("S2"));
  assert.ok(json.unverified.includes("S3"));

  const md = read(dir, "交付", "尽职调查清单.md");
  for (const section of ["交易概览", "按类别分组的资料清单", "已知红旗", "资料缺口与追问清单", "工作说明与局限"]) {
    assert.match(md, new RegExp(section));
  }
  for (const id of ["D1", "D4", "D5", "D10", "F1", "F2", "G1", "G2"]) {
    assert.match(md, new RegExp(id));
  }

  const csv = read(dir, "交付", "资料清单.csv");
  const lines = csv.split("\n").filter((l) => l.length > 0);
  assert.equal(lines[0], "类别,编号,事项,审查要点,所需材料,优先级");
  assert.equal(lines.length - 1, 10);

  assert.match(r.stdout, /尚未核验/);
});

test("同一输入两次编译产物字节一致（确定性）", () => {
  const dirA = example();
  const dirB = example();
  const ra = run([dirA]);
  const rb = run([dirB]);
  assert.equal(ra.status, 0, ra.stderr);
  assert.equal(rb.status, 0, rb.stderr);
  for (const name of ["交付/尽职调查清单.md", "交付/资料清单.csv", "dd.json"]) {
    assert.equal(read(dirA, name), read(dirB, name), `${name} 两次编译一致`);
  }
});

test("资料清单编号跳号时退出 1 且不落盘", () => {
  const dir = example();
  write(dir, "dd.md", read(dir, "dd.md").replace("\\item{D2}", "\\item{D3}"));
  expectFail(dir, /D 编号/);
});

test("类别只覆盖 4 个时退出 1", () => {
  const dir = temp();
  const text = baseDd()
    .split("\n")
    .filter((line) => !line.startsWith("\\item{D5}"))
    .join("\n");
  write(dir, "dd.md", text);
  write(dir, "sources.md", read(example(), "sources.md"));
  expectFail(dir, /至少覆盖 5 个不同类别/);
});

test("item 字段为空时退出 1", () => {
  const dir = temp();
  write(dir, "dd.md", baseDd().replace("\\item{D1}{主体资格}{事项一}{要点一}{材料一}{高}", "\\item{D1}{主体资格}{}{要点一}{材料一}{高}"));
  write(dir, "sources.md", read(example(), "sources.md"));
  expectFail(dir, /D1 事项为空/);
});

test("优先级枚举非法时退出 1", () => {
  const dir = temp();
  write(dir, "dd.md", baseDd().replace("}{高}", "}{紧急}"));
  write(dir, "sources.md", read(example(), "sources.md"));
  expectFail(dir, /优先级非法/);
});

test("类别枚举非法时退出 1", () => {
  const dir = temp();
  write(dir, "dd.md", baseDd().replace("\\item{D1}{主体资格}", "\\item{D1}{票据凭证}"));
  write(dir, "sources.md", read(example(), "sources.md"));
  expectFail(dir, /类别非法/);
});

test("交易类型与立场枚举非法时退出 1", () => {
  const dir = temp();
  write(dir, "dd.md", baseDd().replace("\\deal{股权投资}", "\\deal{合伙经营}").replace("\\stance{投资方}", "\\stance{律师}"));
  write(dir, "sources.md", read(example(), "sources.md"));
  const r = expectFail(dir, /交易类型.*非法/);
  assert.match(r.stderr, /立场.*非法/);
});

test("缺少红旗时退出 1", () => {
  const dir = temp();
  write(dir, "dd.md", stripLines(baseDd(), "\\flag{F1}"));
  write(dir, "sources.md", read(example(), "sources.md"));
  expectFail(dir, /至少需要一条 \\flag/);
});

test("红旗依据既无 [S#@] 又无待核验时退出 1", () => {
  const dir = temp();
  write(dir, "dd.md", baseDd().replace("\\flag{F1}{已知红旗一}{待核验：依据待核}{建议一}", "\\flag{F1}{已知红旗一}{未见记载}{建议一}"));
  write(dir, "sources.md", read(example(), "sources.md"));
  expectFail(dir, /依据既无 \[S#@\]/);
});

test("红旗处置建议为空时退出 1", () => {
  const dir = temp();
  write(dir, "dd.md", baseDd().replace("\\flag{F1}{已知红旗一}{待核验：依据待核}{建议一}", "\\flag{F1}{已知红旗一}{待核验：依据待核}{}"));
  write(dir, "sources.md", read(example(), "sources.md"));
  expectFail(dir, /F1 处置建议为空/);
});

test("缺少资料缺口时退出 1", () => {
  const dir = temp();
  write(dir, "dd.md", stripLines(baseDd(), "\\gap{G1}"));
  write(dir, "sources.md", read(example(), "sources.md"));
  expectFail(dir, /至少需要一条 \\gap/);
});

test("缺口字段为空时退出 1", () => {
  const dir = temp();
  write(dir, "dd.md", baseDd().replace("\\gap{G1}{资料缺口一}{追问对象一}", "\\gap{G1}{资料缺口一}{}"));
  write(dir, "sources.md", read(example(), "sources.md"));
  expectFail(dir, /G1 追问对象或补救措施为空/);
});

test("scope 与 note 为空时退出 1", () => {
  const dir = temp();
  write(dir, "dd.md", baseDd().replace("\\scope{测试范围与假设：覆盖主体资格、股权结构、资产与知识产权、重大合同与劳动人事}", "\\scope{}").replace("\\note{局限与声明：本清单为学习辅助，不构成法律意见}", "\\note{}"));
  write(dir, "sources.md", read(example(), "sources.md"));
  const r = expectFail(dir, /\\scope/);
  assert.match(r.stderr, /\\note/);
});

test("目标公司为空时退出 1", () => {
  const dir = temp();
  write(dir, "dd.md", baseDd().replace("\\target{某测试公司（教学化名）}", "\\target{}"));
  write(dir, "sources.md", read(example(), "sources.md"));
  expectFail(dir, /\\target/);
});

test("正文引用台账中不存在的来源时退出 1", () => {
  const dir = temp();
  write(dir, "dd.md", baseDd().replace("\\flag{F1}{已知红旗一}{待核验：依据待核}{建议一}", "\\flag{F1}{已知红旗一}{[S9@定位]}{建议一}"));
  write(dir, "sources.md", read(example(), "sources.md"));
  expectFail(dir, /S9/);
});

test("not_found 来源被当依据引用时退出 1", () => {
  const dir = example();
  write(dir, "sources.md", read(dir, "sources.md").replace("| unverified | 条号与表述待核官方文本", "| not_found | 条号与表述待核官方文本"));
  expectFail(dir, /not_found/);
});

test("台账列数非法时退出 1", () => {
  const dir = temp();
  const bad = [
    "| id | kind | title | creator | date | container | locator | url | status | note |",
    "|---|---|---|---|---|---|---|---|---|---|",
    "| S1 | statute | 某法 | 某机关 | 2024 | 库 | 第一条 | verified | 仅九列 |",
  ].join("\n");
  write(dir, "dd.md", baseDd());
  write(dir, "sources.md", bad);
  expectFail(dir, /列数/);
});

test("台账枚举非法时退出 1", () => {
  const dir = temp();
  const bad = [
    "| id | kind | title | creator | date | container | locator | url | status | note |",
    "|---|---|---|---|---|---|---|---|---|---|",
    "| S1 | alien | 某文献 | 某人 | 2024 | 讲义 | 第1页 |  | maybe | 类型与状态均非法 |",
  ].join("\n");
  write(dir, "dd.md", baseDd());
  write(dir, "sources.md", bad);
  const r = expectFail(dir, /来源类型非法/);
  assert.match(r.stderr, /核验状态非法/);
});

test("隐私信息：完整 18 位身份证号命中时退出 1", () => {
  const dir = example();
  const id = "11010119900101123" + "X";
  write(dir, "material.md", `某员工身份信息 ${id}，已匿名化。`);
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /隐私信息命中/);
  assert.match(r.stderr, /身份证号/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("隐私信息：完整 11 位手机号命中时退出 1", () => {
  const dir = example();
  const mobile = "139" + "1234" + "5678";
  write(dir, "material.md", `联系方式 ${mobile}，已匿名化。`);
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /隐私信息命中/);
  assert.match(r.stderr, /手机号/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("隐私信息：16–19 位银行卡号命中时退出 1", () => {
  const dir = example();
  const card = "622202" + "12345678" + "901";
  write(dir, "material.md", `收款账户 ${card}，已匿名化。`);
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /隐私信息命中/);
  assert.match(r.stderr, /银行卡号/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("隐私信息：打码手机号可通过校验", () => {
  const dir = example();
  write(dir, "material.md", `联系方式 138****5678，已打码处理。`);
  const r = run([dir]);
  assert.equal(r.status, 0, r.stderr + r.stdout);
  assert.ok(existsSync(join(dir, "交付", "尽职调查清单.md")));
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
