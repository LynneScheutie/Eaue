import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
export const SKILL_ROOT = resolve(HERE, "..");
const EXAMPLE = join(SKILL_ROOT, "examples", "task");

// 在临时目录复制示例任务，不修改 examples/ 原件；清掉可能残留的生成物。
export function makeTaskDir() {
  const dir = mkdtempSync(join(tmpdir(), "eaue-career-"));
  cpSync(EXAMPLE, dir, { recursive: true });
  rmSync(join(dir, "交付"), { recursive: true, force: true });
  rmSync(join(dir, "career.json"), { force: true });
  return dir;
}

export function runCli(dir, args = []) {
  const scriptPath = join(SKILL_ROOT, "scripts", "compile.mjs");
  return spawnSync(process.execPath, [scriptPath, dir, ...args], { encoding: "utf8" });
}

export function readText(dir, name) {
  return readFileSync(join(dir, name), "utf8");
}

export function readJson(dir, name) {
  return JSON.parse(readFileSync(join(dir, name), "utf8"));
}

export function writeProfile(dir, text) {
  writeFileSync(join(dir, "profile.md"), text, "utf8");
}

export function writeFile(dir, name, text) {
  writeFileSync(join(dir, name), text, "utf8");
}

export function exists(dir, name) {
  return existsSync(join(dir, name));
}

// 最小可用 profile：失败用例在此基础上改字段。
export const BASE_PROFILE = [
  "\\today{2026-12-21}",
  "\\grade{大二}",
  "\\school{某大学法学院}",
  "\\goal{红圈所知产实习 + 保研}",
  "\\deadline{D1}{寒假实习投递}{2027-01-10}{示例任务设定}",
  "\\strength{S1}{课程表现}{情境\\|任务\\|行动\\|结果}",
  "\\gap{G1}{检索不足}{每周完成 2 个案例检索}",
  "\\milestone{M1}{2027-02-28}{初稿}{简历}",
  "\\milestone{M2}{2027-05-31}{实习}{证明}",
  "\\milestone{M3}{2027-09-30}{保研}{清单}",
  "\\channel{C1}{学院通知}{每月跟进}",
  "\\channel{C2}{律所公众号}{整理时间线}",
  "\\risk{R1}{时间冲突}{预留缓冲}",
].join("\n");
