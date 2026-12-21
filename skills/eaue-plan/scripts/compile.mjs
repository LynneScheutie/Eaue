#!/usr/bin/env node
// eaue-plan 总入口（薄封装）：等价于 schedule.mjs，生成三轮复习计划与 plan.json。
// 用法：node scripts/compile.mjs <任务目录> [--today YYYY-MM-DD] [--help]

import { fileURLToPath } from "node:url";
import { main } from "./schedule.mjs";

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const code = await main(process.argv.slice(2));
  process.exit(code);
}
