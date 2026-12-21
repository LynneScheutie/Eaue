// eaue-amend 编译入口：校验 → 生成交付物。
// 用法：node scripts/compile.mjs 任务目录 [--help]
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { compileTask, renderMarkdown, renderTsv } from "./core.mjs";

const HELP = [
  "用法：node scripts/compile.mjs 任务目录",
  "校验新旧条文覆盖完整、摘录可匹配、变动类型一致、依据台账合规与卡片数量，通过后生成：",
  "  交付/修法对照表.md、交付/卡片.tsv、amend.json",
  "退出码：0 成功；1 校验不通过（不写交付文件，残留交付先清空）；2 用法或路径错误。",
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

const deliverDir = join(dir, "交付");

let result;
try {
  result = compileTask(dir);
} catch (error) {
  rmSync(deliverDir, { recursive: true, force: true });
  console.error(error.message);
  process.exit(1);
}

mkdirSync(deliverDir, { recursive: true });

const markdown = renderMarkdown(result);
const tsv = renderTsv(result);
const payload = {
  law: result.law,
  oldversion: result.oldversion,
  newversion: result.newversion,
  summary: result.summary,
  counts: result.counts,
  items: result.items.map((item) => ({
    id: item.id,
    type: item.type,
    oldNo: item.oldNo,
    newNo: item.newNo,
    oldText: item.oldText,
    newText: item.newText,
    impact: item.impact,
    basis: item.basis,
  })),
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

writeFileSync(join(deliverDir, "修法对照表.md"), markdown, "utf8");
writeFileSync(join(deliverDir, "卡片.tsv"), tsv, "utf8");
writeFileSync(join(dir, "amend.json"), JSON.stringify(payload, null, 2) + "\n", "utf8");

console.log(`法律：${result.law}｜${result.oldversion} → ${result.newversion}`);
console.log(
  `条目 ${result.items.length} 个｜卡片 ${result.cards.length} 张｜依据标记 ${result.citations.length} 处`,
);
if (result.warnings.length > 0) {
  for (const w of result.warnings) console.log(`警告：${w}`);
} else {
  console.log("编译通过，无警告。");
}
