#!/usr/bin/env node
// eaue-outline 复习提纲编译入口：校验工作件 → 通过后写出交付物。
// 用法：node scripts/compile.mjs <任务目录> [--help]
// 退出码：0 成功；1 校验不通过（不写任何交付文件）；2 用法或路径错误。

import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseOutline, parseLedger, validate, render } from "./core.mjs";

const HELP = [
  "用法：node scripts/compile.mjs <任务目录> [选项]",
  "",
  "校验法学知识体系与复习提纲工作件并生成交付物：",
  "  交付/复习提纲.md、交付/卡片.tsv，并在任务目录写出 outline.json。",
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

const outlineText = readText("outline.md");
if (!outlineText) {
  console.error("缺少工作件 outline.md");
  process.exit(1);
}
const ledgerText = readText("sources.md") ?? "";

const parsed = parseOutline(outlineText);
const ledger = parseLedger(ledgerText);
const { errors, warnings } = validate(parsed, ledger);

if (ledger.errors.length) errors.push(...ledger.errors);

if (errors.length) {
  for (const error of errors) console.error(`错误：${error}`);
  // 校验失败：不残留交付文件与编译 JSON。
  const outDir = join(dir, "交付");
  if (existsSync(outDir)) rmSync(outDir, { recursive: true, force: true });
  const jsonPath = join(dir, "outline.json");
  if (existsSync(jsonPath)) rmSync(jsonPath, { force: true });
  process.exit(1);
}

const { md, tsv, json } = render(parsed, ledger);
const outDir = join(dir, "交付");
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, "复习提纲.md"), md, "utf8");
writeFileSync(join(outDir, "卡片.tsv"), tsv, "utf8");
writeFileSync(join(dir, "outline.json"), JSON.stringify(json, null, 2) + "\n", "utf8");

const pointCount = (parsed._points ?? []).length;
console.log(`科目：${parsed.subject}｜用途：${parsed.purpose}`);
console.log(`章节：${parsed.chapters.length} 章｜知识点：${pointCount} 个｜卡片：${json.cardsCount} 张`);
for (const chapter of parsed.chapters) {
  console.log(`  ${chapter.id}｜${chapter.name}｜知识点 ${chapter.points.length} 个`);
}
for (const warning of warnings) console.log(`警告：${warning}`);
if (warnings.length === 0) console.log("编译通过，无警告。");
