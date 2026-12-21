#!/usr/bin/env node
// eaue-case 案例研习编译入口：校验工作件 → 通过后写出交付物。
// 用法：node scripts/compile.mjs <任务目录> [--help]
// 退出码：0 成功；1 校验不通过（不写任何交付文件）；2 用法或路径错误。

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseCase, parseLedger, validate, render } from "./core.mjs";

const HELP = [
  "用法：node scripts/compile.mjs <任务目录> [选项]",
  "",
  "校验案例研习工作件并生成交付物：",
  "  交付/案例研习.md、交付/卡片.tsv，并在任务目录写出 case.json。",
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

const caseText = readText("case.md");
if (!caseText) {
  console.error("缺少工作件 case.md");
  process.exit(1);
}
const ledgerText = readText("sources.md") ?? "";

const parsed = parseCase(caseText);
const ledger = parseLedger(ledgerText);
const { errors, warnings } = validate(parsed, ledger);

if (ledger.errors.length) errors.push(...ledger.errors);

if (errors.length) {
  for (const error of errors) console.error(`错误：${error}`);
  process.exit(1);
}

const { md, tsv, json } = render(parsed, ledger);
const outDir = join(dir, "交付");
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, "案例研习.md"), md, "utf8");
writeFileSync(join(outDir, "卡片.tsv"), tsv, "utf8");
writeFileSync(join(dir, "case.json"), JSON.stringify(json, null, 2) + "\n", "utf8");

console.log(`案例：${parsed.title}`);
console.log(`模式：${parsed.mode}｜争点 ${parsed.issues.length} 项｜请求权/罪名 ${parsed.basis.claims.length} 项｜涵摄要件 ${parsed.basis.subs.length} 项｜卡片 ${parsed.cards.length} 张`);
for (const warning of warnings) console.log(`警告：${warning}`);
if (warnings.length === 0) console.log("编译通过，无警告。");
