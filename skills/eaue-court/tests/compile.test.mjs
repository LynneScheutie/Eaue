import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { example, read, readCourt, run, temp, write } from "./helpers.mjs";

const DELIVERED = (dir) => join(dir, "交付", "庭审观摩报告.md");
const JSONED = (dir) => join(dir, "court.json");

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

  assert.ok(existsSync(DELIVERED(dir)), "庭审观摩报告.md 已生成");
  assert.ok(existsSync(JSONED(dir)), "court.json 已生成");

  const json = JSON.parse(read(dir, "court.json"));
  assert.equal(json.procedure, "民事一审");
  assert.equal(json.mode, "线下");
  assert.equal(json.parties.length, 2);
  assert.equal(json.issues.length, 3);
  assert.equal(json.stages.length, 6);
  assert.equal(json.observes.length, 4);
  assert.equal(json.questions.length, 2);
  assert.equal(json.takeaways.length, 3);
  assert.deepEqual(json.unverified, ["S2", "S3"]);
  assert.deepEqual(json.not_found, ["S4"]);
  assert.ok(json.wordCount >= 400, `正文字数 ${json.wordCount} 不少于 400`);

  const md = read(dir, "交付", "庭审观摩报告.md");
  for (const section of ["基本信息", "庭审流程时间轴", "诉讼参与方与主张", "争议焦点", "程序与实体观察", "疑问与查证", "收获", "局限与声明"]) {
    assert.match(md, new RegExp(section));
  }
  for (const issue of ["I1", "I2", "I3"]) assert.match(md, new RegExp(issue));
  for (const observe of ["O1", "O2", "O3", "O4"]) assert.match(md, new RegExp(observe));
  assert.match(md, /未核验来源 2 条/);
  assert.match(md, /不构成法律意见/);
});

test("同一输入两次编译产物字节一致（确定性）", () => {
  const dirA = example();
  const dirB = example();
  const ra = run([dirA]);
  const rb = run([dirB]);
  assert.equal(ra.status, 0, ra.stderr);
  assert.equal(rb.status, 0, rb.stderr);
  for (const name of ["交付/庭审观摩报告.md", "court.json"]) {
    assert.equal(read(dirA, name), read(dirB, name), `${name} 两次编译一致`);
  }
});

test("程序类型枚举非法时退出 1 且不落盘", () => {
  const dir = example();
  write(dir, "court.md", readCourt(dir).replace("\\procedure{民事一审}", "\\procedure{行政二审}"));
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /procedure/);
  assert.ok(!existsSync(join(dir, "交付")));
  assert.ok(!existsSync(JSONED(dir)));
});

test("旁听方式枚举非法时退出 1", () => {
  const dir = example();
  write(dir, "court.md", readCourt(dir).replace("\\mode{线下}", "\\mode{旁听}"));
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /mode/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("开庭日期非法时退出 1", () => {
  const dir = example();
  write(dir, "court.md", readCourt(dir).replace("2026-05-12", "2026-13-40"));
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /date/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("参与方少于两方时退出 1", () => {
  const dir = example();
  const text = readCourt(dir).split(/\r?\n/).filter((l) => !l.startsWith("\\party{S2}")).join("\n");
  write(dir, "court.md", text);
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /party/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("参与方字段为空时退出 1", () => {
  const dir = example();
  const text = readCourt(dir).replace(
    "\\party{S2}{被告}{某商贸公司}{主张原告交付货物存在质量瑕疵，应相应减价并驳回违约金请求}",
    "\\party{S2}{被告}{某商贸公司}{}",
  );
  write(dir, "court.md", text);
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /party/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("争点编号跳号时退出 1", () => {
  const dir = example();
  write(dir, "court.md", readCourt(dir).replace("\\issue{I2}", "\\issue{I3}"));
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /I 编号/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("缺少争点时退出 1", () => {
  const dir = example();
  const text = readCourt(dir).split(/\r?\n/).filter((l) => !l.startsWith("\\issue{")).join("\n");
  write(dir, "court.md", text);
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /issue/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("阶段少于 5 个时退出 1", () => {
  const dir = example();
  const text = readCourt(dir)
    .split(/\r?\n/)
    .filter((l) => !l.startsWith("\\stage{T5}") && !l.startsWith("\\stage{T6}"))
    .join("\n");
  write(dir, "court.md", text);
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /stage/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("阶段顺序回退时退出 1", () => {
  const dir = example();
  const lines = readCourt(dir).split(/\r?\n/);
  const swapped = lines.map((line) => {
    if (line.startsWith("\\stage{T3}")) return line.replace("法庭调查", "法庭辩论");
    if (line.startsWith("\\stage{T5}")) return line.replace("法庭辩论", "法庭调查");
    return line;
  });
  write(dir, "court.md", swapped.join("\n"));
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /顺序回退/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("阶段观察记录为空时退出 1", () => {
  const dir = example();
  const text = readCourt(dir).replace(
    "{书记员核对双方到庭人员身份与委托代理手续，宣布法庭纪律；旁听人员按要求落座，通信设备调至静音。}",
    "{}",
  );
  write(dir, "court.md", text);
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /观察记录为空/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("观察记录少于 3 条时退出 1", () => {
  const dir = example();
  const text = readCourt(dir)
    .split(/\r?\n/)
    .filter((l) => !l.startsWith("\\observe{O2}") && !l.startsWith("\\observe{O3}"))
    .join("\n");
  write(dir, "court.md", text);
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /observe/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("观察记录引用不存在争点时退出 1", () => {
  const dir = example();
  write(dir, "court.md", readCourt(dir).replace("\\observe{O1}{I1}", "\\observe{O1}{I9}"));
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /I9 不存在/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("观察评价既无依据标记又无待核验时退出 1", () => {
  const dir = example();
  const text = readCourt(dir).replace(
    "签字人授权与验收效力待核验，需结合授权委托材料与签收记录判断签字行为是否归属于被告。",
    "签字人身份不明，需进一步核实。",
  );
  write(dir, "court.md", text);
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /待核验/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("争点未被任何观察关联时退出 1", () => {
  const dir = example();
  const text = readCourt(dir)
    .replace("\\observe{O1}{I1}", "\\observe{O1}{I2}")
    .replace("\\observe{O2}{I1}", "\\observe{O2}{I2}");
  write(dir, "court.md", text);
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /未被任何/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("疑问少于 2 条时退出 1", () => {
  const dir = example();
  const text = readCourt(dir).split(/\r?\n/).filter((l) => !l.startsWith("\\question{Q2}")).join("\n");
  write(dir, "court.md", text);
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /question/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("疑问字段为空时退出 1", () => {
  const dir = example();
  const text = readCourt(dir).replace(
    "\\question{Q2}{逾期付款损失在约定违约金与 LPR 标准之间如何酌减？}{检索买卖合同司法解释相关条文与类案裁判尺度，比较约定违约金与法定损失的适用关系}",
    "\\question{Q2}{逾期付款损失在约定违约金与 LPR 标准之间如何酌减？}{}",
  );
  write(dir, "court.md", text);
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /疑问/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("收获少于 1 条时退出 1", () => {
  const dir = example();
  const text = readCourt(dir).split(/\r?\n/).filter((l) => !l.startsWith("\\takeaway{")).join("\n");
  write(dir, "court.md", text);
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /takeaway/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("收获条目为空时退出 1", () => {
  const dir = example();
  const text = readCourt(dir).replace(
    "\\takeaway{K1}{庭审围绕争点展开：先归纳争议焦点，再组织举证质证与辩论，脱离争点的陈述证明意义有限。}",
    "\\takeaway{K1}{}",
  );
  write(dir, "court.md", text);
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /收获/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("局限说明为空时退出 1", () => {
  const dir = example();
  const text = readCourt(dir).replace("\\limits{仅凭旁听记录，未审阅卷宗与证据原件；本报告不构成对案件结果的评论，亦不构成法律意见。}", "\\limits{}");
  write(dir, "court.md", text);
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /limits/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("正文字数不足 400 字时退出 1", () => {
  const dir = example();
  const minimal = [
    "\\case{测试案件}",
    "\\court{测试法院}",
    "\\procedure{民事一审}",
    "\\date{2026-05-12}",
    "\\mode{线下}",
    "\\role{旁听学生}",
    "",
    "\\party{S1}{原告}{某公司}{主张付款}",
    "\\party{S2}{被告}{某公司}{主张减价}",
    "",
    "\\issue{I1}{争点一}",
    "",
    "\\stage{T1}{庭前准备}{准备}",
    "\\stage{T2}{宣读权利}{权利}",
    "\\stage{T3}{法庭调查}{调查}",
    "\\stage{T4}{举证质证}{质证}",
    "\\stage{T5}{法庭辩论}{辩论}",
    "",
    "\\observe{O1}{I1}{观察一}{依据 [S1@第六十七条]}",
    "\\observe{O2}{I1}{观察二}{待核验事项}",
    "\\observe{O3}{I1}{观察三}{依据 [S1@第六十七条]}",
    "",
    "\\question{Q1}{疑问一}{查证方向一}",
    "\\question{Q2}{疑问二}{查证方向二}",
    "",
    "\\takeaway{K1}{收获一}",
    "",
    "\\limits{局限说明}",
    "",
  ].join("\n");
  write(dir, "court.md", minimal);
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /400/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("正文引用台账中不存在的来源时退出 1", () => {
  const dir = example();
  write(dir, "court.md", readCourt(dir).replace("[S1@", "[S9@"));
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /S9/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("not_found 来源被当依据引用时退出 1", () => {
  const dir = example();
  write(dir, "sources.md", read(dir, "sources.md").replace("| verified |", "| not_found |"));
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /not_found/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("台账行列数非法时退出 1", () => {
  const dir = example();
  const lines = read(dir, "sources.md").split(/\r?\n/);
  const broken = lines.map((line) =>
    line.startsWith("| S1 |") ? "| S1 | statute | 标题 | 机关 | 日期 | 容器 | 定位 | https://x | verified |" : line,
  );
  write(dir, "sources.md", broken.join("\n"));
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /列数/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("完整身份证号命中时退出 1 并指出位置", () => {
  const dir = example();
  const idCard = "110101" + "19900307" + "7758";
  write(dir, "court.md", `${readCourt(dir)}\n备注：身份证号 ${idCard}`);
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /身份证号/);
  assert.match(r.stderr, /court.md 第 \d+ 行/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("完整银行卡号命中时退出 1", () => {
  const dir = example();
  const bankCard = "622202" + "1234567890123";
  write(dir, "raw.md", `${read(dir, "raw.md")}\n备注：银行卡号 ${bankCard}`);
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /银行卡号/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("完整手机号命中时退出 1", () => {
  const dir = example();
  const phone = "138" + "0013" + "8000";
  write(dir, "sources.md", `${read(dir, "sources.md")}\n备注：手机号 ${phone}`);
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /手机号/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("打码手机号不命中，编译通过", () => {
  const dir = example();
  write(dir, "court.md", `${readCourt(dir)}\n联系电话 138****5678`);
  const r = run([dir]);
  assert.equal(r.status, 0, r.stderr + r.stdout);
  assert.ok(existsSync(join(dir, "交付")));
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
