#!/usr/bin/env node
// eaue-exam 主观题训练编译入口：校验工作件 → 通过后写出交付物。
// 用法：node scripts/compile.mjs <任务目录> [--help]
// 退出码：0 成功；1 校验不通过（不写任何交付文件）；2 用法或路径错误。

import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseExam, parseLedger, validate, render } from "./core.mjs";

const HELP = [
  "用法：node scripts/compile.mjs <任务目录> [选项]",
  "",
  "校验主观题训练工作件并生成交付物：",
  "  交付/主观题复盘.md、交付/卡片.tsv，并在任务目录写出 exam.json。",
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

const examText = readText("exam.md");
if (!examText) {
  console.error("缺少工作件 exam.md");
  process.exit(1);
}
const ledgerText = readText("sources.md") ?? "";

const parsed = parseExam(examText);
const ledger = parseLedger(ledgerText);
const { errors, warnings } = validate(parsed, ledger);

if (ledger.errors.length) errors.push(...ledger.errors);

if (errors.length) {
  for (const error of errors) console.error(`错误：${error}`);
  // 校验失败：不残留交付文件与编译 JSON。
  const outDir = join(dir, "交付");
  if (existsSync(outDir)) rmSync(outDir, { recursive: true, force: true });
  const jsonPath = join(dir, "exam.json");
  if (existsSync(jsonPath)) rmSync(jsonPath, { force: true });
  process.exit(1);
}

const { md, tsv, json } = render(parsed, ledger);
const outDir = join(dir, "交付");
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, "主观题复盘.md"), md, "utf8");
writeFileSync(join(outDir, "卡片.tsv"), tsv, "utf8");
writeFileSync(join(dir, "exam.json"), JSON.stringify(json, null, 2) + "\n", "utf8");

console.log(`标题：${parsed.title}`);
console.log(`题目：${parsed.questions.length} 道｜卡片 ${json.cards} 张`);
for (const q of parsed.questions) {
  console.log(`  ${q.id}｜${q.type}｜${q.score} 分｜采分点 ${q.points.length} 个｜失分诊断 ${q.gaps.length} 条`);
}
for (const warning of warnings) console.log(`警告：${warning}`);
if (warnings.length === 0) console.log("编译通过，无警告。");
