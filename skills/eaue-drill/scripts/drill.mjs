// eaue-drill 间隔重复调度：列出当日到期与积压题目、按评级更新 review-state.json、输出统计。
// 日期一律来自 --date；状态文件确定性序列化；不读取系统当前时间。
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  loadTask,
  loadState,
  serializeState,
  scheduleItem,
  emptyState,
  GRADES,
  UsageError,
} from "./core.mjs";

const HELP = `用法：node scripts/drill.mjs <任务目录> [选项]

选项：
  --date YYYY-MM-DD            指定今天的日期（必需，用于到期判定与排程）
  --grade QID:again|hard|good|easy
                              对某道题评级并更新 review-state.json
  --stats                      输出复习统计（总量、已复习、今日到期、积压、评级分布）
  --help                       显示本帮助

调度规则见 references/review-method.md：首次 good=1 天，good 按 ease 递增，
easy 乘 1.3，hard 微增，again 重置为 1 天。
`;

function parseArgs(argv) {
  const opts = { taskDir: null, date: null, grade: null, stats: false, help: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--help" || arg === "-h") opts.help = true;
    else if (arg === "--date") opts.date = argv[++i];
    else if (arg.startsWith("--date=")) opts.date = arg.slice(7);
    else if (arg === "--grade") opts.grade = argv[++i];
    else if (arg.startsWith("--grade=")) opts.grade = arg.slice(8);
    else if (arg === "--stats") opts.stats = true;
    else if (!opts.taskDir) opts.taskDir = arg;
    else throw new UsageError(`多余参数：${arg}`);
  }
  return opts;
}

function loadQuestions(taskDir) {
  const jsonPath = join(taskDir, "questions.json");
  if (existsSync(jsonPath)) {
    const parsed = JSON.parse(readFileSync(jsonPath, "utf8"));
    return parsed.questions ?? [];
  }
  return loadTask(taskDir).questions;
}

function parseGrade(spec) {
  const match = /^([^:]+):(again|hard|good|easy)$/.exec(spec);
  if (!match) throw new UsageError(`--grade 格式应为 QID:again|hard|good|easy，实为「${spec}」`);
  return { qid: match[1], grade: match[2] };
}

function classifyDue(state, today) {
  const dueToday = [];
  const backlog = [];
  for (const [qid, item] of Object.entries(state.items)) {
    if (!item.due) continue;
    if (item.due === today) dueToday.push(qid);
    else if (item.due < today) backlog.push(qid);
  }
  return { dueToday: dueToday.sort(), backlog: backlog.sort() };
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    console.log(HELP.trim());
    process.exit(0);
  }
  if (!opts.taskDir) throw new UsageError("缺少任务目录参数");
  if (!opts.date) throw new UsageError("缺少 --date YYYY-MM-DD");

  const questions = loadQuestions(opts.taskDir);
  const byId = new Map(questions.map((q) => [q.id, q]));
  const statePath = join(opts.taskDir, "review-state.json");
  const state = existsSync(statePath) ? loadState(statePath) : emptyState();

  if (opts.grade) {
    const { qid, grade } = parseGrade(opts.grade);
    if (!byId.has(qid)) throw new UsageError(`题目 ${qid} 不存在于 questions.md/questions.json`);
    const item = scheduleItem(state, qid, grade, opts.date);
    writeFileSync(statePath, serializeState(state), "utf8");
    console.log(`${qid} 评级 ${grade}：间隔 ${item.interval} 天｜下次到期 ${item.due}｜ease ${item.ease}｜已复习 ${item.reviews} 次`);
    return;
  }

  if (opts.stats) {
    const total = Object.keys(state.items).length;
    const reviewed = Object.values(state.items).filter((i) => i.reviews > 0).length;
    const { dueToday, backlog } = classifyDue(state, opts.date);
    const distribution = { again: 0, hard: 0, good: 0, easy: 0 };
    let easeSum = 0;
    let intervalSum = 0;
    for (const item of Object.values(state.items)) {
      if (item.lastGrade) distribution[item.lastGrade] += 1;
      easeSum += item.ease;
      intervalSum += item.interval;
    }
    const avgEase = total ? Math.round((easeSum / total) * 100) / 100 : 0;
    const avgInterval = total ? Math.round((intervalSum / total) * 100) / 100 : 0;
    console.log(`统计（截至 ${opts.date}）`);
    console.log(`题目总数：${total}｜已复习：${reviewed}｜今日到期：${dueToday.length}｜积压：${backlog.length}`);
    console.log(`评级分布：again ${distribution.again}｜hard ${distribution.hard}｜good ${distribution.good}｜easy ${distribution.easy}`);
    console.log(`平均 ease：${avgEase}｜平均间隔：${avgInterval} 天`);
    if (backlog.length > 0) console.log(`积压题目：${backlog.join("、")}`);
    return;
  }

  // 默认：列出今日到期与积压。
  const { dueToday, backlog } = classifyDue(state, opts.date);
  console.log(`今日到期（${dueToday.length}）：`);
  for (const qid of dueToday) {
    const q = byId.get(qid);
    const item = state.items[qid];
    const stem = q ? q.stem : "";
    console.log(`  - ${qid}｜${stem}｜间隔 ${item.interval} 天｜上次评级 ${item.lastGrade ?? "—"}`);
  }
  console.log(`积压（${backlog.length}）：`);
  for (const qid of backlog) {
    const q = byId.get(qid);
    const item = state.items[qid];
    const stem = q ? q.stem : "";
    console.log(`  - ${qid}｜${stem}｜到期 ${item.due}｜上次评级 ${item.lastGrade ?? "—"}`);
  }
  if (dueToday.length === 0 && backlog.length === 0) console.log("  无到期题目，可先编译题目或安排新练习。");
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
