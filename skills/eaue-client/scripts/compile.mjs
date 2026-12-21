// eaue-client 编译入口：校验 → 生成交付物。
// 用法：node scripts/compile.mjs 任务目录 [--help]
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { compileTask, renderInterview, renderOpinion } from "./core.mjs";

const HELP = [
  "用法：node scripts/compile.mjs 任务目录",
  "校验咨询建档结构、争点覆盖、依据台账合规、方案与行动清单齐全，通过后生成：",
  "  交付/法律咨询意见书.md；存在 interview.md 时另生成 交付/访谈提纲.md；consult.json",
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

const hasInterview = existsSync(join(dir, "interview.md"));

let result;
try {
  result = compileTask(dir, { hasInterview });
} catch (error) {
  // 校验失败：不写任何交付文件，并清除可能残留的交付目录与 JSON。
  rmSync(join(dir, "交付"), { recursive: true, force: true });
  rmSync(join(dir, "consult.json"), { force: true });
  console.error(error.message);
  process.exit(1);
}

const deliverDir = join(dir, "交付");
mkdirSync(deliverDir, { recursive: true });

const opinion = renderOpinion(result);
writeFileSync(join(deliverDir, "法律咨询意见书.md"), opinion, "utf8");

if (hasInterview) {
  const interview = renderInterview(result);
  writeFileSync(join(deliverDir, "访谈提纲.md"), interview, "utf8");
}

const payload = {
  client: result.client,
  question: result.question,
  facts: result.facts,
  events: result.events,
  issues: result.issues,
  advice: result.advice,
  options: result.options,
  todos: result.todos,
  followups: result.followups,
  limits: result.limits,
  ethics: result.ethics,
  slots: result.slots,
  citations: result.citations.map(({ id, locator }) => ({ id, locator })),
  sources: result.sources,
  warnings: result.warnings,
};
writeFileSync(join(dir, "consult.json"), JSON.stringify(payload, null, 2) + "\n", "utf8");

console.log(`当事人：${result.client}｜诉求：${result.question}`);
console.log(
  `事实 ${result.facts.length} 条｜事件 ${result.events.length} 个｜争点 ${result.issues.length} 个｜` +
  `分析 ${result.advice.length} 条｜方案 ${result.options.length} 个｜行动 ${result.todos.length} 项｜` +
  `待确认 ${result.followups.length} 条｜访谈阶段 ${result.slots.length} 个`,
);
if (result.warnings.length > 0) {
  for (const w of result.warnings) console.log(`警告：${w}`);
} else {
  console.log("编译通过，无警告。");
}
