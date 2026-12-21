#!/usr/bin/env node
// eaue-contract 合同审阅编译入口：校验工作件 → 通过后写出交付物。
// 用法：node scripts/compile.mjs <任务目录> [--check-only] [--help]
// 退出码：0 成功；1 校验不通过（不写任何交付文件）；2 用法或路径错误。

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseReview, parseLedger, validate, render } from "./core.mjs";

const HELP = [
  "用法：node scripts/compile.mjs <任务目录> [选项]",
  "",
  "校验合同审阅工作件并生成交付物：",
  "  交付/合同审查意见书.md，并在任务目录写出 contract.json。",
  "",
  "选项：",
  "  --check-only  只做校验不落盘，退出码与校验结果一致",
  "  -h, --help    显示本帮助并退出",
].join("\n");

const args = process.argv.slice(2);
if (args.includes("--help") || args.includes("-h")) {
  console.log(HELP);
  process.exit(0);
}

const checkOnly = args.includes("--check-only");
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

const reviewText = readText("review.md");
if (!reviewText) {
  console.error("缺少工作件 review.md");
  process.exit(1);
}
const contractText = readText("contract.txt");
if (!contractText) {
  console.error("缺少合同文本 contract.txt");
  process.exit(1);
}
const ledgerText = readText("sources.md") ?? "";

const parsed = parseReview(reviewText);
const ledger = parseLedger(ledgerText);
const { errors, warnings } = validate(parsed, ledger, contractText);

if (ledger.errors.length) errors.push(...ledger.errors);

if (errors.length) {
  for (const error of errors) console.error(`错误：${error}`);
  process.exit(1);
}

const { md, json } = render(parsed, ledger);

if (!checkOnly) {
  const outDir = join(dir, "交付");
  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, "合同审查意见书.md"), md, "utf8");
  writeFileSync(join(dir, "contract.json"), JSON.stringify(json, null, 2) + "\n", "utf8");
}

console.log(`合同：${parsed.contract}`);
console.log(`立场：${parsed.stance}｜条款 ${parsed.clauses.length} 项｜风险 ${parsed.risks.length} 条｜修改建议 ${parsed.fixes.length} 条｜缺失条款 ${parsed.missing.length} 条`);
for (const warning of warnings) console.log(`警告：${warning}`);
if (warnings.length === 0) console.log("编译通过，无警告。");
if (checkOnly) console.log("（--check-only：未写出交付文件）");
