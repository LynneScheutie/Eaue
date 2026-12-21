#!/usr/bin/env node
// 依次运行技能目录下的 npm test（node --test），汇总通过/失败。
// 用法：node scripts/test-skills.mjs [技能名或通配符...]（默认全部法学技能）
// 需要 Node.js >= 22，与各技能 package.json 的 test 脚本一致。

import { spawnSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const SKILLS_ROOT = join(resolve(HERE, ".."), "skills");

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

const args = process.argv.slice(2);
if (args.includes("--help") || args.includes("-h")) {
  console.log("用法：node scripts/test-skills.mjs [技能名或通配符...]\n不传参数时运行全部法学技能（eaue-*）的测试。\n示例：node scripts/test-skills.mjs \"eaue-*\"    node scripts/test-skills.mjs eaue-case,eaue-email    node scripts/test-skills.mjs all");
  process.exit(0);
}
const all = readdirSync(SKILLS_ROOT, { withFileTypes: true })
  .filter((d) => d.isDirectory() && existsSync(join(SKILLS_ROOT, d.name, "package.json")))
  .map((d) => d.name)
  .sort();
const lawSkills = all.filter((n) => isLawSkill(n));
const patterns = args.flatMap((a) => a.split(",")).map((s) => s.trim()).filter(Boolean);
const selected = patterns.length === 0
  ? lawSkills
  : patterns.includes("all")
    ? all
    : all.filter((n) => patterns.map(globToRegExp).some((re) => re.test(n)));
if (selected.length === 0) {
  console.error(`没有匹配到可测试的技能：${patterns.join("、")}`);
  process.exit(2);
}

const npm = process.platform === "win32" ? "npm.cmd" : "npm";
const results = [];
for (const name of selected) {
  const cwd = join(SKILLS_ROOT, name);
  const started = Date.now();
  const run = spawnSync(npm, ["test", "--silent"], { cwd, encoding: "utf8", env: { ...process.env, FORCE_COLOR: "0" } });
  const ms = Date.now() - started;
  const output = `${run.stdout ?? ""}${run.stderr ?? ""}`;
  const pass = run.status === 0;
  const passMatch = /(?:#|ℹ)\s*pass\s+(\d+)/u.exec(output);
  const failMatch = /(?:#|ℹ)\s*fail\s+(\d+)/u.exec(output);
  results.push({ name, pass, status: run.status, passCount: passMatch?.[1], failCount: failMatch?.[1], ms, output });
  const detail = passMatch ? `（pass ${passMatch[1]}${failMatch ? ` / fail ${failMatch[1]}` : ""}）` : "";
  console.log(`${pass ? "PASS" : "FAIL"} ${name.padEnd(14)} ${String(ms).padStart(5)} ms${detail}`);
  if (!pass) {
    const lines = output.trim().split(/\r?\n/u);
    console.log(lines.slice(-25).map((l) => `       ${l}`).join("\n"));
  }
}

const failed = results.filter((r) => !r.pass);
console.log(`\n共 ${results.length} 个技能：通过 ${results.length - failed.length}，失败 ${failed.length}。`);
if (failed.length) {
  console.log(`失败：${failed.map((r) => r.name).join("、")}`);
  process.exit(1);
}