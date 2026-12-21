import { spawnSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

export const temp = () => mkdtempSync(join(tmpdir(), "lex-legal-english-"));

export function example() {
  const dir = temp();
  cpSync(join(ROOT, "examples", "task"), dir, { recursive: true });
  rmSync(join(dir, "交付"), { recursive: true, force: true });
  rmSync(join(dir, "english.json"), { force: true });
  return dir;
}

export function run(script, args) {
  return spawnSync(process.execPath, [join(ROOT, "scripts", script), ...args], {
    encoding: "utf8",
  });
}

export function read(dir, name) {
  return readFileSync(join(dir, name), "utf8");
}

export function write(dir, name, content) {
  writeFileSync(join(dir, name), content);
}

export { existsSync };
