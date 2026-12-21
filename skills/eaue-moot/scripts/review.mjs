// eaue-moot 赛后复盘入口：校验六维打分 → 生成复盘报告。
// 用法：node scripts/review.mjs 任务目录 [--help]
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseReview, reviewSummary, renderReviewReport } from "./core.mjs";

const HELP = [
  "用法：node scripts/review.mjs 任务目录",
  "读取 review.md，校验六个固定维度（论点命中、法律依据、证据运用、临场回应、表达节奏、时间控制）",
  "分值均为 1–5 整数，通过后生成：交付/复盘报告.md（总分、雷达式文字概览、改进清单）。",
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

let sessions;
try {
  const reviewPath = join(dir, "review.md");
  const raw = readFileSync(reviewPath, "utf8").replace(/^\uFEFF/u, "");
  sessions = parseReview(raw);
} catch (error) {
  console.error(error.message);
  process.exit(1);
}

const deliverDir = join(dir, "交付");
mkdirSync(deliverDir, { recursive: true });
writeFileSync(join(deliverDir, "复盘报告.md"), renderReviewReport(sessions), "utf8");

for (const session of sessions) {
  const { total, max, average } = reviewSummary(session);
  console.log(`场次 ${session.id}｜${session.date}｜${session.role}：总分 ${total}/${max}，平均 ${average}/5`);
}
console.log("复盘报告已生成：交付/复盘报告.md");
