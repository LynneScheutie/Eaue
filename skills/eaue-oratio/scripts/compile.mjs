import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { compileTask } from "./core.mjs";

const [dir] = process.argv.slice(2);
if (!dir) {
  console.error("用法：node scripts/compile.mjs 任务目录");
  process.exit(1);
}

try {
  const result = compileTask(dir);
  const citations = result.citations.map(({ n, id, locator, note }) => ({ n, id, locator, note }));
  const payload = { ...result, citations };
  writeFileSync(join(dir, "article.json"), JSON.stringify(payload, null, 2) + "\n");
  console.log(`题目：${result.title}`);
  console.log(`文体：${result.genre}｜语言：${result.language}｜小节 ${result.sections.length} 节｜正文 ${result.stats.chars} ${result.stats.unit}｜约 ${result.stats.minutes} 分钟（${result.stats.pace} ${result.stats.unit}/分）`);
  for (const record of citations) {
    console.log(`注释 ${record.n}：${record.id}${record.locator ? "@" + record.locator : ""}`);
  }
  for (const warning of result.warnings) console.log("警告：" + warning);
  if (!result.warnings.length) console.log("编译通过，无警告。");
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}