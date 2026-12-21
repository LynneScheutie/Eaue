#!/usr/bin/env node
// eaue-plan 进度入口：追加 progress.jsonl 并重算进度追踪表。
// 用法：
//   node scripts/progress.mjs <任务目录> --date YYYY-MM-DD --topic 章节 --status done|partial|missed [--minutes N]
//   node scripts/progress.mjs <任务目录> --report
//   node scripts/progress.mjs <任务目录> --help

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  PlanError,
  computeProgress,
  parseProgress,
  renderProgressMarkdown,
  validateProgressRecord,
} from "./lib.mjs";

const HELP = [
  "用法：",
  "  node scripts/progress.mjs <任务目录> --date YYYY-MM-DD --topic 章节 --status 状态 [--minutes N]",
  "  node scripts/progress.mjs <任务目录> --report",
  "  node scripts/progress.mjs <任务目录> --help",
  "",
  "追加一条进度记录到 progress.jsonl，并刷新 交付/进度追踪.md：",
  "  完成率、连续打卡天数、落后任务与建议顺延日期。",
  "",
  "参数：",
  "  --date YYYY-MM-DD   学习日期，须落在计划区间内",
  "  --topic 章节       章节名（可写 科目/章节 全名）",
  "  --status 状态      done | partial | missed",
  "  --minutes N        本次学习分钟数（非负整数，可选）",
  "  --report           只刷新追踪表，不追加记录",
  "",
  "退出码：0 成功；1 校验不通过（不落盘）；2 用法或路径错误。",
].join("\n");

function parseFlags(argv) {
  const flags = { today: null, date: null, topic: null, status: null, minutes: undefined, report: false, help: false };
  const positional = [];
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--help") flags.help = true;
    else if (arg === "--report") flags.report = true;
    else if (arg.startsWith("--today=")) flags.today = arg.slice("--today=".length);
    else if (arg === "--today") flags.today = argv[++i];
    else if (arg.startsWith("--date=")) flags.date = arg.slice("--date=".length);
    else if (arg === "--date") flags.date = argv[++i];
    else if (arg.startsWith("--topic=")) flags.topic = arg.slice("--topic=".length);
    else if (arg === "--topic") flags.topic = argv[++i];
    else if (arg.startsWith("--status=")) flags.status = arg.slice("--status=".length);
    else if (arg === "--status") flags.status = argv[++i];
    else if (arg.startsWith("--minutes=")) flags.minutes = Number(arg.slice("--minutes=".length));
    else if (arg === "--minutes") flags.minutes = Number(argv[++i]);
    else if (arg.startsWith("--")) throw new PlanError(`未知参数：${arg}`);
    else positional.push(arg);
  }
  return { flags, positional };
}

function loadPlan(taskDir) {
  const planJsonPath = join(taskDir, "plan.json");
  if (!existsSync(planJsonPath)) {
    throw new PlanError("尚未生成计划：请先运行 schedule.mjs 生成 plan.json");
  }
  const schedule = JSON.parse(readFileSync(planJsonPath, "utf8"));
  return {
    today: schedule.meta.today,
    examDate: schedule.meta.examDate,
    exams: schedule.meta.exams,
    daily: schedule.meta.daily,
    topics: schedule.topics,
    days: schedule.days,
  };
}

export function runProgress(taskDir, flags) {
  const plan = loadPlan(taskDir);
  const progressPath = join(taskDir, "progress.jsonl");
  let records = existsSync(progressPath)
    ? parseProgress(readFileSync(progressPath, "utf8"))
    : [];

  if (!flags.report) {
    if (!flags.date || !flags.topic || !flags.status) {
      throw new PlanError("追加记录需要 --date、--topic、--status；只刷新追踪表请用 --report");
    }
    const record = validateProgressRecord(
      plan,
      { date: flags.date, topic: flags.topic, status: flags.status, minutes: flags.minutes },
      plan.today,
    );
    // 同一日期同一章节只保留最新一条。
    records = records.filter((r) => !(r.date === record.date && r.topic === record.topic));
    records.push(record);
    records.sort((a, b) => a.date.localeCompare(b.date) || a.topic.localeCompare(b.topic));
    writeFileSync(
      progressPath,
      `${records.map((r) => JSON.stringify(r)).join("\n")}\n`,
      "utf8",
    );
  }

  const report = computeProgress(plan, records);
  const deliverDir = join(taskDir, "交付");
  mkdirSync(deliverDir, { recursive: true });
  writeFileSync(
    join(deliverDir, "进度追踪.md"),
    renderProgressMarkdown(plan, report),
    "utf8",
  );
  return report;
}

export async function main(argv) {
  let parsed;
  try {
    parsed = parseFlags(argv);
  } catch (err) {
    process.stderr.write(`${err.message}\n`);
    return 2;
  }
  const { flags, positional } = parsed;
  if (flags.help) {
    process.stdout.write(`${HELP}\n`);
    return 0;
  }
  if (positional.length !== 1) {
    process.stderr.write(`${HELP}\n`);
    return 2;
  }
  const taskDir = resolve(process.cwd(), positional[0]);
  if (!existsSync(taskDir)) {
    process.stderr.write(`任务目录不存在：${positional[0]}\n`);
    return 2;
  }
  try {
    const report = runProgress(taskDir, flags);
    process.stdout.write(
      `进度已更新：记录 ${report.total} 条，完成率 ${report.completionRate}%，连续打卡 ${report.streak} 天，落后任务 ${report.behind.length} 项。\n`,
    );
    return 0;
  } catch (err) {
    process.stderr.write(`${err.message}\n`);
    return 1;
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const code = await main(process.argv.slice(2));
  process.exit(code);
}
