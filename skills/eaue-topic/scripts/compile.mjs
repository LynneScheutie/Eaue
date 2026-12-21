#!/usr/bin/env node
// eaue-topic 选题与文献综述编译入口：校验工作件 → 通过后写出交付物。
// 用法：node scripts/compile.mjs <任务目录> [--help]
// 退出码：0 成功；1 校验不通过（不写任何交付文件）；2 用法或路径错误。

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  DEFAULT_WEIGHTS,
  parseLedger,
  parseLiterature,
  parseProposal,
  parseRequest,
  parseTopics,
  rankCandidates,
  render,
  validate,
} from "./core.mjs";

const HELP = [
  "用法：node scripts/compile.mjs <任务目录> [选项]",
  "",
  "校验选题、文献矩阵与开题报告工作件，通过后生成交付物：",
  "  交付/开题报告.md，并在任务目录写出 proposal.json。",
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

const topicsText = readText("topics.md");
const literatureText = readText("literature.md");
const proposalText = readText("proposal.md");
if (!topicsText) {
  console.error("缺少工作件 topics.md");
  process.exit(1);
}
if (!literatureText) {
  console.error("缺少工作件 literature.md");
  process.exit(1);
}
if (!proposalText) {
  console.error("缺少工作件 proposal.md");
  process.exit(1);
}

const ledgerText = readText("sources.md") ?? "";
const requestText = readText("request.md") ?? "";

const topics = parseTopics(topicsText);
const literature = parseLiterature(literatureText);
const proposal = parseProposal(proposalText);
const ledger = parseLedger(ledgerText);
const meta = parseRequest(requestText);

const { errors, warnings } = validate({ topics, literature, proposal, ledger });

if (errors.length) {
  for (const error of errors) console.error(`错误：${error}`);
  process.exit(1);
}

const ranked = rankCandidates(topics.candidates, DEFAULT_WEIGHTS);
const { md, json } = render({ proposal: proposal.proposal, literature, ledger, ranked, meta });

const outDir = join(dir, "交付");
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, "开题报告.md"), md, "utf8");
writeFileSync(join(dir, "proposal.json"), JSON.stringify(json, null, 2) + "\n", "utf8");

console.log(`题目：${proposal.proposal.title}`);
console.log(`候选选题 ${ranked.length} 个｜文献 ${literature.entries.length} 条｜子问题 ${proposal.proposal.subq.length} 项`);
for (const warning of warnings) console.log(`警告：${warning}`);
if (warnings.length === 0) console.log("编译通过，无警告。");
