import { cpSync, existsSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const SKILL_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const DEFAULT_TARGET = join(homedir(), ".dsh", "skills", "eaue-oratio");

const skip = (name) => name === ".DS_Store" || name === "node_modules";

function files(root, base = root, out = []) {
  for (const name of readdirSync(root).sort()) {
    if (skip(name)) continue;
    const full = join(root, name);
    if (statSync(full).isDirectory()) files(full, base, out);
    else out.push(relative(base, full));
  }
  return out;
}

export function drift(target = DEFAULT_TARGET) {
  if (!existsSync(target)) return ["目标目录不存在：" + target];
  const mine = files(SKILL_ROOT);
  const theirs = files(target);
  const problems = [];
  for (const name of mine) {
    if (!theirs.includes(name)) { problems.push("缺少 " + name); continue; }
    if (!readFileSync(join(SKILL_ROOT, name)).equals(readFileSync(join(target, name)))) problems.push("内容不同 " + name);
  }
  for (const name of theirs.filter((name) => !mine.includes(name))) problems.push("多余 " + name);
  return problems;
}

export function install(target = DEFAULT_TARGET) {
  rmSync(target, { recursive: true, force: true });
  cpSync(SKILL_ROOT, target, { recursive: true, filter: (source) => !skip(source.split("/").at(-1)) });
  const problems = drift(target);
  if (problems.length) throw new Error("同步后仍不一致：" + problems.join("；"));
  return target;
}

if (fileURLToPath(import.meta.url) === resolve(process.argv[1] ?? "")) {
  const check = process.argv.includes("--check");
  try {
    if (check) {
      const problems = drift();
      if (problems.length) {
        console.log(problems.join("\n"));
        process.exitCode = 1;
      } else {
        console.log("与 " + DEFAULT_TARGET + " 一致。");
      }
    } else {
      const target = install();
      console.log("已同步到 " + target);
    }
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}