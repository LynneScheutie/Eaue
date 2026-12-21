import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

export const temp = () => mkdtempSync(join(tmpdir(), "eaue-draft-"));

export function example() {
  const dir = temp();
  cpSync(join(ROOT, "examples", "task"), dir, { recursive: true });
  // 清掉源示例中可能残留的编译产物，保证失败用例不落盘的判断成立。
  const outDir = join(dir, "交付");
  if (existsSync(outDir)) rmSync(outDir, { recursive: true });
  const jsonFile = join(dir, "draft.json");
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

export function readDraft(dir) {
  return read(dir, "draft.md");
}
