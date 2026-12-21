import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

export function temp(prefix = "eaue-drill-") {
  return mkdtempSync(join(tmpdir(), prefix));
}

export function example() {
  const dir = temp();
  cpSync(join(ROOT, "examples", "task"), dir, { recursive: true });
  return dir;
}

export function write(dir, name, content) {
  writeFileSync(join(dir, name), content);
}

export function read(dir, name) {
  return readFileSync(join(dir, name), "utf8");
}

export function exists(dir, name) {
  return existsSync(join(dir, name));
}

export function run(script, args) {
  return spawnSync(process.execPath, [join(ROOT, "scripts", script), ...args], {
    encoding: "utf8",
  });
}

// 在示例副本上替换 questions.md 中的文本片段。
export function patchQuestions(dir, replacer) {
  const text = read(dir, "questions.md");
  write(dir, "questions.md", replacer(text));
}
