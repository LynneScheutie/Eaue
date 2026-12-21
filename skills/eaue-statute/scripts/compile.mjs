// eaue-statute 编译入口：校验 → 生成交付物。
// 用法：node scripts/compile.mjs 任务目录 [--help]
import { mkdirSync, writeFileSync } from "node:fs";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { compileTask, renderMarkdown, renderTsv } from "./core.mjs";

const HELP = [
  "用法：node scripts/compile.mjs 任务目录",
  "校验条文逐字一致、字段齐全、依据台账合规与卡片数量，通过后生成：",
  "  交付/法条精读.md、交付/卡片.tsv、statute.json",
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
  law: result.law,
  version: result.version,
  article: result.article,
  sourceUrl: result.sourceUrl,
  text: result.text,
  location: result.location,
  history: result.history,
  effect: result.effect,
  burden: result.burden,
  related: result.related,
  interpretation: result.interpretation,
  debate: result.debate,
  trap: result.trap,
  apply: result.apply,
  elements: result.elements,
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

writeFileSync(join(deliverDir, "法条精读.md"), markdown, "utf8");
writeFileSync(join(deliverDir, "卡片.tsv"), tsv, "utf8");
writeFileSync(join(dir, "statute.json"), JSON.stringify(payload, null, 2) + "\n", "utf8");

console.log(`法律：${result.law}｜${result.article}｜版本：${result.version}`);
console.log(`要件 ${result.elements.length} 个｜卡片 ${result.cards.length} 张｜依据标记 ${result.citations.length} 处`);
if (result.warnings.length > 0) {
  for (const w of result.warnings) console.log(`警告：${w}`);
} else {
  console.log("编译通过，无警告。");
}
