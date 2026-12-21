#!/usr/bin/env node
// eaue-memo 法律研究备忘录编译入口：校验工作件 → 通过后写出交付物。
// 用法：node scripts/compile.mjs <任务目录> [--help]
// 退出码：0 成功；1 校验不通过（不写任何交付文件，并清除旧残留）；2 用法或路径错误。

import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseLedger, parseMemo, render, validate } from "./core.mjs";

const HELP = [
  "用法：node scripts/compile.mjs <任务目录> [选项]",
  "",
  "校验法律研究备忘录工作件并生成交付物：",
  "  交付/备忘录.md，并在任务目录写出 memo.json。",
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

const memoText = readText("memo.md");
if (!memoText) {
  console.error("缺少工作件 memo.md");
  process.exit(1);
}
const ledgerText = readText("sources.md") ?? "";

const parsed = parseMemo(memoText);
const ledger = parseLedger(ledgerText);
const { errors, warnings } = validate(parsed, ledger);

if (ledger.errors.length) errors.push(...ledger.errors);

if (errors.length) {
  // 校验失败：清除旧交付残留，不落盘新成品。
  rmSync(join(dir, "交付"), { recursive: true, force: true });
  rmSync(join(dir, "memo.json"), { force: true });
  for (const error of errors) console.error(`错误：${error}`);
  process.exit(1);
}

const { md, json } = render(parsed, ledger);
const outDir = join(dir, "交付");
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, "备忘录.md"), md, "utf8");
writeFileSync(join(dir, "memo.json"), JSON.stringify(json, null, 2) + "\n", "utf8");

console.log(`主题：${parsed.re}`);
console.log(`争点 ${parsed.questions.length} 项｜事实 ${parsed.facts.length} 条｜规则 ${parsed.rules.length} 条｜反方意见 ${parsed.counters.length} 条`);
for (const warning of warnings) console.log(`警告：${warning}`);
if (warnings.length === 0) console.log("编译通过，无警告。");
