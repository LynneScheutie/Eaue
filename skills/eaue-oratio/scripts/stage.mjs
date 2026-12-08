import { mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const STAGES = ["plan", "sources", "draft", "revise", "delivery"];
const read = (file) => JSON.parse(readFileSync(file, "utf8").replace(/^\uFEFF/u, ""));
const emit = (value) => console.log(JSON.stringify(value));

export function validateRequest({ topic, genre, words, minutes, mode = "new", genre_profile }) {
  if (typeof topic !== "string" || !topic.trim()) throw new Error("request.json 缺少 topic（题目或主题）");
  if (typeof genre !== "string" || !genre.trim()) throw new Error("request.json 缺少 genre（文体）");
  const hasWords = Number.isSafeInteger(words) && words > 0;
  const hasMinutes = Number.isFinite(Number(minutes)) && Number(minutes) > 0;
  if (!hasWords && !hasMinutes) throw new Error("request.json 需要正整数字数或正数分钟，至少一项");
  if (mode !== "new" && mode !== "existing") throw new Error("mode 须为 new 或 existing");
  if (typeof genre_profile !== "string" || !genre_profile.trim()) throw new Error("第 2 步须在 request.json 写入 genre_profile");
}

function init(parent, requestFile) {
  const request = read(requestFile);
  validateRequest(request);
  const root = resolve(parent);
  mkdirSync(root, { recursive: true });
  const task = mkdtempSync(join(realpathSync(root), "oratio-"));
  try {
    writeFileSync(join(task, "request.json"), JSON.stringify(request, null, 2) + "\n", { flag: "wx" });
    writeFileSync(join(task, "checkpoint.json"), JSON.stringify({
      stage: "plan",
      next: "第 1 步：核对题目、文体、篇幅与交付选项，写 job.json。",
      files: ["request.json"],
      issues: [],
    }, null, 2) + "\n", { flag: "wx" });
  } catch (error) {
    rmSync(task, { recursive: true, force: true });
    throw error;
  }
  console.log(task);
}

function resume(dir) {
  const checkpoint = read(join(dir, "checkpoint.json"));
  emit({ stage: checkpoint.stage, next: checkpoint.next, files: checkpoint.files ?? [], issues: checkpoint.issues ?? [] });
  console.log("任务目录文件：" + readdirSync(dir).filter((name) => !name.startsWith(".")).sort().join("、"));
}

function checkpoint(dir, stage, file) {
  if (!STAGES.includes(stage)) throw new Error("阶段须为 " + STAGES.join(" / "));
  const { next, files = [], issues = [] } = read(file);
  if (typeof next !== "string" || !next.trim()) throw new Error("检查点缺少 next");
  if (!Array.isArray(files) || !files.every((name) => typeof name === "string" && name.trim())) throw new Error("files 须为路径数组");
  if (!Array.isArray(issues) || !issues.every((name) => typeof name === "string")) throw new Error("issues 须为字符串数组");
  const value = { stage, next, files, issues };
  writeFileSync(join(dir, "checkpoint.json"), JSON.stringify(value, null, 2) + "\n");
  emit(value);
}

if (fileURLToPath(import.meta.url) === resolve(process.argv[1] ?? "")) {
const [cmd, ...args] = process.argv.slice(2);
try {
  if (cmd === "init" && args.length === 2) init(args[0], args[1]);
  else if (cmd === "resume" && args.length === 1) resume(args[0]);
  else if (cmd === "checkpoint" && args.length === 3) checkpoint(args[0], args[1], args[2]);
  else console.error("用法：stage.mjs init 父目录 request.json｜resume 任务目录｜checkpoint 任务目录 阶段 检查点文件");
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
}