// eaue-moot 编译入口：校验 → 生成交付物。
// 用法：node scripts/compile.mjs 任务目录 [--help]
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { compileTask, renderOutline, renderBench, renderTsv } from "./core.mjs";

const HELP = [
  "用法：node scripts/compile.mjs 任务目录",
  "校验主张-依据-证据结构、交叉引用、争点覆盖、反驳与法官提问数量、依据台账合规，通过后生成：",
  "  交付/庭审提纲.md、交付/法官问答.md、交付/卡片.tsv、moot.json",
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

const outline = renderOutline(result);
const bench = renderBench(result);
const tsv = renderTsv(result);
const payload = {
  caseName: result.caseName,
  side: result.side,
  theme: result.theme,
  closing: result.closing,
  issues: result.issues,
  claims: result.claims,
  evidences: result.evidences,
  arguments: result.arguments,
  bench: result.bench,
  cards: result.cards,
  citations: result.citations.map(({ id, locator }) => ({ id, locator })),
  sources: result.sources,
  warnings: result.warnings,
};

writeFileSync(join(deliverDir, "庭审提纲.md"), outline, "utf8");
writeFileSync(join(deliverDir, "法官问答.md"), bench, "utf8");
writeFileSync(join(deliverDir, "卡片.tsv"), tsv, "utf8");
writeFileSync(join(dir, "moot.json"), JSON.stringify(payload, null, 2) + "\n", "utf8");

console.log(`立场：${result.side}｜案由：${result.caseName}`);
console.log(
  `争点 ${result.issues.length} 个｜主张 ${result.claims.length} 个｜证据 ${result.evidences.length} 组｜` +
  `论证 ${result.arguments.length} 条｜反驳 ${result.arguments.reduce((n, a) => n + a.rebuttals.length, 0)} 条｜` +
  `法官提问 ${result.bench.length} 条｜卡片 ${result.cards.length} 张`,
);
if (result.warnings.length > 0) {
  for (const w of result.warnings) console.log(`警告：${w}`);
} else {
  console.log("编译通过，无警告。");
}
