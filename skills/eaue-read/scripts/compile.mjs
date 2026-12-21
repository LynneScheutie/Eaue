// eaue-read 判例与论文精读：编译入口。
// 用法：node scripts/compile.mjs <任务目录> [--help]
// 退出码：0 成功；1 校验不通过（不落盘任何交付文件）；2 用法或路径错误。

import { existsSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { compileTask, ValidationError } from "./core.mjs";

const HELP = [
  "用法：node scripts/compile.mjs <任务目录>",
  "",
  "校验 notes.md 与 sources.md，通过后在任务目录的 交付/ 下生成：",
  "  精读笔记.md  康奈尔式精读笔记（论证地图、批判评价、可迁移清单）",
  "  卡片.tsv     Anki 兼容学习卡片",
  "同时在任务目录生成 reading.json（结构化结果，勿手改）。",
  "",
  "退出码：0 成功；1 校验不通过；2 用法或路径错误。",
].join("\n");

function main() {
  const argv = process.argv.slice(2);
  if (argv.includes("--help") || argv.includes("-h")) {
    console.log(HELP);
    return 0;
  }

  const dir = argv[0];
  if (!dir) {
    console.error("用法：node scripts/compile.mjs <任务目录>（--help 查看说明）");
    return 2;
  }
  if (!existsSync(dir)) {
    console.error(`路径不存在：${dir}`);
    return 2;
  }
  let stat;
  try {
    stat = statSync(dir);
  } catch {
    console.error(`路径不可读：${dir}`);
    return 2;
  }
  if (!stat.isDirectory()) {
    console.error(`不是目录：${dir}`);
    return 2;
  }

  let result;
  try {
    result = compileTask(dir);
  } catch (error) {
    if (error instanceof ValidationError) {
      console.error("校验未通过：" + error.message);
      return 1;
    }
    console.error(error.message);
    return 1;
  }

  const deliveryDir = join(dir, "交付");
  if (existsSync(deliveryDir)) rmSync(deliveryDir, { recursive: true, force: true });
  mkdirSync(deliveryDir, { recursive: true });

  writeFileSync(join(deliveryDir, "精读笔记.md"), result.markdown, "utf8");
  writeFileSync(join(deliveryDir, "卡片.tsv"), result.tsv, "utf8");
  writeFileSync(join(dir, "reading.json"), JSON.stringify(result.json, null, 2) + "\n", "utf8");

  const { stats } = result.json;
  console.log(`题目：${result.note.title}`);
  console.log(
    `模式：${result.note.mode}｜步骤 ${stats.steps}｜概念 ${stats.concepts}｜批判 ${stats.critiquePoints}｜卡片 ${stats.cards}｜迁移 ${stats.transfers}`,
  );
  if (result.warnings.length > 0) {
    for (const warning of result.warnings) console.log("警告：" + warning);
  } else {
    console.log("编译通过，无警告。");
  }
  const files = readdirSync(deliveryDir).sort();
  console.log("交付文件：" + files.join("、"));
  return 0;
}

process.exit(main());
