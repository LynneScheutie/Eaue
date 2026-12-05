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
    throw new Error("作成時に表示された一時作業ディレクトリを指定してください");
  }
  const entry = lstatSync(directory, { throwIfNoEntry: false });
  if (!entry) return;
  const marker = lstatSync(join(directory, MARKER), { throwIfNoEntry: false });
  if (!entry.isDirectory() || !marker?.isFile()) {
    throw new Error("指定先はこのツールが作成した一時作業ディレクトリではありません");
  }
  rmSync(directory, { recursive: true, force: true });
}

try {
  const [action, directory, ...extra] = process.argv.slice(2);
  if (action === "create" && directory === undefined) console.log(create());
  else if (action === "clean" && directory && !extra.length) clean(directory);
  else throw new Error("使い方：node scripts/paper-workspace.mjs create または clean <ディレクトリ>");
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
