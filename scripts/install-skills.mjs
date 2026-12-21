#!/usr/bin/env node
// 把 Eaue 仓库里的技能安装到不同 AI Agent 的技能目录。
// 只用 Node.js 内置模块；Node.js >= 22；可跨 macOS / Linux / Windows 运行。
//
// 用法示例：
//   node scripts/install-skills.mjs --list
//   node scripts/install-skills.mjs --agent claude --skills "eaue-*"
//   node scripts/install-skills.mjs --agent all --skills all --dry-run
//   node scripts/install-skills.mjs --project . --skills eaue-case,eaue-statute
//   node scripts/install-skills.mjs --target ~/.agents/skills --skills "eaue-email,eaue-memo" --link --force

import {
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readlinkSync,
  rmSync,
  statSync,
  symlinkSync,
} from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(HERE, "..");
const SKILLS_ROOT = join(REPO_ROOT, "skills");

// 各 Agent 的用户级技能目录。新增 Agent 时只改这张表。
export const AGENT_DIRS = {
  agents: [".agents", "skills"],
  claude: [".claude", "skills"],
  codex: [".codex", "skills"],
  gemini: [".gemini", "config", "skills"],
  opencode: [".config", "opencode", "skills"],
  dsh: [".dsh", "skills"],
};

// --project 模式统一落到通用的 .agents/skills（Codex、Gemini CLI、opencode、dsh 等均可读取）。
const PROJECT_SKILLS_DIR = [".agents", "skills"];

const HELP = `用法：node scripts/install-skills.mjs [选项]

选项：
  --agent <名称>        安装到用户级 Agent 技能目录，可重复或逗号分隔：
                        ${Object.keys(AGENT_DIRS).join(" / ")} / all
  --target <目录>       安装到指定技能目录，可重复
  --project <目录>      安装到项目的 <目录>/.agents/skills
  --skills <列表>       要安装的技能，逗号分隔；支持 * 通配（如 "eaue-*"）；默认全部法学技能；all 表示仓库内全部
  --link                用符号链接代替复制（Windows 无权限时自动回退为复制）
  --force               目标已存在时先删除再安装
  --dry-run             只打印计划，不写磁盘
  --list                列出仓库内技能与各 Agent 目录（不安装）
  -h, --help            显示本帮助

说明：
  不指定 --agent / --target / --project 时，默认安装到当前目录的 .agents/skills。
  每个技能目录都自带 SKILL.md、README.md、plugin.json 与 agents/openai.yaml，
  复制到任意 Agent 的技能目录即可使用；脚本运行需要 Node.js 22。
`;

function expandHome(p) {
  if (p === "~") return homedir();
  if (p.startsWith("~/") || p.startsWith("~\\")) return join(homedir(), p.slice(2));
  return p;
}

function parseArgs(argv) {
  const opts = {
    agents: [],
    targets: [],
    project: null,
    skills: null,
    link: false,
    force: false,
    dryRun: false,
    list: false,
    help: false,
  };
  const need = (i, flag) => {
    if (i + 1 >= argv.length) throw new UsageError(`选项 ${flag} 缺少参数`);
    return argv[i + 1];
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    switch (arg) {
      case "-h":
      case "--help":
        opts.help = true;
        break;
      case "--list":
        opts.list = true;
        break;
      case "--link":
        opts.link = true;
        break;
      case "--force":
        opts.force = true;
        break;
      case "--dry-run":
        opts.dryRun = true;
        break;
      case "--agent":
        opts.agents.push(...need(i, arg).split(",").map((s) => s.trim()).filter(Boolean));
        i += 1;
        break;
      case "--target":
        opts.targets.push(need(i, arg));
        i += 1;
        break;
      case "--project":
        opts.project = need(i, arg);
        i += 1;
        break;
      case "--skills":
        opts.skills = need(i, arg);
        i += 1;
        break;
      default:
        if (arg.startsWith("--agent=")) opts.agents.push(arg.slice(8));
        else if (arg.startsWith("--target=")) opts.targets.push(arg.slice(9));
        else if (arg.startsWith("--project=")) opts.project = arg.slice(10);
        else if (arg.startsWith("--skills=")) opts.skills = arg.slice(9);
        else throw new UsageError(`未知选项：${arg}`);
    }
  }
  return opts;
}

class UsageError extends Error {}

function availableSkills() {
  if (!existsSync(SKILLS_ROOT)) return [];
  return readdirSync(SKILLS_ROOT, { withFileTypes: true })
    .filter((d) => d.isDirectory() && existsSync(join(SKILLS_ROOT, d.name, "SKILL.md")))
    .map((d) => d.name)
    .sort();
}

function globToRegExp(pattern) {
  const escaped = pattern.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*");
  return new RegExp(`^${escaped}$`);
}

function isLawSkill(name) {
  const dir = join(SKILLS_ROOT, name);
  return (
    (name.startsWith("eaue-") || name.startsWith("lex-")) &&
    existsSync(join(dir, "examples", "task")) &&
    existsSync(join(dir, "references", "sources.md")) &&
    existsSync(join(dir, "scripts", "compile.mjs")) &&
    existsSync(join(dir, "package.json"))
  );
}

function selectSkills(spec, available) {
  if (!spec) return available.filter((n) => isLawSkill(n));
  const patterns = spec.split(",").map((s) => s.trim()).filter(Boolean);
  if (patterns.includes("all")) return available;
  const picked = new Set();
  for (const pattern of patterns) {
    const re = globToRegExp(pattern);
    for (const name of available) if (re.test(name)) picked.add(name);
  }
  return [...picked].sort();
}

function resolveTargets(opts) {
  const targets = [];
  for (const t of opts.targets) targets.push(resolve(expandHome(t)));
  for (const raw of opts.agents) {
    for (const name of raw.split(",").map((s) => s.trim()).filter(Boolean)) {
      if (name === "all") {
        for (const key of Object.keys(AGENT_DIRS)) targets.push(join(homedir(), ...AGENT_DIRS[key]));
      } else if (AGENT_DIRS[name]) {
        targets.push(join(homedir(), ...AGENT_DIRS[name]));
      } else {
        throw new UsageError(`未知的 --agent：${name}（可用：${Object.keys(AGENT_DIRS).join("、")}、all）`);
      }
    }
  }
  if (opts.project) targets.push(join(resolve(expandHome(opts.project)), ...PROJECT_SKILLS_DIR));
  if (targets.length === 0) targets.push(join(process.cwd(), ...PROJECT_SKILLS_DIR));
  return [...new Set(targets)];
}

function isOurs(dir) {
  // 只覆盖/提示看起来是本仓库安装的技能目录：含 SKILL.md 或是指向本仓库的链接。
  try {
    const st = lstatSync(dir);
    if (st.isSymbolicLink()) return true;
    if (st.isDirectory()) return existsSync(join(dir, "SKILL.md"));
  } catch {
    return false;
  }
  return false;
}

function describeDest(dest) {
  return dest.replace(homedir(), "~");
}

function installOne(srcName, destDir, { link, force, dryRun }) {
  const src = join(SKILLS_ROOT, srcName);
  const dest = join(destDir, srcName);
  const log = (msg) => console.log(msg);

  if (existsSync(dest) || isSymlink(dest)) {
    const sameLink = isSymlink(dest) && resolve(readLinkSafe(dest)) === src;
    if (sameLink) {
      log(`  = ${describeDest(dest)}（链接已就绪）`);
      return { status: "skipped" };
    }
    if (!force) {
      log(`  ! ${describeDest(dest)} 已存在，跳过（加 --force 覆盖）`);
      return { status: "exists" };
    }
    if (!isOurs(dest) && !isSymlink(dest) && statSync(dest).isDirectory()) {
      throw new UsageError(`${dest} 不是技能目录（缺少 SKILL.md），拒绝覆盖`);
    }
    log(`  - 移除旧版本 ${describeDest(dest)}`);
    if (!dryRun) rmSync(dest, { recursive: true, force: true });
  }

  if (dryRun) {
    log(`  + ${link ? "链接" : "复制"} ${srcName} -> ${describeDest(dest)}（预演，不写入）`);
    return { status: "planned" };
  }
  mkdirSync(destDir, { recursive: true });
  if (link) {
    try {
      symlinkSync(src, dest, process.platform === "win32" ? "junction" : "dir");
      log(`  + ${describeDest(dest)}（链接）`);
      return { status: "linked" };
    } catch (error) {
      log(`  ! 创建链接失败（${error.code ?? error.message}），改为复制`);
    }
  }
  cpSync(src, dest, { recursive: true });
  log(`  + ${describeDest(dest)}（复制）`);
  return { status: "copied" };
}

function isSymlink(p) {
  try {
    return lstatSync(p).isSymbolicLink();
  } catch {
    return false;
  }
}

function readLinkSafe(p) {
  try {
    return readlinkSync(p);
  } catch {
    return "";
  }
}

function main() {
  let opts;
  try {
    opts = parseArgs(process.argv.slice(2));
  } catch (error) {
    if (error instanceof UsageError) {
      console.error(`错误：${error.message}`);
      console.error("用 --help 查看用法。");
      process.exit(2);
    }
    throw error;
  }
  if (opts.help) {
    console.log(HELP);
    return;
  }
  const available = availableSkills();
  if (available.length === 0) {
    console.error(`未在 ${SKILLS_ROOT} 找到任何技能。`);
    process.exit(2);
  }
  if (opts.list) {
    console.log("仓库内技能：");
    for (const name of available) console.log(`  - ${name}`);
    console.log("\n各 Agent 的用户级技能目录：");
    for (const [key, parts] of Object.entries(AGENT_DIRS)) {
      const dir = join(homedir(), ...parts);
      console.log(`  - ${key.padEnd(9)} ${describeDest(dir)}${existsSync(dir) ? "" : "（尚未创建）"}`);
    }
    console.log("\n项目级通用目录：<项目>/.agents/skills");
    return;
  }

  const selected = selectSkills(opts.skills, available);
  if (selected.length === 0) {
    console.error(`没有匹配的技能：${opts.skills ?? "全部法学技能"}（仓库内现有：${available.join("、")}）`);
    process.exit(2);
  }
  let targets;
  try {
    targets = resolveTargets(opts);
  } catch (error) {
    if (error instanceof UsageError) {
      console.error(`错误：${error.message}`);
      process.exit(2);
    }
    throw error;
  }

  console.log(`仓库：${REPO_ROOT}`);
  console.log(`技能（${selected.length}）：${selected.join("、")}`);
  console.log(`目标目录（${targets.length}）：${targets.map(describeDest).join("、")}`);
  console.log(opts.dryRun ? "模式：预演（不写磁盘）" : `模式：${opts.link ? "符号链接" : "复制"}${opts.force ? " + 覆盖" : ""}`);

  const totals = { copied: 0, linked: 0, planned: 0, skipped: 0, exists: 0 };
  try {
    for (const target of targets) {
      console.log(`\n→ ${describeDest(target)}`);
      for (const name of selected) {
        const result = installOne(name, target, opts);
        totals[result.status] += 1;
      }
    }
  } catch (error) {
    console.error(`错误：${error.message}`);
    process.exit(1);
  }
  const parts = [];
  if (totals.copied) parts.push(`复制 ${totals.copied}`);
  if (totals.linked) parts.push(`链接 ${totals.linked}`);
  if (totals.planned) parts.push(`预演 ${totals.planned}`);
  if (totals.skipped) parts.push(`已就绪 ${totals.skipped}`);
  if (totals.exists) parts.push(`跳过已存在 ${totals.exists}`);
  console.log(`\n完成：${parts.join("，") || "无变化"}。`);
  if (totals.exists) {
    console.log("提示：被跳过的目录已存在；确认要更新时加 --force。");
  }
  console.log("提示：脚本运行需要 Node.js 22；各技能的 README.md 里有单独安装与使用说明。");
}

main();