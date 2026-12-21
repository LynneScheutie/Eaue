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
  const dir = mkdtempSync(join(tmpdir(), "eaue-deadline-"));
  cpSync(EXAMPLE, dir, { recursive: true });
  rmSync(join(dir, "交付"), { recursive: true, force: true });
  rmSync(join(dir, "deadline.json"), { force: true });
  return dir;
}

export function runCli(script, dir, args = []) {
  const scriptPath = join(SKILL_ROOT, "scripts", script);
  return spawnSync(process.execPath, [scriptPath, dir, ...args], { encoding: "utf8" });
}

export function readJson(dir, name) {
  return JSON.parse(readFileSync(join(dir, name), "utf8"));
}

export function readText(dir, name) {
  return readFileSync(join(dir, name), "utf8");
}

export function writeFile(dir, name, text) {
  writeFileSync(join(dir, name), text, "utf8");
}

export function readExample(name) {
  return readFileSync(join(EXAMPLE, name), "utf8");
}
