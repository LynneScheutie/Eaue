#!/usr/bin/env node
// eaue-present 课堂汇报与答辩展示编译入口：校验工作件 → 通过后写出交付物。
// 用法：node scripts/compile.mjs <任务目录> [--help]
// 退出码：0 成功；1 校验不通过（不写任何交付文件）；2 用法或路径错误。

import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseTalk, parseLedger, validate, render } from "./core.mjs";

const HELP = [
  "用法：node scripts/compile.mjs <任务目录> [选项]",
  "",
  "校验汇报答辩工作件并生成交付物：",
  "  交付/汇报大纲.md、交付/讲稿.md，并在任务目录写出 talk.json。",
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

const talkText = readText("talk.md");
if (!talkText) {
  console.error("缺少工作件 talk.md");
  process.exit(1);
}
const ledgerText = readText("sources.md") ?? "";

const parsed = parseTalk(talkText);
const ledger = parseLedger(ledgerText);
const audit = validate(parsed, ledger);
const { errors, warnings } = audit;

if (ledger.errors.length) errors.push(...ledger.errors);

if (errors.length) {
  for (const error of errors) console.error(`错误：${error}`);
  rmSync(join(dir, "交付"), { recursive: true, force: true });
  rmSync(join(dir, "talk.json"), { force: true });
  process.exit(1);
}

const { md, scriptMd, json } = render(parsed, ledger, audit);
const outDir = join(dir, "交付");
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, "汇报大纲.md"), md, "utf8");
writeFileSync(join(outDir, "讲稿.md"), scriptMd, "utf8");
writeFileSync(join(dir, "talk.json"), JSON.stringify(json, null, 2) + "\n", "utf8");

console.log(`汇报：${parsed.title}`);
console.log(
  `场景：${parsed.scene}｜目标时长：${parsed.minutes} 分钟｜幻灯片 ${parsed.slides.length} 页｜问答 ${parsed.qas.length} 条｜彩排 ${parsed.rehearsal.length} 条`
);
console.log(`讲稿计字 ${audit.totalChars}，中速估算 ${audit.speech.mid.toFixed(2)} 分钟（区间 ${audit.speech.low.toFixed(2)}–${audit.speech.high.toFixed(2)} 分钟）`);
for (const warning of warnings) console.log(`警告：${warning}`);
if (warnings.length === 0) console.log("编译通过，无警告。");
