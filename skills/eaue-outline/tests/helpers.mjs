import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

export const temp = () => mkdtempSync(join(tmpdir(), "eaue-outline-"));

export function example() {
  const dir = temp();
  cpSync(join(ROOT, "examples", "task"), dir, { recursive: true });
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

export function readOutline(dir) {
  return read(dir, "outline.md");
}

// 从工作件中删除某条命令记录（含跨多行的参数体，按花括号配平判断）。
export function removeRecord(text, cmd) {
  const lines = text.split(/\r?\n/);
  const out = [];
  let skip = false;
  let open = 0;
  for (const line of lines) {
    if (!skip && line.startsWith(`\\${cmd}{`)) {
      skip = true;
      open = (line.match(/\{/g) ?? []).length - (line.match(/\}/g) ?? []).length;
      continue;
    }
    if (skip) {
      open += (line.match(/\{/g) ?? []).length - (line.match(/\}/g) ?? []).length;
      if (open <= 0) skip = false;
      continue;
    }
    out.push(line);
  }
  return out.join("\n");
}

// 删除指定命令的所有记录（按命令名前缀匹配，用于卡片、法条等整组删除）。
export function removeAllRecords(text, cmd) {
  return text
    .split(/\r?\n/)
    .filter((line) => !line.startsWith(`\\${cmd}{`))
    .join("\n");
}
