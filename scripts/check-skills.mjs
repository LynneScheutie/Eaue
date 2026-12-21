#!/usr/bin/env node
// 校验 Eaue 仓库里各技能包是否符合「跨 Agent 可移植」与 Lex 套件契约。
// 用法：node scripts/check-skills.mjs [技能名或通配符...]
// 无参数时检查 skills/ 下全部技能；法学技能（带 examples/task、references/sources.md 与 scripts/compile.mjs 的 eaue-* / lex-*）按契约硬校验，旧写作技能只给提示。

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(HERE, "..");
const SKILLS_ROOT = join(REPO_ROOT, "skills");
const TEXT_EXT = /\.(md|mjs|js|json|ya?ml|txt|tex)$/u;
const ABS_PATH = /(?:\/Users\/[A-Za-z0-9._-]+|\/home\/[A-Za-z0-9._-]+|[A-Za-z]:\\Users\\[^\\\s]+)/u;

function globToRegExp(pattern) {
  const escaped = pattern.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*");
  return new RegExp(`^${escaped}$`);
}

function parseFrontmatter(text) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/u.exec(text);
  if (!match) return null;
  const fields = {};
  const errors = [];
  for (const rawLine of match[1].split(/\r?\n/u)) {
    const line = rawLine.trimEnd();
    if (!line.trim() || line.trimStart().startsWith("#")) continue;
    const m = /^([A-Za-z0-9_-]+):\s*(.*)$/u.exec(line);
    if (!m) {
      errors.push(`frontmatter 无法解析的行：${line.slice(0, 40)}`);
      continue;
    }
    const [, key, rawValue] = m;
    let value = rawValue.trim();
    if (value.startsWith('"') && value.endsWith('"') && value.length >= 2) {
      try {
        value = JSON.parse(value);
      } catch {
        errors.push(`frontmatter 的 ${key} 引号字符串非法`);
      }
    } else if (value.startsWith("'") && value.endsWith("'") && value.length >= 2) {
      value = value.slice(1, -1).replace(/''/gu, "'");
    }
    if (key in fields) errors.push(`frontmatter 重复键：${key}`);
    fields[key] = value;
  }
  return { fields, errors };
}

function walkFiles(dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name === ".git") continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walkFiles(full, out);
    else if (entry.isFile()) out.push(full);
  }
  return out;
}

function isLawSkill(name) {
  if (name.startsWith("lex-")) return true;
  if (!name.startsWith("eaue-")) return false;
  const dir = join(SKILLS_ROOT, name);
  return (
    existsSync(join(dir, "examples", "task")) &&
    existsSync(join(dir, "references", "sources.md")) &&
    existsSync(join(dir, "scripts", "compile.mjs"))
  );
}

function checkSkill(name) {
  const dir = join(SKILLS_ROOT, name);
  const isLaw = isLawSkill(name);
  const isLex = isLaw;
  const errors = [];
  const warnings = [];
  const err = (msg) => errors.push(msg);
  const warn = (msg) => warnings.push(msg);

  const skillMdPath = join(dir, "SKILL.md");
  if (!existsSync(skillMdPath)) {
    err("缺少 SKILL.md");
  } else {
    const text = readFileSync(skillMdPath, "utf8");
    const fm = parseFrontmatter(text);
    if (!fm) {
      err("SKILL.md 缺少 YAML frontmatter");
    } else {
      for (const e of fm.errors) err(`SKILL.md frontmatter：${e}`);
      const keys = Object.keys(fm.fields);
      if (!fm.fields.name) err("SKILL.md frontmatter 缺少 name");
      else if (fm.fields.name !== name) err(`SKILL.md 的 name（${fm.fields.name}）与目录名（${name}）不一致`);
      if (!fm.fields.description) err("SKILL.md frontmatter 缺少 description");
      else if (String(fm.fields.description).length < 20) err("SKILL.md 的 description 过短（<20 字符）");
      else if (String(fm.fields.description).length > 1024) err("SKILL.md 的 description 超过 1024 字符");
      if (isLex) {
        const extra = keys.filter((k) => k !== "name" && k !== "description");
        if (extra.length) err(`法学技能的 SKILL.md frontmatter 只允许 name/description，多出：${extra.join(", ")}`);
        if (!/信息不全/u.test(text)) warn("SKILL.md 未出现输入缺失时的「信息不全」停止规则");
        if (!/Node\.js/u.test(text)) warn("SKILL.md 未提到 Node.js 运行要求");
      }
    }
    if (text.trim().split(/\r?\n/u).length < 20) warn("SKILL.md 少于 20 行，可能过于单薄");
  }

  if (!existsSync(join(dir, "README.md"))) {
    if (isLex) err("缺少 README.md");
    else warn("缺少 README.md（旧技能可接受）");
  }
  const openaiYaml = join(dir, "agents", "openai.yaml");
  if (!existsSync(openaiYaml)) {
    if (isLex) err("缺少 agents/openai.yaml");
    else warn("缺少 agents/openai.yaml（旧技能可接受）");
  } else {
    const y = readFileSync(openaiYaml, "utf8");
    if (!/^\s*interface:\s*$/mu.test(y)) err("agents/openai.yaml 缺少 interface 段");
    if (!/display_name:\s*\S/u.test(y)) err("agents/openai.yaml 缺少 display_name");
    if (!/short_description:\s*\S/u.test(y)) err("agents/openai.yaml 缺少 short_description");
  }

  if (isLex) {
    for (const required of ["plugin.json", "package.json", "references/format.md", "references/sources.md", "scripts/compile.mjs"]) {
      if (!existsSync(join(dir, required))) err(`缺少 ${required}`);
    }
    if (!existsSync(join(dir, "examples", "task")) || !statSync(join(dir, "examples", "task")).isDirectory()) {
      err("缺少 examples/task 目录");
    }
    if (!existsSync(join(dir, "tests"))) {
      err("缺少 tests 目录");
    } else {
      const tests = readdirSync(join(dir, "tests")).filter((f) => f.endsWith(".test.mjs"));
      if (tests.length === 0) err("tests/ 下没有 *.test.mjs");
      else if (tests.length < 1) warn("tests/ 下没有测试文件");
    }
    if (existsSync(join(dir, "vendor"))) err("法学技能不应包含 vendor/（零第三方依赖）");
    if (existsSync(join(dir, "workflow.enc"))) err("法学技能不应包含加密 workflow.enc");
  }

  for (const [label, file, required] of [
    ["plugin.json", "plugin.json", false],
    ["package.json", "package.json", isLex],
  ]) {
    const p = join(dir, file);
    if (!existsSync(p)) {
      if (isLex && required) err(`缺少 ${label}`);
      else warn(`缺少 ${label}（旧技能可接受）`);
      continue;
    }
    try {
      const data = JSON.parse(readFileSync(p, "utf8"));
      if (data.name !== name) err(`${label} 的 name（${data.name}）与目录名不一致`);
      if (!data.version) err(`${label} 缺少 version`);
      if (file === "package.json" && !data.scripts?.test) err("package.json 缺少 scripts.test");
      if (file === "plugin.json" && isLex) {
        if (!data.$schema) err("plugin.json 缺少 $schema");
        if (!data.extensions?.["com.openai"]?.interface?.displayName) err("plugin.json 缺少 extensions.com.openai.interface.displayName");
      }
    } catch (error) {
      err(`${label} 不是合法 JSON：${error.message}`);
    }
  }

  for (const file of walkFiles(dir)) {
    const rel = relative(dir, file);
    if (rel.startsWith("examples" + "/" + "task" + "/交付")) continue;
    if (!TEXT_EXT.test(file)) continue;
    const text = readFileSync(file, "utf8");
    if (ABS_PATH.test(text)) {
      const m = ABS_PATH.exec(text);
      err(`${rel} 含本机绝对路径（${m[0]}…），请改为相对路径或参数传入`);
    }
    if (isLex && rel.startsWith("scripts") && /\bDate\.now\s*\(/u.test(text)) {
      warn(`${rel} 使用了 Date.now()，日期应由输入或 --today/--date 参数传入以保证确定性`);
    }
  }

  return { name, isLex: isLaw, errors, warnings };
}

function main() {
  const args = process.argv.slice(2).filter((a) => a !== "--help" && a !== "-h");
  if (process.argv.includes("--help") || process.argv.includes("-h")) {
    console.log("用法：node scripts/check-skills.mjs [技能名或通配符...]\n无参数时检查 skills/ 下全部技能。");
    return;
  }
  const all = readdirSync(SKILLS_ROOT, { withFileTypes: true })
    .filter((d) => d.isDirectory() && existsSync(join(SKILLS_ROOT, d.name, "SKILL.md")))
    .map((d) => d.name)
    .sort();
  let names = all;
  if (args.length) {
    const res = args.map(globToRegExp);
    names = all.filter((n) => res.some((re) => re.test(n)));
    if (names.length === 0) {
      console.error(`没有匹配的技能：${args.join("、")}`);
      process.exit(2);
    }
  }

  let errorCount = 0;
  let warningCount = 0;
  for (const name of names) {
    const { isLex, errors, warnings } = checkSkill(name);
    const tag = isLex ? "law" : "legacy";
    const status = errors.length ? "FAIL" : warnings.length ? "WARN" : "PASS";
    console.log(`${status.padEnd(4)} ${name.padEnd(14)} [${tag}]`);
    for (const e of errors) console.log(`       ✗ ${e}`);
    for (const w of warnings) console.log(`       · ${w}`);
    errorCount += errors.length;
    warningCount += warnings.length;
  }
  console.log(`\n检查 ${names.length} 个技能：${names.filter((n) => isLawSkill(n)).length} 个法学技能；错误 ${errorCount}，提示 ${warningCount}。`);
  process.exit(errorCount ? 1 : 0);
}

main();