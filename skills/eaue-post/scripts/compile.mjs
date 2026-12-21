// eaue-post 编译入口：node scripts/compile.mjs <任务目录> [--help]
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { compileTask } from "./core.mjs";

const HELP = [
  "用法：node scripts/compile.mjs <任务目录>",
  "校验 post.md、sources.md，通过后写出：",
  "  交付/普法稿.md（标题与备选标题、正文、要点速记、风险提示、信息局限、免责声明、标签、来源与核验清单）",
  "  post.json（结构化编译记录）",
  "选项：--help  查看本用法，退出 0",
  "退出码：0 成功；1 校验不通过且清空旧交付；2 用法或任务目录错误。",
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
    rmSync(join(dir, "交付"), { recursive: true, force: true });
    console.error(error.message);
    return 1;
  }

  const outDir = join(dir, "交付");
  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, "普法稿.md"), result.md, "utf8");
  writeFileSync(join(dir, "post.json"), JSON.stringify(result.json, null, 2) + "\n", "utf8");

  console.log(`标题：${result.json.title}`);
  console.log(`平台：${result.json.platform}｜受众：${result.json.audience}｜备选标题：${result.json.alts.length} 条｜争点：${result.json.issues.length} 个`);
  console.log(`字数统计：${result.wordCount} 字（目标 ${result.target} 字，区间 ${result.lower}–${result.upper}）`);
  if (result.warnings.length) {
    for (const warning of result.warnings) console.log("警告：" + warning);
  } else {
    console.log("编译通过，无警告。");
  }
  return 0;
}

process.exitCode = main();
