#!/usr/bin/env node
// eaue-evidence 证据整理与质证编译入口：校验工作件 → 通过后写出交付物。
// 用法：node scripts/compile.mjs <任务目录> [--help]
// 退出码：0 成功；1 校验不通过（不写任何交付文件）；2 用法或路径错误。

import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseEvidence, parseLedger, validate, render } from "./core.mjs";

const HELP = [
  "用法：node scripts/compile.mjs <任务目录> [选项]",
  "",
  "校验证据整理工作件并生成交付物：",
  "  交付/证据分析.md、交付/质证提纲.md，并在任务目录写出 evidence.json。",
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

const evidenceText = readText("evidence.md");
if (!evidenceText) {
  console.error("缺少工作件 evidence.md");
  process.exit(1);
}
const ledgerText = readText("sources.md") ?? "";

const parsed = parseEvidence(evidenceText);
const ledger = parseLedger(ledgerText);
const { errors, warnings } = validate(parsed, ledger);
if (ledger.errors.length) errors.push(...ledger.errors);

const outDir = join(dir, "交付");
const jsonPath = join(dir, "evidence.json");

if (errors.length) {
  // 校验失败：不落盘，清除可能残留的交付目录与编译 JSON。
  rmSync(outDir, { recursive: true, force: true });
  rmSync(jsonPath, { force: true });
  for (const error of errors) console.error(`错误：${error}`);
  process.exit(1);
}

rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });

const { analysisMd, outlineMd, json } = render(parsed, ledger);
writeFileSync(join(outDir, "证据分析.md"), analysisMd, "utf8");
writeFileSync(join(outDir, "质证提纲.md"), outlineMd, "utf8");
writeFileSync(jsonPath, JSON.stringify(json, null, 2) + "\n", "utf8");

console.log(`案件：${parsed.caseName}`);
console.log(`立场：${parsed.side}｜待证事实 ${parsed.issues.length} 项｜证据 ${parsed.evs.length} 组｜质证要点 ${parsed.challenges.length} 条`);
for (const warning of warnings) console.log(`警告：${warning}`);
if (warnings.length === 0) console.log("编译通过，无警告。");
