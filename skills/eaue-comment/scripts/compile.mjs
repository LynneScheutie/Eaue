// eaue-comment 编译入口：node scripts/compile.mjs <任务目录> [--help]
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { compileTask } from "./core.mjs";

const HELP = [
  "用法：node scripts/compile.mjs <任务目录>",
  "校验 comment.tex、sources.md、audit.md，通过后写出：",
  "  交付/判例评释.md（正文 + 脚注式引注 + 参考文献）",
  "  comment.json（结构化编译记录）",
  "选项：--help  查看本用法，退出 0",
  "退出码：0 成功；1 校验不通过且不落盘；2 用法或任务目录错误。",
].join("\n");

function main() {
  const args = process.argv.slice(2);
  if (args.includes("--help") || args.includes("-h")) {
    console.log(HELP);
    return 0;
  }

  const dir = args[0];
  if (!dir) {
    console.error("用法：node scripts/compile.mjs <任务目录>（缺少任务目录）");
    return 2;
  }
  if (!existsSync(dir)) {
    console.error(`任务目录不存在：${dir}`);
    return 2;
  }

  let result;
  try {
    result = compileTask(dir);
  } catch (error) {
    console.error(error.message);
    return 1;
  }

  const outDir = join(dir, "交付");
  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, "判例评释.md"), result.md, "utf8");
  writeFileSync(join(dir, "comment.json"), JSON.stringify(result.json, null, 2) + "\n", "utf8");

  console.log(`标题：${result.json.title}`);
  console.log(`章节：${result.json.sections.length} 章｜论点：${result.json.claims.length} 条｜直引：${result.json.quotes.length} 条`);
  console.log(`正文汉字：${result.wordCount} 字（目标 ${result.target} 字，±10%）`);
  if (result.warnings.length) {
    for (const warning of result.warnings) console.log("警告：" + warning);
  } else {
    console.log("编译通过，无警告。");
  }
  return 0;
}

process.exitCode = main();
