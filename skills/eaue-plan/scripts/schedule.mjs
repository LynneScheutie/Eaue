#!/usr/bin/env node
// eaue-plan 排程入口：读取 plan.md，确定性生成三轮复习计划。
// 用法：node scripts/schedule.mjs <任务目录> [--today YYYY-MM-DD] [--help]

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  PlanError,
  buildSchedule,
  parsePlan,
  renderPlanMarkdown,
} from "./lib.mjs";

const HELP = [
  "用法：node scripts/schedule.mjs <任务目录> [--today YYYY-MM-DD]",
  "",
  "读取任务目录下的 plan.md，生成基础轮、强化轮、冲刺轮三轮排程：",
  "  交付/复习计划.md  倒计时、周历表、每日任务与回访点",
  "  plan.json        结构化计划（topics / days / reviewPoints / stats）",
  "",
  "参数：",
  "  --today YYYY-MM-DD  基准日期，优先于 plan.md 中的 \\today{}",
  "  --help              打印本用法并退出",
  "",
  "退出码：0 成功；1 计划校验不通过（不落盘）；2 用法或路径错误。",
].join("\n");

export function parseFlags(argv) {
  const flags = { today: null };
  const positional = [];
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--help") {
      flags.help = true;
    } else if (arg.startsWith("--today=")) {
      flags.today = arg.slice("--today=".length);
    } else if (arg === "--today") {
      flags.today = argv[++i];
    } else if (arg.startsWith("--")) {
      throw new PlanError(`未知参数：${arg}`);
    } else {
      positional.push(arg);
    }
  }
  return { flags, positional };
}

export function runSchedule(taskDir, flags) {
  const planPath = join(taskDir, "plan.md");
  if (!existsSync(planPath)) {
    throw new PlanError(`任务目录下找不到 plan.md：${taskDir}`);
  }
  const text = readFileSync(planPath, "utf8");
  const plan = parsePlan(text, flags.today);
  const schedule = buildSchedule(plan);

  // 校验全部通过后才落盘。
  const deliverDir = join(taskDir, "交付");
  mkdirSync(deliverDir, { recursive: true });
  writeFileSync(
    join(deliverDir, "复习计划.md"),
    renderPlanMarkdown(schedule),
    "utf8",
  );
  writeFileSync(
    join(taskDir, "plan.json"),
    `${JSON.stringify(schedule, null, 2)}\n`,
    "utf8",
  );
  return schedule;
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
    const schedule = runSchedule(taskDir, flags);
    process.stdout.write(
      `已生成复习计划：${schedule.stats.totalTopics} 个章节，${schedule.stats.scheduledDays} 个排程日，回访点 ${schedule.stats.reviewCount} 个。\n`,
    );
    return 0;
  } catch (err) {
    process.stderr.write(`${err.message}\n`);
    return err instanceof PlanError ? 1 : 1;
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const code = await main(process.argv.slice(2));
  process.exit(code);
}
