import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

export const temp = (prefix = "eaue-search-") => mkdtempSync(join(tmpdir(), prefix));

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

export function run(script, args) {
  return spawnSync(process.execPath, [join(ROOT, "scripts", script), ...args], {
    encoding: "utf8",
  });
}

export function task(files) {
  const dir = temp();
  for (const [name, content] of Object.entries(files)) write(dir, name, content);
  return dir;
}
