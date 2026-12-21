#!/usr/bin/env node
// eaue-cite 引注校对编译入口：校验文稿与台账 → 通过后写出交付物。
// 用法：node scripts/compile.mjs <任务目录> [--style gbt7714] [--help]
// 退出码：0 成功；1 校验不通过（不写任何交付文件）；2 用法或路径错误。

import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseLedger, parseRefs, validate, render } from "./core.mjs";

const HELP = [
  "用法：node scripts/compile.mjs <任务目录> [选项]",
  "",
  "校对文稿脚注与引注台账，生成交付物：",
  "  交付/引注校对报告.md、交付/规范化文稿.md，并在任务目录写出 cite.json。",
  "",
  "选项：",
  "  --style gbt7714   切换为 GB/T 7714 顺序编码制要素顺序提示（默认《法学引注手册》第二版）",
  "  -h, --help        显示本帮助并退出",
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

let style = "handbook";
const styleIndex = args.indexOf("--style");
if (styleIndex >= 0) {
  const value = args[styleIndex + 1];
  if (value !== "gbt7714") {
    console.error(`--style 仅支持 gbt7714，当前为：${value || "（空）"}`);
    process.exit(2);
  }
  style = value;
}

const readText = (name) => {
  const path = join(dir, name);
  return existsSync(path) ? readFileSync(path, "utf8") : null;
};

const manuscriptText = readText("manuscript.md");
if (!manuscriptText) {
  console.error("缺少待校对文稿 manuscript.md");
  process.exit(1);
}
const refsText = readText("refs.md");
if (!refsText) {
  console.error("缺少引注台账 refs.md");
  process.exit(1);
}
const ledgerText = readText("sources.md") ?? "";

const parsed = parseRefs(refsText);
parsed.manuscriptText = manuscriptText;
const ledger = parseLedger(ledgerText);
const { errors, warnings } = validate(parsed, ledger, manuscriptText);
if (ledger.errors.length) errors.push(...ledger.errors);

// 校验失败：不写交付文件，并清除可能残留的旧产物。
const outDir = join(dir, "交付");
const jsonPath = join(dir, "cite.json");
if (errors.length) {
  if (existsSync(outDir)) rmSync(outDir, { recursive: true, force: true });
  if (existsSync(jsonPath)) rmSync(jsonPath, { force: true });
  for (const error of errors) console.error(`错误：${error}`);
  process.exit(1);
}

const { report, manuscript, json } = render(parsed, ledger, style, manuscriptText);
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, "引注校对报告.md"), report, "utf8");
writeFileSync(join(outDir, "规范化文稿.md"), manuscript, "utf8");
writeFileSync(jsonPath, JSON.stringify(json, null, 2) + "\n", "utf8");

console.log(`体例：${json.styleLabel}`);
console.log(`引注 ${json.totals.notes} 条｜登记问题 ${json.totals.issues} 条｜未核验来源 ${json.totals.unverified} 条`);
for (const warning of warnings) console.log(`警告：${warning}`);
if (warnings.length === 0) console.log("编译通过，无警告。");
