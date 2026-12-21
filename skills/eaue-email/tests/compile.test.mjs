import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { example, read, readEmail, run, temp, write } from "./helpers.mjs";

const dropPrefix = (text, prefix) =>
  text.split(/\r?\n/).filter((line) => !line.startsWith(prefix)).join("\n");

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

  const mdPath = join(dir, "交付", "邮件稿.md");
  const jsonPath = join(dir, "email.json");
  assert.ok(existsSync(mdPath), "邮件稿.md 已生成");
  assert.ok(existsSync(jsonPath), "email.json 已生成");

  const json = JSON.parse(read(dir, "email.json"));
  assert.equal(json.identity, "带教律师");
  assert.equal(json.salutation, "王律师");
  assert.equal(json.lang, "zh");
  assert.equal(json.tone, "正式");
  assert.equal(json.facts.length, 3);
  assert.equal(json.asks.length, 2);
  assert.equal(json.attaches.length, 1);
  assert.deepEqual(json.unverified, ["S2"]);
  assert.deepEqual(json.not_found, []);

  const md = read(dir, "交付", "邮件稿.md");
  for (const section of ["收件人", "主题", "事实", "请求", "附件", "落款", "精简消息版", "发送前检查清单"]) {
    assert.match(md, new RegExp(section));
  }
  assert.match(md, /王律师好，本周著作权权属检索已完成/);
  assert.match(md, /未核验来源 1 条/);
  assert.match(md, /\[S2@待核条文\]/);
});

test("同一输入两次编译产物字节一致（确定性）", () => {
  const dirA = example();
  const dirB = example();
  const ra = run([dirA]);
  const rb = run([dirB]);
  assert.equal(ra.status, 0, ra.stderr);
  assert.equal(rb.status, 0, rb.stderr);
  for (const name of ["交付/邮件稿.md", "email.json"]) {
    assert.equal(read(dirA, name), read(dirB, name), `${name} 两次编译一致`);
  }
});

test("收件人身份不在枚举内时退出 1 且不落盘", () => {
  const dir = example();
  write(dir, "email.md", readEmail(dir).replace(/^\\to\{.*\}\n/m, "\\to{法官}{王律师}"));
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /身份/);
  assert.ok(!existsSync(join(dir, "交付")));
  assert.ok(!existsSync(join(dir, "email.json")));
});

test("语气不在枚举内时退出 1", () => {
  const dir = example();
  write(dir, "email.md", readEmail(dir).replace(/^\\tone\{.*\}\n/m, "\\tone{热情}"));
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /tone/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("语言不在枚举内时退出 1", () => {
  const dir = example();
  write(dir, "email.md", readEmail(dir).replace(/^\\lang\{.*\}\n/m, "\\lang{ja}"));
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /lang/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("缺少邮件主题时退出 1", () => {
  const dir = example();
  write(dir, "email.md", dropPrefix(readEmail(dir), "\\topic{"));
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /topic/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("缺少一句话目的时退出 1", () => {
  const dir = example();
  write(dir, "email.md", dropPrefix(readEmail(dir), "\\purpose{"));
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /purpose/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("缺少结语时退出 1", () => {
  const dir = example();
  write(dir, "email.md", dropPrefix(readEmail(dir), "\\closing{"));
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /closing/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("缺少落款署名时退出 1", () => {
  const dir = example();
  write(dir, "email.md", dropPrefix(readEmail(dir), "\\sender{"));
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /sender/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("日期非法时退出 1", () => {
  const dir = example();
  write(dir, "email.md", readEmail(dir).replace("2026-12-21", "2026-02-30"));
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /date/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("事实为 0 条时退出 1", () => {
  const dir = example();
  write(dir, "email.md", dropPrefix(readEmail(dir), "\\fact{"));
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /fact/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("请求为 0 条时退出 1", () => {
  const dir = example();
  write(dir, "email.md", dropPrefix(readEmail(dir), "\\ask{"));
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /ask/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("请求期限字段为空时退出 1", () => {
  const dir = example();
  write(dir, "email.md", readEmail(dir).replace(/^\\ask\{A2\}.*\n/m, "\\ask{A2}{告知优先平台与争点方向}{}\n"));
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /期限/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("双语模式缺少英文正文时退出 1", () => {
  const dir = example();
  write(dir, "email.md", readEmail(dir).replace("\\lang{zh}", "\\lang{bilingual}"));
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /en/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("中文正文超过 600 字时退出 1", () => {
  const dir = example();
  const longFact = `\\fact{F4}{${"字".repeat(620)}}`;
  write(dir, "email.md", `${readEmail(dir)}\n${longFact}\n`);
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /600 字/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("英文正文超过 350 词时退出 1", () => {
  const dir = example();
  const words = Array.from({ length: 351 }, (_, i) => `word${i}`).join(" ");
  write(
    dir,
    "email.md",
    readEmail(dir)
      .replace("\\lang{zh}", "\\lang{en}")
      .concat(`\n\\en{${words}}\n`)
  );
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /350 词/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("精简消息版超过 160 字时退出 1", () => {
  const dir = example();
  write(dir, "email.md", readEmail(dir).replace(/^\\sms\{.*\}\n/m, `\\sms{${"信".repeat(161)}}\n`));
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /160 字/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("正文残留【占位符】时退出 1", () => {
  const dir = example();
  write(dir, "email.md", readEmail(dir).replace("某科技公司", "【某公司】"));
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /占位/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("正文残留 TODO 时退出 1", () => {
  const dir = example();
  write(dir, "email.md", readEmail(dir).replace("盼复。", "TODO 待填"));
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /占位/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("引用台账中不存在的来源时退出 1", () => {
  const dir = example();
  write(dir, "email.md", readEmail(dir).replace("[S1@第十九条]", "[S9@第十九条]"));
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

test("台账列数非法时退出 1", () => {
  const dir = example();
  write(
    dir,
    "sources.md",
    "## 来源\n\n| id | kind | title | creator | date | container | locator | url | status |\n|---|---|---|---|---|---|---|---|---|\n| S1 | statute | 某法 | 全国人大 | 2020 | 数据库 | 第一条 |  | verified |\n"
  );
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /台账/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("检出完整身份证号时退出 1 并定位文件行号", () => {
  const dir = example();
  const idNumber = ["110101", "19900307", "888", "X"].join("");
  write(dir, "email.md", readEmail(dir).replace(/^\\fact\{F1\}.*\n/m, `\\fact{F1}{当事人身份证号 ${idNumber}。}\n`));
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /隐私信息/);
  assert.match(r.stderr, /身份证号/);
  assert.match(r.stderr, /email\.md 第 \d+ 行/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("检出银行卡号时退出 1 并定位文件行号", () => {
  const dir = example();
  const bankCard = ["622202", "123456789012"].join("");
  write(dir, "email.md", readEmail(dir).replace(/^\\fact\{F1\}.*\n/m, `\\fact{F1}{收款账户 ${bankCard}。}\n`));
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /银行卡号/);
  assert.match(r.stderr, /email\.md 第 \d+ 行/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("检出完整手机号时退出 1 并定位文件行号", () => {
  const dir = example();
  const mobile = ["139", "1234", "5678"].join("");
  write(dir, "email.md", readEmail(dir).replace(/^\\fact\{F1\}.*\n/m, `\\fact{F1}{联系电话 ${mobile}。}\n`));
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /手机号/);
  assert.match(r.stderr, /email\.md 第 \d+ 行/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("敏感号码打码后通过编译", () => {
  const dir = example();
  const masked = ["139", "****", "5678"].join("");
  write(dir, "email.md", readEmail(dir).replace(/^\\fact\{F1\}.*\n/m, `\\fact{F1}{联系电话 ${masked}，已打码。}\n`));
  const r = run([dir]);
  assert.equal(r.status, 0, r.stderr + r.stdout);
  assert.ok(existsSync(join(dir, "交付", "邮件稿.md")));
});

test("双语模式补齐英文正文后编译成功", () => {
  const dir = example();
  const enBody = "Dear Counsel, I have completed this week's search on the copyright ownership dispute. The outline and extracted provisions are attached. Please advise whether further case retrieval is needed. Best regards, Chen.";
  write(
    dir,
    "email.md",
    readEmail(dir)
      .replace("\\lang{zh}", "\\lang{bilingual}")
      .concat(`\n\\entopic{Search Report and Follow-up Request}\n\\en{${enBody}}\n`)
  );
  const r = run([dir]);
  assert.equal(r.status, 0, r.stderr + r.stdout);
  const md = read(dir, "交付", "邮件稿.md");
  assert.match(md, /Subject:/);
  assert.match(md, /Dear Counsel,/);
  const json = JSON.parse(read(dir, "email.json"));
  assert.equal(json.lang, "bilingual");
  assert.ok(json.en.includes("Dear Counsel"));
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
