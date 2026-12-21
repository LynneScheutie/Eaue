// eaue-drill 卡片导出：读取 questions.json 与 review-state.json，
// 按到期日排序导出 Anki 兼容 交付/卡片.tsv。
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { buildCards, cardsTsv, loadState, UsageError } from "./core.mjs";

const HELP = `用法：node scripts/export-cards.mjs <任务目录> [--date YYYY-MM-DD]

读取 questions.json（先运行 compile.mjs 生成）与 review-state.json，
按到期日升序导出 Anki 兼容的 交付/卡片.tsv；未排程卡片置于末尾。
`;

function parseArgs(argv) {
  const opts = { taskDir: null, date: null, help: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--help" || arg === "-h") opts.help = true;
    else if (arg === "--date") opts.date = argv[++i];
    else if (arg.startsWith("--date=")) opts.date = arg.slice(7);
    else if (!opts.taskDir) opts.taskDir = arg;
    else throw new UsageError(`多余参数：${arg}`);
  }
  return opts;
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    console.log(HELP.trim());
    process.exit(0);
  }
  if (!opts.taskDir) throw new UsageError("缺少任务目录参数");

  const jsonPath = join(opts.taskDir, "questions.json");
  if (!existsSync(jsonPath)) throw new UsageError("缺少 questions.json，请先运行 compile.mjs");
  const parsed = JSON.parse(readFileSync(jsonPath, "utf8"));
  const questions = parsed.questions ?? [];

  const statePath = join(opts.taskDir, "review-state.json");
  const state = existsSync(statePath) ? loadState(statePath) : { version: 1, items: {} };

  const rows = buildCards(questions, state);
  const deliverDir = join(opts.taskDir, "交付");
  mkdirSync(deliverDir, { recursive: true });
  writeFileSync(join(deliverDir, "卡片.tsv"), cardsTsv(rows), "utf8");

  const scheduled = rows.filter((r) => r.due).length;
  console.log(`导出卡片 ${rows.length} 张（已排程 ${scheduled} 张），已写入 交付/卡片.tsv。`);
  if (opts.date) console.log(`排序基准日期：${opts.date}`);
}

try {
  main();
} catch (error) {
  if (error instanceof UsageError) {
    console.error(`错误：${error.message}`);
    process.exit(2);
  }
  console.error(error.message);
  process.exit(1);
}
