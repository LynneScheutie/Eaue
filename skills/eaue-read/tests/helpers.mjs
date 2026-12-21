import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

export function temp(prefix = "eaue-read-") {
  return mkdtempSync(join(tmpdir(), prefix));
}

// 复制一份 examples/task 到临时目录，不在原件上改动。
export function example() {
  const dir = temp();
  cpSync(join(ROOT, "examples", "task"), dir, { recursive: true });
  return dir;
}

export function write(dir, name, content) {
  writeFileSync(join(dir, name), content);
}

export function run(script, args) {
  return spawnSync(process.execPath, [join(ROOT, "scripts", script), ...args], {
    encoding: "utf8",
  });
}

export function read(dir, ...parts) {
  return readFileSync(join(dir, ...parts), "utf8");
}
