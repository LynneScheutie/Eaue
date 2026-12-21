#!/usr/bin/env node
// eaue-topic 选题打分入口：读 topics.md，按权重计算得分并排序，写出 topics.json。
// 用法：node scripts/score.mjs <任务目录> [--weights n,f,d,w] [--help]
// 退出码：0 成功；1 校验不通过；2 用法或路径错误。

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { normalizeWeights, parseTopics, rankCandidates } from "./core.mjs";

const HELP = [
  "用法：node scripts/score.mjs <任务目录> [选项]",
  "",
  "读取 topics.md 中的候选选题，按默认或自定义权重打分排序，",
  "在任务目录写出 topics.json，并在 stdout 打印排序表。",
  "",
  "选项：",
  "  --weights n,f,d,w   四个非负权重：新颖性/可行性/资料可得性/写作难度，内部归一化；",
  "                      默认 0.3,0.3,0.25,0.15，写作难度按 6−分值 计入",
  "  -h, --help          显示本帮助并退出",
].join("\n");

const args = process.argv.slice(2);
if (args.includes("--help") || args.includes("-h")) {
  console.log(HELP);
  process.exit(0);
}

function parseArgs(argv) {
  const opts = { dir: null, weights: null };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a.startsWith("--weights=")) {
      opts.weights = a.slice("--weights=".length);
    } else if (a === "--weights") {
      opts.weights = argv[++i];
    } else if (!a.startsWith("--")) {
      opts.dir = a;
    }
  }
  return opts;
}

const opts = parseArgs(args);
if (!opts.dir) {
  console.error("用法：node scripts/score.mjs <任务目录> [--weights n,f,d,w]");
  process.exit(2);
}
if (!existsSync(opts.dir)) {
  console.error(`任务目录不存在：${opts.dir}`);
  process.exit(2);
}

const topicsPath = join(opts.dir, "topics.md");
if (!existsSync(topicsPath)) {
  console.error("缺少工作件 topics.md");
  process.exit(1);
}

const topicsText = readFileSync(topicsPath, "utf8");
const topics = parseTopics(topicsText);

const { weights, error: weightError } = normalizeWeights(opts.weights);
const errors = [...topics.errors];
if (weightError) errors.push(`权重非法：${weightError}`);

if (topics.candidates.length < 5) errors.push(`候选选题至少 5 个，当前 ${topics.candidates.length} 个`);
if (topics.candidates.length > 8) errors.push(`候选选题至多 8 个，当前 ${topics.candidates.length} 个`);

if (errors.length) {
  for (const error of errors) console.error(`错误：${error}`);
  process.exit(1);
}

const ranked = rankCandidates(topics.candidates, weights);
const weightOut = Object.fromEntries(
  Object.entries(weights).map(([k, v]) => [k, Number(v.toFixed(4))]),
);

const json = {
  weights: weightOut,
  candidates: ranked.map((c) => ({
    id: c.id,
    title: c.title,
    novelty: c.novelty,
    feasibility: c.feasibility,
    availability: c.availability,
    difficulty: c.difficulty,
    note: c.note,
    score: c.score,
  })),
  ranked: ranked.map((c) => c.id),
};

const lines = [];
lines.push("排名 | 编号 | 题目 | 新颖性 | 可行性 | 资料可得性 | 写作难度 | 得分");
lines.push("--- | --- | --- | --- | --- | --- | --- | ---");
ranked.forEach((c, i) => {
  lines.push(
    `${i + 1} | ${c.id} | ${c.title} | ${c.novelty} | ${c.feasibility} | ${c.availability} | ${c.difficulty} | ${c.score}`,
  );
});

writeFileSync(join(opts.dir, "topics.json"), JSON.stringify(json, null, 2) + "\n", "utf8");

console.log(lines.join("\n"));
console.log(`候选 ${ranked.length} 个；权重：新颖性 ${weightOut.n} / 可行性 ${weightOut.f} / 资料可得性 ${weightOut.d} / 写作难度 ${weightOut.w}。`);
