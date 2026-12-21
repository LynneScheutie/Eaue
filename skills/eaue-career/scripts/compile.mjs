#!/usr/bin/env node
// eaue-career 编译入口：校验职业规划工作件 → 通过后写出交付物。
// 用法：node scripts/compile.mjs <任务目录> [--today YYYY-MM-DD] [--help]
// 退出码：0 成功；1 校验不通过（不写任何交付文件）；2 用法或路径错误。

import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  CareerError,
  checkReferences,
  parseInterview,
  parseLedger,
  parseProfile,
  parseResume,
  renderCareerMarkdown,
  renderInterviewMarkdown,
  renderResumeMarkdown,
  validateInterview,
  validateProfile,
  validateResume,
} from "./core.mjs";

const HELP = [
  "用法：node scripts/compile.mjs <任务目录> [选项]",
  "",
  "校验法律职业规划工作件并生成交付物：",
  "  交付/职业规划.md     背景目标、倒计时时间线、能力盘点、补齐计划、里程碑路线、信息核查清单",
  "  交付/简历.md         一页式 STAR 简历（存在 resume.md 时生成）",
  "  交付/面试准备.md     面试问题与回答要点（存在 interview.md 时生成）",
  "  career.json          结构化规划，供后续衔接",
  "",
  "选项：",
  "  --today YYYY-MM-DD  基准日期，优先于 profile.md 中的 \\today{}",
  "  --help              打印本用法并退出",
  "",
  "退出码：0 成功；1 校验不通过（不落盘）；2 用法或路径错误。",
].join("\n");

function parseFlags(argv) {
  const flags = { today: null, help: false };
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
      throw new CareerError(`未知参数：${arg}`);
    } else {
      positional.push(arg);
    }
  }
  return { flags, positional };
}

function runCompile(taskDir, flags) {
  const profilePath = join(taskDir, "profile.md");
  if (!existsSync(profilePath)) {
    throw new CareerError(`任务目录下找不到 profile.md：${taskDir}`);
  }
  const readText = (name) => {
    const p = join(taskDir, name);
    return existsSync(p) ? readFileSync(p, "utf8") : null;
  };

  const profileText = readFileSync(profilePath, "utf8");
  const resumeText = readText("resume.md");
  const interviewText = readText("interview.md");
  const ledgerText = readText("sources.md") ?? "";

  const profile = parseProfile(profileText, flags.today);
  const resume = resumeText ? parseResume(resumeText) : null;
  const interview = interviewText ? parseInterview(interviewText) : null;
  const ledger = parseLedger(ledgerText);

  const errors = [];
  const warnings = [];

  const pv = validateProfile(profile);
  errors.push(...pv.errors);
  warnings.push(...pv.warnings);

  if (resume) {
    const rv = validateResume(resume);
    errors.push(...rv.errors);
    warnings.push(...rv.warnings);
  }
  if (interview) {
    const iv = validateInterview(interview);
    errors.push(...iv.errors);
  }

  errors.push(...ledger.errors);

  const refTexts = [profileText, resumeText ?? "", interviewText ?? ""];
  const unverifiedSet = new Set();
  const notFoundSet = new Set();
  for (const text of refTexts) {
    const ref = checkReferences(text, ledger);
    errors.push(...ref.errors);
    for (const id of ref.unverified) unverifiedSet.add(id);
    for (const id of ref.notFound) notFoundSet.add(id);
  }

  if (errors.length) {
    // 校验失败：不写新产物，并清掉可能残留的旧交付与 JSON。
    rmSync(join(taskDir, "交付"), { recursive: true, force: true });
    rmSync(join(taskDir, "career.json"), { force: true });
    return { ok: false, errors, warnings };
  }

  const ledgerSummary = {
    unverified: [...unverifiedSet].sort(),
    notFound: [...notFoundSet].sort(),
  };

  const careerMd = renderCareerMarkdown(profile, ledgerSummary, warnings);
  const resumeMd = resume ? renderResumeMarkdown(resume) : null;
  const interviewMd = interview ? renderInterviewMarkdown(interview) : null;

  // 校验全部通过后才落盘；先清掉旧交付，避免残留过期产物。
  const deliverDir = join(taskDir, "交付");
  rmSync(deliverDir, { recursive: true, force: true });
  mkdirSync(deliverDir, { recursive: true });
  writeFileSync(join(deliverDir, "职业规划.md"), careerMd, "utf8");
  if (resumeMd) writeFileSync(join(deliverDir, "简历.md"), resumeMd, "utf8");
  if (interviewMd) writeFileSync(join(deliverDir, "面试准备.md"), interviewMd, "utf8");

  const json = {
    meta: {
      today: profile.today,
      grade: profile.grade,
      school: profile.school,
      goal: profile.goal,
    },
    deadlines: profile.deadlines,
    strengths: profile.strengths,
    gaps: profile.gaps,
    milestones: profile.milestones,
    channels: profile.channels,
    risks: profile.risks,
    resume,
    interview,
    sources: [...ledger.sources.values()].map((s) => ({
      id: s.id,
      kind: s.kind,
      title: s.title,
      status: s.status,
    })),
    warnings,
  };
  writeFileSync(join(taskDir, "career.json"), `${JSON.stringify(json, null, 2)}\n`, "utf8");

  return { ok: true, errors, warnings, ledgerSummary, profile };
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

  let result;
  try {
    result = runCompile(taskDir, flags);
  } catch (err) {
    process.stderr.write(`${err.message}\n`);
    return err instanceof CareerError ? 1 : 1;
  }

  if (!result.ok) {
    for (const error of result.errors) process.stderr.write(`错误：${error}\n`);
    return 1;
  }

  process.stdout.write(
    `已生成职业规划：优势 ${result.profile.strengths.length} 条，里程碑 ${result.profile.milestones.length} 条，渠道 ${result.profile.channels.length} 条。\n`,
  );
  for (const warning of result.warnings) process.stdout.write(`警告：${warning}\n`);
  if (result.warnings.length === 0) process.stdout.write("编译通过，无警告。\n");
  return 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const code = await main(process.argv.slice(2));
  process.exit(code);
}
