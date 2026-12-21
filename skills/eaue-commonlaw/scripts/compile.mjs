// eaue-commonlaw 编译入口：校验 → 生成交付物。
// 用法：node scripts/compile.mjs 任务目录 [--help]
import { mkdirSync, writeFileSync } from "node:fs";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { compileTask, renderMarkdown, renderTsv } from "./core.mjs";

const HELP = [
  "用法：node scripts/compile.mjs 任务目录",
  "校验 IRAC 字段齐全、推理步骤连续、术语数量、引证基本格式与依据台账合规，通过后生成：",
  "  交付/case-brief.md、交付/术语卡.tsv、brief.json",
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

const markdown = renderMarkdown(result);
const tsv = renderTsv(result);
const payload = {
  case: result.case,
  citation: result.citation,
  court: result.court,
  year: result.year,
  procedural: result.procedural,
  facts: result.facts,
  issue: result.issue,
  rule: result.rule,
  holding: result.holding,
  reasoning: result.reasoning,
  steps: result.steps,
  dicta: result.dicta,
  dissent: result.dissent,
  comment: result.comment,
  vocab: result.vocab,
  cards: result.cards,
  citations: result.citations.map(({ id, locator, record }) => ({
    id,
    locator,
    status: record.status,
    title: record.title,
  })),
  sourceList: result.sourceList,
  warnings: result.warnings,
};

writeFileSync(join(deliverDir, "case-brief.md"), markdown, "utf8");
writeFileSync(join(deliverDir, "术语卡.tsv"), tsv, "utf8");
writeFileSync(join(dir, "brief.json"), JSON.stringify(payload, null, 2) + "\n", "utf8");

console.log(`案件：${result.case}｜${result.citation}｜${result.court} ${result.year}`);
console.log(`推理步骤 ${result.steps.length} 条｜术语 ${result.vocab.length} 条｜补充卡片 ${result.cards.length} 张｜依据标记 ${result.citations.length} 处`);
if (result.warnings.length > 0) {
  for (const w of result.warnings) console.log(`警告：${w}`);
} else {
  console.log("编译通过，无警告。");
}
