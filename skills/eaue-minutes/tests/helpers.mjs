import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

export const temp = () => mkdtempSync(join(tmpdir(), "eaue-minutes-"));

export function example() {
  const dir = temp();
  cpSync(join(ROOT, "examples", "task"), dir, { recursive: true });
  const outDir = join(dir, "交付");
  if (existsSync(outDir)) rmSync(outDir, { recursive: true });
  const jsonFile = join(dir, "minutes.json");
  if (existsSync(jsonFile)) rmSync(jsonFile);
  return dir;
}

export function write(dir, name, content) {
  writeFileSync(join(dir, name), content);
}

export function read(dir, ...parts) {
  return readFileSync(join(dir, ...parts), "utf8");
}

export function run(args) {
  return spawnSync(process.execPath, [join(ROOT, "scripts", "compile.mjs"), ...args], {
    encoding: "utf8",
  });
}

// 最小合法纪要，供失败用例在此基础上替换字段。
export const BASE_MINUTES = [
  "\\title{测试会议}",
  "\\date{2026-12-15}",
  "\\time{14:00–15:00}",
  "\\place{研讨室}",
  "\\host{陈某}",
  "\\attendees{林某、陈某}",
  "\\absent{无}",
  "",
  "\\agenda{A1}{议题一}",
  "\\discuss{A1}{讨论要点}",
  "\\decision{D1}{决议一}{A1}",
  "\\action{T1}{待办事项}{林某}{2026-12-18}{A1}{待办}",
  "",
  "\\dissent{无}",
  "\\next{2026-12-22 19:00 例会}",
  "\\note{测试}",
].join("\n");

export const BASE_SOURCES = [
  "## 来源",
  "",
  "| id | kind | title | creator | date | container | locator | url | status | note |",
  "|---|---|---|---|---|---|---|---|---|---|",
  "| S1 | statute | 示例规范 | 某机关 | 2026-01-01 | 示例库 | 第一条 |  | verified | 测试 |",
].join("\n");

export function makeTask(minutes, sources = BASE_SOURCES, raw = "现场笔记") {
  const dir = example();
  write(dir, "minutes.md", minutes);
  write(dir, "sources.md", sources);
  write(dir, "raw.md", raw);
  return dir;
}
