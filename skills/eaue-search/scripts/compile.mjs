// eaue-search 编译入口：校验工作件 → 生成交付报告与 search.json。
// 用法：node scripts/compile.mjs <任务目录> [--help]
// 退出码：0 成功；1 校验不通过（不落盘）；2 用法或路径错误。
import { mkdirSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import {
  assertTaskDir,
  buildPayload,
  CompileError,
  compileTask,
  renderReport,
  UsageError,
} from "./core.mjs";

const HELP = [
  "用法：node scripts/compile.mjs <任务目录>",
  "",
  "读取任务目录下的 report.md、log.md、sources.md，做硬门槛校验后生成：",
  "  交付/类案检索报告.md",
  "  search.json",
  "",
  "退出码：0 成功；1 校验不通过且不写交付文件；2 用法或路径错误。",
].join("\n");

function main() {
  const argv = process.argv.slice(2);
  if (argv.includes("--help") || argv.includes("-h")) {
    console.log(HELP);
    return 0;
  }

  let dir;
  try {
    assertTaskDir(argv[0]);
    dir = argv[0];
  } catch (error) {
    console.error(error.message);
    return 2;
  }

  let result;
  try {
    result = compileTask(dir);
  } catch (error) {
    if (error instanceof CompileError) {
      console.error(`校验未通过：${error.message}`);
      return 1;
    }
    throw error;
  }

  // 校验全部通过后才写交付目录；此前不创建任何交付文件。
  const deliverDir = join(dir, "交付");
  mkdirSync(deliverDir, { recursive: true });
  const report = renderReport(result);
  const payload = buildPayload(result);
  writeFileSync(join(deliverDir, "类案检索报告.md"), report + "\n", "utf8");
  writeFileSync(join(dir, "search.json"), JSON.stringify(payload, null, 2) + "\n", "utf8");

  console.log(`检索主题：${result.meta.topic}`);
  console.log(`检索运行：${result.runs.length} 次｜结果：${result.results.length} 条｜台账来源：${result.sources.length} 条`);
  for (const r of result.results) {
    console.log(`结果：${r.name}（${r.sourceId}，${r.runId}）`);
  }
  if (result.warnings.length > 0) {
    for (const w of result.warnings) console.log(`警告：${w}`);
  } else {
    console.log("编译通过，全部已引用来源均为已核验状态。");
  }
  return 0;
}

const code = main();
process.exit(code);
