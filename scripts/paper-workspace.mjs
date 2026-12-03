import { lstatSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";

const ROOT = realpathSync(tmpdir());
const PREFIX = "eaue-";
const MARKER = ".eaue-workspace";

function create() {
  const directory = mkdtempSync(join(ROOT, PREFIX));
  try {
    writeFileSync(join(directory, MARKER), "", { flag: "wx" });
    return directory;
  } catch (error) {
    rmSync(directory, { recursive: true, force: true });
    throw error;
  }
}

function clean(directory) {
  if (directory !== resolve(directory) || dirname(directory) !== ROOT || !basename(directory).startsWith(PREFIX)) {
    throw new Error("请提供创建时返回的临时工作目录");
  }
  const entry = lstatSync(directory, { throwIfNoEntry: false });
  if (!entry) return;
  const marker = lstatSync(join(directory, MARKER), { throwIfNoEntry: false });
  if (!entry.isDirectory() || !marker?.isFile()) {
    throw new Error("该目录不是此工具创建的临时工作目录");
  }
  rmSync(directory, { recursive: true, force: true });
}

try {
  const [action, directory, ...extra] = process.argv.slice(2);
  if (action === "create" && directory === undefined) console.log(create());
  else if (action === "clean" && directory && !extra.length) clean(directory);
  else throw new Error("用法：node scripts/paper-workspace.mjs create 或 clean <目录>");
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
