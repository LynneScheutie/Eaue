#!/usr/bin/env node
// eaue-email 法律邮件与消息起草编译入口：校验工作件 → 通过后写出交付物。
// 用法：node scripts/compile.mjs <任务目录> [--help]
// 退出码：0 成功；1 校验不通过（不写任何交付文件，旧残留一并清空）；2 用法或路径错误。

import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseEmail, parseLedger, scanPrivacy, validate, render } from "./core.mjs";

const HELP = [
  "用法：node scripts/compile.mjs <任务目录> [选项]",
  "",
  "校验法律邮件起草工作件并生成交付物：",
  "  交付/邮件稿.md，并在任务目录写出 email.json。",
  "",
  "选项：",
  "  -h, --help   显示本帮助并退出",
].join("\n");

const args = process.argv.slice(2);
if (args.includes("--help") || args.includes("-h")) {
  console.log(HELP);
  process.exit(0);
}

const dir = args[0];
if (!dir) {
  console.error("用法：node scripts/compile.mjs <任务目录>");
  process.exit(2);
}
if (!existsSync(dir)) {
  console.error(`任务目录不存在：${dir}`);
  process.exit(2);
}

const readText = (name) => {
  const path = join(dir, name);
  return existsSync(path) ? readFileSync(path, "utf8") : null;
};

const emailText = readText("email.md");
if (!emailText) {
  console.error("缺少工作件 email.md");
  process.exit(1);
}
const ledgerText = readText("sources.md") ?? "";

// 隐私与敏感号码扫描：任务目录内全部文本输入（台账与背景材料）。
const privacyErrors = [];
for (const entry of readdirSync(dir, { withFileTypes: true })) {
  if (!entry.isFile()) continue;
  if (!/\.(md|txt)$/u.test(entry.name)) continue;
  const fileText = readFileSync(join(dir, entry.name), "utf8");
  for (const hit of scanPrivacy(entry.name, fileText)) {
    privacyErrors.push(
      `隐私信息：${hit.file} 第 ${hit.line} 行检出疑似${hit.kind}，请改为「某」或打码（如 138****5678）`
    );
  }
}

const parsed = parseEmail(emailText);
const ledger = parseLedger(ledgerText);
const { errors, warnings } = validate(parsed, ledger);
errors.push(...ledger.errors);
errors.push(...privacyErrors);

const cleanDeliverables = () => {
  const outDir = join(dir, "交付");
  if (existsSync(outDir)) rmSync(outDir, { recursive: true });
  const jsonFile = join(dir, "email.json");
  if (existsSync(jsonFile)) rmSync(jsonFile);
};

if (errors.length) {
  cleanDeliverables();
  for (const error of errors) console.error(`错误：${error}`);
  process.exit(1);
}

const { md, json } = render(parsed, ledger);
cleanDeliverables();
const outDir = join(dir, "交付");
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, "邮件稿.md"), md, "utf8");
writeFileSync(join(dir, "email.json"), JSON.stringify(json, null, 2) + "\n", "utf8");

console.log(`收件人：${parsed.salutation}（${parsed.identity}）｜语言：${parsed.lang}｜语气：${parsed.tone}`);
console.log(`事实 ${parsed.facts.length} 条｜请求 ${parsed.asks.length} 项｜附件 ${parsed.attaches.length} 项`);
for (const warning of warnings) console.log(`警告：${warning}`);
if (warnings.length === 0) console.log("编译通过，无警告。");
