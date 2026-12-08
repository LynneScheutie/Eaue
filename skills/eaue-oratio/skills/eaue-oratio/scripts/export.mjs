import { existsSync, mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { compileTask, safeName } from "./core.mjs";
import { renderMarkdown } from "./render-md.mjs";
import { renderDocx } from "./render-docx.mjs";
import { readDocxText } from "./docx-text.mjs";
import { cueCard, slidesOutline } from "./extras.mjs";

const [dir, out, ...flags] = process.argv.slice(2);
if (!dir || !out) {
  console.error("用法：node scripts/export.mjs 任务目录 交付目录 [--large-print]");
  process.exit(1);
}
const unknown = flags.filter((flag) => flag !== "--large-print");
if (unknown.length) {
  console.error("未知参数：" + unknown.join(" "));
  process.exit(1);
}

try {
  const article = compileTask(dir);
  const job = article.job;
  if (!job) throw new Error("缺少 job.json：先在第 4 步登记交付信息");
  if (job.status !== "final") throw new Error("job.json 的 status 须为 final，定稿后再导出");
  const title = job.title || article.title;
  if (job.title && article.title && job.title !== article.title) throw new Error("job.title 与 article.txt 的 @title 不一致");
  const author = job.author || article.author || "";
  if (job.author && article.author && job.author !== article.author) throw new Error("job.author 与 article.txt 的 @author 不一致");

  const options = job.options ?? {};
  const largePrint = flags.includes("--large-print") || options.large_print === true;
  const markdown = renderMarkdown(article, author);
  const word = await renderDocx(article, { byline: author, largePrint });

  const text = await readDocxText(word);
  const notes = text.paragraphs.filter((line) => /^［\d+］/u.test(line));
  if (!text.paragraphs.includes(title)) throw new Error("Word 标题未生成");
  if (author && !text.paragraphs.includes(author)) throw new Error("Word 署名未生成");
  if (notes.length !== article.citations.length) throw new Error("Word 注释条数与引用不一致");

  const target = resolve(out);
  if (existsSync(target)) throw new Error("交付目录已存在：" + target);
  mkdirSync(dirname(target), { recursive: true });
  const stage = mkdtempSync(join(dirname(target), ".oratio-"));
  const files = ["文章原文.md", safeName(title) + ".docx"];
  try {
    writeFileSync(join(stage, files[0]), markdown);
    writeFileSync(join(stage, files[1]), word);
    if (options.cue_card) {
      writeFileSync(join(stage, "提词卡.md"), cueCard(article, author));
      files.push("提词卡.md");
    }
    if (options.slides_outline) {
      writeFileSync(join(stage, "幻灯片大纲.md"), slidesOutline(article, author));
      files.push("幻灯片大纲.md");
    }
    renameSync(stage, target);
  } finally {
    rmSync(stage, { recursive: true, force: true });
  }

  console.log(`已导出到 ${target}`);
  console.log(`${files.join("、")}｜正文 ${article.stats.chars} ${article.stats.unit}｜约 ${article.stats.minutes} 分钟`);
  for (const warning of article.warnings) console.log("警告：" + warning);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}