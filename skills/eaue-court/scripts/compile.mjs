#!/usr/bin/env node
// eaue-court 庭审观摩与旁听报告编译入口：校验工作件 → 通过后写出交付物。
// 用法：node scripts/compile.mjs <任务目录> [--help]
// 退出码：0 成功；1 校验不通过（不写交付文件，残留交付目录一并清空）；2 用法或路径错误。

import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseCourt, parseLedger, validate, render, scanPrivacy } from "./core.mjs";

const HELP = [
  "用法：node scripts/compile.mjs <任务目录> [选项]",
  "",
  "校验庭审观摩工作件并生成交付物：",
  "  交付/庭审观摩报告.md，并在任务目录写出 court.json。",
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

const courtText = readText("court.md");
if (!courtText) {
  console.error("缺少工作件 court.md");
  process.exit(1);
}
const ledgerText = readText("sources.md") ?? "";
const rawText = readText("raw.md");

// 隐私与敏感信息扫描：court.md、raw.md、sources.md 全部文本。
const privacyErrors = [];
privacyErrors.push(...scanPrivacy("court.md", courtText));
if (rawText !== null) privacyErrors.push(...scanPrivacy("raw.md", rawText));
privacyErrors.push(...scanPrivacy("sources.md", ledgerText));

const parsed = parseCourt(courtText);
const ledger = parseLedger(ledgerText);
const { errors, warnings, wordCount } = validate(parsed, ledger);

if (ledger.errors.length) errors.push(...ledger.errors);
if (privacyErrors.length) errors.push(...privacyErrors);

const outDir = join(dir, "交付");

if (errors.length) {
  rmSync(outDir, { recursive: true, force: true });
  rmSync(join(dir, "court.json"), { force: true });
  for (const error of errors) console.error(`错误：${error}`);
  process.exit(1);
}

mkdirSync(outDir, { recursive: true });
const { md, json } = render(parsed, ledger, { wordCount });
writeFileSync(join(outDir, "庭审观摩报告.md"), md, "utf8");
writeFileSync(join(dir, "court.json"), JSON.stringify(json, null, 2) + "\n", "utf8");

console.log(`案件：${parsed.case}`);
console.log(`程序：${parsed.procedure}｜阶段 ${parsed.stages.length} 个｜争点 ${parsed.issues.length} 项｜观察 ${parsed.observes.length} 条｜疑问 ${parsed.questions.length} 条｜收获 ${parsed.takeaways.length} 条｜正文 ${wordCount} 字`);
for (const warning of warnings) console.log(`警告：${warning}`);
if (warnings.length === 0) console.log("编译通过，无警告。");
