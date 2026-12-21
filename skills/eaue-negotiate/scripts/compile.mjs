// eaue-negotiate 编译入口：校验 → 生成交付物。
// 用法：node scripts/compile.mjs 任务目录 [--help]
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { compileTask, renderPlan } from "./core.mjs";

const HELP = [
  "用法：node scripts/compile.mjs 任务目录",
  "校验利益地图、BATNA、ZOPA、方案包、让步阶梯、底线、五阶段剧本、风险与伦理提示，以及依据台账合规，通过后生成：",
  "  交付/谈判方案.md、negotiation.json",
  "退出码：0 成功；1 校验不通过（不写交付文件）；2 用法或路径错误。",
].join("\n");

const args = process.argv.slice(2);
if (args.includes("--help") || args.includes("-h")) {
  console.log(HELP);
  process.exit(0);
}

const dir = args[0];
if (!dir) {
  console.error(HELP);
  process.exit(2);
}
if (!existsSync(dir)) {
  console.error(`任务目录不存在：${dir}`);
  process.exit(2);
}

let result;
try {
  result = compileTask(dir);
} catch (error) {
  console.error(error.message);
  process.exit(1);
}

const deliverDir = join(dir, "交付");
mkdirSync(deliverDir, { recursive: true });

const plan = renderPlan(result);
const payload = {
  caseName: result.caseName,
  goal: result.goal,
  context: result.context,
  zopa: result.zopa,
  anchor: result.anchor,
  interests: result.interests,
  batnas: result.batnas,
  options: result.options,
  steps: result.steps,
  redlines: result.redlines,
  lines: result.lines,
  risks: result.risks,
  ethics: result.ethics,
  citations: result.citations.map(({ id, locator }) => ({ id, locator })),
  sources: result.sources,
  warnings: result.warnings,
};

writeFileSync(join(deliverDir, "谈判方案.md"), plan, "utf8");
writeFileSync(join(dir, "negotiation.json"), JSON.stringify(payload, null, 2) + "\n", "utf8");

console.log(`争议：${result.caseName}${result.context ? `｜程序背景：${result.context}` : ""}`);
console.log(
  `利益 ${result.interests.length} 条｜BATNA ${result.batnas.length} 条｜方案包 ${result.options.length} 个｜` +
  `让步阶梯 ${result.steps.length} 步｜底线 ${result.redlines.length} 条｜剧本 ${result.lines.length} 条｜风险 ${result.risks.length} 条`,
);
if (result.warnings.length > 0) {
  for (const w of result.warnings) console.log(`警告：${w}`);
} else {
  console.log("编译通过，无警告。");
}
