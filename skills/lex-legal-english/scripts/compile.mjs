// lex-legal-english 编译入口：校验 → 生成交付物。
// 用法：node scripts/compile.mjs 任务目录 [--help]
import { mkdirSync, writeFileSync, rmSync, existsSync } from "node:fs";
import { join } from "node:path";
import { compileTask, renderMarkdown, renderTsv } from "./core.mjs";

const HELP = [
  "用法：node scripts/compile.mjs 任务目录",
  "校验任务模式合法、各模式必填段齐全、条数与字数达标、片段可在 text.md 匹配、译名一致、卡片与台账合规，通过后生成：",
  "  交付/法律英语笔记.md、交付/卡片.tsv、english.json",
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
  rmSync(join(dir, "交付"), { recursive: true, force: true });
  rmSync(join(dir, "english.json"), { force: true });
  console.error(error.message);
  process.exit(1);
}

const deliverDir = join(dir, "交付");
mkdirSync(deliverDir, { recursive: true });

const markdown = renderMarkdown(result);
const tsv = renderTsv(result);
const payload = {
  mode: result.mode,
  source: result.source,
  docType: result.docType,
  sentences: result.sentences,
  terms: result.terms,
  segs: result.segs,
  sections: result.sections,
  writingErrs: result.writingErrs,
  reviewText: result.reviewText,
  reviewErrs: result.reviewErrs,
  revised: result.revised,
  cards: result.cards,
  citations: result.citations.map(({ id, locator, record }) => ({
    id,
    locator,
    status: record.status,
    title: record.title,
  })),
  sourceList: result.sourceList,
  warnings: result.warnings,
  counts: result.counts,
};

writeFileSync(join(deliverDir, "法律英语笔记.md"), markdown, "utf8");
writeFileSync(join(deliverDir, "卡片.tsv"), tsv, "utf8");
writeFileSync(join(dir, "english.json"), JSON.stringify(payload, null, 2) + "\n", "utf8");

console.log(`模式：${result.mode}｜出处：${result.source}`);
console.log(
  `句子 ${result.counts.sentences} 条｜术语 ${result.counts.terms} 条｜片段 ${result.counts.segs} 段｜章节 ${result.counts.sections} 节｜卡片 ${result.counts.cards} 张｜依据标记 ${result.citations.length} 处`,
);
if (result.warnings.length > 0) {
  for (const w of result.warnings) console.log(`警告：${w}`);
} else {
  console.log("编译通过，无警告。");
}
