#!/usr/bin/env node
// eaue-minutes 会议纪要与待办跟踪编译入口：校验工作件 → 通过后写出交付物。
// 用法：node scripts/compile.mjs <任务目录> [--help]
// 退出码：0 成功；1 校验不通过（不写任何交付文件，旧交付残留清空）；2 用法或路径错误。

import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseLedger, parseMinutes, render, scanPrivacy, validate } from "./core.mjs";

const HELP = [
  "用法：node scripts/compile.mjs <任务目录> [选项]",
  "",
  "校验会议纪要工作件并生成交付物：",
  "  交付/会议纪要.md、交付/待办跟踪.csv，并在任务目录写出 minutes.json。",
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

const minutesText = readText("minutes.md");
if (!minutesText) {
  console.error("缺少工作件 minutes.md");
  process.exit(1);
}
const rawText = readText("raw.md") ?? "";
const ledgerText = readText("sources.md") ?? "";

// 隐私敏感信息检查：minutes.md、raw.md、sources.md 全部文本。
const privacyHits = [
  ...scanPrivacy(minutesText, "minutes.md"),
  ...scanPrivacy(rawText, "raw.md"),
  ...scanPrivacy(ledgerText, "sources.md"),
];
if (privacyHits.length) {
  for (const hit of privacyHits) {
    console.error(`错误：${hit.file} 第 ${hit.line} 行出现完整${hit.kind}，请改为「某」或打码（如 138****5678）`);
  }
  process.exit(1);
}

const parsed = parseMinutes(minutesText);
const ledger = parseLedger(ledgerText);
const { errors, warnings } = validate(parsed, ledger);
if (ledger.errors.length) errors.push(...ledger.errors);

const outDir = join(dir, "交付");
const jsonPath = join(dir, "minutes.json");

if (errors.length) {
  for (const error of errors) console.error(`错误：${error}`);
  // 校验失败：清空旧交付残留，不写任何成品。
  if (existsSync(outDir)) rmSync(outDir, { recursive: true });
  if (existsSync(jsonPath)) rmSync(jsonPath);
  process.exit(1);
}

const { md, csv, json } = render(parsed, ledger);
rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, "会议纪要.md"), md, "utf8");
writeFileSync(join(outDir, "待办跟踪.csv"), csv, "utf8");
writeFileSync(jsonPath, `${JSON.stringify(json, null, 2)}\n`, "utf8");

const overdueCount = warnings.filter((w) => w.startsWith("【已逾期】")).length;
console.log(`会议：${parsed.title}｜日期：${parsed.date}｜待办 ${parsed.actions.length} 项｜逾期 ${overdueCount} 项`);
for (const warning of warnings) console.log(`警告：${warning}`);
if (warnings.length === 0) console.log("编译通过，无警告。");
