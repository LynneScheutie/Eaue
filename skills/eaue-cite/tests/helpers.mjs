import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

export const temp = () => mkdtempSync(join(tmpdir(), "eaue-cite-"));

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

export function readRefs(dir) {
  return read(dir, "refs.md");
}

export function readManuscript(dir) {
  return read(dir, "manuscript.md");
}
