#!/usr/bin/env node
// eaue-draft 法律文书写作实训编译入口：校验工作件 → 通过后写出交付物。
// 用法：node scripts/compile.mjs <任务目录> [--help]
// 退出码：0 成功；1 校验不通过（不写任何交付文件）；2 用法或路径错误。

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseDraft, parseLedger, validate, render } from "./core.mjs";

const HELP = [
  "用法：node scripts/compile.mjs <任务目录> [选项]",
  "",
  "校验法律文书起草工作件并生成交付物：",
  "  交付/法律文书.md，并在任务目录写出 draft.json。",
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

const draftText = readText("draft.md");
if (!draftText) {
  console.error("缺少工作件 draft.md");
  process.exit(1);
}
const ledgerText = readText("sources.md") ?? "";

const parsed = parseDraft(draftText);
const ledger = parseLedger(ledgerText);
const { errors, warnings } = validate(parsed, ledger);

if (ledger.errors.length) errors.push(...ledger.errors);

if (errors.length) {
  for (const error of errors) console.error(`错误：${error}`);
  process.exit(1);
}

const { md, json } = render(parsed, ledger);
const outDir = join(dir, "交付");
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, "法律文书.md"), md, "utf8");
writeFileSync(join(dir, "draft.json"), JSON.stringify(json, null, 2) + "\n", "utf8");

console.log(`文种：${parsed.doctype}｜法院：${parsed.court}`);
console.log(`当事人 ${parsed.parties.length} 条｜请求 ${parsed.claims.length} 项｜事实 ${parsed.facts.length} 项｜理由 ${parsed.reasons.length} 项｜证据 ${parsed.evs.length} 项`);
for (const warning of warnings) console.log(`警告：${warning}`);
if (warnings.length === 0) console.log("编译通过，无警告。");
