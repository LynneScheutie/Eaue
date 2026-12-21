#!/usr/bin/env node
// eaue-archive 卷宗整理与归档编译入口：校验工作件 → 通过后写出交付物。
// 用法：node scripts/compile.mjs <任务目录> [--help]
// 退出码：0 成功；1 校验不通过（不写任何交付文件）；2 用法或路径错误。

import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  arrange,
  parseArchive,
  parseLedger,
  parseMaterials,
  render,
  scanPrivacy,
  validate,
} from "./core.mjs";

const HELP = [
  "用法：node scripts/compile.mjs <任务目录> [选项]",
  "",
  "校验卷宗归档工作件并生成交付物：",
  "  交付/卷宗目录.md、交付/卷宗目录.csv，并在任务目录写出 archive.json。",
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

const materialsText = readText("materials.tsv");
const archiveText = readText("archive.md");
const ledgerText = readText("sources.md") ?? "";

if (!materialsText) {
  console.error("缺少材料清单 materials.tsv");
  process.exit(1);
}
if (!archiveText) {
  console.error("缺少工作件 archive.md");
  process.exit(1);
}

const materials = parseMaterials(materialsText);
const parsed = parseArchive(archiveText);
const ledger = parseLedger(ledgerText);

// 隐私扫描：清单逐字段、工作件逐行、台账逐行。
const privacyItems = [];
materialsText.split(/\r?\n/).forEach((line, idx) => {
  if (idx === 0 || line.trim() === "") return;
  const cells = line.split("\t");
  const cols = ["id", "文件名", "材料类型", "形成日期", "来源", "页数", "原件", "备注"];
  cells.forEach((cell, i) => {
    privacyItems.push({
      file: "materials.tsv",
      line: idx + 1,
      label: `${cells[0] || `第 ${idx + 1} 行`} 字段「${cols[i] ?? i}」`,
      text: cell,
    });
  });
});
archiveText.split(/\r?\n/).forEach((line, idx) => {
  privacyItems.push({ file: "archive.md", line: idx + 1, label: "工作件行", text: line });
});
ledgerText.split(/\r?\n/).forEach((line, idx) => {
  privacyItems.push({ file: "sources.md", line: idx + 1, label: "台账行", text: line });
});

const privacyErrors = scanPrivacy(privacyItems);
const { errors: ledgerErrors } = ledger;
const { errors: materialsErrors } = materials;
const { errors: validateErrors, warnings } = validate(parsed, materials, ledger);

const allErrors = [...materialsErrors, ...ledgerErrors, ...validateErrors, ...privacyErrors];

const outDir = join(dir, "交付");
const jsonPath = join(dir, "archive.json");

if (allErrors.length) {
  // 校验失败：不落盘，清除可能残留的交付目录与编译 JSON。
  rmSync(outDir, { recursive: true, force: true });
  rmSync(jsonPath, { force: true });
  for (const error of allErrors) console.error(`错误：${error}`);
  process.exit(1);
}

rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });

const rows = arrange(parsed, materials);
const { md, csv, json } = render(parsed, ledger, rows);

writeFileSync(join(outDir, "卷宗目录.md"), md, "utf8");
writeFileSync(join(outDir, "卷宗目录.csv"), csv, "utf8");
writeFileSync(jsonPath, JSON.stringify(json, null, 2) + "\n", "utf8");

console.log(`案件：${parsed.caseName}`);
console.log(
  `阶段：${parsed.stage}｜材料 ${rows.length} 份｜总页数 ${json.counts.totalPages} 页｜分组 ${json.counts.groups} 组`,
);
for (const warning of warnings) console.log(`警告：${warning}`);
if (warnings.length === 0) console.log("编译通过，无警告。");
