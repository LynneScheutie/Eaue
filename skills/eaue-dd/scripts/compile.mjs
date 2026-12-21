#!/usr/bin/env node
// eaue-dd 尽职调查清单与审查编译入口：校验工作件 → 通过后写出交付物。
// 用法：node scripts/compile.mjs <任务目录> [选项]
// 退出码：0 成功；1 校验不通过（不写任何交付文件）；2 用法或路径错误。

import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { parseDd, parseLedger, validate, render, scanPrivacy } from "./core.mjs";

const HELP = [
  "用法：node scripts/compile.mjs <任务目录> [选项]",
  "",
  "校验尽职调查工作件并生成交付物：",
  "  交付/尽职调查清单.md、交付/资料清单.csv，并在任务目录写出 dd.json。",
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

const ddText = readText("dd.md");
if (!ddText) {
  console.error("缺少工作件 dd.md");
  process.exit(1);
}
const ledgerText = readText("sources.md") ?? "";

// 隐私与敏感信息扫描：任务目录内文本文件（交付目录与生成的 json/csv 除外）。
const PRIVACY_EXT = /\.(md|txt|tex)$/u;
function walkTextFiles(base) {
  const out = [];
  const entries = readdirSync(base, { withFileTypes: true });
  for (const entry of entries) {
    const full = join(base, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "交付") continue;
      out.push(...walkTextFiles(full));
    } else if (PRIVACY_EXT.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

const privacyErrors = [];
for (const file of walkTextFiles(dir)) {
  const text = readFileSync(file, "utf8");
  const hits = scanPrivacy(text);
  if (!hits.length) continue;
  const rel = relative(dir, file);
  const lines = text.split(/\r?\n/);
  for (const hit of hits) {
    const lineNo = lines.findIndex((line) => line.includes(hit.value)) + 1;
    privacyErrors.push(`隐私信息命中：${rel} 第 ${lineNo} 行，${hit.label}；请改为「某」或打码（如 138****5678）`);
  }
}

const parsed = parseDd(ddText);
const ledger = parseLedger(ledgerText);
const { errors, warnings } = validate(parsed, ledger);
if (ledger.errors.length) errors.push(...ledger.errors);
errors.push(...privacyErrors);

const outDir = join(dir, "交付");
const jsonPath = join(dir, "dd.json");

if (errors.length) {
  // 校验失败：不落盘，清除可能残留的交付目录与编译 JSON。
  rmSync(outDir, { recursive: true, force: true });
  rmSync(jsonPath, { force: true });
  for (const error of errors) console.error(`错误：${error}`);
  process.exit(1);
}

rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });

const { md, csv, json } = render(parsed, ledger);
writeFileSync(join(outDir, "尽职调查清单.md"), md, "utf8");
writeFileSync(join(outDir, "资料清单.csv"), csv, "utf8");
writeFileSync(jsonPath, JSON.stringify(json, null, 2) + "\n", "utf8");

console.log(`目标公司：${parsed.target}`);
console.log(`交易类型：${parsed.deal}｜立场：${parsed.stance}｜资料清单 ${parsed.items.length} 项｜红旗 ${parsed.flags.length} 条｜缺口 ${parsed.gaps.length} 条`);
for (const warning of warnings) console.log(`警告：${warning}`);
if (warnings.length === 0) console.log("编译通过，无警告。");
