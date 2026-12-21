// eaue-drill 编译校验：解析 questions.md + sources.md，硬门槛校验通过后
// 生成 交付/错题本.md、交付/卡片.tsv 与 questions.json。
// 校验不通过退出 1 且不写任何交付文件；用法/路径错误退出 2。
import { mkdirSync, writeFileSync, rmSync, existsSync } from "node:fs";
import { join } from "node:path";
import {
  loadTask,
  SKILL_NAME,
  CAUSES,
  buildCards,
  cardsTsv,
  refsIn,
  UsageError,
  ValidationError,
} from "./core.mjs";

const HELP = `用法：node scripts/compile.mjs <任务目录> [--date YYYY-MM-DD]

校验题目结构、答案合法性、错因枚举、依据台账交叉引用与卡片 TSV 格式；
通过后在 <任务目录>/交付/ 生成错题本.md、卡片.tsv，并写出 questions.json。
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

const TYPE_LABEL = { single: "单选", multi: "多选", tf: "判断", essay: "主观题" };

function answerDisplay(q) {
  if (q.type === "essay") {
    if (q.ans === "待补") return "待补（参考答案未提供）";
    return q.ans.replace(/^参考答案：/, "");
  }
  return q.ans;
}

function basisDisplay(q) {
  const present = new Set(refsIn(q.basis).map((r) => `${r.id}@${r.locator}`));
  const extra = q.basisRefs.filter((r) => !present.has(`${r.id}@${r.locator}`));
  return `${q.basis}${extra.map((r) => `[${r.id}@${r.locator}]`).join("")}`;
}

function buildReviewBook(task, date) {
  const { questions, sources, warnings } = task;
  const lines = [];
  lines.push("# 刷题与错题复盘");
  lines.push("");
  if (date) lines.push(`编制日期：${date}`);
  else lines.push("编制日期：未标注（运行时未提供 --date）");
  lines.push("");

  const wrong = questions.filter((q) => q.status === "答错");
  const correct = questions.filter((q) => q.status === "答对");
  const first = questions.filter((q) => q.status === "首次练习");
  const self = questions.filter((q) => q.status === "待自评");

  // 一、错题复盘：按错因分组。
  lines.push("## 一、错题复盘（按错因分组）");
  lines.push("");
  if (wrong.length === 0) {
    lines.push("本次没有答错的题目。");
    lines.push("");
  }
  for (const cause of CAUSES) {
    const group = wrong.filter((q) => q.cause === cause);
    if (group.length === 0) continue;
    lines.push(`### ${cause}（${group.length} 题）`);
    lines.push("");
    for (const q of group) {
      lines.push(`#### ${q.id}　${q.stem}`);
      lines.push("");
      lines.push(`- 题型：${TYPE_LABEL[q.type]}｜科目：${q.subject}`);
      if (q.type !== "essay") {
        for (const [letter, text] of Object.entries(q.options)) {
          lines.push(`  - ${letter}. ${text}`);
        }
      }
      lines.push(`- 你的答案：${q.mine}`);
      lines.push(`- 参考答案：${answerDisplay(q)}`);
      lines.push(`- 解析：${q.explain}`);
      lines.push(`- 依据：${basisDisplay(q)}`);
      if (q.trap) lines.push(`- 易错点：${q.trap}`);
      if (q.variant) lines.push(`- 变式题提示：${q.variant}`);
      else lines.push("- 变式题提示：更换案例主体与行为模式，重述同一考点，先独立作答再对照解析。");
      lines.push("");
    }
  }

  // 二、答对回顾。
  lines.push("## 二、答对回顾");
  lines.push("");
  if (correct.length === 0) {
    lines.push("本次没有已判对的题目。");
    lines.push("");
  }
  for (const q of correct) {
    lines.push(`### ${q.id}　${q.stem}`);
    lines.push("");
    lines.push(`- 题型：${TYPE_LABEL[q.type]}｜科目：${q.subject}`);
    lines.push(`- 你的答案：${q.mine}｜参考答案：${answerDisplay(q)}`);
    lines.push(`- 解析：${q.explain}`);
    lines.push(`- 依据：${basisDisplay(q)}`);
    if (q.trap) lines.push(`- 易错点：${q.trap}`);
    lines.push("");
  }

  // 三、首次练习与待自评。
  lines.push("## 三、首次练习与待自评");
  lines.push("");
  if (first.length + self.length === 0) {
    lines.push("无。");
    lines.push("");
  }
  for (const q of [...first, ...self]) {
    lines.push(`### ${q.id}　${q.stem}`);
    lines.push("");
    lines.push(`- 题型：${TYPE_LABEL[q.type]}｜科目：${q.subject}｜状态：${q.status}`);
    lines.push(`- 你的答案：${q.mine}`);
    lines.push(`- 参考答案：${answerDisplay(q)}`);
    lines.push(`- 解析：${q.explain}`);
    lines.push(`- 依据：${basisDisplay(q)}`);
    if (q.trap) lines.push(`- 易错点：${q.trap}`);
    lines.push("");
  }

  // 四、依据核验提示。
  lines.push("## 四、依据核验提示");
  lines.push("");
  if (warnings.length === 0) {
    lines.push("全部依据已核验。");
  } else {
    for (const w of warnings) lines.push(`- ${w}`);
  }
  lines.push("");

  // 五、来源台账。
  lines.push("## 五、来源台账");
  lines.push("");
  lines.push("| id | kind | title | creator | date | container | locator | status | note |");
  lines.push("|---|---|---|---|---|---|---|---|---|");
  for (const s of sources) {
    lines.push(`| ${s.id} | ${s.kind} | ${s.title} | ${s.creator} | ${s.date} | ${s.container} | ${s.locator} | ${s.status} | ${s.note} |`);
  }
  lines.push("");
  return lines.join("\n");
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    console.log(HELP.trim());
    process.exit(0);
  }
  if (!opts.taskDir) throw new UsageError("缺少任务目录参数");

  const deliverDir = join(opts.taskDir, "交付");
  // 先清除旧产物；校验通过后才重建交付目录，保证失败不落盘、两次运行产物一致。
  if (existsSync(deliverDir)) rmSync(deliverDir, { recursive: true, force: true });

  const task = loadTask(opts.taskDir);

  mkdirSync(deliverDir, { recursive: true });

  const rows = buildCards(task.questions, null);
  const book = buildReviewBook(task, opts.date);

  writeFileSync(join(deliverDir, "错题本.md"), book, "utf8");
  writeFileSync(join(deliverDir, "卡片.tsv"), cardsTsv(rows), "utf8");

  const payload = {
    skill: SKILL_NAME,
    date: opts.date ?? null,
    questions: task.questions,
    sources: task.sources,
    warnings: task.warnings,
    cards: rows,
  };
  writeFileSync(join(opts.taskDir, "questions.json"), JSON.stringify(payload, null, 2) + "\n", "utf8");

  const wrongCount = task.questions.filter((q) => q.status === "答错").length;
  const cardCount = rows.length;
  console.log(`题目 ${task.questions.length} 道｜答错 ${wrongCount} 道｜卡片 ${cardCount} 张`);
  for (const w of task.warnings) console.log(`警告：${w}`);
  console.log("编译通过，交付文件已写入 交付/。");
}

try {
  main();
} catch (error) {
  if (error instanceof UsageError) {
    console.error(`错误：${error.message}`);
    process.exit(2);
  }
  if (error instanceof ValidationError) {
    console.error(`校验不通过：${error.message}`);
    process.exit(1);
  }
  console.error(error.message);
  process.exit(1);
}
